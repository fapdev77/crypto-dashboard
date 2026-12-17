import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  Cell,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from 'recharts';
import { TrendingUp, Layers, Check, Scale, Activity } from 'lucide-react';
import type {
  HedgePerformanceDailyRow,
  HedgePerformanceSummary,
} from '../../../utils/hedgePerformanceEngine';
import { formatChartAxisTick } from '../../../utils/portfolioPerformanceEngine';
import { formatCoinAmount, formatUsdAmount } from './hedgePerformanceFormatters';

interface AttributionVisibility {
  netTrade: boolean;
  funding: boolean;
  tradingFee: boolean;
  alpha: boolean;
}

interface BenchmarkVisibility {
  initial: boolean;
  hold: boolean;
  withTrade: boolean;
}

interface CapitalBenchmarkItem {
  key: 'initial' | 'hold' | 'withTrade';
  label: string;
  valueUsd: number | null;
  valueCoin: number;
  plotValue: number;
  color: string;
  pctVsInitial: number | null;
}

interface Props {
  dailyRows: HedgePerformanceDailyRow[];
  summary: HedgePerformanceSummary;
  coin: string;
  isPrivateMode: boolean;
}

interface ComparisonTooltipProps {
  active?: boolean;
  payload?: readonly { payload?: HedgePerformanceDailyRow }[];
  coin: string;
  isPrivateMode: boolean;
}

function ComparisonChartTooltip({
  active,
  payload,
  coin,
  isPrivateMode,
}: ComparisonTooltipProps) {
  const { t } = useTranslation();
  if (!active || !payload || payload.length === 0 || !payload[0].payload) return null;

  const row = payload[0].payload;
  const mask = (v: string) => (isPrivateMode ? '****' : v);
  const deltaPositive = row.deltaCoin >= 0;

  return (
    <div className="bg-elevated border border-line p-3 rounded-lg shadow-xl text-xs space-y-1.5 min-w-[240px]">
      <div className="flex items-center justify-between gap-4 border-b border-line pb-1 font-mono tabular-nums">
        <span className="font-semibold text-fg">
          {row.dateKey} <span className="text-[10px] text-fg-muted font-sans font-normal">(UTC)</span>
        </span>
        {row.isTodayPartial && (
          <span className="text-[10px] text-warning font-sans font-medium">
            {t('hedgePro.hedgePerformance.chart.todayPartial', 'Today · Live')}
          </span>
        )}
      </div>

      <div className="flex items-center justify-between gap-4 text-fg-muted">
        <span>{t('hedgePro.hedgePerformance.chart.utcClosePrice', '{{coin}} UTC Price', { coin })}:</span>
        <span className="font-mono tabular-nums text-fg font-semibold">
          {formatUsdAmount(row.priceUsd)}
        </span>
      </div>

      <div className="flex items-center justify-between gap-4">
        <span className="text-accent font-medium">
          {t('hedgePro.hedgePerformance.chart.withTradeLabel', 'With Hedge / Trade')}:
        </span>
        <div className="text-right font-mono tabular-nums">
          <div className="text-fg font-semibold">{mask(formatUsdAmount(row.withTradeUsd))}</div>
          <div className="text-[11px] text-fg-muted">{mask(`${formatCoinAmount(row.withTradeCoin, 8)} ${coin}`)}</div>
        </div>
      </div>

      <div className="flex items-center justify-between gap-4">
        <span className="text-fg-muted font-medium">
          {t('hedgePro.hedgePerformance.chart.holdLabel', 'Hold Only (Adj.)')}:
        </span>
        <div className="text-right font-mono tabular-nums">
          <div className="text-fg">{mask(formatUsdAmount(row.holdUsd))}</div>
          <div className="text-[11px] text-fg-muted">{mask(`${formatCoinAmount(row.holdCoin, 8)} ${coin}`)}</div>
        </div>
      </div>

      {Math.abs(row.externalNetFlowCoin) > 1e-9 && (
        <div className="flex items-center justify-between gap-4 text-fg-muted">
          <span>{t('hedgePro.hedgePerformance.chart.externalFlow', 'External Flow')}:</span>
          <span className="font-mono tabular-nums text-fg">
            {mask(`${formatCoinAmount(row.externalNetFlowCoin, 8, true)} ${coin}`)}
          </span>
        </div>
      )}

      <div className="flex items-center justify-between gap-4 pt-1 border-t border-line/60 font-semibold">
        <span className="text-fg-muted">{t('hedgePro.hedgePerformance.chart.hedgeVsHoldDelta', 'Hedge vs. Hold')}:</span>
        <div className={`text-right font-mono tabular-nums ${deltaPositive ? 'text-success' : 'text-danger'}`}>
          <div>{mask(formatUsdAmount(row.deltaUsd, true))}</div>
          <div className="text-[11px]">
            {mask(`${formatCoinAmount(row.deltaCoin, 8, true)} ${coin}`)}
            {row.deltaPctVsHold !== null &&
              ` (${row.deltaPctVsHold >= 0 ? '+' : ''}${row.deltaPctVsHold.toFixed(2)}%)`}
          </div>
        </div>
      </div>
    </div>
  );
}

