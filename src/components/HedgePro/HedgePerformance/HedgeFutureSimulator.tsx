import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Minus,
  RotateCcw,
  Shield,
  SlidersHorizontal,
  TrendingUp,
} from 'lucide-react';
import {
  buildHedgeScenarioMatrix,
  computeActualShortCoverage,
  simulateHedgeFuturePrice,
  type AlphaVerdictTier,
  type HedgeExecutiveMetrics,
} from '../../../utils/hedgeExecutiveEngine';
import { formatCoinAmount, formatUsdAmount } from './hedgePerformanceFormatters';

interface HedgeFutureSimulatorProps {
  metrics: HedgeExecutiveMetrics;
  isPrivateMode: boolean;
  preferredBreakEvenPrice: number | null;
  onRefreshCurrentPrice?: () => void;
  isRefreshingPrice?: boolean;
}

const SHOCK_PRESETS = [-30, -20, -10, 10, 20, 30] as const;
const COVERAGE_PRESETS = [0, 25, 50, 75, 100] as const;

function formatPriceUsd(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return '--';
  const abs = Math.abs(val);
  const maxFrac = abs > 0 && abs < 10 ? 4 : 2;
  return `$${val.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: maxFrac,
  })}`;
}

function formatInputPrice(val: number | null): string {
  if (val === null || !Number.isFinite(val) || val <= 0) return '';
  const decimals = val < 10 ? 4 : 2;
  return Number(val.toFixed(decimals)).toString();
}

function formatSignedPct(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return '--';
  const safe = Math.abs(val) < 0.005 ? 0 : val;
  const sign = safe > 0 ? '+' : '';
  return `${sign}${safe.toFixed(2)}%`;
}

function formatUnsignedOrSignedPct(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return '--';
  const safe = Math.abs(val) < 0.005 ? 0 : val;
  if (safe === 0) return '0.00%';
  return `${safe > 0 ? '+' : ''}${safe.toFixed(2)}%`;
}

function getSignedTone(val: number | null, neutralClass = 'text-fg-muted'): string {
  if (val === null || !Number.isFinite(val) || Math.abs(val) < 0.005) return neutralClass;
  return val > 0 ? 'text-success' : 'text-danger';
}

