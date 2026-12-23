import React, { useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ShieldCheck,
  Download,
  ChevronDown,
  Loader2,
  AlertCircle,
  AlertTriangle,
  RotateCcw,
} from 'lucide-react';
import {
  useHedgePerformance,
  defaultHedgePerformanceFilters,
  type HedgePerformanceFilters as FilterType,
} from '../../../hooks/useHedgePerformance';
import { usePrivacy } from '../../../context/PrivacyContext';
import { StatusAndSyncBadge } from '../../ui/StatusAndSyncBadge';
import { TabLoadingSkeleton } from '../../ui/TabLoadingSkeleton';
import { HedgePerformanceFilters } from './HedgePerformanceFilters';
import { HedgePerformanceSummaryCards } from './HedgePerformanceSummaryCards';
import { HedgePerformanceExecutiveCard } from './HedgePerformanceExecutiveCard';
import { formatCoinAmount, formatUsdAmount } from './hedgePerformanceFormatters';
import { HedgePerformanceCharts } from './HedgePerformanceCharts';
import { HedgePerformanceDailyTable } from './HedgePerformanceDailyTable';
import { exportToCSV, exportToExcel, exportToPDF, type ExportConfig } from '../../../utils/exportUtils';
import { LogManager } from '../../../services/LogManager';