interface CapitalBenchmarkTooltipProps {
  active?: boolean;
  payload?: readonly { payload?: CapitalBenchmarkItem }[];
  coin: string;
  isPrivateMode: boolean;
}

function CapitalBenchmarkTooltip({
  active,
  payload,
  coin,
  isPrivateMode,
}: CapitalBenchmarkTooltipProps) {
  const { t } = useTranslation();
  if (!active || !payload || payload.length === 0 || !payload[0].payload) return null;

  const item = payload[0].payload;
  const mask = (v: string) => (isPrivateMode ? '****' : v);

  return (
    <div className="bg-elevated border border-line p-3 rounded-lg shadow-xl text-xs space-y-1.5 min-w-[210px]">
      <div className="font-semibold text-fg border-b border-line pb-1">{item.label}</div>
      <div className="flex items-center justify-between gap-4">
        <span className="text-fg-muted">USD:</span>
        <span className="font-mono tabular-nums font-semibold text-fg">
          {mask(formatUsdAmount(item.valueUsd))}
        </span>
      </div>
      <div className="flex items-center justify-between gap-4">
        <span className="text-fg-muted">{coin}:</span>
        <span className="font-mono tabular-nums text-fg">
          {mask(`${formatCoinAmount(item.valueCoin, 8)} ${coin}`)}
        </span>
      </div>
      {item.pctVsInitial !== null && (
        <div className="flex items-center justify-between gap-4 pt-1 border-t border-line/60">
          <span className="text-fg-muted">
            {t('hedgePro.hedgePerformance.kpi.vsInitialUsd', 'vs. Initial USD')}:
          </span>
          <span
            className={`font-mono tabular-nums font-semibold ${
              item.pctVsInitial >= 0 ? 'text-success' : 'text-danger'
            }`}
          >
            {item.pctVsInitial >= 0 ? '+' : ''}
            {item.pctVsInitial.toFixed(2)}%
          </span>
        </div>
      )}
    </div>
  );
}

interface PriceTooltipProps {
  active?: boolean;
  payload?: readonly { payload?: HedgePerformanceDailyRow }[];
  coin: string;
  initialPriceUsd: number | null;
}

function PriceChartTooltip({
  active,
  payload,
  coin,
  initialPriceUsd,
}: PriceTooltipProps) {
  const { t } = useTranslation();
  if (!active || !payload || payload.length === 0 || !payload[0].payload) return null;

  const row = payload[0].payload;
  const pctVsOpen =
    initialPriceUsd !== null && initialPriceUsd > 0 && row.priceUsd !== null
      ? ((row.priceUsd - initialPriceUsd) / initialPriceUsd) * 100
      : null;

  return (
    <div className="bg-elevated border border-line p-3 rounded-lg shadow-xl text-xs space-y-1.5 min-w-[210px]">
      <div className="flex items-center justify-between gap-4 border-b border-line pb-1 font-mono tabular-nums">
        <span className="font-semibold text-fg">
          {row.dateKey} <span className="text-[10px] text-fg-muted font-sans font-normal">(UTC)</span>
        </span>
        {row.isTodayPartial && (
          <span className="text-[10px] text-warning font-sans font-medium">
            {t('hedgePro.hedgePerformance.chart.todayPartial', 'Today · Live')}
          </span>
        )}
      </div>

      <div className="flex items-center justify-between gap-4">
        <span className="text-tone-cyan font-medium">
          {t('hedgePro.hedgePerformance.chart.utcClosePrice', '{{coin}} UTC Price', { coin })}:
        </span>
        <span className="font-mono tabular-nums font-semibold text-fg">
          {formatUsdAmount(row.priceUsd)}
        </span>
      </div>

      {pctVsOpen !== null && (
        <div className="flex items-center justify-between gap-4 pt-1 border-t border-line/60">
          <span className="text-fg-muted">
            {t('hedgePro.hedgePerformance.chart.vsPeriodOpenPrice', 'vs. Period Open')}:
          </span>
          <span
            className={`font-mono tabular-nums font-semibold ${
              pctVsOpen >= 0 ? 'text-success' : 'text-danger'
            }`}
          >
            {pctVsOpen >= 0 ? '+' : ''}
            {pctVsOpen.toFixed(2)}%
          </span>
        </div>
      )}
    </div>
  );
}

interface AttributionTooltipProps {
  active?: boolean;
  payload?: readonly { payload?: HedgePerformanceDailyRow }[];
  coin: string;
  visibility: AttributionVisibility;
  isPrivateMode: boolean;
}

