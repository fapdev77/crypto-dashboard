import React, { useState, useEffect, useMemo } from 'react';
import { useOrderReports, OrderFilters } from '../../hooks/useOrderReports';
import { OrderFilters as OrderFiltersUI } from '../analytics/OrderReports/OrderFilters';
import { Download, ChevronDown, ArrowLeftRight, Calendar, Tag, Shield, Info, Clock, Hash, Percent, Award, AlertCircle } from 'lucide-react';
import { useSettingsStore } from '../../store/settingsStore';
import { useApiKeysStore } from '../../store/apiKeysStore';
import { StatusAndSyncBadge } from '../ui/StatusAndSyncBadge';
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip } from 'recharts';
import { useFormatCurrency } from '../../hooks/useFormatCurrency';
import Big from 'big.js';
import { exportToCSV, exportToExcel, exportToPDF, ExportConfig } from '../../utils/exportUtils';
import { AppTooltip } from '../ui/Tooltip';
import { detectQtyIsCoin } from '../../utils/inverseUtils';
import { ExchangeIcon } from '../ui/ExchangeIcon';
import { CoinIcon } from '../ui/CoinIcon';
import { AccountTypeBadge } from '../ui/AccountTypeBadge';
import { AssetClassifierAggregator } from '../../services/AssetClassifierAggregator';
import { extractBaseCoin } from '../../utils/unifiers';
import { formatIsoDateTime, formatDateTime } from '../../utils/formatters';
import { Pagination } from '../ui/Pagination';
import { usePagination } from '../../hooks/usePagination';
import { useTranslation } from 'react-i18next';
import { useFeeUsdTotals, FeeCurrencyBucket } from '../../hooks/useFeeUsdTotals';
import { MissingRatesNotice } from '../transactions/MissingRatesNotice';
import { HistoryLimitWarning } from '../ui/HistoryLimitWarning';
import { DEFAULT_TIME_PERIOD_MS } from '../../utils/dateTimeHelper';

