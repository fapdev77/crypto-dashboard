import React, { useEffect, useState } from 'react';
import { SlidersHorizontal, TrendingDown, TrendingUp } from 'lucide-react';
import { useTradeProjections } from '../../hooks/useTradeProjections';
import {
  formatOrderRole,
  LadderStep,
  ProjectedTradeGroup,
} from '../../utils/tradeProjectionEngine';
import {
  EmptyProjectionsState,
  ProjectionToolbar,
  useProjectionFormatters,
  WhatIfEditorPanel,
} from './ProjectionShared';
import { CoinIcon } from '../ui/CoinIcon';
import { ExchangeIcon } from '../ui/ExchangeIcon';

function LadderPathTable({
  steps,
  group,
}: {
  steps: LadderStep[];
  group: ProjectedTradeGroup;
}) {
  const { formatPriceVal, formatDualAmount, formatSizePair } = useProjectionFormatters();

  if (steps.length === 0) {
    return (
      <div className="p-6 text-center text-xs text-fg-muted border border-line rounded-lg bg-canvas/40">
        No enabled orders trigger on this directional path from current Mark Price.
      </div>
    );
  }

  return (
    <div className="overflow-x-auto border border-line rounded-lg">
      <table className="w-full text-left border-collapse text-xs">
        <thead>
          <tr className="border-b border-line bg-elevated text-fg-muted">
            <th className="py-2.5 px-3 font-medium">Step</th>
            <th className="py-2.5 px-3 font-medium">Trigger Price</th>
            <th className="py-2.5 px-3 font-medium">Action / Orders</th>
            <th className="py-2.5 px-3 font-medium text-right">Size After</th>
            <th className="py-2.5 px-3 font-medium text-right">Avg Entry After</th>
            <th className="py-2.5 px-3 font-medium text-right">Step Realized PnL</th>
            <th className="py-2.5 px-3 font-medium text-right">Est. Balance</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {steps.map(step => {
            const sizeAfter = formatSizePair(step.nextCoinQty, step.nextNotionalUsd, group.baseCoin);
            const realized = formatDualAmount(
              step.stepRealizedPnlCoin,
              step.stepRealizedPnlUsd,
              group.marginCcy,
              true
            );
            const balance = formatDualAmount(
              step.runningBalanceCcy,
              step.runningBalanceUsd,
              group.marginCcy
            );
            const isGain = step.stepRealizedPnlCoin > 0;
            const isLoss = step.stepRealizedPnlCoin < 0;

            return (
              <tr key={`${step.direction}-${step.stepIndex}`} className="hover:bg-elevated/50 transition-colors">
                <td className="py-2.5 px-3 font-mono tabular-nums text-fg-muted">#{step.stepIndex}</td>
                <td className="py-2.5 px-3 font-mono tabular-nums font-medium text-fg">
                  {formatPriceVal(step.price)}
                </td>
                <td className="py-2.5 px-3">
                  <div className="font-medium text-fg">{step.roleSummary}</div>
                  <div className="text-[11px] text-fg-muted">
                    {step.orders.length} order{step.orders.length > 1 ? 's' : ''} · {step.action.replace('_', ' ')}
                  </div>
                </td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                  <div className="text-fg">{sizeAfter.coin}</div>
                  <div className="text-[11px] text-fg-muted">{sizeAfter.usd}</div>
                </td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums text-fg">
                  {step.avgEntryAfter > 0 ? formatPriceVal(step.avgEntryAfter) : '--'}
                </td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                  {step.stepRealizedPnlCoin === 0 ? (
                    <span className="text-fg-muted">--</span>
                  ) : (
                    <>
                      <div className={isGain ? 'text-success' : isLoss ? 'text-danger' : 'text-fg'}>
                        {realized.primary}
                      </div>
                      {realized.secondary && (
                        <div className="text-[11px] text-fg-muted">{realized.secondary}</div>
                      )}
                    </>
                  )}
                </td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                  <div className="text-fg font-medium">{balance.primary}</div>
                  {balance.secondary && (
                    <div className="text-[11px] text-fg-muted">{balance.secondary}</div>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function SplitMatrixView() {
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

  const { formatPriceVal, formatDualAmount, formatSizePair } = useProjectionFormatters();

  const [selectedId, setSelectedId] = useState<string>('');
  const [detailTab, setDetailTab] = useState<'upside' | 'downside' | 'orders'>('upside');
  const [showWhatIf, setShowWhatIf] = useState<boolean>(false);

  useEffect(() => {
    if (filteredGroups.length === 0) {
      setSelectedId('');
      return;
    }
    if (!filteredGroups.some(g => g.id === selectedId)) {
      setSelectedId(filteredGroups[0].id);
    }
  }, [filteredGroups, selectedId]);

  const selectedGroup = filteredGroups.find(g => g.id === selectedId) || null;
  const hasAnyOverrides = Object.keys(overridesByGroupId).length > 0;

  const renderGroupListItem = (g: ProjectedTradeGroup) => {
    const isSelected = g.id === selectedId;
    const tpDual = formatDualAmount(g.tpOutcome.pnlMarginCcy, g.tpOutcome.pnlUsdAtTarget, g.marginCcy, true);
    const slDual = formatDualAmount(g.slOutcome.pnlMarginCcy, g.slOutcome.pnlUsdAtTarget, g.marginCcy, true);

    return (
      <button
        key={g.id}
        type="button"
        onClick={() => setSelectedId(g.id)}
        className={`w-full text-left p-3 rounded-lg border transition-colors cursor-pointer ${
          isSelected
            ? 'bg-elevated border-accent'
            : 'bg-surface border-line hover:bg-elevated/60'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <CoinIcon symbol={g.baseCoin} size={20} className="w-5 h-5 shrink-0" />
            <span className="text-sm font-semibold text-fg truncate">{g.symbol}</span>
          </div>
          <span
            className={`text-xs font-mono font-semibold uppercase ${
              g.side === 'long' ? 'text-success' : 'text-danger'
            }`}
          >
            {g.side} {g.leverage}x
          </span>
        </div>

        <div className="mt-1 flex items-center gap-1.5 text-[11px] text-fg-muted truncate">
          <ExchangeIcon exchange={g.exchange} className="w-3 h-3 shrink-0" />
          <span className="capitalize">{g.exchange}</span>
          <span>·</span>
          <span className="truncate">{g.accountLabel}</span>
          <span>·</span>
          <span>{g.orders.length} orders</span>
        </div>

        <div className="mt-2 pt-2 border-t border-line grid grid-cols-2 gap-2 text-[11px] font-mono tabular-nums">
          <div>
            <span className="text-fg-muted block font-sans">If TP</span>
            <span className={g.tpOutcome.available ? 'text-success font-medium' : 'text-fg-muted'}>
              {g.tpOutcome.available ? tpDual.primary : '--'}
            </span>
          </div>
          <div className="text-right">
            <span className="text-fg-muted block font-sans">If SL</span>
            <span className={g.slOutcome.available ? 'text-danger font-medium' : 'text-fg-muted'}>
              {g.slOutcome.available ? slDual.primary : '--'}
            </span>
          </div>
        </div>
      </button>
    );
  };

  return (
    <div className="space-y-4 pb-8">
      <ProjectionToolbar
        modelTitle="Model 1 · Executive Split-Matrix Workbench"
        modelSubtitle="Master-detail triage separating active open trades from unfilled order setups, with full TP/SL balance projections and step-by-step path execution."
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
        <div className="flex flex-col lg:flex-row gap-4 items-start">
          {/* Left Master List */}
          <div className="w-full lg:w-[340px] shrink-0 space-y-4">
            {activeGroups.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between px-1">
                  <h3 className="text-xs font-semibold text-fg uppercase tracking-wider">
                    Active Open Trades ({activeGroups.length})
                  </h3>
                </div>
                <div className="space-y-2">{activeGroups.map(renderGroupListItem)}</div>
              </div>
            )}

            {pendingGroups.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between px-1">
                  <h3 className="text-xs font-semibold text-fg-muted uppercase tracking-wider">
                    Pending Setups — Unfilled ({pendingGroups.length})
                  </h3>
                </div>
                <div className="space-y-2">{pendingGroups.map(renderGroupListItem)}</div>
              </div>
            )}
          </div>

          {/* Right Detail Workbench */}
          {selectedGroup && (
            <div className="flex-1 min-w-0 w-full space-y-4">
              {/* Top Trade Summary Card */}
              <div className="bg-surface border border-line rounded-xl p-4 sm:p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-line">
                  <div className="flex items-center gap-3">
                    <CoinIcon symbol={selectedGroup.baseCoin} size={32} className="w-8 h-8 shrink-0" />
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-base font-bold text-fg">{selectedGroup.symbol}</h3>
                        <span
                          className={`text-xs font-semibold ${
                            selectedGroup.side === 'long' ? 'text-success' : 'text-danger'
                          }`}
                        >
                          {selectedGroup.side.toUpperCase()} {selectedGroup.leverage}x
                        </span>
                        <span className="text-xs text-fg-muted">·</span>
                        <span className="text-xs text-fg-muted">
                          {selectedGroup.kind === 'ACTIVE' ? 'Active Position' : 'Pending Orders Only'}
                        </span>
                      </div>
                      <div className="text-xs text-fg-muted flex items-center gap-1.5 mt-0.5">
                        <span className="capitalize">{selectedGroup.exchange}</span>
                        <span>·</span>
                        <span>{selectedGroup.accountLabel}</span>
                        <span>·</span>
                        <span>{selectedGroup.instrumentType}</span>
                        <span>·</span>
                        <span>Margin: {selectedGroup.marginCcy}</span>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowWhatIf(prev => !prev)}
                    className={`px-3 py-2 rounded-lg text-xs font-medium border transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                      showWhatIf || selectedGroup.hasOverrides
                        ? 'bg-accent text-white border-accent'
                        : 'bg-elevated text-fg border-line hover:bg-elevated-hover'
                    }`}
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{showWhatIf ? 'Hide What-If' : 'What-If Simulator'}</span>
                  </button>
                </div>

                {/* Core Metrics Strip */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                  <div>
                    <span className="text-fg-muted block">Mark Price (Current)</span>
                    <span className="text-sm font-mono tabular-nums font-semibold text-fg mt-0.5 block">
                      {formatPriceVal(selectedGroup.currentMarkPrice)}
                    </span>
                    {selectedGroup.kind === 'ACTIVE' && (
                      <span className="text-[11px] font-mono tabular-nums text-fg-muted">
                        Open Entry: {formatPriceVal(selectedGroup.currentEntryPrice)}
                      </span>
                    )}
                  </div>

                  <div>
                    <span className="text-fg-muted block">Projected Avg Entry (Full Fill)</span>
                    <span className="text-sm font-mono tabular-nums font-semibold text-accent mt-0.5 block">
                      {formatPriceVal(selectedGroup.projectedAvgEntry)}
                    </span>
                    <span className="text-[11px] text-fg-muted">
                      {selectedGroup.entryOrdersCount} entry order{selectedGroup.entryOrdersCount === 1 ? '' : 's'}
                    </span>
                  </div>

                  <div>
                    <span className="text-fg-muted block">Projected Full Size</span>
                    {(() => {
                      const proj = formatSizePair(
                        selectedGroup.projectedCoinQty,
                        selectedGroup.projectedNotionalUsd,
                        selectedGroup.baseCoin
                      );
                      const curr = formatSizePair(
                        selectedGroup.currentCoinQty,
                        selectedGroup.currentNotionalUsd,
                        selectedGroup.baseCoin
                      );
                      return (
                        <>
                          <span className="text-sm font-mono tabular-nums font-semibold text-fg mt-0.5 block">
                            {proj.coin}
                          </span>
                          <span className="text-[11px] font-mono tabular-nums text-fg-muted">
                            {proj.usd}
                            {selectedGroup.kind === 'ACTIVE' ? ` (Now: ${curr.coin})` : ''}
                          </span>
                        </>
                      );
                    })()}
                  </div>

                  <div>
                    <span className="text-fg-muted block">Account Margin Balance</span>
                    {(() => {
                      const bal = formatDualAmount(
                        selectedGroup.walletBalanceCcy,
                        selectedGroup.walletBalanceUsdAtMark,
                        selectedGroup.marginCcy
                      );
                      return (
                        <>
                          <span className="text-sm font-mono tabular-nums font-semibold text-fg mt-0.5 block">
                            {bal.primary}
                          </span>
                          {bal.secondary && (
                            <span className="text-[11px] font-mono tabular-nums text-fg-muted">
                              {bal.secondary} at Mark
                            </span>
                          )}
                        </>
                      );
                    })()}
                  </div>
                </div>

                {/* TP vs SL Outcome Pair */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
                  {/* Take Profit Outcome */}
                  <div className="p-4 rounded-lg bg-elevated border border-line space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-success">
                        <TrendingUp className="w-4 h-4" aria-hidden="true" />
                        <span>If Take Profit Hit</span>
                      </div>
                      <span className="text-xs font-mono tabular-nums text-fg">
                        {selectedGroup.tpOutcome.available
                          ? `${formatPriceVal(selectedGroup.tpOutcome.targetPrice)} · ${selectedGroup.tpOutcome.sourceLabel}`
                          : 'No TP configured'}
                      </span>
                    </div>

                    {selectedGroup.tpOutcome.available ? (
                      <div className="grid grid-cols-2 gap-3 pt-1 font-mono tabular-nums">
                        <div>
                          <span className="text-[11px] font-sans text-fg-muted block">Projected Profit / Loss</span>
                          {(() => {
                            const pnl = formatDualAmount(
                              selectedGroup.tpOutcome.pnlMarginCcy,
                              selectedGroup.tpOutcome.pnlUsdAtTarget,
                              selectedGroup.marginCcy,
                              true
                            );
                            return (
                              <>
                                <span
                                  className={`text-base font-bold block ${
                                    selectedGroup.tpOutcome.pnlMarginCcy >= 0 ? 'text-success' : 'text-danger'
                                  }`}
                                >
                                  {pnl.primary}
                                </span>
                                {pnl.secondary && (
                                  <span className="text-xs text-fg-muted block">{pnl.secondary}</span>
                                )}
                              </>
                            );
                          })()}
                        </div>
                        <div className="text-right">
                          <span className="text-[11px] font-sans text-fg-muted block">Est. Final Balance</span>
                          {(() => {
                            const finalBal = formatDualAmount(
                              selectedGroup.tpOutcome.finalBalanceMarginCcy,
                              selectedGroup.tpOutcome.finalBalanceUsdAtTarget,
                              selectedGroup.marginCcy
                            );
                            return (
                              <>
                                <span className="text-base font-bold text-fg block">{finalBal.primary}</span>
                                {finalBal.secondary && (
                                  <span className="text-xs text-fg-muted block">{finalBal.secondary}</span>
                                )}
                              </>
                            );
                          })()}
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs text-fg-muted">
                        Use the What-If Simulator to test a Take Profit price.
                      </p>
                    )}
                  </div>

                  {/* Stop Loss Outcome */}
                  <div className="p-4 rounded-lg bg-elevated border border-line space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-danger">
                        <TrendingDown className="w-4 h-4" aria-hidden="true" />
                        <span>If Stop Loss Hit</span>
                      </div>
                      <span className="text-xs font-mono tabular-nums text-fg">
                        {selectedGroup.slOutcome.available
                          ? `${formatPriceVal(selectedGroup.slOutcome.targetPrice)} · ${selectedGroup.slOutcome.sourceLabel}`
                          : 'No SL configured'}
                      </span>
                    </div>

                    {selectedGroup.slOutcome.available ? (
                      <div className="grid grid-cols-2 gap-3 pt-1 font-mono tabular-nums">
                        <div>
                          <span className="text-[11px] font-sans text-fg-muted block">Projected Loss / Gain</span>
                          {(() => {
                            const pnl = formatDualAmount(
                              selectedGroup.slOutcome.pnlMarginCcy,
                              selectedGroup.slOutcome.pnlUsdAtTarget,
                              selectedGroup.marginCcy,
                              true
                            );
                            return (
                              <>
                                <span
                                  className={`text-base font-bold block ${
                                    selectedGroup.slOutcome.pnlMarginCcy >= 0 ? 'text-success' : 'text-danger'
                                  }`}
                                >
                                  {pnl.primary}
                                </span>
                                {pnl.secondary && (
                                  <span className="text-xs text-fg-muted block">{pnl.secondary}</span>
                                )}
                              </>
                            );
                          })()}
                        </div>
                        <div className="text-right">
                          <span className="text-[11px] font-sans text-fg-muted block">Est. Final Balance</span>
                          {(() => {
                            const finalBal = formatDualAmount(
                              selectedGroup.slOutcome.finalBalanceMarginCcy,
                              selectedGroup.slOutcome.finalBalanceUsdAtTarget,
                              selectedGroup.marginCcy
                            );
                            return (
                              <>
                                <span className="text-base font-bold text-fg block">{finalBal.primary}</span>
                                {finalBal.secondary && (
                                  <span className="text-xs text-fg-muted block">{finalBal.secondary}</span>
                                )}
                              </>
                            );
                          })()}
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs text-fg-muted">
                        Use the What-If Simulator to test a Stop Loss price.
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {showWhatIf && (
                <WhatIfEditorPanel
                  key={selectedGroup.id}
                  group={selectedGroup}
                  override={overridesByGroupId[selectedGroup.id]}
                  onUpdatePrices={setGroupPriceOverrides}
                  onAddOrder={addSimulatedOrder}
                  onRemoveSimulatedOrder={removeSimulatedOrder}
                  onReset={resetGroupOverrides}
                />
              )}

              {/* Path & Orders Tabs */}
              <div className="bg-surface border border-line rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center bg-canvas p-1 rounded-lg border border-line">
                    <button
                      type="button"
                      onClick={() => setDetailTab('upside')}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        detailTab === 'upside' ? 'bg-elevated text-fg font-semibold' : 'text-fg-muted hover:text-fg'
                      }`}
                    >
                      Upside Path ({selectedGroup.upsidePath.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setDetailTab('downside')}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        detailTab === 'downside' ? 'bg-elevated text-fg font-semibold' : 'text-fg-muted hover:text-fg'
                      }`}
                    >
                      Downside Path ({selectedGroup.downsidePath.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setDetailTab('orders')}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        detailTab === 'orders' ? 'bg-elevated text-fg font-semibold' : 'text-fg-muted hover:text-fg'
                      }`}
                    >
                      Aggregated Orders ({selectedGroup.orders.length})
                    </button>
                  </div>
                  <span className="text-xs text-fg-muted">
                    Starting from Mark {formatPriceVal(selectedGroup.currentMarkPrice)}
                  </span>
                </div>

                {detailTab === 'upside' && (
                  <LadderPathTable steps={selectedGroup.upsidePath} group={selectedGroup} />
                )}
                {detailTab === 'downside' && (
                  <LadderPathTable steps={selectedGroup.downsidePath} group={selectedGroup} />
                )}
                {detailTab === 'orders' && (
                  <div className="overflow-x-auto border border-line rounded-lg">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-line bg-elevated text-fg-muted">
                          <th className="py-2.5 px-3 font-medium">Include</th>
                          <th className="py-2.5 px-3 font-medium">Role</th>
                          <th className="py-2.5 px-3 font-medium">Side / Type</th>
                          <th className="py-2.5 px-3 font-medium text-right">Price</th>
                          <th className="py-2.5 px-3 font-medium text-right">Qty ({selectedGroup.baseCoin})</th>
                          <th className="py-2.5 px-3 font-medium text-right">Notional (USD)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line">
                        {selectedGroup.orders.map(ord => {
                          const sizePair = formatSizePair(ord.coinQty, ord.notionalUsd, selectedGroup.baseCoin);
                          return (
                            <tr
                              key={ord.id}
                              className={`transition-colors ${
                                ord.isEnabled ? 'hover:bg-elevated/50' : 'opacity-45'
                              }`}
                            >
                              <td className="py-2.5 px-3">
                                <input
                                  type="checkbox"
                                  checked={ord.isEnabled}
                                  onChange={() => toggleOrderEnabled(selectedGroup.id, ord.id)}
                                  className="rounded border-line accent-accent cursor-pointer"
                                  aria-label={`Include order at ${ord.executionPrice}`}
                                />
                              </td>
                              <td className="py-2.5 px-3 font-medium text-fg">
                                {formatOrderRole(ord.role)}
                                {ord.closeFraction && ord.closeFraction < 1
                                  ? ` (${Math.round(ord.closeFraction * 100)}%)`
                                  : ''}
                                {ord.isSimulated ? ' · Sim' : ''}
                              </td>
                              <td className="py-2.5 px-3">
                                <span className={ord.side === 'buy' ? 'text-success font-medium' : 'text-danger font-medium'}>
                                  {ord.side.toUpperCase()}
                                </span>{' '}
                                <span className="text-fg-muted">· {ord.type}</span>
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono tabular-nums text-fg">
                                {formatPriceVal(ord.executionPrice)}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono tabular-nums text-fg">
                                {ord.coinQty > 0 ? sizePair.coin : 'Full Pos'}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono tabular-nums text-fg-muted">
                                {ord.notionalUsd > 0 ? sizePair.usd : '100%'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
