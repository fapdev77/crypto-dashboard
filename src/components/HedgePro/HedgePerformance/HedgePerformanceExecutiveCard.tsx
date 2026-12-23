import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import {
  AlertOctagon,
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Loader2,
  Minus,
  Shield,
  Target,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { AppTooltip } from '../../ui/Tooltip';
import {
  computeHedgeExecutiveMetrics,
  type AlphaVerdictTier,
  type BreakEvenAnalysis,
  type HedgeExecutiveMetrics,
} from '../../../utils/hedgeExecutiveEngine';
import type {
  HedgePerformanceSummary,
  OpenInversePositionsNotice,
} from '../../../utils/hedgePerformanceEngine';
import { HedgeFutureSimulator } from './HedgeFutureSimulator';
import { formatCoinAmount, formatUsdAmount } from './hedgePerformanceFormatters';

interface Props {
  summary: HedgePerformanceSummary;
  openPositionsNotice: OpenInversePositionsNotice;
  isPrivateMode: boolean;
  isLoading?: boolean;
  onRefreshCurrentPrice?: () => void;
  isRefreshingPrice?: boolean;
}

function formatPriceUsd(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return '--';
  const abs = Math.abs(val);
  const maxFrac = abs > 0 && abs < 10 ? 4 : 2;
  return `$${val.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: maxFrac,
  })}`;
}

function formatPriceCompact(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return '--';
  if (Math.abs(val) >= 1000) {
    return `$${(val / 1000).toFixed(val % 1000 === 0 ? 0 : 1)}k`;
  }
  return formatPriceUsd(val);
}

function formatUsdShort(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return '--';
  const safe = Math.abs(val) < 0.5 ? 0 : val;
  const sign = safe < 0 ? '-' : '';
  return `${sign}$${Math.round(Math.abs(safe)).toLocaleString('en-US')}`;
}

function formatSignedPct(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return '--';
  const safe = Math.abs(val) < 0.005 ? 0 : val;
  const sign = safe > 0 ? '+' : '';
  return `${sign}${safe.toFixed(2)}%`;
}

function getSignedTone(val: number | null, neutralClass = 'text-fg-muted'): string {
  if (val === null || !Number.isFinite(val) || Math.abs(val) < 0.005) return neutralClass;
  return val > 0 ? 'text-success' : 'text-danger';
}

function getSignedCoinTone(val: number, neutralClass = 'text-fg-muted'): string {
  if (!Number.isFinite(val) || Math.abs(val) < 1e-7) return neutralClass;
  return val > 0 ? 'text-success' : 'text-danger';
}

function getTierPresentation(tier: AlphaVerdictTier, t: TFunction) {
  switch (tier) {
    case 'very-good':
      return {
        label: t('hedgePro.hedgePerformance.executive.tiers.veryGood', 'Very Good'),
        textClass: 'text-success',
        Icon: TrendingUp,
      };
    case 'good':
      return {
        label: t('hedgePro.hedgePerformance.executive.tiers.good', 'Good'),
        textClass: 'text-success',
        Icon: CheckCircle2,
      };
    case 'neutral':
      return {
        label: t('hedgePro.hedgePerformance.executive.tiers.neutral', 'Neutral'),
        textClass: 'text-fg-muted',
        Icon: Minus,
      };
    case 'attention':
      return {
        label: t('hedgePro.hedgePerformance.executive.tiers.attention', 'Needs Attention'),
        textClass: 'text-warning',
        Icon: AlertTriangle,
      };
    case 'extreme-attention':
      return {
        label: t('hedgePro.hedgePerformance.executive.tiers.extremeAttention', 'Extreme Attention'),
        textClass: 'text-danger',
        Icon: AlertOctagon,
      };
  }
}

function getQuantitativeDiagnostic(
  metrics: HedgeExecutiveMetrics,
  summary: HedgePerformanceSummary,
  mask: (text: string) => string,
  t: TFunction
): string {
  const coin = metrics.coin;
  const primarySnapshot = metrics.hasOpenPositions ? metrics.withOpenPositions : metrics.realized;
  const alphaPctStr = formatSignedPct(primarySnapshot.alphaPct);

  let lead: string;
  switch (metrics.primaryVerdictTier) {
    case 'very-good':
      lead = t(
        'hedgePro.hedgePerformance.executive.diagnostic.veryGood',
        'Strong outperformance vs. passive Hold ({{alphaPct}}). Hedge activity materially preserved or compounded capital.',
        { alphaPct: alphaPctStr }
      );
      break;
    case 'good':
      lead = t(
        'hedgePro.hedgePerformance.executive.diagnostic.good',
        'Positive edge over Hold ({{alphaPct}}). Hedge execution outperformed passive holding in this period.',
        { alphaPct: alphaPctStr }
      );
      break;
    case 'neutral':
      lead = t(
        'hedgePro.hedgePerformance.executive.diagnostic.neutral',
        'Results are closely aligned with passive Hold ({{alphaPct}}).',
        { alphaPct: alphaPctStr }
      );
      break;
    case 'attention':
      lead = t(
        'hedgePro.hedgePerformance.executive.diagnostic.attention',
        'Trailing passive Hold ({{alphaPct}}). Review hedge coverage cost, funding, or entry timing.',
        { alphaPct: alphaPctStr }
      );
      break;
    case 'extreme-attention':
      lead = t(
        'hedgePro.hedgePerformance.executive.diagnostic.extremeAttention',
        'Significant underperformance vs. Hold ({{alphaPct}}). Immediate position sizing and risk review recommended.',
        { alphaPct: alphaPctStr }
      );
      break;
  }

  const tradeStr = mask(`${formatCoinAmount(summary.netTradePnlCoin, 6, true)} ${coin}`);
  const fundingStr = mask(`${formatCoinAmount(summary.fundingFeeCoin, 6, true)} ${coin}`);
  const feesStr = mask(`${formatCoinAmount(summary.tradingFeeCoin, 6, true)} ${coin}`);

  if (metrics.hasOpenPositions) {
    const openStr = mask(`${formatCoinAmount(metrics.openUnrealizedCoin, 6, true)} ${coin}`);
    return `${lead} ${t(
      'hedgePro.hedgePerformance.executive.diagnostic.driversWithOpen',
      'Drivers: Trade PnL {{trade}}, Funding {{funding}}, Fees {{fees}}, Open Unrealized {{open}}.',
      { trade: tradeStr, funding: fundingStr, fees: feesStr, open: openStr }
    )}`;
  }

  return `${lead} ${t(
    'hedgePro.hedgePerformance.executive.diagnostic.driversRealized',
    'Drivers: Trade PnL {{trade}}, Funding {{funding}}, Fees {{fees}}.',
    { trade: tradeStr, funding: fundingStr, fees: feesStr }
  )}`;
}

interface ScenarioCardProps {
  title: string;
  subtitle?: string;
  tag: string;
  tagClass?: string;
  icon: React.ReactNode;
  iconWrapClass: string;
  borderClass: string;
  usdPct: number | null;
  usdValue: number | null;
  usdDiff: number | null;
  coinPct: number | null;
  coinValue: number;
  coinDiff: number;
  coin: string;
  mask: (text: string) => string;
  t: TFunction;
}

function ScenarioExecutiveCard({
  title,
  subtitle,
  tag,
  tagClass = 'text-fg-muted',
  icon,
  iconWrapClass,
  borderClass,
  usdPct,
  usdValue,
  usdDiff,
  coinPct,
  coinValue,
  coinDiff,
  coin,
  mask,
  t,
}: ScenarioCardProps) {
  const usdTone = getSignedTone(usdPct, 'text-fg');
  const usdDiffTone = getSignedTone(usdDiff);
  const coinTone = getSignedCoinTone(coinDiff, 'text-fg');
  const coinDiffTone = getSignedCoinTone(coinDiff);

  return (
    <article
      className={`h-full bg-surface rounded-xl border ${borderClass} p-5 flex flex-col justify-between gap-4`}
    >
      <header className="flex items-start justify-between gap-3 pb-3.5 border-b border-line/60">
        <div className="flex items-center gap-3 min-w-0">
          <span
            className={`inline-flex items-center justify-center w-9 h-9 rounded-lg shrink-0 ${iconWrapClass}`}
          >
            {icon}
          </span>
          <div className="min-w-0">
            <h4 className="text-sm font-semibold text-fg leading-snug">{title}</h4>
            {subtitle && (
              <p className="text-xs text-fg-muted leading-snug truncate">{subtitle}</p>
            )}
          </div>
        </div>
        <span className={`text-[11px] font-medium whitespace-nowrap shrink-0 pt-0.5 ${tagClass}`}>
          {tag}
        </span>
      </header>

      <div className="grid grid-cols-2 gap-3">
        {/* USD Change Sub-Panel */}
        <div className="p-3.5 rounded-lg bg-elevated/60 flex flex-col gap-1 min-w-0">
          <span className="text-[11px] font-medium text-fg-muted">
            {t('hedgePro.hedgePerformance.executive.usdChangeLabel', 'USD Change')}
          </span>
          <span className={`text-xl font-bold font-mono tabular-nums tracking-tight ${usdTone}`}>
            {formatSignedPct(usdPct)}
          </span>
          <span className="text-sm font-semibold font-mono tabular-nums text-fg truncate">
            {mask(formatUsdAmount(usdValue))}
          </span>
          <span className={`text-[11px] font-mono tabular-nums truncate ${usdDiffTone}`}>
            {mask(formatUsdAmount(usdDiff, true))}{' '}
            {t('hedgePro.hedgePerformance.executive.vsInitialShort', 'vs. initial')}
          </span>
        </div>

        {/* Asset Change Sub-Panel */}
        <div className="p-3.5 rounded-lg bg-elevated/60 flex flex-col gap-1 min-w-0">
          <span className="text-[11px] font-medium text-fg-muted">
            {t('hedgePro.hedgePerformance.executive.coinChangeLabel', 'Asset Change')}
          </span>
          <span className={`text-xl font-bold font-mono tabular-nums tracking-tight ${coinTone}`}>
            {formatSignedPct(coinPct)}
          </span>
          <span className="text-sm font-semibold font-mono tabular-nums text-fg truncate">
            {mask(`${formatCoinAmount(coinValue, 6)} ${coin}`)}
          </span>
          <span className={`text-[11px] font-mono tabular-nums truncate ${coinDiffTone}`}>
            {mask(`${formatCoinAmount(coinDiff, 6, true)} ${coin}`)}{' '}
            {t('hedgePro.hedgePerformance.executive.vsInitialShort', 'vs. initial')}
          </span>
        </div>
      </div>
    </article>
  );
}

interface TargetPriceChildCardProps {
  title: string;
  tag: string;
  analysis: BreakEvenAnalysis;
  initialPriceUsd: number | null;
  currentPriceUsd: number | null;
  isHighlighted?: boolean;
  depletionPriceUsd?: number | null;
  t: TFunction;
}

function TargetPriceChildCard({
  title,
  tag,
  analysis,
  initialPriceUsd,
  currentPriceUsd,
  isHighlighted = false,
  depletionPriceUsd = null,
  t,
}: TargetPriceChildCardProps) {
  const vsInitialPct =
    analysis.priceUsd !== null && initialPriceUsd !== null && initialPriceUsd > 0
      ? ((analysis.priceUsd - initialPriceUsd) / initialPriceUsd) * 100
      : null;

  // Higher required recovery price vs. initial means hedge lost USD efficiency (danger); lower means gain (success)
  const metaTone =
    vsInitialPct === null || Math.abs(vsInitialPct) < 0.005
      ? 'text-fg-muted'
      : vsInitialPct > 0
        ? 'text-danger'
        : 'text-success';

  const renderHero = () => {
    switch (analysis.status) {
      case 'reachable':
      case 'reachable-inverse':
        return (
          <span
            className={`text-2xl font-bold font-mono tabular-nums tracking-tight ${
              isHighlighted ? 'text-accent' : 'text-fg'
            }`}
          >
            {formatPriceUsd(analysis.priceUsd)}
          </span>
        );
      case 'price-invariant':
        return (
          <span className="text-sm font-semibold text-accent">
            {t(
              'hedgePro.hedgePerformance.executive.breakEven.priceInvariant',
              '100% USD-locked (Price-Invariant)'
            )}
          </span>
        );
      case 'protected-above':
        return (
          <span className="text-sm font-semibold text-success">
            {t(
              'hedgePro.hedgePerformance.executive.breakEven.protectedAbove',
              'Protected at all spot levels'
            )}
          </span>
        );
      case 'unreachable':
        return (
          <span className="text-sm font-semibold text-warning">
            {t(
              'hedgePro.hedgePerformance.executive.breakEven.unreachable',
              'Requires upside beyond inverse cap'
            )}
          </span>
        );
      case 'unavailable':
      default:
        return (
          <span className="text-2xl font-bold font-mono text-fg-muted">
            {t('hedgePro.hedgePerformance.executive.breakEven.unavailable', '--')}
          </span>
        );
    }
  };

  const renderComparisonLine = () => {
    if (analysis.status === 'reachable' || analysis.status === 'reachable-inverse') {
      return (
        <span className={`text-xs font-mono tabular-nums ${metaTone}`}>
          {formatSignedPct(vsInitialPct)}{' '}
          {t('hedgePro.hedgePerformance.executive.vsInitialShort', 'vs. initial')} ·{' '}
          {formatSignedPct(analysis.distanceFromCurrentPct)}{' '}
          {t('hedgePro.hedgePerformance.executive.vsCurrentShort', 'vs. current')} (
          {formatPriceCompact(currentPriceUsd)})
          {analysis.status === 'reachable-inverse' &&
            ` · ${t('hedgePro.hedgePerformance.executive.breakEven.inverseDrop', 'drop target')}`}
        </span>
      );
    }
    if (analysis.isAlreadyReached && analysis.status !== 'unavailable') {
      return (
        <span className="text-xs font-medium text-success">
          {t('hedgePro.hedgePerformance.executive.breakEven.reached', 'At or above target')}
        </span>
      );
    }
    return <span className="text-xs text-fg-muted">--</span>;
  };

  return (
    <div
      className={`p-4 rounded-lg bg-elevated/60 border ${
        isHighlighted ? 'border-accent/60' : 'border-line/70'
      } flex flex-col justify-between gap-3`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className={`text-xs font-semibold ${isHighlighted ? 'text-accent' : 'text-fg'}`}>
          {title}
        </span>
        <span
          className={`text-[11px] font-medium whitespace-nowrap shrink-0 ${
            isHighlighted ? 'text-accent' : 'text-fg-muted'
          }`}
        >
          {tag}
        </span>
      </div>
      <div>{renderHero()}</div>
      <div className="flex flex-col gap-1.5">
        {renderComparisonLine()}
        {depletionPriceUsd !== null && (
          <AppTooltip
            description={t(
              'hedgePro.hedgePerformance.executive.breakEven.depletionTooltip',
              'Theoretical spot price where projected Coin-M inverse losses consume 100% of available coin collateral (-L_usd / K_coin). Real exchange liquidation happens earlier due to maintenance margin and fees.'
            )}
          >
            <span className="inline-flex items-center gap-1 text-[11px] font-mono tabular-nums text-warning cursor-help w-fit border-b border-dashed border-warning/40">
              <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span>
                {t(
                  'hedgePro.hedgePerformance.executive.breakEven.depletionNote',
                  'Est. depletion: {{price}}',
                  { price: formatPriceUsd(depletionPriceUsd) }
                )}
              </span>
            </span>
          </AppTooltip>
        )}
      </div>
    </div>
  );
}

export const HedgePerformanceExecutiveCard = React.memo(function HedgePerformanceExecutiveCard({
  summary,
  openPositionsNotice,
  isPrivateMode,
  isLoading = false,
  onRefreshCurrentPrice,
  isRefreshingPrice = false,
}: Props) {
  const { t } = useTranslation();
  const mask = (text: string) => (isPrivateMode ? '****' : text);

  const metrics = useMemo(
    () => computeHedgeExecutiveMetrics({ summary, openPositionsNotice }),
    [summary, openPositionsNotice]
  );

  const primaryVerdict = getTierPresentation(metrics.primaryVerdictTier, t);
  const PrimaryIcon = primaryVerdict.Icon;

  const coin = metrics.coin;
  const preferredBreakEvenPrice =
    (metrics.hasOpenPositions
      ? metrics.breakEvenWithOpen.priceUsd
      : metrics.breakEvenRealized.priceUsd) ?? metrics.breakEvenRealized.priceUsd;

  const diagnosticText = getQuantitativeDiagnostic(metrics, summary, mask, t);

  const realizedAssetPct =
    metrics.hold.coin > 0 ? (metrics.realized.alphaCoin / metrics.hold.coin) * 100 : null;
  const withOpenAssetPct =
    metrics.hold.coin > 0 ? (metrics.withOpenPositions.alphaCoin / metrics.hold.coin) * 100 : null;

  const durationText = metrics.isSingleDayHourly
    ? t('hedgePro.hedgePerformance.executive.hoursCount', '{{count}}h UTC', {
        count: metrics.durationHours ?? 24,
      })
    : t('hedgePro.hedgePerformance.executive.daysCount', '{{count}} day(s)', {
        count: metrics.durationDays,
      });

  if (isLoading) {
    const isHourly = summary.granularity === 'hourly';
    const loadingText = isHourly
      ? t('hedgePro.hedgePerformance.loadingHourlyPrices', 'Fetching 1H UTC prices...')
      : t('hedgePro.hedgePerformance.loadingPrices', 'Fetching daily UTC prices...');

    return (
      <section
        aria-labelledby="executive-summary-heading"
        aria-busy="true"
        role="status"
        data-testid="executive-summary-loading"
        className="space-y-4"
      >
        {/* Header skeleton */}
        <header className="space-y-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <h3 id="executive-summary-heading" className="text-base font-semibold text-fg">
              {t('hedgePro.hedgePerformance.executive.title', 'Executive Hedge Summary')}
            </h3>
            <span className="inline-flex items-center gap-1.5 text-xs text-accent">
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
              <span>{loadingText}</span>
            </span>
          </div>
          <div className="bg-surface border border-line rounded-xl px-5 py-3.5 flex flex-col gap-2.5 motion-safe:animate-pulse">
            <div className="h-5 w-72 max-w-full bg-line/70 rounded" />
            <div className="border-t border-line/60 pt-2.5">
              <div className="h-5 w-80 max-w-full bg-line/70 rounded" />
            </div>
          </div>
        </header>

        {/* Row 1: 3 Scenario Card Skeletons */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-stretch motion-safe:animate-pulse">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="bg-surface rounded-xl border border-line p-5 flex flex-col justify-between gap-4"
            >
              <div className="flex items-start justify-between gap-3 pb-3.5 border-b border-line/60">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-line/70 shrink-0" />
                  <div className="space-y-1.5">
                    <div className="h-4 w-32 bg-line rounded" />
                    <div className="h-3 w-24 bg-line/60 rounded" />
                  </div>
                </div>
                <div className="h-3 w-16 bg-line/60 rounded" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                {[0, 1].map((col) => (
                  <div key={col} className="p-3.5 rounded-lg bg-elevated/60 space-y-2">
                    <div className="h-3 w-16 bg-line/60 rounded" />
                    <div className="h-7 w-20 bg-line rounded" />
                    <div className="h-4 w-24 bg-line/80 rounded" />
                    <div className="h-3 w-20 bg-line/50 rounded" />
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        {/* Row 2: Target Price Skeleton */}
        <div className="bg-surface rounded-xl border border-line p-5 flex flex-col gap-4 motion-safe:animate-pulse">
          <div className="flex items-center justify-between gap-3 pb-3.5 border-b border-line/60">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-line/70 shrink-0" />
              <div className="space-y-1.5">
                <div className="h-5 w-56 bg-line rounded" />
                <div className="h-3.5 w-64 bg-line/60 rounded" />
              </div>
            </div>
            <div className="h-3 w-16 bg-line/60 rounded" />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="p-4 rounded-lg bg-elevated/60 border border-line/70 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="h-3.5 w-32 bg-line/70 rounded" />
                  <div className="h-3 w-14 bg-line/50 rounded" />
                </div>
                <div className="h-7 w-32 bg-line rounded" />
                <div className="h-3 w-44 bg-line/60 rounded" />
              </div>
            ))}
          </div>
        </div>

        {/* Row 3: Proportional Comparison Skeleton */}
        <div className="bg-surface rounded-xl border border-line p-5 flex flex-col gap-4 motion-safe:animate-pulse">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div className="h-5 w-64 bg-line rounded" />
            <div className="h-4 w-56 bg-line/70 rounded" />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {[0, 1].map((col) => (
              <div key={col} className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="h-3.5 w-32 bg-line/70 rounded" />
                  <div className="h-3.5 w-40 bg-line/60 rounded" />
                </div>
                {[0, 1, 2].map((row) => (
                  <div key={row} className="flex items-center gap-3">
                    <div className="h-3 w-24 bg-line/60 rounded" />
                    <div className="flex-1 h-3.5 rounded-full bg-elevated overflow-hidden">
                      <div className="h-full w-3/4 bg-line/70 rounded-full" />
                    </div>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>

        {/* Row 4: Always-visible Simulator & Matrix Skeleton */}
        <div className="bg-surface rounded-xl border border-line p-5 space-y-4 motion-safe:animate-pulse">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3 border-b border-line/60">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-line/70 shrink-0" />
              <div className="space-y-1.5">
                <div className="h-4 w-48 bg-line rounded" />
                <div className="h-3 w-64 bg-line/60 rounded" />
              </div>
            </div>
            <div className="h-8 w-52 bg-line/60 rounded-lg" />
          </div>
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            <div className="h-16 bg-elevated/60 rounded-lg" />
            <div className="h-16 bg-elevated/60 rounded-lg" />
          </div>
          <div className="space-y-2 pt-2">
            {[0, 1, 2, 3, 4, 5, 6].map((row) => (
              <div key={row} className="h-9 bg-elevated/50 rounded" />
            ))}
          </div>
        </div>
      </section>
    );
  }

  // Proportional bar scaling
  const holdUsdVal = Math.max(0, metrics.hold.usd ?? 0);
  const realUsdVal = Math.max(0, metrics.realized.usd ?? 0);
  const openUsdVal = Math.max(0, metrics.withOpenPositions.usd ?? 0);
  const maxUsd = Math.max(holdUsdVal, realUsdVal, openUsdVal, 1);

  const holdCoinVal = Math.max(0, metrics.hold.coin);
  const realCoinVal = Math.max(0, metrics.realized.coin);
  const openCoinVal = Math.max(0, metrics.withOpenPositions.coin);
  const maxCoin = Math.max(holdCoinVal, realCoinVal, openCoinVal, 0.000001);

  return (
    <section aria-labelledby="executive-summary-heading" className="space-y-4">
      {/* Executive Header matching Modelo 1E */}
      <header className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1.5">
          <h3 id="executive-summary-heading" className="text-base font-semibold text-fg">
            {t('hedgePro.hedgePerformance.executive.title', 'Executive Hedge Summary')}
          </h3>
          {metrics.hasExternalFlows && (
            <p className="text-xs font-mono tabular-nums text-fg-muted">
              {t('hedgePro.hedgePerformance.executive.externalFlows', 'External Flows (Adj.)')}: +
              {mask(formatCoinAmount(metrics.depositsCoin, 6))} / -
              {mask(formatCoinAmount(metrics.withdrawalsCoin, 6))} {coin}
            </p>
          )}
        </div>

        {/* Dedicated prominent Period & Asset Change block */}
        <div
          data-testid="executive-period-asset-banner"
          className="bg-surface border border-line rounded-xl px-5 py-3.5 flex flex-col gap-2.5"
        >
          {/* Line 1: Period */}
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span className="inline-flex items-center gap-2 text-xs font-medium text-fg-muted shrink-0">
              <Calendar className="w-4 h-4 text-accent shrink-0" aria-hidden="true" />
              <span>{t('hedgePro.hedgePerformance.executive.periodLabel', 'Period')}:</span>
            </span>
            <span className="text-sm font-semibold font-mono tabular-nums text-fg">
              {metrics.startDateKey} → {metrics.endDateKey}
            </span>
            <span className="text-xs font-mono tabular-nums text-fg-muted">
              ({durationText})
            </span>
          </div>

          {/* Line 2: Asset Change */}
          <div className="border-t border-line/60 pt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span className="inline-flex items-center gap-2 text-xs font-medium text-fg-muted shrink-0">
              <TrendingUp className="w-4 h-4 text-accent shrink-0" aria-hidden="true" />
              <span>{t('hedgePro.hedgePerformance.executive.assetChangeLabel', 'Asset Change')}:</span>
            </span>
            <span className="text-sm font-semibold font-mono tabular-nums text-fg">
              {coin} {formatPriceUsd(metrics.initialPriceUsd)} →{' '}
              {formatPriceUsd(metrics.currentPriceUsd)}
            </span>
            <span
              className={`text-sm font-semibold font-mono tabular-nums ${getSignedTone(
                metrics.assetPriceChangePct
              )}`}
            >
              ({formatSignedPct(metrics.assetPriceChangePct)})
            </span>
          </div>
        </div>
      </header>

      {/* Row 1: 3 Executive Scenario Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-stretch">
        {/* Card 1: Hold Only */}
        <ScenarioExecutiveCard
          title={t('hedgePro.hedgePerformance.executive.holdOnlyShort', 'Hold Only')}
          subtitle={t(
            'hedgePro.hedgePerformance.executive.holdSubtitle',
            '100% Direct Asset Exposure'
          )}
          tag={t('hedgePro.hedgePerformance.executive.benchmarkTag', 'Benchmark')}
          icon={<Wallet className="w-4 h-4" aria-hidden="true" />}
          iconWrapClass="bg-elevated text-fg-muted"
          borderClass="border-line"
          usdPct={metrics.hold.vsInitialUsdPct}
          usdValue={metrics.hold.usd}
          usdDiff={metrics.hold.vsInitialUsd}
          coinPct={0}
          coinValue={metrics.hold.coin}
          coinDiff={0}
          coin={coin}
          mask={mask}
          t={t}
        />

        {/* Card 2: With Hedge (realized only) */}
        <ScenarioExecutiveCard
          title={t(
            'hedgePro.hedgePerformance.executive.realizedShort',
            'With Hedge (realized only)'
          )}
          subtitle={t(
            'hedgePro.hedgePerformance.executive.realizedSubtitle',
            'Settled ledger balance (no unrealized)'
          )}
          tag={t('hedgePro.hedgePerformance.executive.realizedTag', 'Realized')}
          icon={<CheckCircle2 className="w-4 h-4" aria-hidden="true" />}
          iconWrapClass="bg-elevated text-fg"
          borderClass="border-line"
          usdPct={metrics.realized.vsInitialUsdPct}
          usdValue={metrics.realized.usd}
          usdDiff={metrics.realized.vsInitialUsd}
          coinPct={realizedAssetPct}
          coinValue={metrics.realized.coin}
          coinDiff={metrics.realized.alphaCoin}
          coin={coin}
          mask={mask}
          t={t}
        />

        {/* Card 3: With Hedge (incl. open positions) */}
        <ScenarioExecutiveCard
          title={t(
            'hedgePro.hedgePerformance.executive.withOpenShort',
            'With Hedge (incl. open positions)'
          )}
          subtitle={
            metrics.hasOpenPositions
              ? `${t(
                  'hedgePro.hedgePerformance.executive.openPositionsCount',
                  '{{count}} open position(s)',
                  { count: metrics.openPositionsCount }
                )} · ${
                  metrics.isLongOnly
                    ? t('hedgePro.hedgePerformance.executive.postureLongOnly', 'Long Only')
                    : metrics.isHedgeModeDualSide
                      ? metrics.isNetLong
                        ? t('hedgePro.hedgePerformance.executive.postureDualNetLong', 'Hedge Mode · Net Long')
                        : metrics.isOverHedgedShort
                          ? t(
                              'hedgePro.hedgePerformance.executive.postureDualOverHedged',
                              'Hedge Mode · Over-hedged ({{pct}}%)',
                              { pct: Math.round(metrics.actualRawShortCoveragePct) }
                            )
                          : metrics.isNetShort
                            ? t('hedgePro.hedgePerformance.executive.postureDualNetShort', 'Hedge Mode · Net Short')
                            : t('hedgePro.hedgePerformance.executive.postureDualNeutral', 'Hedge Mode · Neutral')
                      : metrics.isOverHedgedShort
                        ? t(
                            'hedgePro.hedgePerformance.executive.postureOverHedged',
                            'Over-hedged Short ({{pct}}%)',
                            { pct: Math.round(metrics.actualRawShortCoveragePct) }
                          )
                        : metrics.isNetShort
                          ? t('hedgePro.hedgePerformance.executive.postureShortHedge', 'Short Hedge')
                          : t('hedgePro.hedgePerformance.executive.postureNeutral', 'Neutral')
                }`
              : t('hedgePro.hedgePerformance.executive.noOpenPositionsShort', 'No open positions')
          }
          tag={t('hedgePro.hedgePerformance.executive.consolidatedTag', 'Consolidated')}
          tagClass="text-accent"
          icon={<Shield className="w-4 h-4" aria-hidden="true" />}
          iconWrapClass="bg-accent text-white"
          borderClass="border-accent/60"
          usdPct={metrics.withOpenPositions.vsInitialUsdPct}
          usdValue={metrics.withOpenPositions.usd}
          usdDiff={metrics.withOpenPositions.vsInitialUsd}
          coinPct={withOpenAssetPct}
          coinValue={metrics.withOpenPositions.coin}
          coinDiff={metrics.withOpenPositions.alphaCoin}
          coin={coin}
          mask={mask}
          t={t}
        />
      </div>

      {/* Row 2: Target Price to Recover Initial USD (Parent Card + 3 Child Cards) */}
      <div className="bg-surface rounded-xl border border-line p-5 flex flex-col gap-4">
        <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3.5 border-b border-line/60">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center justify-center w-10 h-10 rounded-lg bg-elevated text-accent shrink-0">
              <Target className="w-5 h-5" aria-hidden="true" />
            </span>
            <div>
              <AppTooltip
                description={t(
                  'hedgePro.hedgePerformance.executive.breakEven.tooltip',
                  'Exact asset price required for each scenario to equal your Initial Capital in USD, including distance from the current market price.'
                )}
              >
                <h4 className="text-base font-semibold text-fg cursor-help border-b border-dashed border-fg-muted/40 inline-block">
                  {t(
                    'hedgePro.hedgePerformance.executive.breakEven.recoverTitle',
                    'Target Price to Recover Initial USD'
                  )}
                </h4>
              </AppTooltip>
              <p className="text-xs text-fg-muted">
                {t(
                  'hedgePro.hedgePerformance.executive.breakEven.recoverSubtitle',
                  'Target {{coin}} price to recover initial {{amount}} in each scenario',
                  {
                    coin,
                    amount: mask(formatUsdAmount(metrics.initialUsd)),
                  }
                )}
              </p>
            </div>
          </div>

          <span className="text-xs font-medium text-fg-muted self-start sm:self-center whitespace-nowrap shrink-0">
            {t('hedgePro.hedgePerformance.executive.breakEvenTag', 'Break-Even')}
          </span>
        </header>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-stretch">
          <TargetPriceChildCard
            title={t('hedgePro.hedgePerformance.executive.holdOnlyShort', 'Hold Only')}
            tag={t('hedgePro.hedgePerformance.executive.benchmarkTag', 'Benchmark')}
            analysis={metrics.breakEvenHold}
            initialPriceUsd={metrics.initialPriceUsd}
            currentPriceUsd={metrics.currentPriceUsd}
            t={t}
          />
          <TargetPriceChildCard
            title={t(
              'hedgePro.hedgePerformance.executive.realizedShort',
              'With Hedge (realized only)'
            )}
            tag={t('hedgePro.hedgePerformance.executive.realizedTag', 'Realized')}
            analysis={metrics.breakEvenRealized}
            initialPriceUsd={metrics.initialPriceUsd}
            currentPriceUsd={metrics.currentPriceUsd}
            t={t}
          />
          <TargetPriceChildCard
            title={t(
              'hedgePro.hedgePerformance.executive.withOpenShort',
              'With Hedge (incl. open positions)'
            )}
            tag={t('hedgePro.hedgePerformance.executive.consolidatedTag', 'Consolidated')}
            analysis={metrics.breakEvenWithOpen}
            initialPriceUsd={metrics.initialPriceUsd}
            currentPriceUsd={metrics.currentPriceUsd}
            isHighlighted
            depletionPriceUsd={metrics.isNetLong ? metrics.theoreticalDepletionPriceUsd : null}
            t={t}
          />
        </div>
      </div>

      {/* Row 3: Proportional Comparison Card */}
      <div className="bg-surface rounded-xl border border-line p-5 flex flex-col gap-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2">
          <div className="space-y-0.5">
            <h4 className="text-base font-semibold text-fg">
              {t(
                'hedgePro.hedgePerformance.executive.proportionalTitle',
                'Proportional Comparison: Realized vs. Open vs. Hold'
              )}
            </h4>
            <p className="text-xs text-fg-muted leading-relaxed">{diagnosticText}</p>
          </div>

          <div
            data-testid="executive-primary-verdict"
            className="flex flex-wrap items-center lg:justify-end gap-x-2.5 gap-y-1 text-xs font-mono tabular-nums shrink-0"
          >
            <span className={`inline-flex items-center gap-1 font-sans font-semibold ${primaryVerdict.textClass}`}>
              <PrimaryIcon className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{primaryVerdict.label}</span>
            </span>
            <span className={`font-semibold ${getSignedTone(metrics.withOpenPositions.alphaUsd)}`}>
              {t('hedgePro.hedgePerformance.executive.totalImpact', 'Total impact')}:{' '}
              {mask(formatUsdAmount(metrics.withOpenPositions.alphaUsd, true))} (
              {formatSignedPct(withOpenAssetPct)} {coin})
            </span>
            <span className="text-line-strong" aria-hidden="true">
              ·
            </span>
            <span className="text-fg-muted">
              {t('hedgePro.hedgePerformance.executive.realizedImpact', 'Realized only')}:{' '}
              {mask(formatUsdAmount(metrics.realized.alphaUsd, true))} (
              {formatSignedPct(realizedAssetPct)} {coin})
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-1">
          {/* Proportional Bars: Final Equity in USD */}
          <div className="flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-fg">
                {t('hedgePro.hedgePerformance.executive.finalEquityUsd', 'Final Equity in USD')}
              </span>
              <span className="font-mono tabular-nums text-fg-muted">
                {mask(
                  `${formatUsdShort(metrics.hold.usd)} | ${formatUsdShort(
                    metrics.realized.usd
                  )} | ${formatUsdShort(metrics.withOpenPositions.usd)}`
                )}
              </span>
            </div>

            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-3">
                <span className="w-24 text-xs text-fg-muted shrink-0">
                  {t('hedgePro.hedgePerformance.executive.holdOnlyShort', 'Hold Only')}
                </span>
                <div className="flex-1 h-3.5 rounded-full bg-elevated overflow-hidden">
                  <div
                    className="h-full bg-fg-muted/55 rounded-full transition-all duration-200"
                    style={{ width: `${(holdUsdVal / maxUsd) * 100}%` }}
                  />
                </div>
              </div>
              <div className="flex items-center gap-3">
                <span className="w-24 text-xs text-fg-muted shrink-0">
                  {t('hedgePro.hedgePerformance.executive.realizedCompact', 'Realized Only')}
                </span>
                <div className="flex-1 h-3.5 rounded-full bg-elevated overflow-hidden">
                  <div
                    className="h-full bg-fg-muted rounded-full transition-all duration-200"
                    style={{ width: `${(realUsdVal / maxUsd) * 100}%` }}
                  />
                </div>
              </div>
              <div className="flex items-center gap-3">
                <span className="w-24 text-xs font-medium text-accent shrink-0">
                  {t('hedgePro.hedgePerformance.executive.inclOpenCompact', 'Incl. Open')}
                </span>
                <div className="flex-1 h-3.5 rounded-full bg-elevated overflow-hidden">
                  <div
                    className="h-full bg-accent rounded-full transition-all duration-200"
                    style={{ width: `${(openUsdVal / maxUsd) * 100}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Proportional Bars: Final Asset Balance (Coin) */}
          <div className="flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-fg">
                {t(
                  'hedgePro.hedgePerformance.executive.finalBalanceCoin',
                  'Final Asset Balance ({{coin}})',
                  { coin }
                )}
              </span>
              <span className="font-mono tabular-nums text-fg-muted">
                {mask(
                  `${formatCoinAmount(metrics.hold.coin, 4)} | ${formatCoinAmount(
                    metrics.realized.coin,
                    4
                  )} | ${formatCoinAmount(metrics.withOpenPositions.coin, 4)} ${coin}`
                )}
              </span>
            </div>

            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-3">
                <span className="w-24 text-xs text-fg-muted shrink-0">
                  {t('hedgePro.hedgePerformance.executive.holdOnlyShort', 'Hold Only')}
                </span>
                <div className="flex-1 h-3.5 rounded-full bg-elevated overflow-hidden">
                  <div
                    className="h-full bg-fg-muted/55 rounded-full transition-all duration-200"
                    style={{ width: `${(holdCoinVal / maxCoin) * 100}%` }}
                  />
                </div>
              </div>
              <div className="flex items-center gap-3">
                <span className="w-24 text-xs text-fg-muted shrink-0">
                  {t('hedgePro.hedgePerformance.executive.realizedCompact', 'Realized Only')}
                </span>
                <div className="flex-1 h-3.5 rounded-full bg-elevated overflow-hidden">
                  <div
                    className="h-full bg-fg-muted rounded-full transition-all duration-200"
                    style={{ width: `${(realCoinVal / maxCoin) * 100}%` }}
                  />
                </div>
              </div>
              <div className="flex items-center gap-3">
                <span className="w-24 text-xs font-medium text-accent shrink-0">
                  {t('hedgePro.hedgePerformance.executive.inclOpenCompact', 'Incl. Open')}
                </span>
                <div className="flex-1 h-3.5 rounded-full bg-elevated overflow-hidden">
                  <div
                    className="h-full bg-accent rounded-full transition-all duration-200"
                    style={{ width: `${(openCoinVal / maxCoin) * 100}%` }}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Always-visible Future Price Simulator & Scenario Matrix */}
      <HedgeFutureSimulator
        metrics={metrics}
        isPrivateMode={isPrivateMode}
        preferredBreakEvenPrice={preferredBreakEvenPrice}
        onRefreshCurrentPrice={onRefreshCurrentPrice}
        isRefreshingPrice={isRefreshingPrice}
      />
    </section>
  );
});