export function TradeHistory() {
  const { t } = useTranslation();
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
    historyStatus: 'All',
    dateField: 'execution'
  });

  const { fetchOrders, orders, loading, isSyncing, error } = useOrderReports(filters);
  const historyCacheInterval = useSettingsStore(state => state.historyCacheInterval);
  const formatCurrency = useFormatCurrency();
  const keys = useApiKeysStore(state => state.keys);

  const [exportMenuOpen, setExportMenuOpen] = useState(false);

  // Initial Fetch
  useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);

  // Silent polling
  useEffect(() => {
    const interval = setInterval(() => {
      fetchOrders(true);
    }, historyCacheInterval * 60 * 1000);
    return () => clearInterval(interval);
  }, [historyCacheInterval, fetchOrders]);

  const useMockData = useSettingsStore(state => state.useMockData);

  // Filter to trades only (orders that have some filled quantity, representing trades)
  const trades = useMemo(() => {
    return orders.filter(o => o.filledQty > 0);
  }, [orders]);

  const { page: currentPage, setPage: setCurrentPage, paginated: paginatedTrades, totalItems: tradesTotal } = usePagination(
    trades, 50, [filters]
  );

  // Stats
  const stats = useMemo(() => {
    let buyCount = 0;
    let sellCount = 0;
    let totalTradedVolume = 0;
    let inverseFeesUsd = 0;
    const feeBuckets = new Map<string, FeeCurrencyBucket>();

    trades.forEach(t => {
      if (t.side === 'buy') buyCount++;
      else if (t.side === 'sell') sellCount++;

      const p = t.avgPrice > 0 ? t.avgPrice : t.price || 0;
      const isInverse = t.category === 'INVERSE';

      const qtyIsCoin = isInverse && detectQtyIsCoin({ exchange: t.exchange, qty: t.qty, price: p, value: t.value });

      let valUsd = 0;
      if (t.exchange === 'bybit') {
        if (isInverse) {
          // Bybit inverse: t.value (cumExecValue) is in COIN. Multiply by avg price to get USD value
          valUsd = t.value && t.value > 0 && p > 0 ? Number(new Big(t.value).times(p)) : t.filledQty;
        } else {
          // Bybit linear: t.value is already in USD
          valUsd = t.value && t.value > 0 ? t.value : (p > 0 ? Number(new Big(t.filledQty).times(p)) : 0);
        }
      } else if (t.exchange === 'bitget') {
        if (isInverse) {
          const rawQuoteVol = t.raw?.quoteVolume ? parseFloat(t.raw.quoteVolume) : 0;
          valUsd = rawQuoteVol > 0 ? rawQuoteVol : (t.value && t.value > 0 && t.value !== t.filledQty * p ? t.value : t.filledQty);
        } else {
          valUsd = t.value && t.value > 0 ? t.value : (p > 0 ? Number(new Big(t.filledQty).times(p)) : 0);
        }
      } else if (t.value && t.value > 0) {
        // Prefer exact value if available, except for bitget where it might be inaccurate for partial fills
        valUsd = t.filledQty > 0 && t.filledQty !== t.qty ? (p > 0 ? Number(new Big(t.filledQty).times(p)) : 0) : t.value;
      } else if (isInverse && !qtyIsCoin) {
        valUsd = t.filledQty;
      } else {
        valUsd = p > 0 ? Number(new Big(t.filledQty).times(p)) : 0;
      }
      totalTradedVolume += valUsd;

      if (t.fees) {
        if (isInverse) {
          inverseFeesUsd += Math.abs(t.fees) * p;
        } else {
          // Keep fees in the currency the exchange charged; converting them here
          // as if they were dollars is what made the total wrong.
          const currency = t.feeCurrency || 'USDT';
          const bucket = feeBuckets.get(currency) ?? { currency, amount: 0, venues: [] };
          bucket.amount += Math.abs(t.fees);
          if (!bucket.venues.includes(t.exchange)) bucket.venues.push(t.exchange);
          feeBuckets.set(currency, bucket);
        }
      }
    });

    return {
      buyCount,
      sellCount,
      totalTradedVolume,
      inverseFeesUsd,
      feeBuckets: Array.from(feeBuckets.values())
    };
  }, [trades]);

  const { totalFeesUsd, missingCurrencies: missingFeeCurrencies } = useFeeUsdTotals(stats.feeBuckets, stats.inverseFeesUsd);

  const SIDE_DONUT = [
    { name: t('orders.buy', 'Buy'), value: stats.buyCount, color: 'var(--success)' },
    { name: t('orders.sell', 'Sell'), value: stats.sellCount, color: 'var(--danger)' }
  ];

  const handleExport = (formatType: 'csv' | 'excel' | 'pdf') => {
    setExportMenuOpen(false);

    const headers = [
      t('trade.exportConfig.market', 'Market'),
      t('trade.exportConfig.exchange', 'Exchange'),
      t('trade.exportConfig.instrument', 'Instrument'),
      t('trade.exportConfig.orderType', 'Order Type'),
      t('trade.exportConfig.direction', 'Direction'),
      t('trade.exportConfig.filledValue', 'Filled Value'),
      t('trade.exportConfig.filledPrice', 'Filled Price'),
      t('trade.exportConfig.filledQty', 'Filled Qty'),
      t('trade.exportConfig.filledType', 'Filled Type'),
      t('trade.exportConfig.tradingFees', 'Trading Fees'),
      t('trade.exportConfig.transactionTime', 'Transaction Time'),
      t('trade.exportConfig.orderId', 'Order ID')
    ];

    const rows = trades.map(trade => {
      const isBuy = trade.side === 'buy';
      const isInverse = trade.category === 'INVERSE';
      const symbolSuffix = extractBaseCoin(trade.exchange, trade.symbol);

      // Instrument mapping
      let instrumentLabel = t('trade.exportConfig.linearPerpetuals', 'Linear Perpetuals');
      if (trade.category === 'INVERSE') instrumentLabel = t('trade.exportConfig.inversePerpetuals', 'Inverse Perpetuals');
      else if (trade.category === 'SPOT') instrumentLabel = t('trade.exportConfig.spot', 'Spot');
      else if (trade.category === 'FUTURES') instrumentLabel = t('trade.exportConfig.futures', 'Futures');
      else if (trade.category === 'OPTION') instrumentLabel = t('trade.exportConfig.option', 'Option');

      // Direction
      let direction = isBuy ? t('trade.exportConfig.buy', 'Buy') : t('trade.exportConfig.sell', 'Sell');
      if (trade.category !== 'SPOT') {
        if (isBuy) {
          direction = trade.positionSide === 'short' ? t('trade.exportConfig.closeShort', 'Close Short') : t('trade.exportConfig.openLong', 'Open Long');
        } else {
          direction = trade.positionSide === 'long' ? t('trade.exportConfig.closeLong', 'Close Long') : t('trade.exportConfig.openShort', 'Open Short');
        }
      }

      // Filled Price
      const filledPrice = trade.avgPrice > 0 ? trade.avgPrice : trade.price || 0;

      // Filled Value and Qty calculations
      let filledValueStr = '';
      let filledQtyStr = '';

      const qtyIsCoin = isInverse && detectQtyIsCoin({ exchange: trade.exchange, qty: trade.qty, price: filledPrice, value: trade.value });

      let actualFilledCoinSize = 0;
      let filledValUsd = 0;

      if (trade.exchange === 'bybit') {
        if (isInverse) {
          filledValUsd = trade.value && trade.value > 0 && filledPrice > 0 ? trade.value * filledPrice : trade.filledQty;
          actualFilledCoinSize = trade.value && trade.value > 0 ? trade.value : (filledPrice > 0 ? trade.filledQty / filledPrice : 0);
        } else {
          filledValUsd = trade.value && trade.value > 0 ? trade.value : (filledPrice > 0 ? trade.filledQty * filledPrice : 0);
          actualFilledCoinSize = trade.filledQty;
        }
      } else if (trade.exchange === 'bitget') {
        if (isInverse) {
          const rawQuoteVol = trade.raw?.quoteVolume ? parseFloat(trade.raw.quoteVolume) : 0;
          filledValUsd = rawQuoteVol > 0 ? rawQuoteVol : (trade.value && trade.value > 0 && trade.value !== trade.filledQty * filledPrice ? trade.value : trade.filledQty);
          actualFilledCoinSize = filledPrice > 0 ? filledValUsd / filledPrice : 0;
        } else {
          filledValUsd = trade.value && trade.value > 0 ? trade.value : (filledPrice > 0 ? trade.filledQty * filledPrice : 0);
          actualFilledCoinSize = trade.filledQty;
        }
      } else if (isInverse && !qtyIsCoin) {
        filledValUsd = trade.filledQty;
        actualFilledCoinSize = filledPrice > 0 ? trade.filledQty / filledPrice : 0;
      } else {
        filledValUsd = trade.filledQty > 0 ? (trade.filledQty * filledPrice) : 0;
        actualFilledCoinSize = trade.filledQty;
      }

      filledQtyStr = `${actualFilledCoinSize.toFixed(8)} ${symbolSuffix}`;
      filledValueStr = `${filledValUsd.toFixed(2)} USD`;

      // Fees
      const feeCurrency = trade.feeCurrency || (isInverse ? symbolSuffix : 'USDT');
      const feeStr = trade.fees
        ? `${Math.abs(trade.fees).toFixed(isInverse ? 8 : 6)} ${feeCurrency}`
        : '0.00';

      const timeStr = formatIsoDateTime(trade.updatedTime || trade.createdTime);

      return [
        trade.symbol,
        trade.exchange.toUpperCase(),
        instrumentLabel,
        trade.type,
        direction,
        filledValueStr,
        filledPrice,
        filledQtyStr,
        t('transactions.badges.TRADE', 'Trade'),
        feeStr,
        timeStr,
        trade.exchangeOrderId || trade.id
      ];
    });

    const config: ExportConfig = {
      title: t('trade.exportConfig.title', 'Trade History Report'),
      filename: `Trade_History_${Date.now()}`,
      headers,
      rows
    };

    if (formatType === 'csv') exportToCSV(config);
    if (formatType === 'excel') exportToExcel(config);
    if (formatType === 'pdf') exportToPDF(config);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 py-2">
        <div className="space-y-1">
          <h2 className="text-xl font-bold tracking-tight flex items-center gap-2 text-fg">
            <ArrowLeftRight className="w-5 h-5 text-accent" />
            {t('trade.title', 'Trade History')}
          </h2>
          <StatusAndSyncBadge isSyncing={isSyncing} syncMessage={isSyncing ? t('trade.syncing', 'Syncing trade history...') : null} syncError={error} />
        </div>
        <div className="relative">
          <button
            onClick={() => setExportMenuOpen(!exportMenuOpen)}
            className="px-3 py-2 bg-elevated border border-line text-fg flex items-center gap-2 rounded-lg hover:bg-line/50 transition-colors text-sm focus:outline-none"
          >
            <Download className="w-4 h-4" />
            <span className="hidden sm:inline">{t('trade.export', 'Export')}</span> <ChevronDown className="w-3 h-3" />
          </button>
          {exportMenuOpen && (
            <div className="absolute top-11 right-0 w-32 bg-elevated border border-line rounded-lg shadow-xl z-50 overflow-hidden text-sm text-fg">
              <button onClick={() => handleExport('csv')} className="w-full text-left px-4 py-2 hover:bg-line/50 transition-colors">{t('trade.exportCsv', 'Export CSV')}</button>
              <button onClick={() => handleExport('excel')} className="w-full text-left px-4 py-2 hover:bg-line/50 transition-colors">{t('trade.exportExcel', 'Export Excel')}</button>
              <button onClick={() => handleExport('pdf')} className="w-full text-left px-4 py-2 hover:bg-line/50 transition-colors">{t('trade.exportPdf', 'Export PDF')}</button>
            </div>
          )}
        </div>
      </div>

      <div className="px-0">
        <OrderFiltersUI filters={filters} setFilters={setFilters} showPeriod={true} />
      </div>

      <HistoryLimitWarning
        period={filters.timePeriod}
        customStartDate={filters.customStartDate}
        customEndDate={filters.customEndDate}
        exchangeFilter={filters.exchange}
      />

      {trades.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-2">
          {/* Total Trades Stats */}
          <div className="bg-elevated rounded-lg p-4 border border-line flex items-center justify-between">
            <div className="flex flex-col">
              <span className="text-[13px] text-fg-muted uppercase tracking-wider">{t('trade.totalTrades', 'Total Trades')}</span>
              <span className="text-2xl font-medium text-fg mt-1">{trades.length}</span>
              <span className="text-xs text-fg-muted mt-1 font-mono">
                {stats.buyCount} {t('orders.buy', 'Buy')} | {stats.sellCount} {t('orders.sell', 'Sell')}
              </span>
            </div>
            <div className="w-20 h-20">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Tooltip
                    contentStyle={{ backgroundColor: 'var(--elevated)', border: '1px solid var(--line-strong)', borderRadius: '8px', fontSize: '11px', color: 'var(--fg)' }}
                    itemStyle={{ color: 'var(--fg)' }}
                  />
                  <Pie data={SIDE_DONUT} cx="50%" cy="50%" innerRadius="60%" outerRadius="100%" dataKey="value" stroke="none">
                    {SIDE_DONUT.map((entry, index) => <Cell key={`side-${index}`} fill={entry.color} />)}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Trade Volume */}
          <div className="bg-elevated rounded-lg p-4 border border-line flex flex-col justify-center">
            <AppTooltip description={t('trade.tradedVolumeTooltip', { currency: fiatCurrency })}>
              <span className="text-[13px] text-fg-muted uppercase tracking-wider w-max cursor-help border-b border-dashed border-fg-muted/50">{t('trade.tradedVolume', 'Traded Volume')}</span>
            </AppTooltip>
            <span className="text-2xl font-medium text-success mt-1">
              {formatCurrency(stats.totalTradedVolume, 'usd')}
            </span>
            <span className="text-xs text-fg-muted mt-1">{t('trade.totalTradedAcross', 'Total traded across active accounts')}</span>
          </div>

          {/* Est. Trading Fees */}
          <div className="bg-elevated rounded-lg p-4 border border-line flex flex-col justify-center">
            <AppTooltip description={t('trade.estTradingFeesTooltip', { currency: fiatCurrency })}>
              <span className="text-[13px] text-fg-muted uppercase tracking-wider w-max cursor-help border-b border-dashed border-fg-muted/50">{t('trade.estTradingFees', 'Est. Trading Fees')}</span>
            </AppTooltip>
            <span className="text-2xl font-medium text-danger mt-1">
              {totalFeesUsd > 0 ? '-' + formatCurrency(totalFeesUsd, 'usd') : formatCurrency(0, 'usd')}
            </span>
            <span className="text-xs text-fg-muted mt-1">
              {t('trade.paidFeesConverted', { currency: fiatCurrency })}
              {stats.totalTradedVolume > 0 && ` (${((totalFeesUsd / stats.totalTradedVolume) * 100).toFixed(3)}% ${t('trade.ofVolume', 'of volume')})`}
            </span>
          </div>
        </div>
      )}

      {missingFeeCurrencies.length > 0 && (
        <MissingRatesNotice currencies={missingFeeCurrencies} className="mb-2" />
      )}

      {error && (
        <div className="p-4 bg-danger/10 border border-danger/30 text-danger rounded text-sm">
          {error}
        </div>
      )}

      {loading && trades.length === 0 ? (
        <div className="flex justify-center items-center p-12">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-accent"></div>
        </div>
      ) : trades.length === 0 ? (
        <div className="flex flex-col items-center justify-center p-12 bg-surface border border-line rounded-xl">
          <p className="text-fg-muted">{t('trade.noTrades', 'No trades found for selected filters in this period.')}</p>
        </div>
      ) : (
        <div className="flex flex-col gap-3 pb-4">
          {/* Top Pagination if trades.length > 5 */}
          {tradesTotal > 5 && (
            <div className="mb-2">
              <Pagination
                id="trades-pagination-top"
                currentPage={currentPage}
                totalItems={tradesTotal}
                itemsPerPage={50}
                onPageChange={setCurrentPage}
                refreshKey={`${filters.exchange}-${filters.instrument}-${filters.type}-${filters.side}-${filters.status}-${filters.timePeriod}-${filters.customStartDate || ''}-${filters.customEndDate || ''}-${filters.accountId}-${filters.historyStatus}`}
                refreshLabel={t('common.pagination.updating', 'Updating')}
                refreshDataReady={!loading}
              />
            </div>
          )}

          {paginatedTrades.map(trade => {
            const isBuy = trade.side === 'buy';
            const isInverse = trade.category === 'INVERSE';
            const symbolSuffix = extractBaseCoin(trade.exchange, trade.symbol);
            const globalCategory = AssetClassifierAggregator.getGlobalCategorySync(trade.symbol);

            const connectionLabel = keys.find(k => k.id === trade.connectionId)?.label || trade.connectionId;

            // Instrument mapping
            let instrumentLabel = 'Linear';
            if (trade.category === 'INVERSE') instrumentLabel = 'Inverse';
            else if (trade.category === 'SPOT') instrumentLabel = 'Spot';
            else if (trade.category === 'FUTURES') instrumentLabel = 'Futures';
            else if (trade.category === 'OPTION') instrumentLabel = 'Option';

            // Direction Label and style
            let directionLabel = isBuy ? t('orders.buy', 'Buy') : t('orders.sell', 'Sell');
            let directionColorClass = isBuy ? 'text-success bg-success/10 border-success/20' : 'text-danger bg-danger/10 border-danger/20';

            if (trade.category !== 'SPOT') {
              if (isBuy) {
                const isClose = trade.positionSide === 'short';
                directionLabel = isClose ? t('orders.closeShort', 'Close Short') : t('orders.openLong', 'Open Long');
                directionColorClass = isClose ? 'text-tone-cyan bg-cyan-500/10 border-cyan-500/20' : 'text-success bg-success/10 border-success/20';
              } else {
                const isClose = trade.positionSide === 'long';
                directionLabel = isClose ? t('orders.closeLong', 'Close Long') : t('orders.openShort', 'Open Short');
                directionColorClass = isClose ? 'text-tone-orange bg-orange-500/10 border-orange-500/20' : 'text-danger bg-danger/10 border-danger/20';
              }
            }

            // Price calculation
            const filledPrice = trade.avgPrice > 0 ? trade.avgPrice : trade.price || 0;

            // Filled Value and Qty calculations using big.js and formatCurrency
            let filledValueStr = '';
            let filledQtyStr = '';

            const qtyIsCoin = isInverse && detectQtyIsCoin({ exchange: trade.exchange, qty: trade.qty, price: filledPrice, value: trade.value });

            let actualFilledCoinSize = 0;
            let filledValUsd = 0;

            if (trade.exchange === 'bybit') {
              if (isInverse) {
                filledValUsd = trade.value && trade.value > 0 && filledPrice > 0 ? Number(new Big(trade.value).times(filledPrice)) : trade.filledQty;
                actualFilledCoinSize = trade.value && trade.value > 0 ? trade.value : (filledPrice > 0 ? trade.filledQty / filledPrice : 0);
              } else {
                filledValUsd = trade.value && trade.value > 0 ? trade.value : (filledPrice > 0 ? Number(new Big(trade.filledQty).times(filledPrice)) : 0);
                actualFilledCoinSize = trade.filledQty;
              }
            } else if (trade.exchange === 'bitget') {
              if (isInverse) {
                const rawQuoteVol = trade.raw?.quoteVolume ? parseFloat(trade.raw.quoteVolume) : 0;
                filledValUsd = rawQuoteVol > 0 ? rawQuoteVol : (trade.value && trade.value > 0 && trade.value !== trade.filledQty * filledPrice ? trade.value : trade.filledQty);
                actualFilledCoinSize = filledPrice > 0 ? filledValUsd / filledPrice : 0;
              } else {
                filledValUsd = trade.value && trade.value > 0 ? trade.value : (filledPrice > 0 ? Number(new Big(trade.filledQty).times(filledPrice)) : 0);
                actualFilledCoinSize = trade.filledQty;
              }
            } else if (isInverse && !qtyIsCoin) {
              filledValUsd = trade.filledQty;
              actualFilledCoinSize = filledPrice > 0 ? trade.filledQty / filledPrice : 0;
            } else {
              filledValUsd = trade.filledQty > 0 ? (trade.filledQty * filledPrice) : 0;
              actualFilledCoinSize = trade.filledQty;
            }

            filledQtyStr = `${formatCurrency(actualFilledCoinSize, 'crypto')} ${symbolSuffix}`;
            filledValueStr = `${formatCurrency(filledValUsd, 'usd')}`;
            const dtFormatted = formatDateTime(trade.updatedTime || trade.createdTime);
            const timeStr = dtFormatted.timeStr;
            const dateStr = dtFormatted.dateStr;

            return (
              <div
                key={trade.id}
                className="bg-surface border border-line rounded-xl flex flex-col overflow-hidden"
              >
                {/* Compact Row */}
                <div className="p-4 grid grid-cols-2 lg:grid-cols-7 gap-4">
                  {/* Col 1: Asset Info & Badges */}
                  <div className="flex items-center gap-3 w-full border-b border-line lg:border-none pb-3 lg:pb-0 col-span-2 lg:col-span-1">
                    <div className="flex flex-col items-center gap-1.5 shrink-0">
                      <div className="flex items-center relative">
                        <CoinIcon symbol={trade.symbol} size={28} className="w-7 h-7" category={globalCategory} />
                        <div className="bg-surface rounded-full p-0.5 absolute -bottom-1 -right-1">
                          <ExchangeIcon exchange={trade.exchange} className="w-3.5 h-3.5" />
                        </div>
                      </div>
                      <span className="text-[9px] font-bold tracking-wider px-1 py-0.5 rounded bg-line border border-line-strong text-fg-muted uppercase">
                        {instrumentLabel}
                      </span>
                      <span className="text-[9px] font-bold tracking-wider px-1 py-0.5 rounded bg-line border border-line-strong text-fg-muted uppercase">
                        {globalCategory}
                      </span>
                    </div>
                    <div className="flex flex-col">
                      <div className="flex items-center gap-1">
                        <span className="font-bold text-fg text-sm">{trade.symbol}</span>
                      </div>
                      <div className="flex items-center gap-1 mt-2 flex-wrap">
                        <span className="w-max text-[10px] font-semibold text-fg bg-elevated border border-line-strong py-0.5 px-1.5 rounded-[4px] capitalize">
                          {trade.exchange}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 mt-1 flex-wrap">
                        <span className="w-max text-[10px] font-medium text-fg-muted bg-elevated border border-line-strong py-0.5 px-1.5 rounded-[4px] truncate max-w-[130px]" title={connectionLabel}>
                          {connectionLabel}
                        </span>
                        <AccountTypeBadge
                          exchange={trade.exchange}
                          accountType={trade.accountType || keys.find(k => k.id === trade.connectionId)?.accountType}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Col 2: Direction & Type */}
                  <div className="flex flex-col justify-center gap-0.5 lg:border-l border-line lg:pl-4 col-span-1">
                    <AppTooltip description={t('trade.tooltips.directionType')}>
                      <span className="text-[10px] text-fg-muted uppercase w-fit cursor-help border-b border-dashed border-fg-muted/50">{t('trade.direction', 'Direction')} / {t('orders.type', 'Type')}</span>
                    </AppTooltip>
                    <span className={`font-mono text-sm ${isBuy ? 'text-success' : 'text-danger'}`}>
                      {directionLabel}·{trade.positionSide !== 'net' ? `${trade.raw?.leverage || trade.raw?.lever || '1'}x` : '1x'}
                    </span>
                    <span className="text-xs text-fg-muted font-mono mt-0.5">{trade.type}</span>
                  </div>

                  {/* Col 3: Filled Qty / Value */}
                  <div className="flex flex-col justify-center gap-0.5 lg:border-l border-line lg:pl-4 col-span-1">
                    <AppTooltip description={t('trade.tooltips.filledQtyValue', { currency: fiatCurrency })}>
                      <span className="text-[10px] text-fg-muted uppercase w-fit cursor-help border-b border-dashed border-fg-muted/50">{t('trade.filledQty', 'Filled Qty')} / {t('trade.filledValue', 'Value')}</span>
                    </AppTooltip>
                    <span className="font-mono text-fg text-sm">{filledQtyStr}</span>
                    <span className="text-xs text-fg-muted font-mono">≈ {filledValueStr}</span>
                  </div>

                  {/* Col 4: Filled Price */}
                  <div className="flex flex-col justify-center gap-0.5 lg:border-l border-line lg:pl-4 col-span-1">
                    <AppTooltip description={t('trade.tooltips.filledPrice')}>
                      <span className="text-[10px] text-fg-muted uppercase w-fit cursor-help border-b border-dashed border-fg-muted/50">{t('trade.filledPrice', 'Filled Price')}</span>
                    </AppTooltip>
                    <span className="font-mono text-fg text-sm">
                      {filledPrice > 0 ? formatCurrency(filledPrice, 'crypto', 8) : '--'}
                    </span>
                  </div>

                  {/* Col 5: Trading Fees */}
                  <div className="flex flex-col justify-center gap-0.5 lg:border-l border-line lg:pl-4 col-span-1">
                    <AppTooltip description={t('trade.tooltips.fee')}>
                      <span className="text-[10px] text-fg-muted uppercase w-fit cursor-help border-b border-dashed border-fg-muted/50">{t('trade.fee', 'Trading Fees')}</span>
                    </AppTooltip>
                    {(() => {
                      const hasFees = trade.fees !== undefined && trade.fees !== null && trade.fees !== 0;
                      let mainFeeStr = '--';
                      let subFeeStr: string | null = null;
                      let isFeeNegative = false;

                      if (hasFees) {
                        const rawFee = trade.fees!;
                        const isCost = (trade.exchange === 'okx' || trade.exchange === 'bitget') ? rawFee < 0 : rawFee > 0;
                        isFeeNegative = isCost;

                        const absFee = Math.abs(rawFee);
                        const feeCurrency = trade.feeCurrency || (isInverse ? symbolSuffix : 'USDT');

                        if (isInverse) {
                          mainFeeStr = `${isCost ? '-' : ''}${formatCurrency(absFee, 'crypto', 8)} ${feeCurrency}`;
                          const feeUsd = absFee * filledPrice;
                          subFeeStr = `≈ ${isCost ? '-' : ''}${formatCurrency(feeUsd, 'usd')}`;
                        } else {
                          mainFeeStr = `${isCost ? '-' : ''}${formatCurrency(absFee, 'crypto', 6)} ${feeCurrency}`;
                        }
                      }

                      return (
                        <div className="flex flex-col">
                          <span className={`font-mono text-sm ${isFeeNegative ? 'text-danger' : hasFees ? 'text-success' : 'text-fg'}`}>
                            {mainFeeStr}
                          </span>
                          {subFeeStr && (
                            <span className={`font-mono text-xs ${isFeeNegative ? 'text-danger/90' : 'text-success/80'} mt-0.5`}>
                              {subFeeStr}
                            </span>
                          )}
                        </div>
                      );
                    })()}
                  </div>

                  {/* Col 6: Transaction Time & ID */}
                  <div className="flex flex-col justify-center gap-0.5 lg:border-l border-line lg:pl-4 col-span-2">
                    <AppTooltip description={t('trade.tooltips.timeAndOrderId')}>
                      <span className="text-[10px] text-fg-muted uppercase w-fit cursor-help border-b border-dashed border-fg-muted/50">{t('trade.time', 'Transaction Time')} & {t('transactions.details.orderId', 'Order ID')}</span>
                    </AppTooltip>
                    <div className="flex items-baseline gap-1.5 mt-0.5">
                      <span className="text-fg text-sm font-sans">{dateStr}</span>
                      <span className="text-xs text-fg-muted font-mono">{timeStr}</span>
                    </div>
                    <span className="text-[10px] text-fg-muted font-mono select-all mt-1 truncate max-w-xs" title={trade.exchangeOrderId || trade.id}>
                      {trade.exchangeOrderId || trade.id}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}

          {/* Bottom Pagination */}
          <div className="mt-3">
            <Pagination
              id="trades-pagination-bottom"
              currentPage={currentPage}
              totalItems={tradesTotal}
              itemsPerPage={50}
              onPageChange={setCurrentPage}
              refreshKey={`${filters.exchange}-${filters.instrument}-${filters.type}-${filters.side}-${filters.status}-${filters.timePeriod}-${filters.customStartDate || ''}-${filters.customEndDate || ''}-${filters.accountId}-${filters.historyStatus}`}
              refreshLabel={t('common.pagination.updating', 'Updating')}
            />
          </div>
        </div>
      )}
    </div>
  );
}
