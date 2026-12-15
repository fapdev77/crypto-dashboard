import React, { useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import {
  TrendingUp,
  Download,
  ChevronDown,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import {
  usePortfolioPerformance,
  PortfolioPerformanceFilters as FilterType,
  defaultPerformanceFilters,
} from '../../../hooks/usePortfolioPerformance';
import {
  getDenominationDecimals,
  getDefaultMilestoneStepForAsset,
} from '../../../utils/portfolioPerformanceEngine';
import { usePrivacy } from '../../../context/PrivacyContext';
import { StatusAndSyncBadge } from '../../ui/StatusAndSyncBadge';
import { TabLoadingSkeleton } from '../../ui/TabLoadingSkeleton';
import { PortfolioPerformanceFilters } from './PortfolioPerformanceFilters';
import { PrimaryResultSection } from './PrimaryResultSection';
import { BalanceEvolutionSection } from './BalanceEvolutionSection';
import { OperationsAndFeesSection } from './OperationsAndFeesSection';
import { AdvancedPerformanceSection } from './AdvancedPerformanceSection';
import { TemporalPerformanceSection } from './TemporalPerformanceSection';
import { PriceMilestoneSection } from './PriceMilestoneSection';
import { exportToCSV, exportToExcel, exportToPDF, ExportConfig } from '../../../utils/exportUtils';
import { LogManager } from '../../../services/LogManager';
import { MissingRatesNotice } from '../../transactions/MissingRatesNotice';

export function PortfolioPerformance() {
  const { t } = useTranslation();
  const [filters, setFilters] = useState<FilterType>(defaultPerformanceFilters);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const hasUserSelectedDenomRef = useRef(false);
  const exportMenuRef = useRef<HTMLDivElement>(null);
  const { isPrivateMode } = usePrivacy();

  const {
    filteredEntries,
    performanceData,
    isLoading,
    isSyncing,
    isCalculatingUsd,
    error,
    availableCurrencies,
    missingRates,
  } = usePortfolioPerformance(filters);

  // Auto-default denomination to USD if BTC does not exist in scoped currencies,
  // or fall back cleanly if an exchange/account change removes the currently selected coin.
  useEffect(() => {
    if (availableCurrencies.length === 0) return;

    setFilters((prev) => {
      const hasBtc = availableCurrencies.includes('BTC');
      if (!hasUserSelectedDenomRef.current) {
        const targetDenom = hasBtc ? 'BTC' : 'USD';
        if (prev.denomination !== targetDenom) {
          return {
            ...prev,
            denomination: targetDenom,
            milestoneStep: targetDenom === 'BTC' ? 2500 : getDefaultMilestoneStepForAsset(targetDenom),
          };
        }
        return prev;
      }

      if (prev.denomination !== 'USD' && !availableCurrencies.includes(prev.denomination)) {
        const fallbackDenom = hasBtc ? 'BTC' : 'USD';
        return {
          ...prev,
          denomination: fallbackDenom,
          milestoneStep: fallbackDenom === 'BTC' ? 2500 : getDefaultMilestoneStepForAsset(fallbackDenom),
        };
      }
      return prev;
    });
  }, [availableCurrencies]);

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

  const handleExport = (format: 'csv' | 'excel' | 'pdf') => {
    setExportMenuOpen(false);

    const { primaryResult, operations, advancedMetrics, dayOfWeek, timeOfDay, priceMilestones, resolvedMilestoneAsset } = performanceData;
    const decimals = getDenominationDecimals(filters.denomination);

    // Build structured report rows
    const headers = [
      t('analytics.portfolio.export.colCategory', 'Category'),
      t('analytics.portfolio.export.colMetric', 'Metric'),
      t('analytics.portfolio.export.colValue', 'Value'),
      t('analytics.portfolio.export.colNote', 'Unit / Note'),
    ];
    const catPrimary = t('analytics.portfolio.primary.title', 'Primary Result');
    const catOps = t('analytics.portfolio.operations.cardTitle', 'Operations');
    const catAdv = t('analytics.portfolio.advanced.title', 'Advanced Metrics');
    const catDow = t('analytics.portfolio.temporal.dayOfWeekUtc', 'Day of Week (UTC)');
    const catTod = t('analytics.portfolio.temporal.timeWindowUtc', 'Time Window (UTC)');

    const rows: Array<Array<string | number>> = [
      // Primary Result
      [catPrimary, t('analytics.portfolio.export.periodRangeUtc', 'Period Range (UTC)'), `${primaryResult.earliestDate} — ${primaryResult.latestDate}`, `${primaryResult.durationDays} ${t(primaryResult.durationDays === 1 ? 'analytics.portfolio.primary.daySingular' : 'analytics.portfolio.primary.dayPlural', primaryResult.durationDays === 1 ? 'day' : 'days')}`],
      [catPrimary, t('analytics.portfolio.primary.roi', 'Percentage Gain (ROI)'), `${primaryResult.percentageGain.toFixed(2)}%`, t('analytics.portfolio.export.operationalReturn', 'Operational return')],
      [catPrimary, t('analytics.portfolio.primary.absoluteGain', 'Absolute Gain'), primaryResult.absoluteGain, filters.denomination],
      [catPrimary, t('analytics.portfolio.primary.initialBalance', 'Initial Balance'), primaryResult.initialBalance, filters.denomination],
      [catPrimary, t('analytics.portfolio.primary.finalBalance', 'Final Balance'), primaryResult.finalBalance, filters.denomination],
      [catPrimary, t('analytics.portfolio.primary.dailyAvgRoi', 'Daily Average ROI'), `${primaryResult.dailyAverageRoi.toFixed(3)}%`, t('analytics.portfolio.primary.perOperatingDay', 'per operating day')],
      [catPrimary, t('analytics.portfolio.primary.depositsInPeriod', 'Deposits in Period'), primaryResult.depositsInPeriod, filters.denomination],
      [catPrimary, t('analytics.portfolio.export.withdrawalsInPeriod', 'Withdrawals in Period'), primaryResult.withdrawalsInPeriod ?? '0', filters.denomination],

      // Operations & Cash Flow
      [catOps, t('analytics.portfolio.operations.grossCashFlow', 'Gross Cash Flow'), operations.grossCashFlow, filters.denomination],
      [catOps, t('analytics.portfolio.operations.tradingFeesPaid', 'Trading Fees Paid'), operations.feesPaid, filters.denomination],
      [catOps, t('analytics.portfolio.operations.netTradingPnl', 'Net Trading PnL'), operations.netTradingPnl, filters.denomination],
      [catOps, t('analytics.portfolio.operations.fundingReceived', 'Funding Received'), operations.fundingReceived, filters.denomination],
      [catOps, t('analytics.portfolio.operations.fundingPaid', 'Funding Paid'), operations.fundingPaid, filters.denomination],
      [catOps, t('analytics.portfolio.operations.netFunding', 'Net Funding'), operations.netFunding, filters.denomination],
      [catOps, t('analytics.portfolio.operations.fundingRatio', 'Funding Efficiency Ratio'), operations.fundingRatio, t('analytics.portfolio.export.efficiencyMultiplier', 'Efficiency multiplier')],
      [catOps, t('analytics.portfolio.export.otherOpNet', 'Other Operational Net'), operations.otherOperational?.net ?? '0', `${operations.otherOperational?.count ?? 0} ${t('analytics.portfolio.export.otherOpEvents', 'events (Liq/Deliv/Int/Rew/Fees)')}`],
      [catOps, t('analytics.portfolio.operations.totalTrades', 'Total Trades'), operations.totalTrades, t('analytics.portfolio.operations.executions', 'Executions')],
      [catOps, t('analytics.portfolio.operations.buysSells', 'Buys / Sells'), `${operations.buysCount} (${operations.buysPct.toFixed(1)}%) / ${operations.sellsCount} (${operations.sellsPct.toFixed(1)}%)`, t('analytics.portfolio.operations.sideDistribution', 'Side Distribution')],
      [catOps, t('analytics.portfolio.operations.avgTradesPerDay', 'Avg Trades / Day'), operations.tradesPerDay.toFixed(2), t('analytics.portfolio.export.frequency', 'Frequency')],
      [catOps, t('analytics.portfolio.operations.feeCostRatio', 'Fee Cost Ratio'), `${operations.feeCostPct.toFixed(2)}%`, `${t('analytics.portfolio.operations.statusLabel', 'Status')}: ${operations.feeStatus}`],

      // Advanced Performance
      [catAdv, t('analytics.portfolio.advanced.winRate', 'Win Rate (Daily)'), `${advancedMetrics.winRate.toFixed(1)}%`, `${advancedMetrics.positiveDaysCount}/${advancedMetrics.totalDaysEvaluated}`],
      [catAdv, t('analytics.portfolio.advanced.profitFactor', 'Profit Factor'), advancedMetrics.profitFactor.toFixed(2), advancedMetrics.profitFactorRating],
      [catAdv, t('analytics.portfolio.advanced.totalGains', 'Total Gains'), advancedMetrics.totalGains, filters.denomination],
      [catAdv, t('analytics.portfolio.advanced.totalLosses', 'Total Losses'), advancedMetrics.totalLosses, filters.denomination],
      [catAdv, t('analytics.portfolio.advanced.consistencyIndex', 'Consistency Index (CV)'), `${advancedMetrics.consistencyIndexCv.toFixed(1)}%`, advancedMetrics.consistencyRating],

      // Day of Week (UTC)
      [catDow, t('analytics.portfolio.temporal.bestDay', 'Best Day of Week'), t(`analytics.portfolio.temporal.days.${dayOfWeek.bestDay.name.toLowerCase()}`, dayOfWeek.bestDay.name), `${dayOfWeek.bestDay.gain.toFixed(decimals)} ${filters.denomination}`],
      [catDow, t('analytics.portfolio.temporal.lowestDay', 'Lowest / Worst Day'), t(`analytics.portfolio.temporal.days.${dayOfWeek.worstDay.name.toLowerCase()}`, dayOfWeek.worstDay.name), `${dayOfWeek.worstDay.gain.toFixed(decimals)} ${filters.denomination}`],

      // Time of Day (UTC)
      [catTod, t('analytics.portfolio.temporal.bestTime', 'Best Time Window'), timeOfDay.bestTime.period, `${timeOfDay.bestTime.gain.toFixed(decimals)} ${filters.denomination}`],
      [catTod, t('analytics.portfolio.temporal.lowestTime', 'Lowest Time Window'), timeOfDay.worstTime.period, `${timeOfDay.worstTime.gain.toFixed(decimals)} ${filters.denomination}`],
    ];

    // Append Price Milestones
    priceMilestones.forEach((m) => {
      rows.push([
        `${t('analytics.portfolio.milestones.title', 'Price Milestone & Range Passage Analysis')} (${resolvedMilestoneAsset})`,
        m.formattedMilestone,
        `${m.gainLoss >= 0 ? '+' : ''}${m.gainLoss.toFixed(decimals)} ${filters.denomination}`,
        `${m.passages} ${t('analytics.portfolio.milestones.passages', 'passages')} | ${t('analytics.portfolio.milestones.return', 'Return')}: ${m.gainLossPct.toFixed(2)}%`,
      ]);
    });

    const config: ExportConfig = {
      filename: `portfolio-performance-${filters.denomination.toLowerCase()}-${new Date().toISOString().slice(0, 10)}`,
      title: `${t('analytics.portfolio.export.reportTitle', 'Portfolio Performance Report')} (${filters.denomination})`,
      headers,
      rows,
    };

    if (format === 'csv') exportToCSV(config);
    if (format === 'excel') exportToExcel(config);
    if (format === 'pdf') exportToPDF(config);

    LogManager.info('PortfolioPerformance', `Exported performance report as ${format}`);
  };

  if (isLoading && filteredEntries.length === 0) {
    return <TabLoadingSkeleton />;
  }

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 py-2">
        <div className="space-y-1">
          <h2 className="text-xl font-bold tracking-tight flex items-center gap-2 text-fg">
            <TrendingUp className="w-5 h-5 text-accent" />
            {t('analytics.portfolio.title', 'Portfolio Performance')}
          </h2>
          <div className="flex items-center gap-2 flex-wrap">
            <StatusAndSyncBadge
              isSyncing={isSyncing}
              syncMessage={isSyncing ? t('analytics.common.syncingTransactions', 'Syncing transactions...') : null}
              syncError={error}
            />
            {isCalculatingUsd && (
              <span className="flex items-center gap-1 text-[11px] text-accent bg-accent/10 px-2 py-0.5 rounded-full border border-accent/20">
                <Loader2 className="w-3 h-3 animate-spin" />
                {t('analytics.common.calculatingUsd', 'Calculating USD asset valuations...')}
              </span>
            )}
          </div>
        </div>

        {/* Export Button */}
        <div className="relative" ref={exportMenuRef}>
          <button
            onClick={() => setExportMenuOpen(!exportMenuOpen)}
            aria-expanded={exportMenuOpen}
            aria-haspopup="menu"
            className="px-3.5 py-2 bg-elevated border border-line text-fg flex items-center gap-2 rounded-lg hover:bg-line/50 transition-colors text-sm focus:outline-none cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span className="hidden sm:inline">{t('analytics.common.exportReport', 'Export Report')}</span>
            <ChevronDown className="w-3.5 h-3.5" />
          </button>
          {exportMenuOpen && (
            <div
              role="menu"
              className="absolute top-11 right-0 w-36 bg-elevated border border-line rounded-lg shadow-xl z-50 overflow-hidden text-sm text-fg"
            >
              <button
                role="menuitem"
                onClick={() => handleExport('csv')}
                className="w-full text-left px-4 py-2.5 hover:bg-line/50 transition-colors cursor-pointer"
              >
                {t('analytics.common.exportCsv', 'Export CSV')}
              </button>
              <button
                role="menuitem"
                onClick={() => handleExport('excel')}
                className="w-full text-left px-4 py-2.5 hover:bg-line/50 transition-colors cursor-pointer"
              >
                {t('analytics.common.exportExcel', 'Export Excel')}
              </button>
              <button
                role="menuitem"
                onClick={() => handleExport('pdf')}
                className="w-full text-left px-4 py-2.5 hover:bg-line/50 transition-colors cursor-pointer"
              >
                {t('analytics.common.exportPdf', 'Export PDF')}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Informational Warning Notices below sync controls */}
      <div className="bg-surface border border-line rounded-xl p-3.5 space-y-2 text-xs text-fg-muted font-sans shadow-sm">
        <div className="flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 text-warning shrink-0 mt-0.5" />
          <span className="text-fg">{t('analytics.portfolio.noticeSubtitle', 'Informativo de evolução patrimonial, fluxo de caixa, funding e trading fees e volatilidade')}</span>
        </div>
        <div className="flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 text-warning shrink-0 mt-0.5" />
          <span className="text-fg">{t('analytics.portfolio.noticeClosedOnly', 'Os dados analisados são referentes às transações já realizadas e consolidadas, PnL de posições abertas não são consideradas.')}</span>
        </div>
      </div>

      {/* Filter Toolbar */}
      <PortfolioPerformanceFilters
        filters={filters}
        onFilterChange={setFilters}
        availableCurrencies={availableCurrencies}
        onUserDenominationChange={() => {
          hasUserSelectedDenomRef.current = true;
        }}
      />

      {missingRates.length > 0 && <MissingRatesNotice currencies={missingRates} />}

      {/* 1. Primary Result */}
      <PrimaryResultSection
        metrics={performanceData.primaryResult}
        denomination={filters.denomination}
        isPrivateMode={isPrivateMode}
      />

      {/* 2. Balance Evolution (Curves) */}
      <BalanceEvolutionSection
        evolutionSeries={performanceData.evolutionSeries}
        evolutionMeta={performanceData.evolutionMeta}
        dailySeries={performanceData.dailySeries}
        initialBalance={performanceData.primaryResult.initialBalance}
        finalBalance={performanceData.primaryResult.finalBalance}
        denomination={filters.denomination}
        isPrivateMode={isPrivateMode}
      />

      {/* 3. Operational Result & Fee Efficiency */}
      <OperationsAndFeesSection
        operations={performanceData.operations}
        denomination={filters.denomination}
        isPrivateMode={isPrivateMode}
      />

      {/* 4. Advanced Performance Metrics (Win Rate, Profit Factor, Consistency CV) */}
      <AdvancedPerformanceSection
        metrics={performanceData.advancedMetrics}
        denomination={filters.denomination}
        isPrivateMode={isPrivateMode}
      />

      {/* 5. Temporal Analysis (Day of Week & Time of Day) */}
      <TemporalPerformanceSection
        dayOfWeek={performanceData.dayOfWeek}
        timeOfDay={performanceData.timeOfDay}
        denomination={filters.denomination}
        isPrivateMode={isPrivateMode}
      />

      {/* 6. Price Milestone / Range Passage Analysis */}
      <PriceMilestoneSection
        milestones={performanceData.priceMilestones}
        denomination={filters.denomination}
        milestoneStep={filters.milestoneStep}
        onStepChange={(step) => setFilters((prev) => ({ ...prev, milestoneStep: step }))}
        resolvedMilestoneAsset={performanceData.resolvedMilestoneAsset}
        availableMilestoneAssets={performanceData.availableMilestoneAssets}
        onAssetChange={(asset) =>
          setFilters((prev) => ({
            ...prev,
            milestoneAsset: asset,
            milestoneStep: getDefaultMilestoneStepForAsset(asset),
          }))
        }
        isPrivateMode={isPrivateMode}
      />
    </div>
  );
}
