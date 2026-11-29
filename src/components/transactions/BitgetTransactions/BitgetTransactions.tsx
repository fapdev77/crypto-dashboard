import React, { useState, useMemo } from 'react';
import Big from 'big.js';
import { FileText, Download, ChevronDown, Activity, TrendingUp, CreditCard, Wallet, Loader2 } from 'lucide-react';
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip } from 'recharts';
import { useBitgetTransactions, BitgetTxFilters } from '../../../hooks/useBitgetTransactions';
import { useFormatCurrency } from '../../../hooks/useFormatCurrency';
import { usePrivacy } from '../../../context/PrivacyContext';
import { usePagination } from '../../../hooks/usePagination';
import { Pagination } from '../../ui/Pagination';
import { StatusAndSyncBadge } from '../../ui/StatusAndSyncBadge';
import { AppTooltip } from '../../ui/Tooltip';
import { BitgetTransactionRow } from './BitgetTransactionRow';
import { BitgetTransactionFilters } from './BitgetTransactionFilters';
import { BitgetTransactionProgress } from './BitgetTransactionProgress';
import { BitgetTransactionDetailsModal, BitgetDetailsModalType } from './BitgetTransactionDetailsModal';
import { exportToCSV, exportToExcel, exportToPDF, ExportConfig } from '../../../utils/exportUtils';
import { LogManager } from '../../../services/LogManager';
import { CoinIcon } from '../../ui/CoinIcon';
import { UNIVERSAL_BADGE_STYLE, UNIVERSAL_HEX_COLOR_MAP, UniversalTxType } from '../../../utils/transactionTypeMapper';
import { useTranslation } from 'react-i18next';
import { MissingRatesNotice, missingRatesNote } from '../MissingRatesNotice';
import { DEFAULT_TIME_PERIOD_MS } from '../../../utils/dateTimeHelper';
import { formatValue } from '../../../utils/formatters';