function AttributionTooltip({
  active,
  payload,
  coin,
  visibility,
  isPrivateMode,
}: AttributionTooltipProps) {
  const { t } = useTranslation();
  if (!active || !payload || payload.length === 0 || !payload[0].payload) return null;
  const row = payload[0].payload;
  const mask = (v: string) => (isPrivateMode ? '****' : v);

  return (
    <div className="bg-elevated border border-line p-3 rounded-lg shadow-xl text-xs space-y-1.5 min-w-[220px]">
      <div className="font-semibold text-fg border-b border-line pb-1 font-mono tabular-nums">
        {row.dateKey} <span className="text-[10px] text-fg-muted font-sans font-normal">(UTC)</span>
      </div>
      {visibility.netTrade && (
        <div className="flex items-center justify-between gap-4">
          <span className="text-tone-amber">{t('hedgePro.hedgePerformance.chart.netTradePnl', 'Net Trade PnL')}:</span>
          <span className={`font-mono tabular-nums ${row.cumNetTradePnlCoin >= 0 ? 'text-success' : 'text-danger'}`}>
            {mask(`${formatCoinAmount(row.cumNetTradePnlCoin, 8, true)} ${coin}`)}
          </span>
        </div>
      )}
      {visibility.funding && (
        <div className="flex items-center justify-between gap-4">
          <span className="text-success">{t('hedgePro.hedgePerformance.chart.fundingFee', 'Funding Fee')}:</span>
          <span className={`font-mono tabular-nums ${row.cumFundingFeeCoin >= 0 ? 'text-success' : 'text-danger'}`}>
            {mask(`${formatCoinAmount(row.cumFundingFeeCoin, 8, true)} ${coin}`)}
          </span>
        </div>
      )}
      {visibility.tradingFee && (
        <div className="flex items-center justify-between gap-4">
          <span className="text-danger">{t('hedgePro.hedgePerformance.chart.tradingFee', 'Trading Fee')}:</span>
          <span className={`font-mono tabular-nums ${row.cumTradingFeeCoin >= 0 ? 'text-success' : 'text-danger'}`}>
            {mask(`${formatCoinAmount(row.cumTradingFeeCoin, 8, true)} ${coin}`)}
          </span>
        </div>
      )}
      {visibility.alpha && (
        <div className="flex items-center justify-between gap-4 pt-1 border-t border-line/60 font-semibold">
          <span className="text-tone-cyan">{t('hedgePro.hedgePerformance.chart.cumAlpha', 'Cumulative Alpha')}:</span>
          <span className={`font-mono tabular-nums ${row.deltaCoin >= 0 ? 'text-success' : 'text-danger'}`}>
            {mask(`${formatCoinAmount(row.deltaCoin, 8, true)} ${coin}`)}
          </span>
        </div>
      )}
    </div>
  );
}

function computeTightDomain(values: number[], minPadFloor: number): [number, number] | ['auto', 'auto'] {
  if (values.length === 0) return ['auto', 'auto'];
  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const span = maxVal - minVal;
  const pad = span > 0 ? span * 0.14 : Math.max(Math.abs(maxVal) * 0.02, minPadFloor);
  return [Math.max(0, minVal - pad), maxVal + pad];
}

