import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import { EvolutionPoint, EvolutionTimelineMeta } from '../../../hooks/usePortfolioPerformance';
import {
  buildEvolutionTimelineConfig,
  formatEvolutionXTick,
  getDenominationDecimals,
} from '../../../utils/portfolioPerformanceEngine';
import { TrendingUp, Activity } from 'lucide-react';
import { formatFullDateTime } from '../../../utils/dateTimeHelper';

interface Props {
  series?: EvolutionPoint[];
  evolutionSeries?: EvolutionPoint[];
  evolutionMeta?: EvolutionTimelineMeta;
  denomination: string;
  isPrivateMode: boolean;
}

export const BalanceEvolutionSection = React.memo(function BalanceEvolutionSection({
  series: propSeries,
  evolutionSeries,
  evolutionMeta,
  denomination,
  isPrivateMode,
}: Props) {
  const { t, i18n } = useTranslation();
  const series = propSeries || evolutionSeries || [];
  const decimals = getDenominationDecimals(denomination);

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

  const formatYAxisTick = (rawValue: unknown): string => {
    if (isPrivateMode) return '****';
    const num = Number(rawValue);
    if (!Number.isFinite(num)) return '';
    if (num === 0) return '0';
    const abs = Math.abs(num);
    if (abs >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
    if (abs >= 10_000) return `${(num / 1_000).toFixed(1)}k`;
    if (abs >= 1) {
      return num.toFixed(decimals === 2 ? 2 : 4).replace(/\.?0+$/, '');
    }
    return num.toFixed(decimals).replace(/\.?0+$/, '');
  };

  const yAxisWidth = isPrivateMode ? 46 : (decimals === 2 ? 58 : 74);

  const customTooltip = ({
    active,
    payload,
  }: {
    active?: boolean;
    payload?: readonly { payload?: EvolutionPoint }[];
  }) => {
    if (!active || !payload || !payload.length || !payload[0].payload) return null;
    const data = payload[0].payload;
    const otherOpGain = data.otherOpGain ?? 0;
    return (
      <div className="bg-elevated border border-line p-3 rounded-lg shadow-xl text-xs space-y-1.5 font-mono tabular-nums">
        <div className="font-semibold text-fg border-b border-line pb-1">
          {formatFullDateTime(data.timestamp, {
            locale: i18n.language,
            monthFormat: 'short',
            includeYear: true,
            includeSeconds: false,
            timeZone: 'UTC',
          })}{' '}
          <span className="text-[10px] text-fg-muted">(UTC)</span>
        </div>
        <div className="flex justify-between gap-4 text-tone-amber">
          <span>{t('analytics.portfolio.evolution.tradingGainLabel', 'Trading Gain')}:</span>
          <span>{isPrivateMode ? '****' : `${data.tradingGain > 0 ? '+' : ''}${data.tradingGain} ${denomination}`}</span>
        </div>
        <div className="flex justify-between gap-4 text-success">
          <span>{t('analytics.portfolio.evolution.fundingGainLabel', 'Funding Gain')}:</span>
          <span>{isPrivateMode ? '****' : `${data.fundingGain > 0 ? '+' : ''}${data.fundingGain} ${denomination}`}</span>
        </div>
        {otherOpGain !== 0 && (
          <div className="flex justify-between gap-4 text-tone-cyan">
            <span>{t('analytics.portfolio.evolution.otherOpsLabel', 'Other Ops')}:</span>
            <span>{isPrivateMode ? '****' : `${otherOpGain > 0 ? '+' : ''}${otherOpGain} ${denomination}`}</span>
          </div>
        )}
        <div className="flex justify-between gap-4 text-fg font-bold pt-1 border-t border-line/60">
          <span>{t('analytics.portfolio.evolution.totalCombinedLabel', 'Total Combined')}:</span>
          <span>{isPrivateMode ? '****' : `${data.totalGain > 0 ? '+' : ''}${data.totalGain} ${denomination}`}</span>
        </div>
      </div>
    );
  };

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

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Chart 1: Trading Gains Evolution */}
        <div className="bg-surface border border-line rounded-xl p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold text-fg uppercase tracking-wider flex items-center gap-1.5">
              <Activity className="w-3.5 h-3.5 text-tone-amber" />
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
                  <Tooltip content={customTooltip} />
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

        {/* Chart 2: Funding Gains Evolution */}
        <div className="bg-surface border border-line rounded-xl p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold text-fg uppercase tracking-wider flex items-center gap-1.5">
              <TrendingUp className="w-3.5 h-3.5 text-success" />
              {t('analytics.portfolio.evolution.fundingEvolutionTitle', 'Funding Gains Evolution ({{denom}})', { denom: denomination })}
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
                    <linearGradient id="fundingGainGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="var(--success)" stopOpacity={0.4} />
                      <stop offset="95%" stopColor="var(--success)" stopOpacity={0.0} />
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
                  <Tooltip content={customTooltip} />
                  <Area
                    type="monotone"
                    dataKey="fundingGain"
                    stroke="var(--success)"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#fundingGainGrad)"
                    isAnimationActive={false}
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>
    </div>
  );
});