export function BitgetTransactions() {
  const { t } = useTranslation();
  const [filters, setFilters] = useState<BitgetTxFilters>({
    search: '',
    category: 'All',
    type: 'All',
    currency: 'All',
    accountId: 'All',
    timePeriod: DEFAULT_TIME_PERIOD_MS, // Default: 7 Days
  });

  const { entries, filteredEntries, isLoading, isSyncing, isCalculatingUsd, progress, error, stats, tokenRates } = useBitgetTransactions(filters);
  const formatCurrency = useFormatCurrency();
  const { isPrivateMode } = usePrivacy();
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [detailsModalType, setDetailsModalType] = useState<BitgetDetailsModalType>(null);

  const availableCurrencies = useMemo(() => {
    const currencies = new Set<string>();
    entries.forEach(e => {
      if (e.currency) currencies.add(e.currency);
    });
    return Array.from(currencies).sort().map(c => ({ 
      value: c, 
      label: c,
      icon: <CoinIcon symbol={c} size={16} /> 
    }));
  }, [entries]);

  const { page: currentPage, setPage: setCurrentPage, paginated: paginatedEntries, totalItems: entriesTotal } = usePagination(
    filteredEntries, 50, [filters]
  );

  const filterMonitorKey = useMemo(() => JSON.stringify(filters), [filters]);

  const maskVal = (val: string | number) => {
    if (isPrivateMode) return '****';
    return formatCurrency(Number(val), 'usd');
  };

  const handleExport = (format: 'csv' | 'excel' | 'pdf') => {
    setExportMenuOpen(false);
    const headers = [
      t('transactions.exportHeaders.time', 'Time'),
      t('transactions.exportHeaders.currency', 'Currency'),
      t('transactions.exportHeaders.symbol', 'Symbol'),
      t('transactions.exportHeaders.category', 'Category'),
      t('transactions.exportHeaders.type', 'Type'),
      t('transactions.exportHeaders.side', 'Side'),
      t('transactions.exportHeaders.amount', 'Amount'),
      t('transactions.exportHeaders.fee', 'Fee'),
      t('transactions.exportHeaders.cashFlow', 'Cash Flow'),
      t('transactions.exportHeaders.change', 'Change'),
      t('transactions.exportHeaders.balance', 'Balance'),
      t('transactions.exportHeaders.tradeId', 'Trade ID'),
      t('transactions.exportHeaders.orderId', 'Order ID')
    ];
    const rows: (string | number)[][] = filteredEntries.map(e => [
      new Date(e.transactionTime).toISOString(),
      e.currency || '',
      e.symbol || '',
      e.category || '',
      e.type || '',
      e.side || '',
      e.amount || e.change || '0',
      e.fee || '0',
      e.cashFlow || '0',
      e.change || '0',
      e.cashBalance || e.balance || '0',
      e.tradeId || '',
      e.orderId || '',
    ]);

    const note = missingRatesNote(t, stats.missingRates);
    const config: ExportConfig = {
      title: t('transactions.bitget.reportTitle', 'Bitget Transactions Report'),
      filename: `Bitget_Transactions_${Date.now()}`,
      notes: note ? [note] : undefined,
      headers,
      rows,
    };

    if (format === 'csv') exportToCSV(config);
    if (format === 'excel') exportToExcel(config);
    if (format === 'pdf') exportToPDF(config);
    LogManager.info('BitgetTransactions', `Exported ${rows.length} rows as ${format}`);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 py-2">
        <div className="space-y-1">
          <h2 className="text-xl font-bold tracking-tight flex items-center gap-2 text-fg">
            <Activity className="w-5 h-5 text-accent" />
            {t('transactions.bitget.title', 'Bitget Transactions')}
          </h2>
          <div className="flex items-center gap-2 flex-wrap">
            <StatusAndSyncBadge isSyncing={isSyncing} syncMessage={isSyncing ? t('transactions.bitget.syncingMessage', 'Syncing Bitget transactions...') : null} syncError={error} />
            <BitgetTransactionProgress isSyncing={isSyncing} progress={progress} />
          </div>
        </div>
        <div className="relative">
          <button
            onClick={() => setExportMenuOpen(!exportMenuOpen)}
            className="px-3 py-2 bg-elevated border border-line text-fg flex items-center gap-2 rounded-lg hover:bg-line/50 transition-colors text-sm focus:outline-none"
          >
            <Download className="w-4 h-4" />
            <span className="hidden sm:inline">{t('transactions.common.export', 'Export')}</span> <ChevronDown className="w-3 h-3" />
          </button>
          {exportMenuOpen && (
            <div className="absolute top-11 right-0 w-32 bg-elevated border border-line rounded-lg shadow-xl z-50 overflow-hidden text-sm text-fg">
              <button onClick={() => handleExport('csv')} className="w-full text-left px-4 py-2 hover:bg-line/50 transition-colors">{t('transactions.common.exportCsv', 'Export CSV')}</button>
              <button onClick={() => handleExport('excel')} className="w-full text-left px-4 py-2 hover:bg-line/50 transition-colors">{t('transactions.common.exportExcel', 'Export Excel')}</button>
              <button onClick={() => handleExport('pdf')} className="w-full text-left px-4 py-2 hover:bg-line/50 transition-colors">{t('transactions.common.exportPdf', 'Export PDF')}</button>
            </div>
          )}
        </div>
      </div>

      {/* Filters */}
      <BitgetTransactionFilters filters={filters} setFilters={setFilters} availableCurrencies={availableCurrencies} />

      {/* Stats Cards */}
      {filteredEntries.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Card 1: Total Transactions + PieChart by Type */}
          <div className="bg-elevated rounded-lg p-4 border border-line flex items-center justify-between">
            <div className="flex flex-col">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-accent shrink-0" />
                <AppTooltip description={t('transactions.common.totalTransactionsTooltip', 'Total number of transactions matching the current filters. Click here for details.')}>
                  <span onClick={() => setDetailsModalType('tx')} className="text-[11px] text-fg-muted uppercase tracking-wider w-max cursor-pointer border-b border-dashed border-fg-muted/50 hover:text-fg transition-colors">
                    {t('transactions.common.totalTransactions', 'Total Transactions')}
                  </span>
                </AppTooltip>
              </div>
              <span className="text-2xl font-bold text-fg mt-1 font-mono tabular-nums">{formatValue(stats.totalCount, 0)}</span>
              <div className="flex flex-wrap gap-1 mt-2">
                {Object.entries(stats.typeBreakdown)
                  .sort((a, b) => b[1] - a[1])
                  .slice(0, 4)
                  .map(([type, count]) => {
                    const badge = UNIVERSAL_BADGE_STYLE[type as UniversalTxType] || UNIVERSAL_BADGE_STYLE.OTHERS;
                    return (
                      <span key={type} className={`text-[9px] px-1.5 py-0.5 rounded font-semibold border ${badge.textColor} ${badge.bgColor} ${badge.borderColor}`}>
                        {t(`transactions.badges.${type}`, badge.label)}: {formatValue(count, 0)}
                      </span>
                    );
                  })}
              </div>
            </div>
            <div className="w-20 h-20 shrink-0">
              {Object.keys(stats.typeBreakdown).length > 0 && (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Tooltip
                      contentStyle={{ backgroundColor: 'var(--elevated)', border: '1px solid var(--line-strong)', borderRadius: '8px', fontSize: '11px', color: 'var(--fg)' }}
                      itemStyle={{ color: 'var(--fg)' }}
                      formatter={(value, name) => {
                        const badge = UNIVERSAL_BADGE_STYLE[name as UniversalTxType] || UNIVERSAL_BADGE_STYLE.OTHERS;
                        return [typeof value === 'number' ? formatValue(value, 0) : value, t(`transactions.badges.${name}`, badge.label)];
                      }}
                    />
                    <Pie
                      data={Object.entries(stats.typeBreakdown).map(([type, count]) => ({
                        name: type,
                        value: count,
                        color: UNIVERSAL_HEX_COLOR_MAP[type as UniversalTxType] || 'var(--fg-muted)'
                      }))}
                      cx="50%" cy="50%" innerRadius="55%" outerRadius="100%"
                      dataKey="value" stroke="none"
                    >
                      {Object.entries(stats.typeBreakdown).map(([type, _], i) => (
                        <Cell key={i} fill={UNIVERSAL_HEX_COLOR_MAP[type as UniversalTxType] || 'var(--fg-muted)'} />
                      ))}
                    </Pie>
                  </PieChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          {/* Card 2: Total Funding (aggregated USD) */}
          <div className="bg-elevated rounded-lg p-4 border border-line flex flex-col justify-center">
            <div className="flex items-center gap-2 mb-2">
              <TrendingUp className="w-4 h-4 text-success shrink-0" />
              <AppTooltip description={t('transactions.common.totalFundingTooltip', 'Sum of funding fees in USD. Click here for details.')}>
                <span onClick={() => setDetailsModalType('funding')} className="text-[11px] text-fg-muted uppercase tracking-wider w-max cursor-pointer border-b border-dashed border-fg-muted/50 hover:text-fg transition-colors">
                  {t('transactions.common.totalFunding', 'Total Funding (USD)')}
                </span>
              </AppTooltip>
            </div>
            <span className={`text-xl font-bold font-mono tabular-nums ${new Big(stats.aggregatedUsd.totalFunding).gte(0) ? 'text-success' : 'text-danger'}`}>
              {maskVal(stats.aggregatedUsd.totalFunding)} USD
            </span>
            
            <div className="flex items-center gap-2 mt-1">
              <span className="text-[10px] text-fg-muted">
                {t('transactions.common.fundingLabel', 'Funding')} {new Big(stats.aggregatedUsd.totalFunding).gte(0) ? t('transactions.common.fundingReceived', 'received') : t('transactions.common.fundingPaid', 'paid')}
              </span>
              {isCalculatingUsd && (
                <AppTooltip description={t('transactions.common.calculatingUsdTooltip', 'Fetching real-time USD prices for non-stable assets...')}>
                  <span className="flex items-center gap-1 text-[10px] text-tone-amber ml-auto">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    {t('transactions.common.calculatingUsd', 'Calculating USD...')}
                  </span>
                </AppTooltip>
              )}
            </div>
          </div>

          {/* Card 3: Total Fees (aggregated USD) */}
          <div className="bg-elevated rounded-lg p-4 border border-line flex flex-col justify-center">
            <div className="flex items-center gap-2 mb-2">
              <CreditCard className="w-4 h-4 text-danger shrink-0" />
              <AppTooltip description={t('transactions.common.totalFeesTooltip', 'Sum of trading fees in USD. Click here for details.')}>
                <span onClick={() => setDetailsModalType('fees')} className="text-[11px] text-fg-muted uppercase tracking-wider w-max cursor-pointer border-b border-dashed border-fg-muted/50 hover:text-fg transition-colors">
                  {t('transactions.common.totalFees', 'Total Fees (USD)')}
                </span>
              </AppTooltip>
            </div>
            <span className={`text-xl font-bold font-mono tabular-nums ${
              new Big(stats.aggregatedUsd.totalFees).gt(0)
                ? 'text-danger'
                : new Big(stats.aggregatedUsd.totalFees).lt(0)
                ? 'text-success'
                : 'text-fg'
            }`}>
              {(() => {
                const feeBig = new Big(stats.aggregatedUsd.totalFees);
                if (feeBig.eq(0)) return `${maskVal(0)} USD`;
                // Canonical convention: positive = fee paid, negative = rebate received
                return `${feeBig.gt(0) ? '-' : '+'}${maskVal(feeBig.abs().toString())} USD`;
              })()}
            </span>
            
            <div className="flex items-center gap-2 mt-1">
              <span className="text-[10px] text-fg-muted">
                {new Big(stats.aggregatedUsd.totalFees).lt(0) ? t('transactions.common.feeRebates', 'Trading fee rebates') : t('transactions.common.feesPaid', 'Trading fees paid')}
              </span>
              {isCalculatingUsd && (
                <AppTooltip description={t('transactions.common.calculatingUsdTooltip', 'Fetching real-time USD prices for non-stable assets...')}>
                  <span className="flex items-center gap-1 text-[10px] text-tone-amber ml-auto">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    {t('transactions.common.calculatingUsd', 'Calculating USD...')}
                  </span>
                </AppTooltip>
              )}
            </div>
          </div>

          {/* Card 4: Net Change + Wallet Balance */}
          <div className="bg-elevated rounded-lg p-4 border border-line flex flex-col justify-center gap-2">
            <div className="flex items-center gap-2">
              <Wallet className="w-4 h-4 text-fg-muted shrink-0" />
              <AppTooltip description={t('transactions.common.netChangeTooltip', 'Net change in USD (stablecoins + non-stables value). Click here for details.')}>
                <span onClick={() => setDetailsModalType('netchange')} className="text-[11px] text-fg-muted uppercase tracking-wider w-max cursor-pointer border-b border-dashed border-fg-muted/50 hover:text-fg transition-colors">
                  {t('transactions.common.netChange', 'Net Change (USD)')}
                </span>
              </AppTooltip>
            </div>
            <span className={`text-lg font-bold font-mono tabular-nums ${new Big(stats.aggregatedUsd.totalChange).gte(0) ? 'text-success' : 'text-danger'}`}>
              {maskVal(stats.aggregatedUsd.totalChange)} USD
            </span>
            <div className="border-t border-line pt-2 flex flex-col">
              <div className="flex items-center gap-2">
                <AppTooltip description={t('transactions.common.walletBalanceTooltip', 'Aggregated final wallet balance across currencies. Click here for details.')}>
                  <span onClick={() => setDetailsModalType('balance')} className="text-[9px] text-fg-muted uppercase tracking-wider w-max cursor-pointer border-b border-dashed border-fg-muted/50 hover:text-fg transition-colors">
                    {t('transactions.common.walletBalance', 'Wallet Balance (USD)')}
                  </span>
                </AppTooltip>
              </div>
              <span className="text-[13px] font-bold font-mono tabular-nums text-fg mt-0.5">{maskVal(stats.aggregatedUsd.finalBalance)} USD</span>
            </div>
          </div>
        </div>
      )}

      {/* Currencies without a USD price are excluded from the totals above */}
      {stats.missingRates.length > 0 && (
        <MissingRatesNotice currencies={stats.missingRates} />
      )}

      {/* Error */}
      {error && (
        <div className="p-4 bg-danger/10 border border-danger/30 text-danger rounded text-sm">
          {error}
        </div>
      )}

      {/* Loading */}
      {isLoading && filteredEntries.length === 0 && (
        <div className="flex justify-center items-center p-12">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-accent"></div>
        </div>
      )}

      {/* Empty */}
      {!isLoading && filteredEntries.length === 0 && (
        <div className="flex flex-col items-center justify-center p-12 bg-surface border border-line rounded-xl">
          <FileText className="w-12 h-12 text-fg-muted mb-3" />
          <p className="text-fg-muted text-center">
            {entriesTotal > 0 ? t('transactions.common.noMatchingFilter', 'No transactions match the current filters.') : t('transactions.bitget.noData', 'No Bitget transactions found. Add Bitget API keys to start syncing.')}
          </p>
        </div>
      )}

      {/* Table */}
      {filteredEntries.length > 0 && (
        <div className="flex-1 overflow-auto hide-scrollbar">
          {entriesTotal > 5 && (
            <div className="mb-4">
              <Pagination
                id="bitget-tx-pagination-top"
                currentPage={currentPage}
                totalItems={entriesTotal}
                itemsPerPage={50}
                onPageChange={setCurrentPage}
                refreshKey={filterMonitorKey}
                refreshLabel={t('transactions.common.filtering', 'Filtering')}
                refreshDataReady={!isLoading}
              />
            </div>
          )}

          <div className="flex flex-col gap-3 flex-1 pb-4">
            {paginatedEntries.map(entry => (
              <BitgetTransactionRow
                key={entry.id}
                entry={entry}
                isExpanded={expandedId === entry.id}
                onToggle={() => setExpandedId(expandedId === entry.id ? null : entry.id)}
              />
            ))}
          </div>

          {entriesTotal > 0 && (
            <div className="mt-4">
              <Pagination
                id="bitget-tx-pagination-bottom"
                currentPage={currentPage}
                totalItems={entriesTotal}
                itemsPerPage={50}
                onPageChange={setCurrentPage}
                refreshKey={filterMonitorKey}
                refreshLabel={t('transactions.common.filtering', 'Filtering')}
              />
            </div>
          )}
        </div>
      )}

      {/* Details Modal */}
      <BitgetTransactionDetailsModal
        detailsModalType={detailsModalType}
        setDetailsModalType={setDetailsModalType}
        stats={stats}
        filteredEntries={filteredEntries}
        tokenRates={tokenRates}
        maskVal={maskVal}
        isPrivateMode={isPrivateMode}
      />
    </div>
  );
}
