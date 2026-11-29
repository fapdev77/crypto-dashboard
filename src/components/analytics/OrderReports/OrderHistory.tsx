import React, { useState, useEffect, useMemo } from 'react';
import { useOrderReports, OrderFilters } from '../../../hooks/useOrderReports';
import { OrderFilters as OrderFiltersUI } from './OrderFilters';
import { OrdersTable } from './OrdersTable';
import { Download, ChevronDown, History } from 'lucide-react';
import { useSettingsStore } from '../../../store/settingsStore';
import { useApiKeysStore } from '../../../store/apiKeysStore';
import { StatusAndSyncBadge } from '../../ui/StatusAndSyncBadge';
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip } from 'recharts';
import { LogManager } from '../../../services/LogManager';
import { useFormatCurrency } from '../../../hooks/useFormatCurrency';
import Big from 'big.js';
import { exportToCSV, exportToExcel, exportToPDF, ExportConfig } from '../../../utils/exportUtils';
import { AppTooltip } from '../../ui/Tooltip';
import { Pagination } from '../../ui/Pagination';
import { usePagination } from '../../../hooks/usePagination';
import { detectQtyIsCoin } from '../../../utils/inverseUtils';
import { DEFAULT_TIME_PERIOD_MS, resolvePeriodDateRange } from '../../../utils/dateTimeHelper';
import { useTranslation } from 'react-i18next';
import { getUsdPrice, PriceExchange } from '../../../services/pricing/usdPrice';
import { MissingRatesNotice, missingRatesNote } from '../../transactions/MissingRatesNotice';
import { useFeeUsdTotals, FeeCurrencyBucket } from '../../../hooks/useFeeUsdTotals';
import { HistoryLimitWarning } from '../../ui/HistoryLimitWarning';

