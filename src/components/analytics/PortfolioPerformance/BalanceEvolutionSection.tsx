import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  LineChart,
  Line,
  ComposedChart,
  Bar,
  Cell,
  ReferenceLine,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import {
  EvolutionPoint,
  EvolutionTimelineMeta,
  DailyPerformancePoint,
} from '../../../hooks/usePortfolioPerformance';
import {
  buildEvolutionTimelineConfig,
  formatEvolutionXTick,
  getDenominationDecimals,
  formatDenominationValue,
  formatChartAxisTick,
} from '../../../utils/portfolioPerformanceEngine';
import { TrendingUp, Activity, Scale, BarChart3, Check } from 'lucide-react';
import { formatFullDateTime } from '../../../utils/dateTimeHelper';

export interface FeeSeriesVisibility {
  funding: boolean;
  tradingFee: boolean;
  netFees: boolean;
}

interface Props {
  series?: EvolutionPoint[];
  evolutionSeries?: EvolutionPoint[];
  evolutionMeta?: EvolutionTimelineMeta;
  dailySeries?: DailyPerformancePoint[];
  initialBalance?: string;
  finalBalance?: string;
  denomination: string;
  isPrivateMode: boolean;
}

type TranslateFn = (key: string, defaultValue: string) => string;

export interface TradingEvolutionTooltipProps {
  active?: boolean;
  payload?: readonly { payload?: EvolutionPoint }[];
  denomination: string;
  isPrivateMode: boolean;
  locale: string;
  t: TranslateFn;
}

export function TradingEvolutionTooltip({
  active,
  payload,
  denomination,
  isPrivateMode,
  locale,
  t,
}: TradingEvolutionTooltipProps) {
  if (!active || !payload || !payload.length || !payload[0].payload) return null;
  const data = payload[0].payload;
  const grossTrading = data.grossTradingGain ?? data.tradingGain;
  const tradingFee = data.tradingFee ?? 0;

  const formatGain = (val: number) =>
    isPrivateMode
      ? '****'
      : `${formatDenominationValue(val, denomination, { showPlus: true })} ${denomination}`;

  const feeTone =
    tradingFee < 0 ? 'text-danger' : tradingFee > 0 ? 'text-success' : 'text-fg-muted';

  return (
    <div className="bg-elevated border border-line p-3 rounded-lg shadow-xl text-xs space-y-1.5">
      <div className="font-semibold text-fg border-b border-line pb-1 font-mono tabular-nums">
        {formatFullDateTime(data.timestamp, {
          locale,
          monthFormat: 'short',
          includeYear: true,
          includeSeconds: false,
          timeZone: 'UTC',
        })}{' '}
        <span className="text-[10px] text-fg-muted font-sans font-normal">(UTC)</span>
      </div>
      <div className="flex items-center justify-between gap-5 text-fg-muted">
        <span>{t('analytics.portfolio.evolution.grossTradingPnlLabel', 'Gross Trade PnL')}:</span>
        <span className="font-mono tabular-nums text-right text-fg">{formatGain(grossTrading)}</span>
      </div>
      <div className="flex items-center justify-between gap-5 text-fg-muted">
        <span>{t('analytics.portfolio.evolution.tradingFeeLabel', 'Trading Fee')}:</span>
        <span className={`font-mono tabular-nums text-right ${feeTone}`}>{formatGain(tradingFee)}</span>
      </div>
      <div className="flex items-center justify-between gap-5 text-tone-amber font-bold pt-1 border-t border-line/60">
        <span>{t('analytics.portfolio.evolution.netTradingPnlLabel', 'Net Trading PnL')}:</span>
        <span className="font-mono tabular-nums text-right">{formatGain(data.tradingGain)}</span>
      </div>
    </div>
  );
}

