import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ShieldCheck, Wallet, Scale } from 'lucide-react';
import { AppTooltip } from '../../ui/Tooltip';
import { OpenInversePositionsTable } from './OpenInversePositionsTable';
import { computeHedgeExecutiveMetrics } from '../../../utils/hedgeExecutiveEngine';
import type {
  HedgePerformanceSummary,
  OpenInversePositionsNotice,
} from '../../../utils/hedgePerformanceEngine';
import { formatCoinAmount, formatUsdAmount } from './hedgePerformanceFormatters';

export { formatCoinAmount, formatUsdAmount };

interface Props {
  summary: HedgePerformanceSummary;
  openPositionsNotice: OpenInversePositionsNotice;
  isPrivateMode: boolean;
}

export const HedgePerformanceSummaryCards = React.memo(function HedgePerformanceSummaryCards({
  summary,
  openPositionsNotice,
  isPrivateMode,
}: Props) {
  const { t } = useTranslation();
  const coin = summary.coin;
  const mask = (text: string) => (isPrivateMode ? '****' : text);

  const isAlphaPositive = summary.alphaCoin > 1e-9;
  const isAlphaNegative = summary.alphaCoin < -1e-9;
  const alphaStatusLabel = isAlphaPositive
    ? t('hedgePro.hedgePerformance.kpi.outperformedHold', 'Above Hold')
    : isAlphaNegative
      ? t('hedgePro.hedgePerformance.kpi.protectionCost', 'Below Hold (Protection / Loss)')
      : t('hedgePro.hedgePerformance.kpi.neutralHold', 'Aligned with Hold');

  const withTradeUsdPositive = (summary.withTradeUsdChange ?? 0) >= 0;
  const holdUsdPositive = (summary.holdUsdChange ?? 0) >= 0;

  const executiveMetrics = useMemo(
    () => computeHedgeExecutiveMetrics({ summary, openPositionsNotice }),
    [summary, openPositionsNotice]
  );

  return (
    <div className="space-y-4">
      {/* Open Inverse Positions Breakdown Table (Long / Short / Consolidated + Expandable Contracts) */}
      <OpenInversePositionsTable
        notice={openPositionsNotice}
        coin={coin}
        isPrivateMode={isPrivateMode}
        executiveMetrics={executiveMetrics}
      />

      {/* Unboxed External Flows Context Line (Initial Capital & UTC Price now rendered as visual charts below) */}
      {(summary.depositsCoin > 0 || summary.withdrawalsCoin > 0) && (
        <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-1 text-xs text-fg-muted px-1 font-mono tabular-nums">
          <span>{t('hedgePro.hedgePerformance.kpi.cashflowsNote', 'External Flows (Adjusted in Hold)')}:</span>
          <span className="text-fg">
            +{mask(formatCoinAmount(summary.depositsCoin, 6))} / -{mask(formatCoinAmount(summary.withdrawalsCoin, 6))} {coin}
          </span>
        </div>
      )}

      {/* 4-Column KPI Comparison Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* 1. With Hedge / Trade */}
        <div className="bg-surface border border-line rounded-xl p-4 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <AppTooltip
              description={t(
                'hedgePro.hedgePerformance.kpi.withTradeTooltip',
                'Actual settled coin balance after Coin-M trades, funding, and fees, valued at the final UTC price.'
              )}
            >
              <span className="text-xs font-medium text-fg-muted cursor-help border-b border-dashed border-fg-muted/40">
                {t('hedgePro.hedgePerformance.kpi.withTradeTitle', 'With Hedge / Trade')}
              </span>
            </AppTooltip>
            <ShieldCheck className="w-4 h-4 text-accent shrink-0" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <div className="text-2xl font-bold font-mono tabular-nums text-fg">
              {mask(formatUsdAmount(summary.finalWithTradeUsd))}
            </div>
            <div className="text-xs font-mono tabular-nums text-fg-muted">
              {mask(`${formatCoinAmount(summary.finalWithTradeCoin, 8)} ${coin}`)}
            </div>
          </div>
          <div className="pt-2 border-t border-line/60 flex items-center justify-between text-xs font-mono tabular-nums">
            <span className="text-fg-muted">{t('hedgePro.hedgePerformance.kpi.vsInitialUsd', 'vs. Initial USD')}</span>
            <span className={withTradeUsdPositive ? 'text-success font-semibold' : 'text-danger font-semibold'}>
              {mask(formatUsdAmount(summary.withTradeUsdChange, true))}
              {summary.withTradeUsdChangePct !== null &&
                ` (${summary.withTradeUsdChangePct >= 0 ? '+' : ''}${summary.withTradeUsdChangePct.toFixed(2)}%)`}
            </span>
          </div>
        </div>

        {/* 2. Hold Only (Counterfactual) */}
        <div className="bg-surface border border-line rounded-xl p-4 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <AppTooltip
              description={t(
                'hedgePro.hedgePerformance.kpi.holdOnlyTooltip',
                'Counterfactual value if you kept the initial coin balance passively (adjusted identically for deposits/withdrawals), without executing Coin-M trades.'
              )}
            >
              <span className="text-xs font-medium text-fg-muted cursor-help border-b border-dashed border-fg-muted/40">
                {t('hedgePro.hedgePerformance.kpi.holdOnlyTitle', 'Hold Only (Adjusted)')}
              </span>
            </AppTooltip>
            <Wallet className="w-4 h-4 text-fg-muted shrink-0" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <div className="text-2xl font-bold font-mono tabular-nums text-fg">
              {mask(formatUsdAmount(summary.finalHoldUsd))}
            </div>
            <div className="text-xs font-mono tabular-nums text-fg-muted">
              {mask(`${formatCoinAmount(summary.finalHoldCoin, 8)} ${coin}`)}
            </div>
          </div>
          <div className="pt-2 border-t border-line/60 flex items-center justify-between text-xs font-mono tabular-nums">
            <span className="text-fg-muted">{t('hedgePro.hedgePerformance.kpi.vsInitialUsd', 'vs. Initial USD')}</span>
            <span className={holdUsdPositive ? 'text-success font-semibold' : 'text-danger font-semibold'}>
              {mask(formatUsdAmount(summary.holdUsdChange, true))}
              {summary.holdUsdChangePct !== null &&
                ` (${summary.holdUsdChangePct >= 0 ? '+' : ''}${summary.holdUsdChangePct.toFixed(2)}%)`}
            </span>
          </div>
        </div>

        {/* 3. Hedge vs. Hold Result (Alpha) */}
        <div className="bg-surface border border-line rounded-xl p-4 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <AppTooltip
              description={t(
                'hedgePro.hedgePerformance.kpi.hedgeAlphaTooltip',
                'Exact difference between With Hedge and Hold Only at the end of the period in both Coin and USD.'
              )}
            >
              <span className="text-xs font-medium text-fg-muted cursor-help border-b border-dashed border-fg-muted/40">
                {t('hedgePro.hedgePerformance.kpi.hedgeAlphaTitle', 'Hedge vs. Hold (Alpha)')}
              </span>
            </AppTooltip>
            <Scale
              className={`w-4 h-4 shrink-0 ${
                isAlphaPositive ? 'text-success' : isAlphaNegative ? 'text-danger' : 'text-fg-muted'
              }`}
              aria-hidden="true"
            />
          </div>
          <div className="space-y-1">
            <div
              className={`text-2xl font-bold font-mono tabular-nums ${
                isAlphaPositive ? 'text-success' : isAlphaNegative ? 'text-danger' : 'text-fg'
              }`}
            >
              {mask(formatUsdAmount(summary.alphaUsd, true))}
            </div>
            <div
              className={`text-xs font-mono tabular-nums ${
                isAlphaPositive ? 'text-success' : isAlphaNegative ? 'text-danger' : 'text-fg-muted'
              }`}
            >
              {mask(`${formatCoinAmount(summary.alphaCoin, 8, true)} ${coin}`)}
              {summary.alphaUsdPct !== null &&
                ` (${summary.alphaUsdPct >= 0 ? '+' : ''}${summary.alphaUsdPct.toFixed(2)}%)`}
            </div>
          </div>
          <div className="pt-2 border-t border-line/60 flex items-center justify-between text-xs">
            <span className="text-fg-muted">{t('hedgePro.hedgePerformance.kpi.statusLabel', 'Outcome')}</span>
            <span
              className={`font-medium ${
                isAlphaPositive ? 'text-success' : isAlphaNegative ? 'text-danger' : 'text-fg-muted'
              }`}
            >
              {alphaStatusLabel}
            </span>
          </div>
        </div>

        {/* 4. Coin-M Operational Breakdown */}
        <div className="bg-surface border border-line rounded-xl p-4 flex flex-col justify-between gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-fg-muted">
              {t('hedgePro.hedgePerformance.kpi.opsBreakdownTitle', 'Coin-M Ledger Result')}
            </span>
            <span className="text-xs font-mono tabular-nums text-fg-muted">
              {summary.totalCoinMTrades} {t('hedgePro.hedgePerformance.kpi.tradesUnit', 'trades')}
            </span>
          </div>
          <div className="space-y-1 text-xs font-mono tabular-nums">
            <div className="flex items-center justify-between">
              <span className="text-fg-muted font-sans">{t('hedgePro.hedgePerformance.kpi.grossTradePnl', 'Gross Trade PnL')}</span>
              <span className={summary.grossTradePnlCoin >= 0 ? 'text-success' : 'text-danger'}>
                {mask(`${formatCoinAmount(summary.grossTradePnlCoin, 8, true)} ${coin}`)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-fg-muted font-sans">{t('hedgePro.hedgePerformance.kpi.fundingFee', 'Funding Fee')}</span>
              <span className={summary.fundingFeeCoin >= 0 ? 'text-success' : 'text-danger'}>
                {mask(`${formatCoinAmount(summary.fundingFeeCoin, 8, true)} ${coin}`)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-fg-muted font-sans">{t('hedgePro.hedgePerformance.kpi.tradingFee', 'Trading Fee')}</span>
              <span className={summary.tradingFeeCoin >= 0 ? 'text-success' : 'text-danger'}>
                {mask(`${formatCoinAmount(summary.tradingFeeCoin, 8, true)} ${coin}`)}
              </span>
            </div>
            {Math.abs(summary.otherCoinMCoin) > 1e-9 && (
              <div className="flex items-center justify-between">
                <span className="text-fg-muted font-sans">{t('hedgePro.hedgePerformance.kpi.otherCoinM', 'Liq / Deliv / Other')}</span>
                <span className={summary.otherCoinMCoin >= 0 ? 'text-success' : 'text-danger'}>
                  {mask(`${formatCoinAmount(summary.otherCoinMCoin, 8, true)} ${coin}`)}
                </span>
              </div>
            )}
          </div>
          <div className="pt-2 border-t border-line/60 flex items-center justify-between text-xs font-mono tabular-nums font-semibold">
            <span className="text-fg-muted font-sans font-normal">{t('hedgePro.hedgePerformance.kpi.netCoinM', 'Net Coin-M')}</span>
            <span className={summary.totalCoinMNetCoin >= 0 ? 'text-success' : 'text-danger'}>
              {mask(`${formatCoinAmount(summary.totalCoinMNetCoin, 8, true)} ${coin}`)}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
});