export function OrderHistory() {
  const { t, i18n } = useTranslation();
  const fiatCurrency = useSettingsStore(state => state.fiatCurrency) || 'USD';
  const [filters, setFilters] = useState<OrderFilters>({
    exchange: 'All',
    instrument: 'All',
    symbols: '',
    type: 'All',
    side: 'All',
    status: 'CLOSED',
    timePeriod: DEFAULT_TIME_PERIOD_MS, // default 7 days
    accountId: 'All',
    historyStatus: 'All'
  });

  const { fetchOrders, orders, loading, isSyncing, error } = useOrderReports(filters);
  const historyCacheInterval = useSettingsStore(state => state.historyCacheInterval);
  const formatCurrency = useFormatCurrency();

  const [exportMenuOpen, setExportMenuOpen] = useState(false);

  const { page: currentPage, setPage: setCurrentPage, paginated: paginatedOrders, totalItems: ordersTotal } = usePagination(
    orders, 50, [filters]
  );

  // Busca inicial
  useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);

  // Polling silencioso
  useEffect(() => {
    const interval = setInterval(() => {
      fetchOrders(true); // silent refresh
    }, historyCacheInterval * 60 * 1000);
    return () => clearInterval(interval);
  }, [historyCacheInterval, fetchOrders]);

  const [totalFundingFee, setTotalFundingFee] = useState<number>(0);
  const [missingFundingRates, setMissingFundingRates] = useState<string[]>([]);
  const keys = useApiKeysStore(state => state.keys);
  const useMockData = useSettingsStore(state => state.useMockData);

  useEffect(() => {
    let isMounted = true;
    const fetchFunding = async () => {
      let total = 0;
      const { startTime, endTime } = resolvePeriodDateRange(
        filters.timePeriod,
        filters.customStartDate,
        filters.customEndDate
      );

      // Shared price cascade (exchange ticker -> OKX). Unpriced currencies are
      // reported instead of being converted with an invented 1:1 rate.
      const unresolved = new Set<string>();
      const getPrice = async (ccy: string, exchange?: PriceExchange) => {
        const price = await getUsdPrice(ccy, { exchange });
        if (price === null) unresolved.add(ccy);
        return price ?? 0;
      };

      if (useMockData) {
        import('../../../mock/bills.json').then(async mod => {
          const mockBills = mod.default as any[];
          for (const b of mockBills) {
             if (b.type === 'funding') {
                if (startTime !== null && b.timestamp < startTime) continue;
                if (endTime !== null && b.timestamp > endTime) continue;
                if (filters.exchange !== 'All' && b.exchange !== filters.exchange.toLowerCase()) continue;
                const ccyStr = b.ccy ? b.ccy.toUpperCase() : 'USDT';
                const p = await getPrice(ccyStr, b.exchange as PriceExchange | undefined);
                total += (b.amount * p);
             }
          }
          if (isMounted) {
            setTotalFundingFee(total);
            setMissingFundingRates(Array.from(unresolved));
          }
        }).catch(err => {
          LogManager.warn('OrderHistory', 'Could not load mock bills', err);
        });
        return;
      }

      const activeKeys = keys.filter(k => k.isActive);
      if (activeKeys.length === 0) {
        if (isMounted) {
          setTotalFundingFee(0);
          setMissingFundingRates([]);
        }
        return;
      }

      import('../../../services/bills/BillsHistoryService').then(async ({ BillsHistoryService }) => {
        const service = new BillsHistoryService();
        for (const key of activeKeys) {
           if (filters.exchange !== 'All' && key.exchange !== filters.exchange.toLowerCase()) continue;
           if (filters.accountId !== 'All' && key.id !== filters.accountId) continue;
           
           try {
             const bills = await service.fetchBills(key, startTime ?? undefined, endTime ?? undefined);
             for (const b of bills) {
               if (b.type === 'funding') {
                 const billTs = Number(b.timestamp ?? 0);
                 if (startTime !== null && billTs > 0 && billTs < startTime) continue;
                 if (endTime !== null && billTs > 0 && billTs > endTime) continue;
                 const ccyStr = b.ccy ? b.ccy.toUpperCase() : 'USDT';
                 // Bills come per API key, so the venue is known even when the
                 // record itself does not carry it.
                 const p = await getPrice(ccyStr, key.exchange as PriceExchange);
                 total += Number(b.amount) * p;
               }
             }
           } catch(e) {
             LogManager.error('OrderHistory', 'Failed to fetch bills for funding fee', e);
           }
        }
        if (isMounted) {
          setTotalFundingFee(total);
          setMissingFundingRates(Array.from(unresolved));
        }
      });
    };
    fetchFunding();
    return () => { isMounted = false; };
  }, [filters.timePeriod, filters.customStartDate, filters.customEndDate, filters.exchange, filters.accountId, keys, useMockData]);

  const stats = useMemo(() => {
    let buyCount = 0;
    let sellCount = 0;
    
    let filledCount = 0;
    let cancelledCount = 0;
    let rejectedCount = 0;

    let totalTradedVolume = 0;
    let inverseFeesUsd = 0;
    const feeBuckets = new Map<string, FeeCurrencyBucket>();

    orders.forEach(o => {
      if (o.side === 'buy') buyCount++;
      else if (o.side === 'sell') sellCount++;

      if (o.status === 'FILLED' || o.status === 'PARTIALLY_FILLED') filledCount++;
      else if (o.status === 'CANCELLED') cancelledCount++;
      else if (o.status === 'REJECTED') rejectedCount++;

      if (o.filledQty > 0) {
        const p = o.avgPrice > 0 ? o.avgPrice : o.price || 0;
        let valUsd = 0;
        if (o.category === 'INVERSE') {
          const qtyIsCoin = detectQtyIsCoin({ exchange: o.exchange, qty: o.qty, price: p, value: o.value });

          if (o.exchange === 'bybit') {
            // Bybit inverse: o.value is in COIN. Multiply by price to get USD value
            valUsd = o.value && o.value > 0 && p > 0 ? Number(new Big(o.value).times(p)) : o.filledQty;
          } else if (o.exchange === 'bitget') {
            // Bitget inverse: filledQty is contracts in USD. raw quoteVolume is USD volume if available
            const rawQuoteVol = o.raw?.quoteVolume ? parseFloat(o.raw.quoteVolume) : 0;
            valUsd = rawQuoteVol > 0 ? rawQuoteVol : (o.value && o.value > 0 && o.value !== o.filledQty * p ? o.value : o.filledQty);
          } else if (o.value && o.value > 0) {
            valUsd = o.filledQty > 0 && o.filledQty !== o.qty ? (p > 0 ? Number(new Big(o.filledQty).times(p)) : 0) : o.value;
          } else if (!qtyIsCoin) {
            valUsd = o.filledQty; // Qty is mostly in USD already
          } else {
            valUsd = p > 0 ? Number(new Big(o.filledQty).times(p)) : 0;
          }
        } else {
          valUsd = o.value || (p > 0 ? Number(new Big(o.filledQty).times(p)) : 0);
        }
        totalTradedVolume += valUsd;
      }
      
      if (o.fees && o.filledQty > 0) {
        if (o.category === 'INVERSE') {
          const p = o.avgPrice > 0 ? o.avgPrice : o.price || 0;
          inverseFeesUsd += Math.abs(o.fees) * p;
        } else {
          // Fees stay in the currency the exchange charged; see useFeeUsdTotals.
          const currency = o.feeCurrency || 'USDT';
          const bucket = feeBuckets.get(currency) ?? { currency, amount: 0, venues: [] };
          bucket.amount += Math.abs(o.fees);
          if (!bucket.venues.includes(o.exchange)) bucket.venues.push(o.exchange);
          feeBuckets.set(currency, bucket);
        }
      }
    });

    return {
      buyCount,
      sellCount,
      filledCount,
      cancelledCount,
      rejectedCount,
      totalTradedVolume,
      inverseFeesUsd,
      feeBuckets: Array.from(feeBuckets.values())
    };
  }, [orders]);

  const { totalFeesUsd, missingCurrencies: missingFeeCurrencies } = useFeeUsdTotals(stats.feeBuckets, stats.inverseFeesUsd);

  // Both gaps break the same promise: a USD total that silently left part of it out.
  const missingUsdCurrencies = Array.from(new Set([...missingFundingRates, ...missingFeeCurrencies]));

  const SIDE_DONUT = [
    { name: t('orders.buy', 'Buy'), value: stats.buyCount, color: 'var(--success)' },
    { name: t('orders.sell', 'Sell'), value: stats.sellCount, color: 'var(--danger)' }
  ];

  const STATUS_DONUT = [
    { name: t('orders.statuses.filled', 'Filled'), value: stats.filledCount, color: 'var(--success)' },
    { name: t('orders.statuses.cancelled', 'Cancelled'), value: stats.cancelledCount, color: 'var(--fg-muted)' },
    { name: t('orders.statuses.rejected', 'Rejected'), value: stats.rejectedCount, color: 'var(--danger)' }
  ];

  const handleExport = (format: 'csv' | 'excel' | 'pdf') => {
    setExportMenuOpen(false);
    
    const headers = [
      t('orders.symbol', 'Symbol'),
      t('orders.exchange', 'Exchange'),
      t('orders.details.connectionId', 'Connection ID'),
      t('analytics.pnlSymbol.table.instrument', 'Instrument'),
      t('orders.type', 'Type'),
      t('orders.side', 'Side'),
      t('orders.price', 'Price'),
      t('orders.amount', 'Amount'),
      t('orders.filled', 'Filled'),
      t('orders.status', 'Status'),
      t('orders.dateTime', 'Date/Time'),
    ];
    const rows = orders.map(o => {
      const isBuy = o.side === 'buy';
      const sideText = isBuy
        ? (o.positionSide === 'long' ? t('orders.openLong', 'Open Long') : o.positionSide === 'short' ? t('orders.closeShort', 'Close Short') : t('orders.buy', 'Buy'))
        : (o.positionSide === 'short' ? t('orders.openShort', 'Open Short') : o.positionSide === 'long' ? t('orders.closeLong', 'Close Long') : t('orders.sell', 'Sell'));

      const d = new Date(o.createdTime);
      const timeStr = d.toLocaleDateString(i18n.language) + ' ' + d.toLocaleTimeString(i18n.language);

      return [o.symbol, o.exchange, o.connectionId, o.category, o.type, sideText, o.price, o.qty, o.filledQty, o.status, timeStr];
    });

    const note = missingRatesNote(t, missingFundingRates);
    const config: ExportConfig = {
      title: t('orders.exportTitle', 'Order History Report'),
      filename: `Order_History_${Date.now()}`,
      headers,
      rows,
      notes: note ? [note] : undefined,
    };

    if (format === 'csv') exportToCSV(config);
    if (format === 'excel') exportToExcel(config);
    if (format === 'pdf') exportToPDF(config);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 py-2">
        <div className="space-y-1">
          <h2 className="text-xl font-bold tracking-tight flex items-center gap-2 text-fg">
            <History className="w-5 h-5 text-accent" />
            {t('orders.orderHistoryTitle', 'Orders History')}
          </h2>
          <StatusAndSyncBadge isSyncing={isSyncing} syncMessage={isSyncing ? t('orders.syncingHistory', 'Syncing orders history...') : null} syncError={error} />
        </div>
        <div className="relative">
          <button
            onClick={() => setExportMenuOpen(!exportMenuOpen)}
            className="px-3 py-2 bg-elevated border border-line text-fg flex items-center gap-2 rounded-lg hover:bg-line/50 transition-colors text-sm focus:outline-none"
          >
            <Download className="w-4 h-4" />
            <span className="hidden sm:inline">{t('positionsHistory.export', 'Export')}</span> <ChevronDown className="w-3 h-3" />
          </button>
          {exportMenuOpen && (
            <div className="absolute top-11 right-0 w-32 bg-elevated border border-line rounded-lg shadow-xl z-50 overflow-hidden text-sm text-fg">
              <button onClick={() => handleExport('csv')} className="w-full text-left px-4 py-2 hover:bg-line/50 transition-colors">{t('positionsHistory.exportCsv', 'Export CSV')}</button>
              <button onClick={() => handleExport('excel')} className="w-full text-left px-4 py-2 hover:bg-line/50 transition-colors">{t('positionsHistory.exportExcel', 'Export Excel')}</button>
              <button onClick={() => handleExport('pdf')} className="w-full text-left px-4 py-2 hover:bg-line/50 transition-colors">{t('positionsHistory.exportPdf', 'Export PDF')}</button>
            </div>
          )}
        </div>
      </div>

      <div className="px-0">
        <OrderFiltersUI filters={filters} setFilters={setFilters} showPeriod={true} showStatusFilter={true} />
      </div>

      <HistoryLimitWarning
        period={filters.timePeriod}
        customStartDate={filters.customStartDate}
        customEndDate={filters.customEndDate}
        exchangeFilter={filters.exchange}
      />

      {missingUsdCurrencies.length > 0 && (
        <MissingRatesNotice currencies={missingUsdCurrencies} />
      )}

      {orders.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-2">
          {/* Status Breakdown */}
          <div className="bg-elevated rounded-lg p-4 border border-line flex items-center justify-between">
            <div className='flex flex-col'>
              <div className="flex items-center gap-2">
                <span className="text-[13px] text-fg-muted uppercase tracking-wider">{t('orders.stats.totalOrders', 'Total Orders')}: </span>
                <span className="text-2xl font-medium text-fg font-mono tabular-nums">{orders.length}</span>
              </div>
              <div className="flex flex-col text-[13px] gap-0.5 font-mono mt-1">
                <span className="text-success">{t('orders.statuses.filled', 'Filled')}: {stats.filledCount}</span>
                <span className="text-fg-muted">{t('orders.statuses.cancelled', 'Cancelled')}: {stats.cancelledCount}</span>
                <span className="text-danger">{t('orders.statuses.rejected', 'Rejected')}: {stats.rejectedCount}</span>
              </div>
            </div>
            <div className="w-24 h-24">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Tooltip
                    contentStyle={{ backgroundColor: 'var(--elevated)', border: '1px solid var(--line-strong)', borderRadius: '8px', fontSize: '12px', color: 'var(--fg)' }}
                    itemStyle={{ color: 'var(--fg)' }}
                  />
                  <Pie data={STATUS_DONUT} cx="50%" cy="50%" innerRadius="60%" outerRadius="100%" dataKey="value" stroke="none">
                    {STATUS_DONUT.map((entry, index) => <Cell key={`status-${index}`} fill={entry.color} />)}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Buy vs Sell */}
          <div className="bg-elevated rounded-lg p-4 border border-line flex items-center justify-between">
            <div className='flex flex-col'>
              <span className="text-[13px] text-fg-muted uppercase tracking-wider">{t('orders.buy', 'Buy')} / {t('orders.sell', 'Sell')}</span>
              <div className="flex text-[15px] gap-2 font-mono mt-2">
                <span className="text-success">{stats.buyCount} {t('orders.buy', 'Buy')} ({((stats.buyCount / orders.length) * 100 || 0).toFixed(0)}%)</span>
                <span className="text-fg-muted"> | </span>
                <span className="text-danger">{stats.sellCount} {t('orders.sell', 'Sell')} ({((stats.sellCount / orders.length) * 100 || 0).toFixed(0)}%)</span>
              </div>
            </div>
            <div className="w-24 h-24">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Tooltip
                    contentStyle={{ backgroundColor: 'var(--elevated)', border: '1px solid var(--line-strong)', borderRadius: '8px', fontSize: '12px', color: 'var(--fg)' }}
                    itemStyle={{ color: 'var(--fg)' }}
                  />
                  <Pie data={SIDE_DONUT} cx="50%" cy="50%" innerRadius="60%" outerRadius="100%" dataKey="value" stroke="none">
                    {SIDE_DONUT.map((entry, index) => <Cell key={`side-${index}`} fill={entry.color} />)}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Volume and Fees */}
          <div className="bg-elevated rounded-lg p-4 border border-line flex flex-col justify-center gap-3">
            <div className="flex flex-col">
              <AppTooltip description={t('trade.tradedVolumeTooltip', { currency: fiatCurrency })}>
                <span className="text-[13px] text-fg-muted uppercase tracking-wider w-max cursor-help border-b border-dashed border-fg-muted/50">{t('trade.tradedVolume', 'Traded Volume')}</span>
              </AppTooltip>
              <span className="text-xl font-medium text-fg mt-1">
                {formatCurrency(stats.totalTradedVolume, 'usd')}
              </span>
            </div>
            <div className="border-t border-line pt-3 flex flex-col">
              <AppTooltip description={t('orders.tooltips.tradingFeesTotal', { currency: fiatCurrency })}>
                <span className="text-[11px] text-fg-muted uppercase tracking-wider w-max cursor-help border-b border-dashed border-fg-muted/50">{t('positions.tradingFee', 'Trading Fees')}</span>
              </AppTooltip>
              <span className="text-[13px] font-medium text-danger mt-1 font-mono">
                {totalFeesUsd > 0 ? '-' + formatCurrency(totalFeesUsd, 'usd') : formatCurrency(0, 'usd')}
              </span>
            </div>
          </div>
        </div>
      )}

      {error && (
        <div className="p-4 bg-danger/10 border border-danger/30 text-danger rounded text-sm">
          {error}
        </div>
      )}

      <div className="flex-1 overflow-auto hide-scrollbar">          {ordersTotal > 5 && (
          <div className="mb-4">
            <Pagination
              id="orders-pagination-top"
              currentPage={currentPage}
              totalItems={ordersTotal}
              itemsPerPage={50}
              onPageChange={setCurrentPage}                refreshKey={`${filters.exchange}-${filters.instrument}-${filters.type}-${filters.side}-${filters.status}-${filters.timePeriod}-${filters.customStartDate || ''}-${filters.customEndDate || ''}-${filters.accountId}-${filters.historyStatus}`}
                refreshLabel={t('common.pagination.updating', 'Updating')}
                refreshDataReady={!loading}
              />
          </div>
        )}
        <OrdersTable orders={paginatedOrders} loading={loading} />
        {ordersTotal > 0 && (
          <div className="mt-4">
            <Pagination
              id="orders-pagination-bottom"
              currentPage={currentPage}
              totalItems={ordersTotal}
              itemsPerPage={50}
              onPageChange={setCurrentPage}                refreshKey={`${filters.exchange}-${filters.instrument}-${filters.type}-${filters.side}-${filters.status}-${filters.timePeriod}-${filters.customStartDate || ''}-${filters.customEndDate || ''}-${filters.accountId}-${filters.historyStatus}`}
                refreshLabel={t('common.pagination.updating', 'Updating')}
                refreshDataReady={!loading}
              />
          </div>
        )}
      </div>
    </div>
  );
}