export interface FeesComparisonTooltipProps {
  active?: boolean;
  payload?: readonly { payload?: EvolutionPoint }[];
  denomination: string;
  isPrivateMode: boolean;
  locale: string;
  visibility: FeeSeriesVisibility;
  t: TranslateFn;
}

export function FeesComparisonTooltip({
  active,
  payload,
  denomination,
  isPrivateMode,
  locale,
  visibility,
  t,
}: FeesComparisonTooltipProps) {
  if (!active || !payload || !payload.length || !payload[0].payload) return null;
  const showFunding = visibility.funding;
  const showTradingFee = visibility.tradingFee;
  const showNetFees = visibility.netFees;
  if (!showFunding && !showTradingFee && !showNetFees) return null;

  const data = payload[0].payload;
  const fundingFee = data.fundingGain;
  const tradingFee = data.tradingFee ?? 0;
  const netFees = data.netFees ?? fundingFee + tradingFee;

  const formatGain = (val: number) =>
    isPrivateMode
      ? '****'
      : `${formatDenominationValue(val, denomination, { showPlus: true })} ${denomination}`;

  return (
    <div className="bg-elevated border border-line p-3 rounded-lg shadow-xl text-xs space-y-1.5">
      <div className="font-semibold text-fg border-b border-line pb-1 font-mono tabular-nums">
        {formatFullDateTime(data.timestamp, {
          locale,
          monthFormat: 'short',
          includeYear: true,
          includeSeconds: false,
          timeZone: 'UTC',
        })}{' '}
        <span className="text-[10px] text-fg-muted font-sans font-normal">(UTC)</span>
      </div>
      {showFunding && (
        <div className="flex items-center justify-between gap-5 text-success">
          <span>{t('analytics.portfolio.evolution.fundingFeeLabel', 'Funding Fee')}:</span>
          <span className="font-mono tabular-nums text-right">{formatGain(fundingFee)}</span>
        </div>
      )}
      {showTradingFee && (
        <div className="flex items-center justify-between gap-5 text-danger">
          <span>{t('analytics.portfolio.evolution.tradingFeeLabel', 'Trading Fee')}:</span>
          <span className="font-mono tabular-nums text-right">{formatGain(tradingFee)}</span>
        </div>
      )}
      {showNetFees && (
        <div
          className={`flex items-center justify-between gap-5 text-fg font-bold ${
            showFunding || showTradingFee ? 'pt-1 border-t border-line/60' : ''
          }`}
        >
          <span className="text-tone-cyan">
            {t('analytics.portfolio.evolution.netFeesImpactLabel', 'Net Fees Impact')}:
          </span>
          <span className={`font-mono tabular-nums text-right ${netFees >= 0 ? 'text-success' : 'text-danger'}`}>
            {formatGain(netFees)}
          </span>
        </div>
      )}
    </div>
  );
}

export interface CapitalTrajectoryTooltipProps {
  active?: boolean;
  payload?: readonly { payload?: DailyPerformancePoint }[];
  denomination: string;
  isPrivateMode: boolean;
  t: TranslateFn;
}

