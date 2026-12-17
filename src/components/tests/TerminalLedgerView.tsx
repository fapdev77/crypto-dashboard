import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, SlidersHorizontal } from 'lucide-react';
import { useTradeProjections } from '../../hooks/useTradeProjections';
import { formatOrderRole, ProjectedTradeGroup } from '../../utils/tradeProjectionEngine';
import {
  EmptyProjectionsState,
  ProjectionToolbar,
  useProjectionFormatters,
  WhatIfEditorPanel,
} from './ProjectionShared';
import { CoinIcon } from '../ui/CoinIcon';
import { ExchangeIcon } from '../ui/ExchangeIcon';

function LedgerTableSection({
  title,
  groups,
  expandedId,
  onToggleExpand,
  overridesByGroupId,
  onUpdatePrices,
  onToggleOrder,
  onAddOrder,
  onRemoveSimulatedOrder,
  onResetGroup,
}: {
  title: string;
  groups: ProjectedTradeGroup[];
  expandedId: string | null;
  onToggleExpand: (id: string) => void;
  overridesByGroupId: ReturnType<typeof useTradeProjections>['overridesByGroupId'];
  onUpdatePrices: ReturnType<typeof useTradeProjections>['setGroupPriceOverrides'];
  onToggleOrder: ReturnType<typeof useTradeProjections>['toggleOrderEnabled'];
  onAddOrder: ReturnType<typeof useTradeProjections>['addSimulatedOrder'];
  onRemoveSimulatedOrder: ReturnType<typeof useTradeProjections>['removeSimulatedOrder'];
  onResetGroup: ReturnType<typeof useTradeProjections>['resetGroupOverrides'];
}) {
  const { formatPriceVal, formatDualAmount, formatSizePair } = useProjectionFormatters();
  const [whatIfOpenId, setWhatIfOpenId] = useState<string | null>(null);

  if (groups.length === 0) return null;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between px-1">
        <h3 className="text-xs font-semibold text-fg uppercase tracking-wider">
          {title} ({groups.length})
        </h3>
      </div>

      <div className="bg-surface border border-line rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-line bg-elevated text-fg-muted">
                <th className="py-2.5 px-3 font-medium w-8" />
                <th className="py-2.5 px-3 font-medium">Pair / Account</th>
                <th className="py-2.5 px-3 font-medium text-right">Mark / Open Entry</th>
                <th className="py-2.5 px-3 font-medium text-right">Proj. Avg & Size</th>
                <th className="py-2.5 px-3 font-medium text-right">Margin Balance</th>
                <th className="py-2.5 px-3 font-medium text-right">If TP Hit (PnL / Final)</th>
                <th className="py-2.5 px-3 font-medium text-right">If SL Hit (PnL / Final)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {groups.map(g => {
                const isExpanded = expandedId === g.id;
                const projSize = formatSizePair(g.projectedCoinQty, g.projectedNotionalUsd, g.baseCoin);
                const bal = formatDualAmount(g.walletBalanceCcy, g.walletBalanceUsdAtMark, g.marginCcy);
                const tpPnl = formatDualAmount(g.tpOutcome.pnlMarginCcy, g.tpOutcome.pnlUsdAtTarget, g.marginCcy, true);
                const tpFin = formatDualAmount(
                  g.tpOutcome.finalBalanceMarginCcy,
                  g.tpOutcome.finalBalanceUsdAtTarget,
                  g.marginCcy
                );
                const slPnl = formatDualAmount(g.slOutcome.pnlMarginCcy, g.slOutcome.pnlUsdAtTarget, g.marginCcy, true);
                const slFin = formatDualAmount(
                  g.slOutcome.finalBalanceMarginCcy,
                  g.slOutcome.finalBalanceUsdAtTarget,
                  g.marginCcy
                );

                return (
                  <React.Fragment key={g.id}>
                    <tr
                      onClick={() => onToggleExpand(g.id)}
                      className="hover:bg-elevated/60 transition-colors cursor-pointer"
                    >
                      <td className="py-2.5 px-3 text-fg-muted">
                        {isExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex items-center gap-2">
                          <CoinIcon symbol={g.baseCoin} size={20} className="w-5 h-5 shrink-0" />
                          <div>
                            <div className="font-semibold text-fg flex items-center gap-1.5">
                              <span>{g.symbol}</span>
                              <span className={g.side === 'long' ? 'text-success' : 'text-danger'}>
                                {g.side.toUpperCase()} {g.leverage}x
                              </span>
                            </div>
                            <div className="text-[11px] text-fg-muted flex items-center gap-1">
                              <ExchangeIcon exchange={g.exchange} className="w-3 h-3 shrink-0" />
                              <span className="capitalize">{g.exchange}</span>
                              <span>·</span>
                              <span>{g.accountLabel}</span>
                              <span>·</span>
                              <span>{g.orders.length} ord</span>
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        <div className="text-fg">{formatPriceVal(g.currentMarkPrice)}</div>
                        <div className="text-[11px] text-fg-muted">
                          {g.kind === 'ACTIVE' ? `Entry: ${formatPriceVal(g.currentEntryPrice)}` : 'Unfilled'}
                        </div>
                      </td>

                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        <div className="text-accent font-medium">{formatPriceVal(g.projectedAvgEntry)}</div>
                        <div className="text-[11px] text-fg-muted">
                          {projSize.coin} · {projSize.usd}
                        </div>
                      </td>

                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        <div className="text-fg">{bal.primary}</div>
                        {bal.secondary && <div className="text-[11px] text-fg-muted">{bal.secondary}</div>}
                      </td>

                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {g.tpOutcome.available ? (
                          <>
                            <div className="text-success font-medium">
                              {tpPnl.primary} @ {formatPriceVal(g.tpOutcome.targetPrice)}
                            </div>
                            <div className="text-[11px] text-fg-muted">
                              Bal: {tpFin.primary}
                              {tpFin.secondary ? ` (${tpFin.secondary})` : ''}
                            </div>
                          </>
                        ) : (
                          <span className="text-fg-muted">--</span>
                        )}
                      </td>

                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {g.slOutcome.available ? (
                          <>
                            <div className="text-danger font-medium">
                              {slPnl.primary} @ {formatPriceVal(g.slOutcome.targetPrice)}
                            </div>
                            <div className="text-[11px] text-fg-muted">
                              Bal: {slFin.primary}
                              {slFin.secondary ? ` (${slFin.secondary})` : ''}
                            </div>
                          </>
                        ) : (
                          <span className="text-fg-muted">--</span>
                        )}
                      </td>
                    </tr>

                    {isExpanded && (
                      <tr className="bg-elevated/35">
                        <td colSpan={7} className="p-4 space-y-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="text-xs text-fg-muted">
                              Intermediate execution steps from Mark Price ({formatPriceVal(g.currentMarkPrice)}) · Upside: {g.upsidePath.length} · Downside: {g.downsidePath.length}
                            </div>
                            <button
                              type="button"
                              onClick={e => {
                                e.stopPropagation();
                                setWhatIfOpenId(prev => (prev === g.id ? null : g.id));
                              }}
                              className="px-3 py-1.5 rounded-lg text-xs font-medium bg-surface border border-line hover:bg-elevated text-fg flex items-center gap-1.5 cursor-pointer"
                            >
                              <SlidersHorizontal className="w-3.5 h-3.5 text-accent" />
                              <span>{whatIfOpenId === g.id ? 'Hide What-If' : 'What-If Editor'}</span>
                            </button>
                          </div>

                          {whatIfOpenId === g.id && (
                            <WhatIfEditorPanel
                              group={g}
                              override={overridesByGroupId[g.id]}
                              onUpdatePrices={onUpdatePrices}
                              onAddOrder={onAddOrder}
                              onRemoveSimulatedOrder={onRemoveSimulatedOrder}
                              onReset={onResetGroup}
                            />
                          )}

                          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                            {/* Upside & Downside Path Summary */}
                            <div className="space-y-2">
                              <div className="text-xs font-semibold text-fg">
                                Execution Sequence (Upside & Downside Paths)
                              </div>
                              <div className="border border-line rounded-lg overflow-hidden bg-surface">
                                {[...g.upsidePath, ...g.downsidePath].length === 0 ? (
                                  <div className="p-4 text-xs text-fg-muted text-center">
                                    No orders scheduled in ladder.
                                  </div>
                                ) : (
                                  <table className="w-full text-left text-xs">
                                    <thead>
                                      <tr className="border-b border-line bg-elevated text-fg-muted">
                                        <th className="py-2 px-2.5 font-medium">Path</th>
                                        <th className="py-2 px-2.5 font-medium">Price</th>
                                        <th className="py-2 px-2.5 font-medium">Role</th>
                                        <th className="py-2 px-2.5 font-medium text-right">Avg After</th>
                                        <th className="py-2 px-2.5 font-medium text-right">Step PnL</th>
                                        <th className="py-2 px-2.5 font-medium text-right">Est. Bal</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-line font-mono tabular-nums">
                                      {[...g.upsidePath, ...g.downsidePath].map(st => {
                                        const stPnl = formatDualAmount(
                                          st.stepRealizedPnlCoin,
                                          st.stepRealizedPnlUsd,
                                          g.marginCcy,
                                          true
                                        );
                                        const stBal = formatDualAmount(
                                          st.runningBalanceCcy,
                                          st.runningBalanceUsd,
                                          g.marginCcy
                                        );
                                        return (
                                          <tr key={`${st.direction}-${st.stepIndex}`}>
                                            <td className="py-2 px-2.5 font-sans">
                                              <span
                                                className={
                                                  st.direction === 'upside' ? 'text-success' : 'text-danger'
                                                }
                                              >
                                                {st.direction === 'upside' ? 'Up' : 'Down'} #{st.stepIndex}
                                              </span>
                                            </td>
                                            <td className="py-2 px-2.5 text-fg">{formatPriceVal(st.price)}</td>
                                            <td className="py-2 px-2.5 font-sans text-fg">{st.roleSummary}</td>
                                            <td className="py-2 px-2.5 text-right text-fg-muted">
                                              {st.avgEntryAfter > 0 ? formatPriceVal(st.avgEntryAfter) : '--'}
                                            </td>
                                            <td
                                              className={`py-2 px-2.5 text-right ${
                                                st.stepRealizedPnlCoin > 0
                                                  ? 'text-success'
                                                  : st.stepRealizedPnlCoin < 0
                                                  ? 'text-danger'
                                                  : 'text-fg-muted'
                                              }`}
                                            >
                                              {st.stepRealizedPnlCoin === 0 ? '--' : stPnl.primary}
                                            </td>
                                            <td className="py-2 px-2.5 text-right text-fg">{stBal.primary}</td>
                                          </tr>
                                        );
                                      })}
                                    </tbody>
                                  </table>
                                )}
                              </div>
                            </div>

                            {/* Order Toggle Checklist */}
                            <div className="space-y-2">
                              <div className="text-xs font-semibold text-fg">
                                Included Orders ({g.orders.filter(o => o.isEnabled).length}/{g.orders.length})
                              </div>
                              <div className="border border-line rounded-lg overflow-hidden bg-surface max-h-[260px] overflow-y-auto">
                                <table className="w-full text-left text-xs">
                                  <thead>
                                    <tr className="border-b border-line bg-elevated text-fg-muted">
                                      <th className="py-2 px-2.5 font-medium">On</th>
                                      <th className="py-2 px-2.5 font-medium">Role</th>
                                      <th className="py-2 px-2.5 font-medium text-right">Price</th>
                                      <th className="py-2 px-2.5 font-medium text-right">Notional</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-line">
                                    {g.orders.map(o => (
                                      <tr key={o.id} className={o.isEnabled ? '' : 'opacity-45'}>
                                        <td className="py-2 px-2.5">
                                          <input
                                            type="checkbox"
                                            checked={o.isEnabled}
                                            onChange={() => onToggleOrder(g.id, o.id)}
                                            className="rounded border-line accent-accent cursor-pointer"
                                          />
                                        </td>
                                        <td className="py-2 px-2.5 text-fg">
                                          {formatOrderRole(o.role)} · {o.side.toUpperCase()}
                                        </td>
                                        <td className="py-2 px-2.5 text-right font-mono tabular-nums text-fg">
                                          {formatPriceVal(o.executionPrice)}
                                        </td>
                                        <td className="py-2 px-2.5 text-right font-mono tabular-nums text-fg-muted">
                                          {o.notionalUsd > 0 ? `$${o.notionalUsd.toFixed(0)}` : 'Full Pos'}
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function TerminalLedgerView() {
  const {
    filteredGroups,
    activeGroups,
    pendingGroups,
    overridesByGroupId,
    useSampleScenario,
    setUseSampleScenario,
    exchangeFilter,
    setExchangeFilter,
    statusFilter,
    setStatusFilter,
    searchText,
    setSearchText,
    setGroupPriceOverrides,
    toggleOrderEnabled,
    addSimulatedOrder,
    removeSimulatedOrder,
    resetGroupOverrides,
    resetAllOverrides,
  } = useTradeProjections();

  const { formatCurrency } = useProjectionFormatters();
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const hasAnyOverrides = Object.keys(overridesByGroupId).length > 0;

  const portfolioStress = useMemo(() => {
    let totalTpUsd = 0;
    let totalSlUsd = 0;
    let tpConfigured = 0;
    let slConfigured = 0;
    filteredGroups.forEach(g => {
      if (g.tpOutcome.available) {
        totalTpUsd += g.tpOutcome.pnlUsdAtTarget;
        tpConfigured++;
      }
      if (g.slOutcome.available) {
        totalSlUsd += g.slOutcome.pnlUsdAtTarget;
        slConfigured++;
      }
    });
    return { totalTpUsd, totalSlUsd, tpConfigured, slConfigured };
  }, [filteredGroups]);

  return (
    <div className="space-y-4 pb-8">
      <ProjectionToolbar
        modelTitle="Model 3 · Compact Terminal Ledger"
        modelSubtitle="High-density multi-trade table with portfolio stress-test rollup and inline row expansion for intermediate steps and What-If adjustments."
        activeCount={activeGroups.length}
        pendingCount={pendingGroups.length}
        statusFilter={statusFilter}
        setStatusFilter={setStatusFilter}
        exchangeFilter={exchangeFilter}
        setExchangeFilter={setExchangeFilter}
        searchText={searchText}
        setSearchText={setSearchText}
        useSampleScenario={useSampleScenario}
        setUseSampleScenario={setUseSampleScenario}
        hasAnyOverrides={hasAnyOverrides}
        onResetAllOverrides={resetAllOverrides}
      />

      {filteredGroups.length === 0 ? (
        <EmptyProjectionsState onLoadSample={() => setUseSampleScenario(true)} />
      ) : (
        <>
          {/* Portfolio Stress Rollup */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-surface border border-line rounded-xl p-4">
              <span className="text-xs text-fg-muted block">Active Open Trades</span>
              <span className="text-xl font-mono tabular-nums font-bold text-fg mt-1 block">
                {activeGroups.length}
              </span>
            </div>
            <div className="bg-surface border border-line rounded-xl p-4">
              <span className="text-xs text-fg-muted block">Pending Setups (Unfilled)</span>
              <span className="text-xl font-mono tabular-nums font-bold text-fg mt-1 block">
                {pendingGroups.length}
              </span>
            </div>
            <div className="bg-surface border border-line rounded-xl p-4">
              <span className="text-xs text-fg-muted block">Combined TP Upside ({portfolioStress.tpConfigured} set)</span>
              <span
                className={`text-xl font-mono tabular-nums font-bold mt-1 block ${
                  portfolioStress.totalTpUsd >= 0 ? 'text-success' : 'text-danger'
                }`}
              >
                {portfolioStress.totalTpUsd >= 0 ? '+' : ''}
                {formatCurrency(portfolioStress.totalTpUsd, 'usd', 2)}
              </span>
            </div>
            <div className="bg-surface border border-line rounded-xl p-4">
              <span className="text-xs text-fg-muted block">Combined SL Downside ({portfolioStress.slConfigured} set)</span>
              <span
                className={`text-xl font-mono tabular-nums font-bold mt-1 block ${
                  portfolioStress.totalSlUsd >= 0 ? 'text-success' : 'text-danger'
                }`}
              >
                {portfolioStress.totalSlUsd >= 0 ? '+' : ''}
                {formatCurrency(portfolioStress.totalSlUsd, 'usd', 2)}
              </span>
            </div>
          </div>

          <LedgerTableSection
            title="Active Open Positions"
            groups={activeGroups}
            expandedId={expandedId}
            onToggleExpand={id => setExpandedId(prev => (prev === id ? null : id))}
            overridesByGroupId={overridesByGroupId}
            onUpdatePrices={setGroupPriceOverrides}
            onToggleOrder={toggleOrderEnabled}
            onAddOrder={addSimulatedOrder}
            onRemoveSimulatedOrder={removeSimulatedOrder}
            onResetGroup={resetGroupOverrides}
          />

          <LedgerTableSection
            title="Pending Unfilled Setups"
            groups={pendingGroups}
            expandedId={expandedId}
            onToggleExpand={id => setExpandedId(prev => (prev === id ? null : id))}
            overridesByGroupId={overridesByGroupId}
            onUpdatePrices={setGroupPriceOverrides}
            onToggleOrder={toggleOrderEnabled}
            onAddOrder={addSimulatedOrder}
            onRemoveSimulatedOrder={removeSimulatedOrder}
            onResetGroup={resetGroupOverrides}
          />
        </>
      )}
    </div>
  );
}