export function HedgePerformance() {
  const { t } = useTranslation();
  const [filters, setFilters] = useState<FilterType>(defaultHedgePerformanceFilters);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const hasUserSelectedCoinRef = useRef(false);
  const exportMenuRef = useRef<HTMLDivElement>(null);
  const { isPrivateMode } = usePrivacy();

  const {
    performanceResult,
    availableCoins,
    priceSourceUsed,
    refreshCurrentPrice,
    isLoading,
    isLoadingPrices,
    isLoadingPriceSkeleton,
    isSyncing,
    error,
  } = useHedgePerformance(filters);

  // Auto-select BTC if available, else the first available Coin-M asset
  useEffect(() => {
    if (availableCoins.length === 0) return;

    setFilters((prev) => {
      const hasBtc = availableCoins.includes('BTC');
      if (!hasUserSelectedCoinRef.current) {
        const target = hasBtc ? 'BTC' : availableCoins[0];
        if (prev.coin !== target) {
          return { ...prev, coin: target };
        }
        return prev;
      }

      if (!availableCoins.includes(prev.coin)) {
        const fallback = hasBtc ? 'BTC' : availableCoins[0];
        return { ...prev, coin: fallback };
      }
      return prev;
    });
  }, [availableCoins]);

  // Close export dropdown on outside click or Escape
  useEffect(() => {
    if (!exportMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExportMenuOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [exportMenuOpen]);

  const { summary, dailyRows, openPositionsNotice, hasAnyActivity } = performanceResult;
  const isHourly = summary.granularity === 'hourly';

  const handleExport = (format: 'csv' | 'excel' | 'pdf') => {
    setExportMenuOpen(false);
    if (dailyRows.length === 0) return;

    const coin = summary.coin;
    const scopeLabel =
      summary.balanceScope === 'coin-m'
        ? t('hedgePro.hedgePerformance.filters.scopeCoinM', 'Coin-M Wallet')
        : t('hedgePro.hedgePerformance.filters.scopeTotal', 'Total Account');
    const periodSummaryText = isHourly
      ? `${dailyRows[0]?.dateKey ?? summary.startDateKey} -> ${dailyRows[dailyRows.length - 1]?.dateKey ?? summary.endDateKey}`
      : `${summary.startDateKey} -> ${summary.endDateKey}`;

    const notes: string[] = [
      `${t('hedgePro.hedgePerformance.export.scopeNote', 'Scope')}: ${scopeLabel} | ${t('hedgePro.hedgePerformance.export.periodNote', 'Period (UTC)')}: ${periodSummaryText}`,
      `${t('hedgePro.hedgePerformance.kpi.initialCapital', 'Initial Capital')}: ${formatCoinAmount(summary.initialCoin, 8)} ${coin} (${formatUsdAmount(summary.initialUsd)}) | ${t('hedgePro.hedgePerformance.kpi.hedgeAlphaTitle', 'Hedge vs. Hold (Alpha)')}: ${formatCoinAmount(summary.alphaCoin, 8, true)} ${coin} (${formatUsdAmount(summary.alphaUsd, true)})`,
    ];

    if (summary.hasMissingPrices) {
      notes.push(
        `${
          isHourly
            ? t('hedgePro.hedgePerformance.missingPrices.hourlyNotePrefix', 'Missing 1H UTC prices for hours')
            : t('hedgePro.hedgePerformance.missingPrices.notePrefix', 'Missing UTC daily prices for dates')
        }: ${summary.missingPriceDates.join(', ')}`
      );
    }
    if (openPositionsNotice.count > 0) {
      notes.push(
        `${t('hedgePro.hedgePerformance.openWarning.title', 'Open Coin-M Positions Detected for {{coin}} ({{count}})', { coin, count: openPositionsNotice.count })} — ${t('hedgePro.hedgePerformance.openWarning.realizedOnlyNote', 'Chart & table reflect realized ledger balances only — unrealized PnL is excluded.')}`
      );
    }

    const headers = [
      isHourly
        ? t('hedgePro.hedgePerformance.table.colHour', 'Date / Hour (UTC)')
        : t('hedgePro.hedgePerformance.table.colDate', 'Date (UTC)'),
      t('hedgePro.hedgePerformance.table.colPrice', 'Price (USD)'),
      t('hedgePro.hedgePerformance.table.colExtFlow', 'Ext. Flow ({{coin}})', { coin }),
      t('hedgePro.hedgePerformance.table.colHoldCoin', 'Hold ({{coin}})', { coin }),
      t('hedgePro.hedgePerformance.table.colHoldUsd', 'Hold (USD)'),
      t('hedgePro.hedgePerformance.table.colTradePnl', 'Trade PnL'),
      t('hedgePro.hedgePerformance.table.colFunding', 'Funding'),
      t('hedgePro.hedgePerformance.table.colFees', 'Fees'),
      t('hedgePro.hedgePerformance.table.colRealCoin', 'With Trade ({{coin}})', { coin }),
      t('hedgePro.hedgePerformance.table.colRealUsd', 'With Trade (USD)'),
      t('hedgePro.hedgePerformance.table.colDeltaCoin', 'Alpha ({{coin}})', { coin }),
      t('hedgePro.hedgePerformance.table.colDeltaUsd', 'Alpha (USD)'),
      'Alpha (%)',
    ];

    const rows: Array<Array<string | number>> = dailyRows.map((row) => [
      row.dateKey,
      row.priceUsd !== null ? Number(row.priceUsd.toFixed(4)) : '--',
      Number(row.externalNetFlowCoin.toFixed(8)),
      Number(row.holdCoin.toFixed(8)),
      row.holdUsd !== null ? Number(row.holdUsd.toFixed(2)) : '--',
      Number(row.netTradePnlCoin.toFixed(8)),
      Number(row.fundingFeeCoin.toFixed(8)),
      Number(row.tradingFeeCoin.toFixed(8)),
      Number(row.withTradeCoin.toFixed(8)),
      row.withTradeUsd !== null ? Number(row.withTradeUsd.toFixed(2)) : '--',
      Number(row.deltaCoin.toFixed(8)),
      row.deltaUsd !== null ? Number(row.deltaUsd.toFixed(2)) : '--',
      row.deltaPctVsHold !== null ? `${row.deltaPctVsHold.toFixed(2)}%` : '--',
    ]);

    const config: ExportConfig = {
      filename: `hedge-performance-${coin.toLowerCase()}-${summary.startDateKey}-${summary.endDateKey}${isHourly ? '-1h' : ''}`,
      title: `${t('hedgePro.hedgePerformance.export.reportTitle', 'Hedge Performance Report')} (${coin})`,
      notes,
      headers,
      rows,
    };

    if (format === 'csv') exportToCSV(config);
    if (format === 'excel') exportToExcel(config);
    if (format === 'pdf') exportToPDF(config);

    LogManager.info('HedgePerformance', `Exported ${coin} hedge performance report as ${format}`);
  };

  if (isLoading && !hasAnyActivity) {
    return <TabLoadingSkeleton />;
  }

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 py-2">
        <div className="space-y-1">
          <h2 className="text-xl font-bold tracking-tight flex items-center gap-2 text-fg">
            <ShieldCheck className="w-5 h-5 text-accent" aria-hidden="true" />
            {t('hedgePro.hedgePerformance.title', 'Hedge Performance (Coin-M / Inverse)')}
          </h2>
          <div className="flex items-center gap-2 flex-wrap text-xs text-fg-muted">
            <StatusAndSyncBadge
              isSyncing={isSyncing}
              syncMessage={isSyncing ? t('analytics.common.syncingTransactions', 'Syncing transactions...') : null}
              syncError={error}
            />
            {priceSourceUsed && (
              <span className="font-mono">
                · {t('hedgePro.hedgePerformance.priceFeedLabel', 'UTC Price Feed')}:{' '}
                {priceSourceUsed === 'simulation'
                  ? t('hedgePro.hedgePerformance.priceSourceSim', 'SIMULATION')
                  : priceSourceUsed.toUpperCase()}
              </span>
            )}
            {isLoadingPrices && (
              <span className="inline-flex items-center gap-1 text-accent">
                <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                {isHourly
                  ? t('hedgePro.hedgePerformance.loadingHourlyPrices', 'Fetching 1H UTC prices...')
                  : t('hedgePro.hedgePerformance.loadingPrices', 'Fetching daily UTC prices...')}
              </span>
            )}
          </div>
        </div>

        {/* Export Button */}
        <div className="relative" ref={exportMenuRef}>
          <button
            type="button"
            disabled={dailyRows.length === 0}
            onClick={() => setExportMenuOpen((prev) => !prev)}
            aria-expanded={exportMenuOpen}
            aria-haspopup="menu"
            className="px-3.5 py-2 bg-elevated border border-line text-fg flex items-center gap-2 rounded-lg hover:bg-line/50 transition-colors text-sm focus:outline-none cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            <span className="hidden sm:inline">{t('analytics.common.exportReport', 'Export Report')}</span>
            <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          {exportMenuOpen && (
            <div
              role="menu"
              className="absolute top-11 right-0 w-36 bg-elevated border border-line rounded-lg shadow-xl z-50 overflow-hidden text-sm text-fg"
            >
              <button
                role="menuitem"
                type="button"
                onClick={() => handleExport('csv')}
                className="w-full text-left px-4 py-2.5 hover:bg-line/50 transition-colors cursor-pointer"
              >
                {t('analytics.common.exportCsv', 'Export CSV')}
              </button>
              <button
                role="menuitem"
                type="button"
                onClick={() => handleExport('excel')}
                className="w-full text-left px-4 py-2.5 hover:bg-line/50 transition-colors cursor-pointer"
              >
                {t('analytics.common.exportExcel', 'Export Excel')}
              </button>
              <button
                role="menuitem"
                type="button"
                onClick={() => handleExport('pdf')}
                className="w-full text-left px-4 py-2.5 hover:bg-line/50 transition-colors cursor-pointer"
              >
                {t('analytics.common.exportPdf', 'Export PDF')}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Methodology & Realized-Only Notice */}
      <div className="bg-surface border border-line rounded-xl p-3.5 text-xs text-fg-muted space-y-1.5">
        <div className="flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 text-accent shrink-0 mt-0.5" aria-hidden="true" />
          <span className="text-fg">
            {t(
              'hedgePro.hedgePerformance.methodologyNotice',
              'Compares your settled Coin-M balance valued at each UTC day close against a Hold Only counterfactual adjusted by the exact same external deposits and withdrawals.'
            )}
          </span>
        </div>
      </div>

      {/* Filter Toolbar */}
      <HedgePerformanceFilters
        filters={filters}
        onFilterChange={setFilters}
        availableCoins={availableCoins}
        onUserCoinChange={() => {
          hasUserSelectedCoinRef.current = true;
        }}
      />

      {/* Missing Daily Prices Warning (Honest Financial Guard) */}
      {hasAnyActivity && summary.hasMissingPrices && !isLoadingPrices && (
        <div
          role="alert"
          className="bg-surface border border-warning/45 rounded-xl p-3.5 flex items-start gap-2.5 text-xs text-fg-muted"
        >
          <AlertTriangle className="w-4 h-4 text-warning shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <span className="font-semibold text-fg">
              {t('hedgePro.hedgePerformance.missingPrices.title', 'Partial Historical Price Coverage')}:{' '}
            </span>
            <span>
              {isHourly
                ? t(
                    'hedgePro.hedgePerformance.missingPrices.hourlyBody',
                    'Official 1H UTC candles were unavailable for: {{dates}}. USD valuations for those hours are marked as "--" without estimation.',
                    { dates: summary.missingPriceDates.join(', ') }
                  )
                : t(
                    'hedgePro.hedgePerformance.missingPrices.body',
                    'Official UTC close candles were unavailable for: {{dates}}. USD valuations on those days are marked as "--" without estimation.',
                    { dates: summary.missingPriceDates.join(', ') }
                  )}
            </span>
          </div>
        </div>
      )}

      {/* Main Content or Empty State */}
      {!hasAnyActivity ? (
        <div className="bg-surface border border-line rounded-xl p-8 text-center space-y-3">
          <div className="text-sm font-semibold text-fg">
            {t('hedgePro.hedgePerformance.empty.title', 'No Coin-M Activity or Balance Found for {{coin}}', {
              coin: filters.coin,
            })}
          </div>
          <p className="text-xs text-fg-muted max-w-md mx-auto">
            {t(
              'hedgePro.hedgePerformance.empty.description',
              'Try expanding the UTC time period, switching between Total Account and Coin-M Wallet, or selecting another asset with Inverse derivatives history.'
            )}
          </p>
          <button
            type="button"
            onClick={() => {
              hasUserSelectedCoinRef.current = false;
              setFilters(defaultHedgePerformanceFilters);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-elevated border border-line rounded-lg text-fg hover:bg-line/50 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{t('hedgePro.hedgePerformance.empty.resetFilters', 'Reset Filters')}</span>
          </button>
        </div>
      ) : (
        <>
          <HedgePerformanceSummaryCards
            summary={summary}
            openPositionsNotice={openPositionsNotice}
            isPrivateMode={isPrivateMode}
          />
          <HedgePerformanceExecutiveCard
            summary={summary}
            openPositionsNotice={openPositionsNotice}
            isPrivateMode={isPrivateMode}
            isLoading={isLoadingPriceSkeleton}
            onRefreshCurrentPrice={refreshCurrentPrice}
            isRefreshingPrice={isLoadingPrices}
          />
          <HedgePerformanceCharts
            dailyRows={dailyRows}
            summary={summary}
            coin={summary.coin}
            isPrivateMode={isPrivateMode}
          />
          <HedgePerformanceDailyTable
            dailyRows={dailyRows}
            summary={summary}
            isPrivateMode={isPrivateMode}
          />
        </>
      )}
    </div>
  );
}