export function CapitalTrajectoryTooltip({
  active,
  payload,
  denomination,
  isPrivateMode,
  t,
}: CapitalTrajectoryTooltipProps) {
  if (!active || !payload || !payload.length || !payload[0].payload) return null;
  const data = payload[0].payload;
  const netTransfer = data.netTransfer ?? 0;
  const capitalBalance = data.capitalBalance ?? data.cumulativeTotal;

  const formatGain = (val: number) =>
    isPrivateMode
      ? '****'
      : `${formatDenominationValue(val, denomination, { showPlus: true })} ${denomination}`;

  const formatBalance = (val: number) =>
    isPrivateMode
      ? '****'
      : `${formatDenominationValue(val, denomination, { showPlus: false })} ${denomination}`;

  return (
    <div className="bg-elevated border border-line p-3 rounded-lg shadow-xl text-xs space-y-1.5">
      <div className="flex items-center justify-between gap-4 border-b border-line pb-1">
        <span className="font-semibold text-fg font-mono tabular-nums">
          {data.dateKey} <span className="text-[10px] text-fg-muted font-sans font-normal">(UTC)</span>
        </span>
        <span className="text-[11px] text-fg-muted font-mono tabular-nums">
          {isPrivateMode ? '****' : `${data.trades} ${t('analytics.portfolio.evolution.dailyTradesLabel', 'Trades')}`}
        </span>
      </div>
      <div className="flex items-center justify-between gap-5">
        <span className="text-fg-muted">{t('analytics.portfolio.evolution.dailyPnlLabel', 'Daily Net PnL')}:</span>
        <span className={`font-mono tabular-nums font-bold ${data.dailyTotal >= 0 ? 'text-success' : 'text-danger'}`}>
          {formatGain(data.dailyTotal)}
        </span>
      </div>
      <div className="flex items-center justify-between gap-5 text-fg-muted">
        <span>{t('analytics.portfolio.evolution.tradingGainLabel', 'Trading Gain')}:</span>
        <span className="font-mono tabular-nums text-tone-amber">{formatGain(data.tradingGain)}</span>
      </div>
      <div className="flex items-center justify-between gap-5 text-fg-muted">
        <span>{t('analytics.portfolio.evolution.fundingFeeLabel', 'Funding Fee')}:</span>
        <span className={`font-mono tabular-nums ${data.fundingGain >= 0 ? 'text-success' : 'text-danger'}`}>
          {formatGain(data.fundingGain)}
        </span>
      </div>
      {data.otherOpGain !== 0 && (
        <div className="flex items-center justify-between gap-5 text-fg-muted">
          <span>{t('analytics.portfolio.evolution.otherOpsLabel', 'Other Ops')}:</span>
          <span className="font-mono tabular-nums text-tone-cyan">{formatGain(data.otherOpGain)}</span>
        </div>
      )}
      {netTransfer !== 0 && (
        <div className="flex items-center justify-between gap-5 text-fg-muted">
          <span>{t('analytics.portfolio.evolution.netTransfersLabel', 'Net Transfers')}:</span>
          <span className={`font-mono tabular-nums ${netTransfer >= 0 ? 'text-fg' : 'text-danger'}`}>
            {formatGain(netTransfer)}
          </span>
        </div>
      )}
      <div className="flex items-center justify-between gap-5 pt-1 border-t border-line/60 font-bold text-fg">
        <span>{t('analytics.portfolio.evolution.totalCapitalLabel', 'Total Capital')}:</span>
        <span className="font-mono tabular-nums text-accent">{formatBalance(capitalBalance)}</span>
      </div>
      <div className="flex items-center justify-between gap-5 text-fg-muted">
        <span>{t('analytics.portfolio.evolution.cumulativePnlLabel', 'Cumulative PnL')}:</span>
        <span className={`font-mono tabular-nums ${data.cumulativeTotal >= 0 ? 'text-success' : 'text-danger'}`}>
          {formatGain(data.cumulativeTotal)}
        </span>
      </div>
      <div className="flex items-center justify-between gap-5 text-fg-muted">
        <span>{t('analytics.portfolio.evolution.drawdownLabel', 'Drawdown from Peak')}:</span>
        <span className={`font-mono tabular-nums ${data.drawdown < 0 ? 'text-danger' : 'text-fg-muted'}`}>
          {formatGain(data.drawdown)}
        </span>
      </div>
    </div>
  );
}