export const HedgePerformanceCharts = React.memo(function HedgePerformanceCharts({
  dailyRows,
  summary,
  coin,
  isPrivateMode,
}: Props) {
  const { t } = useTranslation();
  const [attributionVisibility, setAttributionVisibility] = useState<AttributionVisibility>({
    netTrade: true,
    funding: true,
    tradingFee: true,
    alpha: true,
  });
  const [benchmarkVisibility, setBenchmarkVisibility] = useState<BenchmarkVisibility>({
    initial: true,
    hold: true,
    withTrade: true,
  });

  const toggleAttribution = (key: keyof AttributionVisibility) =>
    setAttributionVisibility((prev) => ({ ...prev, [key]: !prev[key] }));
  const toggleBenchmark = (key: keyof BenchmarkVisibility) =>
    setBenchmarkVisibility((prev) => ({ ...prev, [key]: !prev[key] }));

  const mask = (text: string) => (isPrivateMode ? '****' : text);
  const isHourly = summary.granularity === 'hourly';
  const timeTickGap = isHourly ? 24 : 18;
  const emptyPointsText = isHourly
    ? t('hedgePro.hedgePerformance.chart.hourlyEmpty', 'No hourly points available for the selected UTC day.')
    : t('hedgePro.hedgePerformance.chart.empty', 'No daily points available for the selected range.');
  const noUsdPricesText = isHourly
    ? t(
        'hedgePro.hedgePerformance.chart.hourlyNoUsdPrices',
        'Official 1H UTC prices are unavailable to render USD valuation.'
      )
    : t(
        'hedgePro.hedgePerformance.chart.noUsdPrices',
        'Official UTC daily prices are unavailable to render USD valuation.'
      );

  const hasUsdPrices = useMemo(() => dailyRows.some((r) => r.priceUsd !== null), [dailyRows]);
  const benchmarkUsesUsd =
    hasUsdPrices &&
    summary.initialUsd !== null &&
    summary.finalHoldUsd !== null &&
    summary.finalWithTradeUsd !== null;

  const capitalBenchmarkData = useMemo<CapitalBenchmarkItem[]>(() => {
    const initialPlot = benchmarkUsesUsd ? summary.initialUsd! : summary.initialCoin;
    const holdPlot = benchmarkUsesUsd ? summary.finalHoldUsd! : summary.finalHoldCoin;
    const withTradePlot = benchmarkUsesUsd ? summary.finalWithTradeUsd! : summary.finalWithTradeCoin;

    return [
      {
        key: 'initial',
        label: t('hedgePro.hedgePerformance.kpi.initialCapital', 'Initial Capital'),
        valueUsd: summary.initialUsd,
        valueCoin: summary.initialCoin,
        plotValue: initialPlot,
        color: 'var(--fg-muted)',
        pctVsInitial: null,
      },
      {
        key: 'hold',
        label: t('hedgePro.hedgePerformance.chart.holdLabel', 'Hold Only (Adj.)'),
        valueUsd: summary.finalHoldUsd,
        valueCoin: summary.finalHoldCoin,
        plotValue: holdPlot,
        color: 'var(--warning)',
        pctVsInitial: benchmarkUsesUsd
          ? summary.holdUsdChangePct
          : summary.initialCoin > 0
            ? ((summary.finalHoldCoin - summary.initialCoin) / summary.initialCoin) * 100
            : null,
      },
      {
        key: 'withTrade',
        label: t('hedgePro.hedgePerformance.chart.withTradeLabel', 'With Hedge / Trade'),
        valueUsd: summary.finalWithTradeUsd,
        valueCoin: summary.finalWithTradeCoin,
        plotValue: withTradePlot,
        color: 'var(--accent)',
        pctVsInitial: benchmarkUsesUsd
          ? summary.withTradeUsdChangePct
          : summary.initialCoin > 0
            ? ((summary.finalWithTradeCoin - summary.initialCoin) / summary.initialCoin) * 100
            : null,
      },
    ];
  }, [benchmarkUsesUsd, summary, t]);

  const visibleBenchmarkData = useMemo(
    () => capitalBenchmarkData.filter((item) => benchmarkVisibility[item.key]),
    [capitalBenchmarkData, benchmarkVisibility]
  );

  const benchmarkDomain = useMemo<[number, number] | ['auto', 'auto']>(() => {
    const vals = visibleBenchmarkData.map((d) => d.plotValue).filter((v) => Number.isFinite(v));
    if (vals.length === 0) return ['auto', 'auto'];
    const minVal = Math.min(...vals);
    const maxVal = Math.max(...vals);
    const span = maxVal - minVal;
    const pad = span > 0 ? span * 0.25 : Math.max(Math.abs(maxVal) * 0.04, benchmarkUsesUsd ? 1 : 1e-6);
    return [Math.max(0, minVal - pad), maxVal + pad];
  }, [visibleBenchmarkData, benchmarkUsesUsd]);

  const usdDomain = useMemo(() => {
    const vals: number[] = [];
    dailyRows.forEach((r) => {
      if (r.withTradeUsd !== null && Number.isFinite(r.withTradeUsd)) vals.push(r.withTradeUsd);
      if (r.holdUsd !== null && Number.isFinite(r.holdUsd)) vals.push(r.holdUsd);
    });
    return computeTightDomain(vals, 1);
  }, [dailyRows]);

  const coinDomain = useMemo(() => {
    const vals: number[] = [];
    dailyRows.forEach((r) => {
      if (Number.isFinite(r.withTradeCoin)) vals.push(r.withTradeCoin);
      if (Number.isFinite(r.holdCoin)) vals.push(r.holdCoin);
    });
    return computeTightDomain(vals, 1e-6);
  }, [dailyRows]);

  const priceDomain = useMemo(() => {
    const prices = dailyRows
      .map((r) => r.priceUsd)
      .filter((p): p is number => p !== null && Number.isFinite(p));
    if (summary.initialPriceUsd !== null && Number.isFinite(summary.initialPriceUsd)) {
      prices.push(summary.initialPriceUsd);
    }
    return computeTightDomain(prices, 1);
  }, [dailyRows, summary.initialPriceUsd]);

  const formatUsdTick = (raw: unknown) => formatChartAxisTick(raw, 'USD', isPrivateMode);
  const formatCoinTick = (raw: unknown) => formatChartAxisTick(raw, coin, isPrivateMode);
  const formatMarketPriceTick = (raw: unknown) => formatChartAxisTick(raw, 'USD', false);
  const formatBenchmarkTick = (raw: unknown) =>
    formatChartAxisTick(raw, benchmarkUsesUsd ? 'USD' : coin, isPrivateMode);

  const anyAttrSelected =
    attributionVisibility.netTrade ||
    attributionVisibility.funding ||
    attributionVisibility.tradingFee ||
    attributionVisibility.alpha;

  return (
    <div className="space-y-4">
      {/* Row 1A: Initial Capital vs. End Outcome */}
      <div className="bg-surface border border-line rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <Scale className="w-4 h-4 text-accent shrink-0" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-fg">
              {t(
                'hedgePro.hedgePerformance.chart.initialBenchmarkTitle',
                'Initial Capital vs. Period End'
              )}
            </h3>
            <span className="text-xs font-mono tabular-nums text-fg-muted">
              · {t('hedgePro.hedgePerformance.kpi.initialCapital', 'Initial Capital')}:{' '}
              <span className="text-fg font-semibold">
                {mask(`${formatCoinAmount(summary.initialCoin, 8)} ${coin}`)}
              </span>
              <span className="ml-1">({mask(formatUsdAmount(summary.initialUsd))})</span>
            </span>
          </div>

          <div
            role="group"
            aria-label={t('hedgePro.hedgePerformance.chart.benchmarkAria', 'Benchmark bars visibility')}
            className="flex flex-wrap items-center gap-3.5 text-xs"
          >
            {(
              [
                {
                  key: 'initial' as const,
                  checked: benchmarkVisibility.initial,
                  label: t('hedgePro.hedgePerformance.kpi.initialCapital', 'Initial Capital'),
                  boxClass: 'border-fg-muted/70 bg-fg-muted/15 text-fg-muted',
                  swatchClass: 'w-2.5 h-2.5 rounded-[2px] bg-fg-muted',
                },
                {
                  key: 'hold' as const,
                  checked: benchmarkVisibility.hold,
                  label: t('hedgePro.hedgePerformance.chart.holdLabel', 'Hold Only (Adj.)'),
                  boxClass: 'border-warning/70 bg-warning/15 text-warning',
                  swatchClass: 'w-2.5 h-2.5 rounded-[2px] bg-warning',
                },
                {
                  key: 'withTrade' as const,
                  checked: benchmarkVisibility.withTrade,
                  label: t('hedgePro.hedgePerformance.chart.withTradeLabel', 'With Hedge / Trade'),
                  boxClass: 'border-accent/70 bg-accent/15 text-accent',
                  swatchClass: 'w-2.5 h-2.5 rounded-[2px] bg-accent',
                },
              ] as const
            ).map((item) => (
              <label
                key={item.key}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer select-none transition-opacity ${
                  item.checked ? 'text-fg' : 'text-fg-muted/65'
                }`}
              >
                <input
                  type="checkbox"
                  checked={item.checked}
                  onChange={() => toggleBenchmark(item.key)}
                  className="sr-only peer"
                />
                <span
                  className={`w-3.5 h-3.5 rounded-[4px] border flex items-center justify-center transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-accent/60 ${
                    item.checked ? item.boxClass : 'border-line-strong bg-elevated text-transparent'
                  }`}
                  aria-hidden="true"
                >
                  <Check className="w-2.5 h-2.5 stroke-[3]" />
                </span>
                <span className={`inline-block shrink-0 ${item.swatchClass}`} aria-hidden="true" />
                <span>{item.label}</span>
              </label>
            ))}
          </div>
        </div>

        <div className="h-56 w-full">
          {dailyRows.length === 0 ? (
            <div className="h-full w-full flex items-center justify-center text-xs text-fg-muted">
              {emptyPointsText}
            </div>
          ) : visibleBenchmarkData.length === 0 ? (
            <div className="h-full w-full flex items-center justify-center text-xs text-fg-muted">
              {t('hedgePro.hedgePerformance.chart.noBarsSelected', 'Select at least one bar above to display.')}
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={visibleBenchmarkData} margin={{ top: 10, right: 12, left: 4, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" vertical={false} />
                <XAxis
                  dataKey="label"
                  stroke="var(--fg-muted)"
                  fontSize={11}
                  tickLine={false}
                />
                <YAxis
                  width={isPrivateMode ? 48 : benchmarkUsesUsd ? 68 : 82}
                  domain={benchmarkDomain}
                  stroke="var(--fg-muted)"
                  fontSize={11}
                  tickLine={false}
                  tickFormatter={formatBenchmarkTick}
                />
                <Tooltip
                  cursor={{ fill: 'var(--elevated)', opacity: 0.45 }}
                  content={({ active, payload }) => (
                    <CapitalBenchmarkTooltip
                      active={active}
                      payload={payload as readonly { payload?: CapitalBenchmarkItem }[]}
                      coin={coin}
                      isPrivateMode={isPrivateMode}
                    />
                  )}
                />
                {benchmarkVisibility.initial && (
                  <ReferenceLine
                    y={benchmarkUsesUsd ? summary.initialUsd ?? undefined : summary.initialCoin}
                    stroke="var(--fg-muted)"
                    strokeDasharray="4 4"
                  />
                )}
                <Bar dataKey="plotValue" radius={[6, 6, 0, 0]} maxBarSize={64} isAnimationActive={false}>
                  {visibleBenchmarkData.map((entry) => (
                    <Cell key={entry.key} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Row 1B: Asset UTC Price Trajectory */}
      <div className="bg-surface border border-line rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-tone-cyan shrink-0" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-fg">
              {isHourly
                ? t(
                    'hedgePro.hedgePerformance.chart.hourlyPriceTrajectoryTitle',
                    '{{coin}} Hourly UTC Price Trajectory',
                    { coin }
                  )
                : t('hedgePro.hedgePerformance.chart.priceTrajectoryTitle', '{{coin}} UTC Price Trajectory', {
                    coin,
                  })}
            </h3>
          </div>
          <div className="text-xs font-mono tabular-nums text-fg-muted">
            <span className="text-fg font-semibold">
              {formatUsdAmount(summary.initialPriceUsd)} → {formatUsdAmount(summary.finalPriceUsd)}
            </span>
            {summary.assetPriceChangePct !== null && (
              <span
                className={`ml-1.5 font-semibold ${
                  summary.assetPriceChangePct >= 0 ? 'text-success' : 'text-danger'
                }`}
              >
                ({summary.assetPriceChangePct >= 0 ? '+' : ''}
                {summary.assetPriceChangePct.toFixed(2)}%)
              </span>
            )}
          </div>
        </div>

        <div className="h-56 w-full">
          {dailyRows.length === 0 || !hasUsdPrices ? (
            <div className="h-full w-full flex items-center justify-center text-xs text-fg-muted">
              {dailyRows.length === 0 ? emptyPointsText : noUsdPricesText}
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={dailyRows} margin={{ top: 10, right: 12, left: 4, bottom: 0 }}>
                <defs>
                  <linearGradient id="hedgePriceAreaFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--tone-cyan)" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="var(--tone-cyan)" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" vertical={false} />
                <XAxis
                  dataKey="dateLabel"
                  minTickGap={timeTickGap}
                  stroke="var(--fg-muted)"
                  fontSize={11}
                  tickLine={false}
                />
                <YAxis
                  width={66}
                  domain={priceDomain}
                  stroke="var(--fg-muted)"
                  fontSize={11}
                  tickLine={false}
                  tickFormatter={formatMarketPriceTick}
                />
                {summary.initialPriceUsd !== null && (
                  <ReferenceLine
                    y={summary.initialPriceUsd}
                    stroke="var(--fg-muted)"
                    strokeDasharray="4 4"
                  />
                )}
                <Tooltip
                  content={({ active, payload }) => (
                    <PriceChartTooltip
                      active={active}
                      payload={payload as readonly { payload?: HedgePerformanceDailyRow }[]}
                      coin={coin}
                      initialPriceUsd={summary.initialPriceUsd}
                    />
                  )}
                />
                <Area
                  type="monotone"
                  dataKey="priceUsd"
                  stroke="var(--tone-cyan)"
                  strokeWidth={2.2}
                  fill="url(#hedgePriceAreaFill)"
                  dot={dailyRows.length <= 10 ? { r: 2.5 } : false}
                  activeDot={{ r: 4.5 }}
                  connectNulls
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Row 2: Daily Hedge Performance — With Hedge vs. Hold (USD) */}
      <div className="bg-surface border border-line rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-accent shrink-0" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-fg">
              {isHourly
                ? t(
                    'hedgePro.hedgePerformance.chart.hourlyMainTitle',
                    'Hourly Hedge Performance — With Hedge vs. Hold ({{unit}})',
                    { unit: 'USD' }
                  )
                : t(
                    'hedgePro.hedgePerformance.chart.mainTitle',
                    'Daily Hedge Performance — With Hedge vs. Hold ({{unit}})',
                    { unit: 'USD' }
                  )}
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-fg-muted">
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <span className="w-3.5 h-0.5 bg-accent inline-block" aria-hidden="true" />
              <span className="text-fg font-medium">
                {t('hedgePro.hedgePerformance.chart.withTradeLabel', 'With Hedge / Trade')}
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <span className="w-3.5 border-t-2 border-dashed border-warning inline-block" aria-hidden="true" />
              <span>{t('hedgePro.hedgePerformance.chart.holdLabel', 'Hold Only (Adj.)')}</span>
            </span>
          </div>
        </div>

        <div className="h-64 w-full">
          {dailyRows.length === 0 ? (
            <div className="h-full w-full flex items-center justify-center text-xs text-fg-muted">
              {emptyPointsText}
            </div>
          ) : !hasUsdPrices ? (
            <div className="h-full w-full flex items-center justify-center text-xs text-fg-muted">
              {noUsdPricesText}
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={dailyRows} margin={{ top: 10, right: 12, left: 4, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" vertical={false} />
                <XAxis
                  dataKey="dateLabel"
                  minTickGap={timeTickGap}
                  stroke="var(--fg-muted)"
                  fontSize={11}
                  tickLine={false}
                />
                <YAxis
                  width={isPrivateMode ? 48 : 68}
                  domain={usdDomain}
                  stroke="var(--fg-muted)"
                  fontSize={11}
                  tickLine={false}
                  tickFormatter={formatUsdTick}
                />
                <Tooltip
                  content={({ active, payload }) => (
                    <ComparisonChartTooltip
                      active={active}
                      payload={payload as readonly { payload?: HedgePerformanceDailyRow }[]}
                      coin={coin}
                      isPrivateMode={isPrivateMode}
                    />
                  )}
                />
                <Line
                  type="monotone"
                  dataKey="holdUsd"
                  stroke="var(--warning)"
                  strokeWidth={2}
                  strokeDasharray="5 4"
                  dot={dailyRows.length <= 10 ? { r: 2.5 } : false}
                  activeDot={{ r: 4 }}
                  connectNulls
                  isAnimationActive={false}
                />
                <Line
                  type="monotone"
                  dataKey="withTradeUsd"
                  stroke="var(--accent)"
                  strokeWidth={2.5}
                  dot={dailyRows.length <= 10 ? { r: 3 } : false}
                  activeDot={{ r: 5 }}
                  connectNulls
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Row 3: Daily Hedge Performance — With Hedge vs. Hold (Native Coin) */}
      <div className="bg-surface border border-line rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-accent shrink-0" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-fg">
              {isHourly
                ? t(
                    'hedgePro.hedgePerformance.chart.hourlyMainTitle',
                    'Hourly Hedge Performance — With Hedge vs. Hold ({{unit}})',
                    { unit: coin }
                  )
                : t(
                    'hedgePro.hedgePerformance.chart.mainTitle',
                    'Daily Hedge Performance — With Hedge vs. Hold ({{unit}})',
                    { unit: coin }
                  )}
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-fg-muted">
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <span className="w-3.5 h-0.5 bg-accent inline-block" aria-hidden="true" />
              <span className="text-fg font-medium">
                {t('hedgePro.hedgePerformance.chart.withTradeLabel', 'With Hedge / Trade')}
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <span className="w-3.5 border-t-2 border-dashed border-warning inline-block" aria-hidden="true" />
              <span>{t('hedgePro.hedgePerformance.chart.holdLabel', 'Hold Only (Adj.)')}</span>
            </span>
          </div>
        </div>

        <div className="h-64 w-full">
          {dailyRows.length === 0 ? (
            <div className="h-full w-full flex items-center justify-center text-xs text-fg-muted">
              {emptyPointsText}
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={dailyRows} margin={{ top: 10, right: 12, left: 4, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" vertical={false} />
                <XAxis
                  dataKey="dateLabel"
                  minTickGap={timeTickGap}
                  stroke="var(--fg-muted)"
                  fontSize={11}
                  tickLine={false}
                />
                <YAxis
                  width={isPrivateMode ? 48 : 82}
                  domain={coinDomain}
                  stroke="var(--fg-muted)"
                  fontSize={11}
                  tickLine={false}
                  tickFormatter={formatCoinTick}
                />
                <Tooltip
                  content={({ active, payload }) => (
                    <ComparisonChartTooltip
                      active={active}
                      payload={payload as readonly { payload?: HedgePerformanceDailyRow }[]}
                      coin={coin}
                      isPrivateMode={isPrivateMode}
                    />
                  )}
                />
                <Line
                  type="monotone"
                  dataKey="holdCoin"
                  stroke="var(--warning)"
                  strokeWidth={2}
                  strokeDasharray="5 4"
                  dot={dailyRows.length <= 10 ? { r: 2.5 } : false}
                  activeDot={{ r: 4 }}
                  connectNulls
                  isAnimationActive={false}
                />
                <Line
                  type="monotone"
                  dataKey="withTradeCoin"
                  stroke="var(--accent)"
                  strokeWidth={2.5}
                  dot={dailyRows.length <= 10 ? { r: 3 } : false}
                  activeDot={{ r: 5 }}
                  connectNulls
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Row 4: Coin-M Alpha Attribution (Net Trade PnL, Funding, Trading Fees, Cumulative Alpha) */}
      <div className="bg-surface border border-line rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-tone-cyan shrink-0" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-fg">
              {t(
                'hedgePro.hedgePerformance.chart.attributionTitle',
                'Coin-M Alpha Attribution vs. Hold ({{coin}})',
                { coin }
              )}
              {isHourly && (
                <span className="ml-1.5 text-xs font-normal text-fg-muted">
                  · {t('hedgePro.hedgePerformance.chart.hourlyScopeLabel', 'Hourly (UTC)')}
                </span>
              )}
            </h3>
          </div>

          <div
            role="group"
            aria-label={t('hedgePro.hedgePerformance.chart.attributionAria', 'Attribution series visibility')}
            className="flex flex-wrap items-center gap-3.5 text-xs"
          >
            {(
              [
                {
                  key: 'netTrade' as const,
                  checked: attributionVisibility.netTrade,
                  label: t('hedgePro.hedgePerformance.chart.netTradePnl', 'Net Trade PnL'),
                  boxClass: 'border-tone-amber/70 bg-tone-amber/15 text-tone-amber',
                  swatchClass: 'w-2.5 h-0.5 bg-tone-amber',
                },
                {
                  key: 'funding' as const,
                  checked: attributionVisibility.funding,
                  label: t('hedgePro.hedgePerformance.chart.fundingFee', 'Funding Fee'),
                  boxClass: 'border-success/70 bg-success/15 text-success',
                  swatchClass: 'w-2.5 h-0.5 bg-success',
                },
                {
                  key: 'tradingFee' as const,
                  checked: attributionVisibility.tradingFee,
                  label: t('hedgePro.hedgePerformance.chart.tradingFee', 'Trading Fee'),
                  boxClass: 'border-danger/70 bg-danger/15 text-danger',
                  swatchClass: 'w-2.5 h-0.5 bg-danger',
                },
                {
                  key: 'alpha' as const,
                  checked: attributionVisibility.alpha,
                  label: t('hedgePro.hedgePerformance.chart.cumAlpha', 'Cumulative Alpha'),
                  boxClass: 'border-tone-cyan/70 bg-tone-cyan/15 text-tone-cyan',
                  swatchClass: 'w-3 border-t-2 border-dashed border-tone-cyan',
                },
              ] as const
            ).map((item) => (
              <label
                key={item.key}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer select-none transition-opacity ${
                  item.checked ? 'text-fg' : 'text-fg-muted/65'
                }`}
              >
                <input
                  type="checkbox"
                  checked={item.checked}
                  onChange={() => toggleAttribution(item.key)}
                  className="sr-only peer"
                />
                <span
                  className={`w-3.5 h-3.5 rounded-[4px] border flex items-center justify-center transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-accent/60 ${
                    item.checked ? item.boxClass : 'border-line-strong bg-elevated text-transparent'
                  }`}
                  aria-hidden="true"
                >
                  <Check className="w-2.5 h-2.5 stroke-[3]" />
                </span>
                <span className={`inline-block shrink-0 ${item.swatchClass}`} aria-hidden="true" />
                <span>{item.label}</span>
              </label>
            ))}
          </div>
        </div>

        <div className="h-56 w-full">
          {dailyRows.length === 0 ? (
            <div className="h-full w-full flex items-center justify-center text-xs text-fg-muted">
              {emptyPointsText}
            </div>
          ) : !anyAttrSelected ? (
            <div className="h-full w-full flex items-center justify-center text-xs text-fg-muted">
              {t('hedgePro.hedgePerformance.chart.noSeriesSelected', 'Select at least one attribution series above to display.')}
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={dailyRows} margin={{ top: 10, right: 12, left: 4, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" vertical={false} />
                <XAxis
                  dataKey="dateLabel"
                  minTickGap={timeTickGap}
                  stroke="var(--fg-muted)"
                  fontSize={11}
                  tickLine={false}
                />
                <YAxis
                  width={isPrivateMode ? 48 : 82}
                  stroke="var(--fg-muted)"
                  fontSize={11}
                  tickLine={false}
                  tickFormatter={formatCoinTick}
                />
                <ReferenceLine y={0} stroke="var(--line-strong)" strokeDasharray="3 3" />
                <Tooltip
                  content={({ active, payload }) => (
                    <AttributionTooltip
                      active={active}
                      payload={payload as readonly { payload?: HedgePerformanceDailyRow }[]}
                      coin={coin}
                      visibility={attributionVisibility}
                      isPrivateMode={isPrivateMode}
                    />
                  )}
                />
                {attributionVisibility.netTrade && (
                  <Line
                    type="monotone"
                    dataKey="cumNetTradePnlCoin"
                    stroke="var(--warning)"
                    strokeWidth={2}
                    dot={dailyRows.length <= 10 ? { r: 2 } : false}
                    activeDot={{ r: 4 }}
                    isAnimationActive={false}
                  />
                )}
                {attributionVisibility.funding && (
                  <Line
                    type="monotone"
                    dataKey="cumFundingFeeCoin"
                    stroke="var(--success)"
                    strokeWidth={2}
                    dot={dailyRows.length <= 10 ? { r: 2 } : false}
                    activeDot={{ r: 4 }}
                    isAnimationActive={false}
                  />
                )}
                {attributionVisibility.tradingFee && (
                  <Line
                    type="monotone"
                    dataKey="cumTradingFeeCoin"
                    stroke="var(--danger)"
                    strokeWidth={2}
                    dot={dailyRows.length <= 10 ? { r: 2 } : false}
                    activeDot={{ r: 4 }}
                    isAnimationActive={false}
                  />
                )}
                {attributionVisibility.alpha && (
                  <Line
                    type="monotone"
                    dataKey="deltaCoin"
                    stroke="var(--tone-cyan)"
                    strokeWidth={2}
                    strokeDasharray="5 3"
                    dot={dailyRows.length <= 10 ? { r: 2 } : false}
                    activeDot={{ r: 4 }}
                    isAnimationActive={false}
                  />
                )}
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>
    </div>
  );
});
