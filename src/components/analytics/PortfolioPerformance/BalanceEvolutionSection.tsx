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
import { TrendingUp, Activity, Scale, BarChart3 } from 'lucide-react';
import { formatFullDateTime } from '../../../utils/dateTimeHelper';

export type FeeComparisonMode = 'all' | 'funding' | 'tradingFee' | 'netFees';

interface Props {
  series?: EvolutionPoint[];
  evolutionSeries?: EvolutionPoint[];
  evolutionMeta?: EvolutionTimelineMeta;
  dailySeries?: DailyPerformancePoint[];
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
  mode: FeeComparisonMode;
  t: TranslateFn;
}

export function FeesComparisonTooltip({
  active,
  payload,
  denomination,
  isPrivateMode,
  locale,
  mode,
  t,
}: FeesComparisonTooltipProps) {
  if (!active || !payload || !payload.length || !payload[0].payload) return null;
  const data = payload[0].payload;
  const fundingFee = data.fundingGain;
  const tradingFee = data.tradingFee ?? 0;
  const netFees = data.netFees ?? fundingFee + tradingFee;

  const formatGain = (val: number) =>
    isPrivateMode
      ? '****'
      : `${formatDenominationValue(val, denomination, { showPlus: true })} ${denomination}`;

  const showFunding = mode === 'all' || mode === 'funding';
  const showTradingFee = mode === 'all' || mode === 'tradingFee';
  const showNetFees = mode === 'all' || mode === 'netFees';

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
            mode === 'all' ? 'pt-1 border-t border-line/60' : ''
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

  const formatGain = (val: number) =>
    isPrivateMode
      ? '****'
      : `${formatDenominationValue(val, denomination, { showPlus: true })} ${denomination}`;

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
      <div className="flex items-center justify-between gap-5 pt-1 border-t border-line/60 font-bold text-fg">
        <span>{t('analytics.portfolio.evolution.cumulativeTrajectoryLabel', 'Cumulative Trajectory')}:</span>
        <span className="font-mono tabular-nums text-accent">{formatGain(data.cumulativeTotal)}</span>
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
  denomination,
  isPrivateMode,
}: Props) {
  const { t, i18n } = useTranslation();
  const [feeViewMode, setFeeViewMode] = useState<FeeComparisonMode>('all');

  const decimals = getDenominationDecimals(denomination);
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

  const showFundingLine = feeViewMode === 'all' || feeViewMode === 'funding';
  const showTradingFeeLine = feeViewMode === 'all' || feeViewMode === 'tradingFee';
  const showNetFeesLine = feeViewMode === 'all' || feeViewMode === 'netFees';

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
          <div className="flex items-center gap-4 text-[11px] text-fg-muted">
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <span className="w-2.5 h-2.5 rounded-xs bg-success/75 inline-block" aria-hidden="true" />
              <span>{t('analytics.portfolio.evolution.dailyPnlLabel', 'Daily Net PnL')}</span>
            </span>
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <span className="w-2.5 h-0.5 bg-accent inline-block" aria-hidden="true" />
              <span>{t('analytics.portfolio.evolution.cumulativeTrajectoryLabel', 'Cumulative Trajectory')}</span>
            </span>
          </div>
        </div>

        <div className="h-60 w-full">
          {dailySeries.length === 0 ? (
            <div className="h-full w-full flex items-center justify-center text-xs text-fg-muted text-center px-4">
              {emptyMessage}
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={dailySeries} margin={{ top: 10, right: 12, left: 4, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" vertical={false} />
                <XAxis
                  dataKey="dateLabel"
                  minTickGap={18}
                  stroke="var(--fg-muted)"
                  fontSize={10}
                  tickLine={false}
                />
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
                    <CapitalTrajectoryTooltip
                      active={active}
                      payload={payload as readonly { payload?: DailyPerformancePoint }[]}
                      denomination={denomination}
                      isPrivateMode={isPrivateMode}
                      t={t}
                    />
                  )}
                />
                <Bar dataKey="dailyTotal" radius={[3, 3, 0, 0]} maxBarSize={28} isAnimationActive={false}>
                  {dailySeries.map((entry, idx) => (
                    <Cell
                      key={`daily-${entry.dateKey}-${idx}`}
                      fill={entry.dailyTotal >= 0 ? 'var(--success)' : 'var(--danger)'}
                      fillOpacity={0.72}
                    />
                  ))}
                </Bar>
                <Line
                  type="monotone"
                  dataKey="cumulativeTotal"
                  stroke="var(--accent)"
                  strokeWidth={2.25}
                  dot={dailySeries.length <= 2 ? { r: 3 } : false}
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
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3 min-h-[30px]">
            <div className="flex items-center gap-3 flex-wrap">
              <span className="text-xs font-semibold text-fg uppercase tracking-wider flex items-center gap-1.5">
                <Scale className="w-3.5 h-3.5 text-success shrink-0" />
                {t('analytics.portfolio.evolution.feesComparisonTitle', 'Funding vs. Trading Fees ({{denom}})', { denom: denomination })}
              </span>
              <div className="flex items-center gap-3 flex-wrap text-[11px] text-fg-muted">
                {showFundingLine && (
                  <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                    <span className="w-2.5 h-0.5 bg-success inline-block" aria-hidden="true" />
                    <span>{t('analytics.portfolio.evolution.fundingFeeLabel', 'Funding Fee')}</span>
                  </span>
                )}
                {showTradingFeeLine && (
                  <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                    <span className="w-2.5 h-0.5 bg-danger inline-block" aria-hidden="true" />
                    <span>{t('analytics.portfolio.evolution.tradingFeeLabel', 'Trading Fee')}</span>
                  </span>
                )}
                {showNetFeesLine && (
                  <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                    <span
                      className={`w-3 border-t-2 border-tone-cyan inline-block ${
                        feeViewMode === 'all' ? 'border-dashed' : ''
                      }`}
                      aria-hidden="true"
                    />
                    <span>{t('analytics.portfolio.evolution.netFeesLabel', 'Net Fees')}</span>
                  </span>
                )}
              </div>
            </div>

            <div
              role="group"
              aria-label={t('analytics.portfolio.evolution.feeModeAriaLabel', 'Fee series visibility')}
              className="flex flex-wrap items-center gap-0.5 bg-elevated p-0.5 rounded-lg border border-line shrink-0 max-w-full"
            >
              {(
                [
                  { id: 'all', label: t('analytics.portfolio.evolution.feeModeAll', 'All') },
                  { id: 'funding', label: t('analytics.portfolio.evolution.feeModeFunding', 'Funding Fee') },
                  { id: 'tradingFee', label: t('analytics.portfolio.evolution.feeModeTradingFee', 'Trading Fee') },
                  { id: 'netFees', label: t('analytics.portfolio.evolution.feeModeNetFees', 'Net Fees') },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={feeViewMode === opt.id}
                  onClick={() => setFeeViewMode(opt.id)}
                  className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    feeViewMode === opt.id
                      ? 'bg-accent text-fg shadow-sm'
                      : 'text-fg-muted hover:text-fg hover:bg-line/40'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="h-56 w-full">
            {series.length === 0 ? (
              <div className="h-full w-full flex items-center justify-center text-xs text-fg-muted text-center px-4">
                {emptyMessage}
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
                        mode={feeViewMode}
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
                      strokeDasharray={feeViewMode === 'all' ? '5 3' : undefined}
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