export const BalanceEvolutionSection = React.memo(function BalanceEvolutionSection({
  series: propSeries,
  evolutionSeries,
  evolutionMeta,
  dailySeries = [],
  initialBalance,
  finalBalance,
  denomination,
  isPrivateMode,
}: Props) {
  const { t, i18n } = useTranslation();
  const [feeVisibility, setFeeVisibility] = useState<FeeSeriesVisibility>({
    funding: true,
    tradingFee: true,
    netFees: true,
  });

  const toggleFeeSeries = (key: keyof FeeSeriesVisibility) =>
    setFeeVisibility((prev) => ({ ...prev, [key]: !prev[key] }));

  const decimals = getDenominationDecimals(denomination);

  const parsedInitialBalance = useMemo(() => {
    if (initialBalance === undefined) return null;
    const n = Number(initialBalance);
    return Number.isFinite(n) ? n : null;
  }, [initialBalance]);

  const normalizedDailySeries = useMemo(
    () =>
      dailySeries.map((pt) => ({
        ...pt,
        capitalBalance:
          pt.capitalBalance ??
          Number(((parsedInitialBalance ?? 0) + pt.cumulativeTotal).toFixed(decimals)),
      })),
    [dailySeries, parsedInitialBalance, decimals]
  );

  const capitalAxisDomain = useMemo<[number, number] | ['auto', 'auto']>(() => {
    if (normalizedDailySeries.length === 0) return ['auto', 'auto'];
    const values = normalizedDailySeries.map((pt) => pt.capitalBalance);
    if (parsedInitialBalance !== null) values.push(parsedInitialBalance);
    const minVal = Math.min(...values);
    const maxVal = Math.max(...values);
    const span = maxVal - minVal;
    const pad =
      span > 0
        ? span * 0.12
        : Math.max(Math.abs(maxVal) * 0.01, decimals === 2 ? 1 : 1e-6);
    return [minVal - pad, maxVal + pad];
  }, [normalizedDailySeries, parsedInitialBalance, decimals]);
  const rawSeries = propSeries || evolutionSeries || [];
  const series = useMemo(
    () =>
      rawSeries.map((pt) => {
        const tradingFee = pt.tradingFee ?? 0;
        return {
          ...pt,
          grossTradingGain: pt.grossTradingGain ?? pt.tradingGain,
          tradingFee,
          netFees: pt.netFees ?? Number((pt.fundingGain + tradingFee).toFixed(decimals)),
        };
      }),
    [rawSeries, decimals]
  );

  const resolvedMeta = useMemo<EvolutionTimelineMeta | null>(() => {
    if (evolutionMeta) return evolutionMeta;
    if (series.length === 0) return null;
    return buildEvolutionTimelineConfig(
      series[0].timestamp,
      series[series.length - 1].timestamp
    );
  }, [evolutionMeta, series]);

  const progressionLabel = useMemo(() => {
    switch (resolvedMeta?.granularity) {
      case 'intraday':
        return t('analytics.portfolio.evolution.progressionIntraday', 'Intraday Progression · 4h Ticks (UTC)');
      case 'daily':
      case 'multiDay':
        return t('analytics.portfolio.evolution.progressionDaily', 'Daily Progression (UTC)');
      case 'period':
        return t('analytics.portfolio.evolution.progressionPeriod', 'Period Progression (UTC)');
      case 'monthly':
        return t('analytics.portfolio.evolution.progressionMonthly', 'Monthly Progression (UTC)');
      default:
        return t('analytics.portfolio.evolution.cumulativeProgression', 'Cumulative Progression (UTC)');
    }
  }, [resolvedMeta?.granularity, t]);

  const formatYAxisTick = (rawValue: unknown): string =>
    formatChartAxisTick(rawValue, denomination, isPrivateMode);

  const yAxisWidth = isPrivateMode ? 46 : (decimals === 2 ? 62 : 84);

  const renderXAxis = () => {
    if (!resolvedMeta) {
      return <XAxis dataKey="dateStr" stroke="var(--fg-muted)" fontSize={10} tickLine={false} />;
    }
    return (
      <XAxis
        dataKey="timestamp"
        type="number"
        scale="time"
        domain={[resolvedMeta.domainStart, resolvedMeta.domainEnd]}
        ticks={resolvedMeta.ticks}
        tickFormatter={(val) => formatEvolutionXTick(Number(val), resolvedMeta, i18n.language)}
        interval="preserveStartEnd"
        minTickGap={18}
        stroke="var(--fg-muted)"
        fontSize={10}
        tickLine={false}
      />
    );
  };

  const emptyMessage = t(
    'analytics.portfolio.evolution.emptyChart',
    'No operational activity recorded in this UTC timeframe.'
  );

  const showFundingLine = feeVisibility.funding;
  const showTradingFeeLine = feeVisibility.tradingFee;
  const showNetFeesLine = feeVisibility.netFees;
  const hasAnyFeeSeries = showFundingLine || showTradingFeeLine || showNetFeesLine;
  const isNetFeesDashed = showNetFeesLine && (showFundingLine || showTradingFeeLine);

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-line/60">
        <h3 className="text-base font-bold text-fg flex items-center gap-2">
          <TrendingUp className="w-4 h-4 text-accent" />
          {t('analytics.portfolio.evolution.title', 'Balance Evolution & Capital Trajectory')}
        </h3>
        <span className="text-xs text-fg-muted font-mono tabular-nums">{progressionLabel}</span>
      </div>

      {/* Chart 1: Total Capital Trajectory & Daily PnL (UTC) */}
      <div className="bg-surface border border-line rounded-xl p-4 flex flex-col justify-between">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <span className="text-xs font-semibold text-fg uppercase tracking-wider flex items-center gap-1.5">
            <BarChart3 className="w-3.5 h-3.5 text-accent shrink-0" />
            {t('analytics.portfolio.evolution.capitalTrajectoryTitle', 'Total Capital Trajectory & Daily PnL ({{denom}})', { denom: denomination })}
          </span>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-fg-muted">
            {initialBalance !== undefined && finalBalance !== undefined && (
              <div className="flex items-center gap-2 font-mono tabular-nums">
                <span>
                  {t('analytics.portfolio.evolution.initialBalanceShort', 'Initial')}:{' '}
                  <strong className="text-fg font-semibold">
                    {isPrivateMode ? '****' : `${initialBalance} ${denomination}`}
                  </strong>
                </span>
                <span className="text-fg-muted/60" aria-hidden="true">→</span>
                <span>
                  {t('analytics.portfolio.evolution.finalBalanceShort', 'Final')}:{' '}
                  <strong className="text-accent font-semibold">
                    {isPrivateMode ? '****' : `${finalBalance} ${denomination}`}
                  </strong>
                </span>
              </div>
            )}
            <div className="flex items-center gap-4">
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <span className="w-2.5 h-2.5 rounded-xs bg-success/75 inline-block" aria-hidden="true" />
                <span>{t('analytics.portfolio.evolution.dailyPnlLabel', 'Daily Net PnL')}</span>
              </span>
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <span className="w-2.5 h-0.5 bg-accent inline-block" aria-hidden="true" />
                <span>{t('analytics.portfolio.evolution.totalCapitalLabel', 'Total Capital')}</span>
              </span>
            </div>
          </div>
        </div>

        <div className="h-60 w-full">
          {normalizedDailySeries.length === 0 ? (
            <div className="h-full w-full flex items-center justify-center text-xs text-fg-muted text-center px-4">
              {emptyMessage}
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={normalizedDailySeries} margin={{ top: 10, right: 6, left: 4, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" vertical={false} />
                <XAxis
                  dataKey="dateLabel"
                  minTickGap={18}
                  stroke="var(--fg-muted)"
                  fontSize={10}
                  tickLine={false}
                />
                <YAxis
                  yAxisId="capital"
                  orientation="left"
                  width={yAxisWidth}
                  domain={capitalAxisDomain}
                  stroke="var(--fg-muted)"
                  fontSize={10}
                  tickLine={false}
                  tickFormatter={formatYAxisTick}
                />
                <YAxis
                  yAxisId="pnl"
                  orientation="right"
                  width={yAxisWidth}
                  stroke="var(--fg-muted)"
                  fontSize={10}
                  tickLine={false}
                  tickFormatter={formatYAxisTick}
                />
                {parsedInitialBalance !== null && (
                  <ReferenceLine
                    yAxisId="capital"
                    y={parsedInitialBalance}
                    stroke="var(--line-strong)"
                    strokeDasharray="3 3"
                  />
                )}
                <ReferenceLine yAxisId="pnl" y={0} stroke="var(--line-strong)" strokeDasharray="3 3" />
                <Tooltip
                  content={({ active, payload }) => (
                    <CapitalTrajectoryTooltip
                      active={active}
                      payload={payload as readonly { payload?: DailyPerformancePoint }[]}
                      denomination={denomination}
                      isPrivateMode={isPrivateMode}
                      t={t}
                    />
                  )}
                />
                <Bar
                  yAxisId="pnl"
                  dataKey="dailyTotal"
                  radius={[3, 3, 0, 0]}
                  maxBarSize={28}
                  isAnimationActive={false}
                >
                  {normalizedDailySeries.map((entry, idx) => (
                    <Cell
                      key={`daily-${entry.dateKey}-${idx}`}
                      fill={entry.dailyTotal >= 0 ? 'var(--success)' : 'var(--danger)'}
                      fillOpacity={0.72}
                    />
                  ))}
                </Bar>
                <Line
                  yAxisId="capital"
                  type="monotone"
                  dataKey="capitalBalance"
                  stroke="var(--accent)"
                  strokeWidth={2.25}
                  dot={normalizedDailySeries.length <= 2 ? { r: 3 } : false}
                  activeDot={{ r: 4 }}
                  isAnimationActive={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Chart 2: Trading Gains Evolution */}
        <div className="bg-surface border border-line rounded-xl p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2 mb-3 min-h-[30px]">
            <span className="text-xs font-semibold text-fg uppercase tracking-wider flex items-center gap-1.5">
              <Activity className="w-3.5 h-3.5 text-tone-amber shrink-0" />
              {t('analytics.portfolio.evolution.tradingEvolutionTitle', 'Trading Gains Evolution ({{denom}})', { denom: denomination })}
            </span>
          </div>

          <div className="h-56 w-full">
            {series.length === 0 ? (
              <div className="h-full w-full flex items-center justify-center text-xs text-fg-muted text-center px-4">
                {emptyMessage}
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={series} margin={{ top: 10, right: 12, left: 4, bottom: 0 }}>
                  <defs>
                    <linearGradient id="tradingGainGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="var(--warning)" stopOpacity={0.4} />
                      <stop offset="95%" stopColor="var(--warning)" stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" vertical={false} />
                  {renderXAxis()}
                  <YAxis
                    width={yAxisWidth}
                    stroke="var(--fg-muted)"
                    fontSize={10}
                    tickLine={false}
                    tickFormatter={formatYAxisTick}
                  />
                  <ReferenceLine y={0} stroke="var(--line-strong)" strokeDasharray="3 3" />
                  <Tooltip
                    content={({ active, payload }) => (
                      <TradingEvolutionTooltip
                        active={active}
                        payload={payload as readonly { payload?: EvolutionPoint }[]}
                        denomination={denomination}
                        isPrivateMode={isPrivateMode}
                        locale={i18n.language}
                        t={t}
                      />
                    )}
                  />
                  <Area
                    type="monotone"
                    dataKey="tradingGain"
                    stroke="var(--warning)"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#tradingGainGrad)"
                    isAnimationActive={false}
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Chart 3: Funding vs. Trading Fees Comparison */}
        <div className="bg-surface border border-line rounded-xl p-4 flex flex-col justify-between">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 mb-3 min-h-[30px]">
            <span className="text-xs font-semibold text-fg uppercase tracking-wider flex items-center gap-1.5">
              <Scale className="w-3.5 h-3.5 text-success shrink-0" />
              {t('analytics.portfolio.evolution.feesComparisonTitle', 'Funding vs. Trading Fees ({{denom}})', { denom: denomination })}
            </span>

            <div
              role="group"
              aria-label={t('analytics.portfolio.evolution.feeModeAriaLabel', 'Fee series visibility')}
              className="flex flex-wrap items-center gap-3.5 text-[11px]"
            >
              {(
                [
                  {
                    key: 'funding',
                    checked: showFundingLine,
                    label: t('analytics.portfolio.evolution.fundingFeeLabel', 'Funding Fee'),
                    boxClass: 'border-success/70 bg-success/15 text-success',
                    swatchClass: 'w-2.5 h-0.5 bg-success',
                  },
                  {
                    key: 'tradingFee',
                    checked: showTradingFeeLine,
                    label: t('analytics.portfolio.evolution.tradingFeeLabel', 'Trading Fee'),
                    boxClass: 'border-danger/70 bg-danger/15 text-danger',
                    swatchClass: 'w-2.5 h-0.5 bg-danger',
                  },
                  {
                    key: 'netFees',
                    checked: showNetFeesLine,
                    label: t('analytics.portfolio.evolution.netFeesLabel', 'Net Fees'),
                    boxClass: 'border-tone-cyan/70 bg-tone-cyan/15 text-tone-cyan',
                    swatchClass: `w-3 border-t-2 border-tone-cyan ${isNetFeesDashed ? 'border-dashed' : ''}`,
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
                    onChange={() => toggleFeeSeries(item.key)}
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
                  <span className="font-medium">{item.label}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="h-56 w-full">
            {series.length === 0 ? (
              <div className="h-full w-full flex items-center justify-center text-xs text-fg-muted text-center px-4">
                {emptyMessage}
              </div>
            ) : !hasAnyFeeSeries ? (
              <div className="h-full w-full flex items-center justify-center text-xs text-fg-muted text-center px-4">
                {t('analytics.portfolio.evolution.noFeeSeriesSelected', 'Select at least one fee series above to display.')}
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={series} margin={{ top: 10, right: 12, left: 4, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" vertical={false} />
                  {renderXAxis()}
                  <YAxis
                    width={yAxisWidth}
                    stroke="var(--fg-muted)"
                    fontSize={10}
                    tickLine={false}
                    tickFormatter={formatYAxisTick}
                  />
                  <ReferenceLine y={0} stroke="var(--line-strong)" strokeDasharray="3 3" />
                  <Tooltip
                    content={({ active, payload }) => (
                      <FeesComparisonTooltip
                        active={active}
                        payload={payload as readonly { payload?: EvolutionPoint }[]}
                        denomination={denomination}
                        isPrivateMode={isPrivateMode}
                        locale={i18n.language}
                        visibility={feeVisibility}
                        t={t}
                      />
                    )}
                  />
                  {showFundingLine && (
                    <Line
                      type="monotone"
                      dataKey="fundingGain"
                      stroke="var(--success)"
                      strokeWidth={2}
                      dot={false}
                      activeDot={{ r: 4 }}
                      isAnimationActive={false}
                    />
                  )}
                  {showTradingFeeLine && (
                    <Line
                      type="monotone"
                      dataKey="tradingFee"
                      stroke="var(--danger)"
                      strokeWidth={2}
                      dot={false}
                      activeDot={{ r: 4 }}
                      isAnimationActive={false}
                    />
                  )}
                  {showNetFeesLine && (
                    <Line
                      type="monotone"
                      dataKey="netFees"
                      stroke="var(--tone-cyan)"
                      strokeWidth={2}
                      strokeDasharray={isNetFeesDashed ? '5 3' : undefined}
                      dot={false}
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
    </div>
  );
});