function getVerdictPresentation(tier: AlphaVerdictTier, t: ReturnType<typeof useTranslation>['t']) {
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

export const HedgeFutureSimulator = React.memo(function HedgeFutureSimulator({
  metrics,
  isPrivateMode,
  preferredBreakEvenPrice,
  onRefreshCurrentPrice,
  isRefreshingPrice = false,
}: HedgeFutureSimulatorProps) {
  const { t } = useTranslation();
  const mask = (text: string) => (isPrivateMode ? '****' : text);
  const coin = metrics.coin;

  const [targetPriceInput, setTargetPriceInput] = useState<string>(() =>
    formatInputPrice(metrics.currentPriceUsd)
  );
  const [includeOpenPositions, setIncludeOpenPositions] = useState<boolean>(
    metrics.hasOpenPositions
  );
  const [coverageMode, setCoverageMode] = useState<'actual' | 'custom'>(() =>
    metrics.hasOpenPositions ? 'actual' : 'custom'
  );

  const actualCoverage = useMemo(
    () => computeActualShortCoverage(metrics, includeOpenPositions),
    [metrics, includeOpenPositions]
  );

  const [customShortPct, setCustomShortPct] = useState<number>(() =>
    metrics.hasOpenPositions ? actualCoverage.pct : 0
  );

  useEffect(() => {
    setTargetPriceInput(formatInputPrice(metrics.currentPriceUsd));
  }, [metrics.coin, metrics.currentPriceUsd]);

  useEffect(() => {
    setIncludeOpenPositions(metrics.hasOpenPositions);
    setCoverageMode(metrics.hasOpenPositions ? 'actual' : 'custom');
  }, [metrics.coin, metrics.hasOpenPositions]);

  useEffect(() => {
    if (coverageMode === 'actual') {
      setCustomShortPct(actualCoverage.pct);
    }
  }, [coverageMode, actualCoverage.pct]);

  const parsedTargetPrice = useMemo(() => {
    const normalized = targetPriceInput.replace(/,/g, '.').trim();
    const num = Number(normalized);
    return Number.isFinite(num) && num > 0 ? num : 0;
  }, [targetPriceInput]);

  // Only pass customShortCoveragePct when user explicitly enters custom coverage mode
  const activeCustomShortPct = coverageMode === 'custom' ? customShortPct : null;

  const simulation = useMemo(
    () =>
      simulateHedgeFuturePrice({
        metrics,
        targetPriceUsd: parsedTargetPrice,
        includeOpenPositions,
        customShortCoveragePct: activeCustomShortPct,
      }),
    [metrics, parsedTargetPrice, includeOpenPositions, activeCustomShortPct]
  );

  const matrixRows = useMemo(
    () =>
      buildHedgeScenarioMatrix({
        metrics,
        includeOpenPositions,
        customShortCoveragePct: activeCustomShortPct,
        simulatedPriceUsd: parsedTargetPrice > 0 ? parsedTargetPrice : null,
      }),
    [metrics, includeOpenPositions, activeCustomShortPct, parsedTargetPrice]
  );

  const simVerdict = getVerdictPresentation(simulation.projectedVerdictTier, t);
  const SimIcon = simVerdict.Icon;

  const displayedCoveragePct =
    coverageMode === 'custom' ? customShortPct : actualCoverage.pct;

  const sliderEquityUsd = actualCoverage.equityUsd;
  const simulatedProtectedUsd =
    coverageMode === 'custom'
      ? sliderEquityUsd * (customShortPct / 100)
      : actualCoverage.protectedUsd;
  const simulatedExposedUsd = Math.max(0, sliderEquityUsd - simulatedProtectedUsd);

  const handleApplyShockPct = (pct: number) => {
    if (metrics.currentPriceUsd === null || metrics.currentPriceUsd <= 0) return;
    const shocked = metrics.currentPriceUsd * (1 + pct / 100);
    setTargetPriceInput(formatInputPrice(shocked));
  };

  const handleCoverageChange = (value: number) => {
    const clamped = Math.min(100, Math.max(0, Math.round(value)));
    setCustomShortPct(clamped);
    setCoverageMode('custom');
  };

  const handleSwitchToActual = () => {
    setCoverageMode('actual');
    setCustomShortPct(actualCoverage.pct);
  };

  const handleIncludeOpenToggle = (checked: boolean) => {
    setIncludeOpenPositions(checked);
    if (!checked && coverageMode === 'actual') {
      // Preserve clean realized-only baseline when open positions are excluded
      setCustomShortPct(0);
    }
  };

  const anchorLabelPrice =
    metrics.initialPriceUsd !== null && metrics.initialPriceUsd > 0
      ? metrics.initialPriceUsd
      : metrics.currentPriceUsd;

  return (
    <div
      id="executive-future-playground"
      className="bg-surface border border-line rounded-xl overflow-hidden"
    >
      {/* Header */}
      <div className="p-5 pb-4 border-b border-line/60 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <span className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-elevated text-accent shrink-0 mt-0.5">
            <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
          </span>
          <div className="min-w-0 space-y-0.5">
            <h4 className="text-base font-semibold text-fg leading-snug">
              {t(
                'hedgePro.hedgePerformance.executive.playground.toggle',
                'Future Price Simulator'
              )}
            </h4>
            <p className="text-xs text-fg-muted leading-relaxed">
              {t(
                'hedgePro.hedgePerformance.executive.playground.subtitle',
                'Stress-test future {{coin}} prices and simulate 0% to 100% protected short coverage.',
                { coin }
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {metrics.hasOpenPositions && (
            <div
              role="group"
              aria-label={t(
                'hedgePro.hedgePerformance.executive.playground.modeLabel',
                'Simulation Mode'
              )}
              className="inline-flex items-center gap-1 p-1 bg-elevated border border-line rounded-lg"
            >
              <button
                type="button"
                onClick={handleSwitchToActual}
                aria-pressed={coverageMode === 'actual'}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 ${
                  coverageMode === 'actual'
                    ? 'bg-surface text-fg shadow-sm'
                    : 'text-fg-muted hover:text-fg'
                }`}
              >
                {t(
                  'hedgePro.hedgePerformance.executive.playground.modeActual',
                  'Actual Positions'
                )}
              </button>
              <button
                type="button"
                onClick={() => setCoverageMode('custom')}
                aria-pressed={coverageMode === 'custom'}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 ${
                  coverageMode === 'custom'
                    ? 'bg-surface text-fg shadow-sm'
                    : 'text-fg-muted hover:text-fg'
                }`}
              >
                {t(
                  'hedgePro.hedgePerformance.executive.playground.modeCustom',
                  'Custom Short %'
                )}
              </button>
            </div>
          )}

          <label className="inline-flex items-center gap-2 text-xs text-fg select-none cursor-pointer">
            <input
              type="checkbox"
              checked={includeOpenPositions}
              disabled={!metrics.hasOpenPositions}
              onChange={(e) => handleIncludeOpenToggle(e.target.checked)}
              className="w-4 h-4 rounded border-line accent-accent cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
            />
            <span className={metrics.hasOpenPositions ? 'text-fg whitespace-nowrap' : 'text-fg-muted whitespace-nowrap'}>
              {metrics.hasOpenPositions
                ? t(
                    'hedgePro.hedgePerformance.executive.playground.includeOpenPositions',
                    'Include open Coin-M positions ({{count}})',
                    { count: metrics.openPositionsCount }
                  )
                : t(
                    'hedgePro.hedgePerformance.executive.playground.noOpenPositionsToggle',
                    'No open Coin-M positions to simulate'
                  )}
            </span>
          </label>
        </div>
      </div>

      {/* Controls Grid: Price Input + Short Protection Slider */}
      <div className="px-5 py-4 border-b border-line/60 grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left: Target Price Controls */}
        <div className="xl:col-span-6 space-y-2.5">
          <div className="flex flex-wrap items-end gap-2.5">
            <label className="space-y-1 block">
              <span className="block text-xs font-medium text-fg-muted">
                {t(
                  'hedgePro.hedgePerformance.executive.playground.inputLabel',
                  'Target Future {{coin}} Price (USD)',
                  { coin }
                )}
              </span>
              <div className="relative flex items-center">
                <span className="absolute left-3 text-xs font-mono text-fg-muted pointer-events-none">
                  $
                </span>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={targetPriceInput}
                  onChange={(e) => setTargetPriceInput(e.target.value)}
                  aria-label={t(
                    'hedgePro.hedgePerformance.executive.playground.inputLabel',
                    'Target Future {{coin}} Price (USD)',
                    { coin }
                  )}
                  className="w-40 pl-6 pr-3 py-1.5 text-sm font-mono tabular-nums bg-elevated border border-line rounded-lg text-fg focus:outline-none focus:ring-2 focus:ring-accent/50"
                />
              </div>
            </label>

            <div className="flex flex-wrap items-center gap-1.5">
              {preferredBreakEvenPrice !== null && (
                <button
                  type="button"
                  onClick={() => setTargetPriceInput(formatInputPrice(preferredBreakEvenPrice))}
                  className="px-2.5 py-1.5 text-xs font-medium bg-elevated border border-accent/40 text-accent rounded-lg hover:bg-accent/10 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  {t('hedgePro.hedgePerformance.executive.playground.breakEvenBtn', 'Break-Even')}
                </button>
              )}

              <button
                type="button"
                disabled={
                  (metrics.currentPriceUsd === null && !onRefreshCurrentPrice) || isRefreshingPrice
                }
                aria-busy={isRefreshingPrice || undefined}
                onClick={() => {
                  if (metrics.currentPriceUsd !== null) {
                    setTargetPriceInput(formatInputPrice(metrics.currentPriceUsd));
                  }
                  onRefreshCurrentPrice?.();
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs bg-elevated border border-line text-fg-muted rounded-lg hover:text-fg hover:bg-line/50 transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <RotateCcw
                  className={`w-3 h-3 shrink-0 ${isRefreshingPrice ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>
                  {t('hedgePro.hedgePerformance.executive.playground.resetBtn', 'Current')}
                </span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {SHOCK_PRESETS.map((pct) => {
              const label = pct > 0 ? `+${pct}%` : `${pct}%`;
              const isSelected =
                simulation.isValid &&
                simulation.priceChangeFromCurrentPct !== null &&
                Math.abs(simulation.priceChangeFromCurrentPct - pct) < 0.05;
              return (
                <button
                  key={pct}
                  type="button"
                  disabled={metrics.currentPriceUsd === null || metrics.currentPriceUsd <= 0}
                  onClick={() => handleApplyShockPct(pct)}
                  className={`px-2.5 py-1 text-xs font-mono tabular-nums rounded-md border transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-45 disabled:cursor-not-allowed ${
                    isSelected
                      ? 'bg-accent/15 border-accent/60 text-accent font-semibold'
                      : 'bg-elevated border-line text-fg hover:bg-line/50'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: 0% to 100% Short Coverage Slider */}
        <div className="xl:col-span-6 space-y-2.5 xl:border-l xl:border-line/60 xl:pl-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <label
              htmlFor="short-coverage-slider"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-fg-muted"
            >
              <Shield className="w-3.5 h-3.5 text-accent shrink-0" aria-hidden="true" />
              <span>
                {t(
                  'hedgePro.hedgePerformance.executive.playground.shortCoverageLabel',
                  'Short Protection Coverage'
                )}
              </span>
            </label>
            <div className="flex items-baseline gap-2 text-xs font-mono tabular-nums">
              <span className="text-sm font-bold text-fg">{displayedCoveragePct}%</span>
              <span className="text-fg-muted">
                {t(
                  'hedgePro.hedgePerformance.executive.playground.protectedShort',
                  'Protected'
                )}
                : {mask(formatUsdAmount(simulatedProtectedUsd))}
              </span>
              <span className="text-line-strong hidden sm:inline" aria-hidden="true">
                ·
              </span>
              <span className="text-fg-muted hidden sm:inline">
                {t('hedgePro.hedgePerformance.executive.playground.exposedShort', 'Exposed')}:{' '}
                {mask(formatUsdAmount(simulatedExposedUsd))}
              </span>
            </div>
          </div>

          <input
            id="short-coverage-slider"
            type="range"
            min={0}
            max={100}
            step={1}
            value={displayedCoveragePct}
            onChange={(e) => handleCoverageChange(Number(e.target.value))}
            aria-label={t(
              'hedgePro.hedgePerformance.executive.playground.shortCoverageLabel',
              'Short Protection Coverage'
            )}
            aria-valuetext={`${displayedCoveragePct}%`}
            className="w-full h-2 rounded-lg appearance-none bg-elevated accent-accent cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {COVERAGE_PRESETS.map((pct) => {
                const isActive =
                  coverageMode === 'custom' && Math.round(customShortPct) === pct;
                return (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => handleCoverageChange(pct)}
                    className={`px-2 py-0.5 text-[11px] font-mono tabular-nums rounded-md border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      isActive
                        ? 'bg-accent/15 border-accent/60 text-accent font-semibold'
                        : 'bg-elevated border-line text-fg-muted hover:text-fg hover:bg-line/50'
                    }`}
                  >
                    {pct}%
                  </button>
                );
              })}
            </div>
            {metrics.hasOpenPositions && (
              <span
                className={`text-[11px] font-mono tabular-nums ${
                  metrics.isNetLong || metrics.isOverHedgedShort
                    ? 'text-warning'
                    : 'text-fg-muted'
                }`}
              >
                {metrics.isOverHedgedShort
                  ? t(
                      'hedgePro.hedgePerformance.executive.playground.actualOverHedgedHint',
                      'Actual: {{pct}}% · Over-hedged Short',
                      { pct: Math.round(metrics.actualRawShortCoveragePct) }
                    )
                  : metrics.isLongOnly
                    ? t(
                        'hedgePro.hedgePerformance.executive.playground.actualLongOnlyHint',
                        'Actual: 0% · Long Only (Directional)'
                      )
                    : metrics.isNetLong
                      ? t(
                          'hedgePro.hedgePerformance.executive.playground.actualNetLongHint',
                          'Actual: 0% · Net Long ({{amount}})',
                          { amount: mask(formatUsdAmount(metrics.netLongExposureUsd)) }
                        )
                      : metrics.isHedgeModeDualSide
                        ? t(
                            'hedgePro.hedgePerformance.executive.playground.actualDualNetShortHint',
                            'Actual: {{pct}}% · Hedge Mode (Net)',
                            { pct: actualCoverage.pct }
                          )
                        : t(
                            'hedgePro.hedgePerformance.executive.playground.actualCoverageHint',
                            'Actual: {{pct}}%',
                            { pct: actualCoverage.pct }
                          )}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Contextual Notice: Custom Short % replaces real Long / Hedge Mode / Over-hedge legs */}
      {coverageMode === 'custom' &&
        metrics.hasOpenPositions &&
        includeOpenPositions &&
        (metrics.hasLongPositions || metrics.isOverHedgedShort) && (
          <div className="px-5 py-2.5 border-b border-line/60 bg-elevated/45 flex items-start gap-2 text-xs text-fg-muted">
            <Shield className="w-3.5 h-3.5 text-accent shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              {t(
                'hedgePro.hedgePerformance.executive.playground.customOverridesOpenNote',
                'Custom Short % replaces your actual open Long / Hedge Mode / Over-hedge positions with a hypothetical Short lock at the current spot price.'
              )}
            </span>
          </div>
        )}

      {/* Contextual Warning: Net Long theoretical collateral depletion threshold */}
      {coverageMode === 'actual' &&
        includeOpenPositions &&
        metrics.theoreticalDepletionPriceUsd !== null &&
        simulation.isValid &&
        !simulation.isCoinDepleted && (
          <div className="px-5 py-2.5 border-b border-line/60 bg-warning/5 flex items-start gap-2 text-xs text-fg-muted">
            <AlertTriangle className="w-3.5 h-3.5 text-warning shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              {t(
                'hedgePro.hedgePerformance.executive.playground.netLongDepletionHint',
                'Net Long Coin-M exposure: projected collateral reaches zero around {{price}} (theoretical — real exchange liquidation occurs earlier due to maintenance margin and fees).',
                { price: formatPriceUsd(metrics.theoreticalDepletionPriceUsd) }
              )}
            </span>
          </div>
        )}

      {/* Coin Depletion Warning */}
      {simulation.isValid && simulation.isCoinDepleted && (
        <div
          role="alert"
          className="px-5 py-3 border-b border-danger/30 bg-danger/5 flex items-start gap-2 text-xs text-danger"
        >
          <AlertOctagon className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            {t(
              'hedgePro.hedgePerformance.executive.playground.coinDepletedWarning',
              'Margin depletion warning: at {{price}}, projected Coin-M inverse losses consume the full available coin collateral.',
              { price: formatPriceUsd(simulation.targetPriceUsd) }
            )}
          </span>
        </div>
      )}

      {/* 4-Column Simulated Readout Strip */}
      {!simulation.isValid ? (
        <div className="px-5 py-4 text-xs text-fg-muted border-b border-line/60">
          {t(
            'hedgePro.hedgePerformance.executive.playground.invalidPrice',
            'Enter a valid USD asset price above 0 to simulate future equity.'
          )}
        </div>
      ) : (
        <div className="px-5 py-4 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 border-b border-line/60 gap-4 sm:gap-0 sm:divide-x divide-line/60">
          {/* Column 1: Simulated Price */}
          <div className="sm:pr-4 space-y-2">
            <div className="text-xs font-medium text-fg-muted">
              {t('hedgePro.hedgePerformance.executive.playground.simPriceTitle', 'Simulated Price')}
            </div>
            <div className="text-xl font-bold font-mono tabular-nums text-fg">
              {formatPriceUsd(simulation.targetPriceUsd)}
            </div>
            <div className="space-y-1 text-xs font-mono tabular-nums">
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-sans text-fg-muted min-w-0">
                  {t(
                    'hedgePro.hedgePerformance.executive.playground.vsCurrentPrice',
                    'vs. Current Price'
                  )}
                  {metrics.currentPriceUsd !== null && Number.isFinite(metrics.currentPriceUsd) && (
                    <span className="font-mono tabular-nums whitespace-nowrap">
                      {` (${formatPriceUsd(metrics.currentPriceUsd)})`}
                    </span>
                  )}
                </span>
                <span
                  className={`font-semibold shrink-0 whitespace-nowrap ${getSignedTone(simulation.priceChangeFromCurrentPct)}`}
                >
                  {formatSignedPct(simulation.priceChangeFromCurrentPct)}
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-sans text-fg-muted min-w-0">
                  {t(
                    'hedgePro.hedgePerformance.executive.playground.vsInitialPrice',
                    'vs. Period Open'
                  )}
                  {metrics.initialPriceUsd !== null && Number.isFinite(metrics.initialPriceUsd) && (
                    <span className="font-mono tabular-nums whitespace-nowrap">
                      {` (${formatPriceUsd(metrics.initialPriceUsd)})`}
                    </span>
                  )}
                </span>
                <span
                  className={`font-semibold shrink-0 whitespace-nowrap ${getSignedTone(simulation.priceChangeFromInitialPct)}`}
                >
                  {formatSignedPct(simulation.priceChangeFromInitialPct)}
                </span>
              </div>
            </div>
          </div>

          {/* Column 2: Projected With Hedge */}
          <div className="sm:px-4 space-y-2">
            <div className="text-xs font-medium text-fg-muted">
              {t(
                'hedgePro.hedgePerformance.executive.playground.projectedWithHedge',
                'Projected With Hedge'
              )}
            </div>
            <div>
              <div className="text-xl font-bold font-mono tabular-nums text-fg">
                {mask(formatUsdAmount(simulation.projectedWithHedgeUsd))}
              </div>
              <div className="text-xs font-mono tabular-nums text-fg-muted">
                {mask(`${formatCoinAmount(simulation.projectedWithHedgeCoin, 8)} ${coin}`)}
              </div>
            </div>
            <div className="space-y-1 text-xs font-mono tabular-nums">
              <div className="flex items-center justify-between gap-2">
                <span className="font-sans text-fg-muted">
                  {t('hedgePro.hedgePerformance.executive.vsInitialUsd', 'vs. Initial USD')}
                </span>
                <span
                  className={`font-semibold ${getSignedTone(simulation.withHedgeVsInitialUsd)}`}
                >
                  {mask(formatUsdAmount(simulation.withHedgeVsInitialUsd, true))} (
                  {formatSignedPct(simulation.withHedgeVsInitialPct)})
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-sans text-fg-muted">
                  {t(
                    'hedgePro.hedgePerformance.executive.playground.vsCurrentUsd',
                    'vs. Current USD'
                  )}
                </span>
                <span
                  className={`font-semibold ${getSignedTone(simulation.withHedgeVsCurrentUsd)}`}
                >
                  {mask(formatUsdAmount(simulation.withHedgeVsCurrentUsd, true))} (
                  {formatSignedPct(simulation.withHedgeVsCurrentPct)})
                </span>
              </div>
            </div>
          </div>

          {/* Column 3: Projected Hold Only */}
          <div className="sm:px-4 space-y-2">
            <div className="text-xs font-medium text-fg-muted">
              {t(
                'hedgePro.hedgePerformance.executive.playground.projectedHold',
                'Projected Hold Only (Adj.)'
              )}
            </div>
            <div>
              <div className="text-xl font-bold font-mono tabular-nums text-fg">
                {mask(formatUsdAmount(simulation.projectedHoldUsd))}
              </div>
              <div className="text-xs font-mono tabular-nums text-fg-muted">
                {mask(`${formatCoinAmount(simulation.projectedHoldCoin, 8)} ${coin}`)}
              </div>
            </div>
            <div className="space-y-1 text-xs font-mono tabular-nums">
              <div className="flex items-center justify-between gap-2">
                <span className="font-sans text-fg-muted">
                  {t('hedgePro.hedgePerformance.executive.vsInitialUsd', 'vs. Initial USD')}
                </span>
                <span className={`font-semibold ${getSignedTone(simulation.holdVsInitialUsd)}`}>
                  {mask(formatUsdAmount(simulation.holdVsInitialUsd, true))} (
                  {formatSignedPct(simulation.holdVsInitialPct)})
                </span>
              </div>
            </div>
          </div>

          {/* Column 4: Projected Alpha vs. Hold */}
          <div className="sm:pl-4 space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-medium text-fg-muted">
                {t(
                  'hedgePro.hedgePerformance.executive.playground.projectedAlpha',
                  'Projected Alpha vs. Hold'
                )}
              </span>
              <span className={`inline-flex items-center gap-1 font-semibold ${simVerdict.textClass}`}>
                <SimIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{simVerdict.label}</span>
              </span>
            </div>
            <div>
              <div
                className={`text-xl font-bold font-mono tabular-nums ${getSignedTone(
                  simulation.projectedAlphaUsd
                )}`}
              >
                {mask(formatUsdAmount(simulation.projectedAlphaUsd, true))}
              </div>
              <div
                className={`text-xs font-mono tabular-nums font-semibold ${getSignedTone(
                  simulation.projectedAlphaCoin
                )}`}
              >
                {mask(`${formatCoinAmount(simulation.projectedAlphaCoin, 8, true)} ${coin}`)} (
                {formatSignedPct(simulation.projectedAlphaPct)})
              </div>
            </div>
            {(simulation.includeOpenPositions || coverageMode === 'custom') && (
              <div className="pt-1 border-t border-line/60 flex items-center justify-between gap-2 text-xs font-mono tabular-nums">
                <span className="font-sans text-fg-muted">
                  {coverageMode === 'custom'
                    ? t(
                        'hedgePro.hedgePerformance.executive.playground.simulatedShortDelta',
                        'Sim. Short Delta'
                      )
                    : t(
                        'hedgePro.hedgePerformance.executive.playground.openStepDelta',
                        'Open Pos. Delta'
                      )}
                </span>
                <span
                  className={`font-semibold ${getSignedTone(
                    simulation.openPositionsStepDeltaCoin
                  )}`}
                >
                  {mask(
                    `${formatCoinAmount(simulation.openPositionsStepDeltaCoin, 6, true)} ${coin}`
                  )}
                </span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Scenario Matrix Table */}
      {matrixRows.length > 0 && (
        <div data-testid="hedge-scenario-matrix">
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="bg-elevated/60 border-b border-line/60 text-[11px] font-semibold text-fg-muted">
                  <th className="py-2.5 px-4 text-left whitespace-nowrap">
                    {t(
                      'hedgePro.hedgePerformance.executive.playground.matrixColScenario',
                      '{{coin}} Scenario',
                      { coin }
                    )}
                  </th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">
                    {t(
                      'hedgePro.hedgePerformance.executive.playground.matrixColFinalPrice',
                      'Final Price'
                    )}
                  </th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">
                    {t(
                      'hedgePro.hedgePerformance.executive.playground.matrixColHedgeUsd',
                      'Hedge (USD)'
                    )}
                  </th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">
                    {t(
                      'hedgePro.hedgePerformance.executive.playground.matrixColHedgeCoin',
                      'Hedge ({{coin}})',
                      { coin }
                    )}
                  </th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">
                    {t(
                      'hedgePro.hedgePerformance.executive.playground.matrixColHoldUsd',
                      'Hold (USD)'
                    )}
                  </th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">
                    {t(
                      'hedgePro.hedgePerformance.executive.playground.matrixColHoldCoin',
                      'Hold ({{coin}})',
                      { coin }
                    )}
                  </th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">
                    {t(
                      'hedgePro.hedgePerformance.executive.playground.matrixColEffect',
                      'Hedge Effect'
                    )}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/50">
                {matrixRows.map((row) => {
                  const rowBgClass = row.isCurrent
                    ? row.hedgeEffectUsd < -0.5
                      ? 'bg-danger/10 hover:bg-danger/15'
                      : row.hedgeEffectUsd > 0.5
                        ? 'bg-success/10 hover:bg-success/15'
                        : 'bg-accent/10 hover:bg-accent/15'
                    : row.isSimulated
                      ? 'bg-accent/10 hover:bg-accent/15'
                      : 'hover:bg-elevated/40';

                  return (
                    <tr
                      key={row.key}
                      onClick={() => setTargetPriceInput(formatInputPrice(row.priceUsd))}
                      className={`transition-colors cursor-pointer ${rowBgClass}`}
                      data-current={row.isCurrent ? 'true' : undefined}
                      data-simulated={row.isSimulated ? 'true' : undefined}
                    >
                      <td className="py-3 px-4 text-left font-mono tabular-nums whitespace-nowrap text-fg">
                        <span className={row.isCurrent || row.isSimulated ? 'font-semibold' : 'font-medium'}>
                          {formatSignedPct(row.scenarioPct)}
                        </span>
                        {row.isCurrent && (
                          <span className="ml-1.5 font-sans text-xs font-medium text-fg-muted">
                            (
                            {t(
                              'hedgePro.hedgePerformance.executive.playground.currentRowTag',
                              'Current'
                            )}
                            )
                          </span>
                        )}
                        {row.isSimulated && (
                          <span className="ml-1.5 font-sans text-xs font-medium text-accent">
                            (
                            {t(
                              'hedgePro.hedgePerformance.executive.playground.simulatedRowTag',
                              'Simulated'
                            )}
                            )
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap font-medium text-fg">
                        {formatPriceUsd(row.priceUsd)}
                      </td>

                      <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                        <div className="font-medium text-fg">
                          {mask(formatUsdAmount(row.hedgeUsd))}
                        </div>
                        <div className={`text-[11px] font-medium ${getSignedTone(row.hedgeUsdPct)}`}>
                          {formatSignedPct(row.hedgeUsdPct)}
                        </div>
                      </td>

                      <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                        <div className="font-medium text-fg">
                          {mask(`${formatCoinAmount(row.hedgeCoin, 4)} ${coin}`)}
                        </div>
                        <div className={`text-[11px] font-medium ${getSignedTone(row.hedgeCoinPct)}`}>
                          {formatSignedPct(row.hedgeCoinPct)}
                        </div>
                      </td>

                      <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                        <div className="font-medium text-fg">
                          {mask(formatUsdAmount(row.holdUsd))}
                        </div>
                        <div className={`text-[11px] font-medium ${getSignedTone(row.holdUsdPct)}`}>
                          {formatSignedPct(row.holdUsdPct)}
                        </div>
                      </td>

                      <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                        <div className="font-medium text-fg">
                          {mask(`${formatCoinAmount(row.holdCoin, 4)} ${coin}`)}
                        </div>
                        <div className="text-[11px] text-fg-muted">
                          {formatUnsignedOrSignedPct(row.holdCoinPct)}
                        </div>
                      </td>

                      <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                        <div
                          className={`font-semibold ${getSignedTone(
                            row.hedgeEffectUsd,
                            'text-fg'
                          )}`}
                        >
                          {mask(formatUsdAmount(row.hedgeEffectUsd, true))}
                        </div>
                        <div className={`text-[11px] ${getSignedTone(row.hedgeEffectCoin)}`}>
                          {mask(`${formatCoinAmount(row.hedgeEffectCoin, 4, true)} ${coin}`)}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="px-5 py-2.5 bg-elevated/30 border-t border-line/50 flex flex-wrap items-center justify-between gap-2 text-[11px] text-fg-muted">
            <span>
              {t(
                'hedgePro.hedgePerformance.executive.playground.matrixFootnote',
                'Click any row to inspect that price scenario above. Reference base: {{price}}.',
                { price: formatPriceUsd(anchorLabelPrice) }
              )}
            </span>
            <span>
              {coverageMode === 'custom'
                ? t(
                    'hedgePro.hedgePerformance.executive.playground.matrixModeCustomNote',
                    'Simulating {{pct}}% short protection locked at current spot price.',
                    { pct: customShortPct }
                  )
                : t(
                    'hedgePro.hedgePerformance.executive.playground.matrixModeActualNote',
                    'Using actual open Coin-M positions ({{count}}).',
                    { count: metrics.openPositionsCount }
                  )}
            </span>
          </div>
        </div>
      )}
    </div>
  );
});
