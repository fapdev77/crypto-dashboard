import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, ChevronDown, ChevronRight, Scale, Shield } from 'lucide-react';
import type { HedgeExecutiveMetrics } from '../../../utils/hedgeExecutiveEngine';
import type {
  OpenInversePositionsNotice,
  OpenInverseSideSummary,
} from '../../../utils/hedgePerformanceEngine';
import { formatCoinAmount, formatUsdAmount } from './hedgePerformanceFormatters';

interface Props {
  notice: OpenInversePositionsNotice;
  coin: string;
  isPrivateMode: boolean;
  executiveMetrics?: HedgeExecutiveMetrics;
}

function formatPriceUsd(val: number): string {
  const abs = Math.abs(val);
  const maxFrac = abs > 0 && abs < 10 ? 4 : 2;
  return `$${val.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: maxFrac,
  })}`;
}

export const OpenInversePositionsTable = React.memo(function OpenInversePositionsTable({
  notice,
  coin,
  isPrivateMode,
  executiveMetrics,
}: Props) {
  const { t } = useTranslation();
  const [expandedGroups, setExpandedGroups] = useState<{ short: boolean; long: boolean }>({
    short: false,
    long: false,
  });

  if (notice.count === 0) return null;

  const mask = (text: string) => (isPrivateMode ? '****' : text);

  const activeGroups: OpenInverseSideSummary[] = [notice.shortGroup, notice.longGroup].filter(
    (g) => g.count > 0
  );
  const hasMultipleSides = notice.shortGroup.count > 0 && notice.longGroup.count > 0;
  const anyExpanded = activeGroups.some((g) => expandedGroups[g.side]);

  const isLongOnly = executiveMetrics
    ? executiveMetrics.isLongOnly
    : notice.longGroup.count > 0 && notice.shortGroup.count === 0;
  const isNetLong = executiveMetrics
    ? executiveMetrics.isNetLong
    : notice.consolidated.netSide === 'long';
  const isHedgeModeDualSide = executiveMetrics
    ? executiveMetrics.isHedgeModeDualSide
    : hasMultipleSides;
  const isOverHedgedShort = executiveMetrics ? executiveMetrics.isOverHedgedShort : false;
  const rawShortCoveragePct = executiveMetrics
    ? Math.round(executiveMetrics.actualRawShortCoveragePct)
    : 0;
  const theoreticalDepletionPriceUsd = executiveMetrics?.theoreticalDepletionPriceUsd ?? null;

  // Align Consolidated Short Protection with Future Price Simulator (net = max(0, Short - Long)).
  // Gross entry-locked Short remains visible as a secondary line when Hedge Mode dual sides exist.
  const grossShortProtectedUsd = executiveMetrics
    ? executiveMetrics.grossShortProtectedUsd
    : notice.shortGroup.protectedUsd;
  const netShortProtectedUsd = executiveMetrics
    ? executiveMetrics.netShortProtectedUsd
    : Math.max(0, notice.shortGroup.notionalUsd - notice.longGroup.notionalUsd);

  const hasDirectionalRiskBanner = isNetLong || isOverHedgedShort;

  const toggleGroup = (side: 'short' | 'long') => {
    setExpandedGroups((prev) => ({ ...prev, [side]: !prev[side] }));
  };

  const toggleAllGroups = () => {
    const next = !anyExpanded;
    setExpandedGroups({ short: next, long: next });
  };

  const pnlColor = (val: number) =>
    val > 1e-9 ? 'text-success' : val < -1e-9 ? 'text-danger' : 'text-fg-muted';

  const netBiasLabel =
    notice.consolidated.netSide === 'short'
      ? isOverHedgedShort
        ? t('hedgePro.hedgePerformance.openWarning.overHedgedShort', 'Over-hedged Short ({{pct}}%)', {
            pct: rawShortCoveragePct,
          })
        : t('hedgePro.hedgePerformance.openWarning.netShort', 'Net Short')
      : notice.consolidated.netSide === 'long'
        ? t('hedgePro.hedgePerformance.openWarning.netLong', 'Net Long')
        : t('hedgePro.hedgePerformance.openWarning.netNeutral', 'Neutral');

  const netBiasTone =
    notice.consolidated.netSide === 'short'
      ? isOverHedgedShort
        ? 'text-warning'
        : 'text-accent'
      : notice.consolidated.netSide === 'long'
        ? 'text-warning'
        : 'text-fg-muted';

  return (
    <div
      role="status"
      className={`bg-surface border rounded-xl overflow-hidden ${
        hasDirectionalRiskBanner ? 'border-warning/45' : 'border-line'
      }`}
    >
      {/* Header Bar */}
      <div className="px-4 py-3 border-b border-line/60 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-fg">
          {hasDirectionalRiskBanner ? (
            <AlertTriangle className="w-4 h-4 text-warning shrink-0" aria-hidden="true" />
          ) : (
            <Shield className="w-4 h-4 text-accent shrink-0" aria-hidden="true" />
          )}
          <span>
            {t(
              'hedgePro.hedgePerformance.openWarning.title',
              'Open Coin-M Positions Detected for {{coin}} ({{count}})',
              { coin, count: notice.count }
            )}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <span className="text-fg-muted">
            {t(
              'hedgePro.hedgePerformance.openWarning.realizedOnlyNote',
              'Chart & table reflect realized ledger balances only — unrealized PnL is excluded.'
            )}
          </span>
          {activeGroups.length > 0 && (
            <button
              type="button"
              onClick={toggleAllGroups}
              className="text-xs font-medium text-accent hover:underline whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 rounded px-1"
            >
              {anyExpanded
                ? t('hedgePro.hedgePerformance.openWarning.collapseAll', 'Collapse contracts')
                : t('hedgePro.hedgePerformance.openWarning.expandAll', 'Expand contracts')}
            </button>
          )}
        </div>
      </div>

      {/* Contextual Risk / Hedge Mode Strip */}
      {isNetLong && (
        <div className="px-4 py-2.5 border-b border-line/60 bg-warning/5 flex flex-wrap items-start gap-2 text-xs text-fg">
          <AlertTriangle className="w-3.5 h-3.5 text-warning shrink-0 mt-0.5" aria-hidden="true" />
          <div className="min-w-0 leading-relaxed">
            <span className="font-semibold text-warning">
              {isLongOnly
                ? t('hedgePro.hedgePerformance.openWarning.longOnlyTitle', 'Long-Only Directional Exposure')
                : t('hedgePro.hedgePerformance.openWarning.netLongTitle', 'Net Long Exposure (Hedge Mode)')}
              :{' '}
            </span>
            <span className="text-fg-muted">
              {t(
                'hedgePro.hedgePerformance.openWarning.netLongWarning',
                'Coin-M Long contracts amplify both upside and downside in USD and accelerate coin losses on drops — they do not protect against downside.'
              )}
            </span>
            {theoreticalDepletionPriceUsd !== null && (
              <span className="font-mono tabular-nums text-fg ml-1.5">
                {t(
                  'hedgePro.hedgePerformance.openWarning.depletionHint',
                  'Est. collateral depletion: {{price}} (excl. maint. margin/fees).',
                  { price: formatPriceUsd(theoreticalDepletionPriceUsd) }
                )}
              </span>
            )}
          </div>
        </div>
      )}

      {!isNetLong && isOverHedgedShort && (
        <div className="px-4 py-2.5 border-b border-line/60 bg-warning/5 flex flex-wrap items-start gap-2 text-xs text-fg">
          <AlertTriangle className="w-3.5 h-3.5 text-warning shrink-0 mt-0.5" aria-hidden="true" />
          <div className="min-w-0 leading-relaxed">
            <span className="font-semibold text-warning">
              {t(
                'hedgePro.hedgePerformance.openWarning.overHedgedTitle',
                'Over-hedged Short ({{pct}}%)',
                { pct: rawShortCoveragePct }
              )}
              :{' '}
            </span>
            <span className="text-fg-muted">
              {t(
                'hedgePro.hedgePerformance.openWarning.overHedgedBody',
                'Net Short notional exceeds your current USD equity. USD value rises on market drops and decreases on rallies.'
              )}
            </span>
          </div>
        </div>
      )}

      {!isNetLong && !isOverHedgedShort && isHedgeModeDualSide && (
        <div className="px-4 py-2 border-b border-line/60 bg-accent/5 flex flex-wrap items-center gap-2 text-xs text-fg-muted">
          <Scale className="w-3.5 h-3.5 text-accent shrink-0" aria-hidden="true" />
          <span>
            {t(
              'hedgePro.hedgePerformance.openWarning.hedgeModeActiveNote',
              'Hedge Mode active: opposing Long and Short Coin-M legs offset each other. Consolidated Short Protection reflects net exposure (matching the simulator).'
            )}
          </span>
        </div>
      )}

      {/* Structured Long / Short / Consolidated Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-xs text-left border-collapse">
          <thead>
            <tr className="bg-elevated/50 border-b border-line/70 text-fg-muted font-medium">
              <th className="py-2 px-4 whitespace-nowrap">
                {t('hedgePro.hedgePerformance.openWarning.colDirection', 'Direction')}
              </th>
              <th className="py-2 px-3 text-right whitespace-nowrap">
                {t('hedgePro.hedgePerformance.openWarning.colContracts', 'Contracts')}
              </th>
              <th className="py-2 px-3 text-right whitespace-nowrap">
                {t('hedgePro.hedgePerformance.openWarning.colSize', 'Size ({{coin}} / USD)', { coin })}
              </th>
              <th className="py-2 px-3 text-right whitespace-nowrap">
                {t('hedgePro.hedgePerformance.openWarning.colProtected', 'Short Protection')}
              </th>
              <th className="py-2 px-4 text-right whitespace-nowrap">
                {t('hedgePro.hedgePerformance.openWarning.colUnrealizedPnl', 'Unrealized PnL')}
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-line/50">
            {activeGroups.map((group) => {
              const isShort = group.side === 'short';
              const isExpanded = expandedGroups[group.side];
              const sideLabel = isShort
                ? t('hedgePro.hedgePerformance.openWarning.sideShort', 'Short')
                : t('hedgePro.hedgePerformance.openWarning.sideLong', 'Long');
              const sideRoleHint = isShort
                ? t('hedgePro.hedgePerformance.openWarning.shortHint', 'USD Hedge')
                : t('hedgePro.hedgePerformance.openWarning.longHint', 'Directional');

              return (
                <React.Fragment key={group.side}>
                  {/* Group Summary Row */}
                  <tr
                    onClick={() => toggleGroup(group.side)}
                    className="hover:bg-elevated/40 transition-colors cursor-pointer select-none"
                  >
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <button
                        type="button"
                        aria-expanded={isExpanded}
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleGroup(group.side);
                        }}
                        className="inline-flex items-center gap-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 rounded cursor-pointer"
                      >
                        {isExpanded ? (
                          <ChevronDown className="w-3.5 h-3.5 text-fg-muted shrink-0" aria-hidden="true" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5 text-fg-muted shrink-0" aria-hidden="true" />
                        )}
                        <span className={`font-semibold ${isShort ? 'text-accent' : 'text-warning'}`}>
                          {sideLabel}
                        </span>
                        <span className="text-fg-muted font-normal">· {sideRoleHint}</span>
                      </button>
                    </td>

                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-fg font-medium whitespace-nowrap">
                      {group.count}
                    </td>

                    <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      <span className="font-semibold text-fg">
                        {mask(`${formatCoinAmount(group.sizeCoin, 6)} ${coin}`)}
                      </span>
                      <span className="text-fg-muted ml-1.5">
                        ({mask(formatUsdAmount(group.notionalUsd))})
                      </span>
                    </td>

                    <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      {isShort ? (
                        <span className="font-semibold text-fg">
                          {mask(formatUsdAmount(group.protectedUsd))}
                        </span>
                      ) : (
                        <span className="text-fg-muted">—</span>
                      )}
                    </td>

                    <td className="py-2.5 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                      <span className={`font-semibold ${pnlColor(group.unrealizedPnlCoin)}`}>
                        {mask(
                          `${formatCoinAmount(group.unrealizedPnlCoin, 8, true)} ${coin} (${formatUsdAmount(group.unrealizedPnlUsd, true)})`
                        )}
                      </span>
                    </td>
                  </tr>

                  {/* Expanded Individual Contracts */}
                  {isExpanded &&
                    group.items.map((item) => (
                      <tr
                        key={item.id}
                        className="bg-elevated/25 hover:bg-elevated/45 transition-colors"
                      >
                        <td className="py-2 pl-10 pr-4 whitespace-nowrap">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span className="font-mono font-medium text-fg">{item.symbol}</span>
                            <span className="text-fg-muted">
                              · {item.exchange.toUpperCase()}
                              {item.label ? ` (${item.label})` : ''}
                              {item.leverage > 0 ? ` · ${item.leverage}x` : ''}
                            </span>
                          </div>
                        </td>

                        <td className="py-2 px-3 text-right font-mono tabular-nums text-fg-muted whitespace-nowrap">
                          1
                        </td>

                        <td className="py-2 px-3 text-right font-mono tabular-nums text-fg whitespace-nowrap">
                          <span>{mask(`${formatCoinAmount(item.sizeCoin, 6)} ${coin}`)}</span>
                          <span className="text-fg-muted ml-1.5">
                            ({mask(formatUsdAmount(item.notionalUsd))})
                          </span>
                        </td>

                        <td className="py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          {isShort ? (
                            <span className="text-fg">{mask(formatUsdAmount(item.protectedUsd))}</span>
                          ) : (
                            <span className="text-fg-muted">—</span>
                          )}
                        </td>

                        <td className="py-2 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                          <span className={pnlColor(item.unrealizedPnlCoin)}>
                            {mask(
                              `${formatCoinAmount(item.unrealizedPnlCoin, 8, true)} ${coin} (${formatUsdAmount(item.unrealizedPnlUsd, true)})`
                            )}
                          </span>
                        </td>
                      </tr>
                    ))}
                </React.Fragment>
              );
            })}

            {/* Consolidated Row (Net Short vs Long + Gross Detail) */}
            <tr className="bg-elevated/55 border-t border-line font-medium">
              <td className="py-2.5 px-4 whitespace-nowrap">
                <div className="flex items-center gap-2 pl-5.5">
                  <span className="font-semibold text-fg">
                    {t('hedgePro.hedgePerformance.openWarning.consolidatedRow', 'Consolidated')}
                  </span>
                  <span className={`font-medium ${netBiasTone}`}>· {netBiasLabel}</span>
                </div>
              </td>

              <td className="py-2.5 px-3 text-right font-mono tabular-nums text-fg font-semibold whitespace-nowrap">
                {notice.consolidated.count}
              </td>

              <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                <div className="font-semibold text-fg">
                  <span>
                    {t('hedgePro.hedgePerformance.openWarning.netLabel', 'Net')}{' '}
                    {mask(`${formatCoinAmount(notice.consolidated.netSizeCoin, 6)} ${coin}`)}
                  </span>
                  <span className="text-fg-muted font-normal ml-1.5">
                    ({mask(formatUsdAmount(notice.consolidated.netNotionalUsd))})
                  </span>
                </div>
                {hasMultipleSides && (
                  <div className="text-[11px] text-fg-muted font-normal">
                    {t('hedgePro.hedgePerformance.openWarning.grossLabel', 'Gross')}:{' '}
                    {mask(`${formatCoinAmount(notice.consolidated.grossSizeCoin, 6)} ${coin}`)} (
                    {mask(formatUsdAmount(notice.consolidated.grossNotionalUsd))})
                  </div>
                )}
              </td>

              <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                <div className="font-semibold text-fg">
                  {netShortProtectedUsd > 0 ? (
                    <>
                      {hasMultipleSides && (
                        <span className="text-fg-muted font-normal mr-1">
                          {t('hedgePro.hedgePerformance.openWarning.netLabel', 'Net')}
                        </span>
                      )}
                      {mask(formatUsdAmount(netShortProtectedUsd))}
                    </>
                  ) : (
                    <span className="text-fg-muted">—</span>
                  )}
                </div>
                {hasMultipleSides && grossShortProtectedUsd > 0 && (
                  <div className="text-[11px] text-fg-muted font-normal">
                    {t('hedgePro.hedgePerformance.openWarning.grossShortLabel', 'Gross Short')}:{' '}
                    {mask(formatUsdAmount(grossShortProtectedUsd))}
                  </div>
                )}
              </td>

              <td className="py-2.5 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                <span className={`font-semibold ${pnlColor(notice.consolidated.unrealizedPnlCoin)}`}>
                  {mask(
                    `${formatCoinAmount(notice.consolidated.unrealizedPnlCoin, 8, true)} ${coin} (${formatUsdAmount(notice.consolidated.unrealizedPnlUsd, true)})`
                  )}
                </span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
});
