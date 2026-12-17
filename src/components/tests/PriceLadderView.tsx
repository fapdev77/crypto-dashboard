import React, { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, SlidersHorizontal } from 'lucide-react';
import { useTradeProjections } from '../../hooks/useTradeProjections';
import { LadderStep, ProjectedTradeGroup } from '../../utils/tradeProjectionEngine';
import {
  EmptyProjectionsState,
  ProjectionToolbar,
  useProjectionFormatters,
  WhatIfEditorPanel,
} from './ProjectionShared';
import { CoinIcon } from '../ui/CoinIcon';

function LadderRungRow({
  step,
  group,
  onToggleOrder,
}: {
  step: LadderStep;
  group: ProjectedTradeGroup;
  onToggleOrder: (groupId: string, orderId: string) => void;
}) {
  const { formatPriceVal, formatDualAmount, formatSizePair } = useProjectionFormatters();
  const isUpside = step.direction === 'upside';
  const sizeAfter = formatSizePair(step.nextCoinQty, step.nextNotionalUsd, group.baseCoin);
  const stepPnl = formatDualAmount(
    step.stepRealizedPnlCoin,
    step.stepRealizedPnlUsd,
    group.marginCcy,
    true
  );
  const runBal = formatDualAmount(
    step.runningBalanceCcy,
    step.runningBalanceUsd,
    group.marginCcy
  );

  const isExit = step.action === 'REDUCE' || step.action === 'CLOSE_ALL';
  const isPositivePnl = step.stepRealizedPnlCoin > 0;
  const isNegativePnl = step.stepRealizedPnlCoin < 0;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-center px-4 py-3 border-b border-line hover:bg-elevated/40 transition-colors text-xs">
      {/* Direction & Price */}
      <div className="lg:col-span-3 flex items-center gap-2.5">
        <div
          className={`w-7 h-7 rounded-md flex items-center justify-center shrink-0 border border-line bg-elevated ${
            isUpside ? 'text-success' : 'text-danger'
          }`}
        >
          {isUpside ? <ArrowUp className="w-3.5 h-3.5" /> : <ArrowDown className="w-3.5 h-3.5" />}
        </div>
        <div>
          <div className="font-mono tabular-nums text-sm font-semibold text-fg">
            {formatPriceVal(step.price)}
          </div>
          <div className="text-[11px] text-fg-muted">
            {isUpside ? 'Upside' : 'Downside'} Step #{step.stepIndex}
          </div>
        </div>
      </div>

      {/* Role & Order Toggles */}
      <div className="lg:col-span-3 space-y-1">
        <div className="font-medium text-fg">
          <span
            className={
              isExit
                ? isPositivePnl
                  ? 'text-success'
                  : isNegativePnl
                  ? 'text-danger'
                  : 'text-tone-amber'
                : 'text-accent'
            }
          >
            {step.roleSummary}
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          {step.orders.map(o => (
            <label
              key={o.id}
              className="inline-flex items-center gap-1 text-[11px] text-fg-muted cursor-pointer"
            >
              <input
                type="checkbox"
                checked={o.isEnabled}
                onChange={() => onToggleOrder(group.id, o.id)}
                className="rounded border-line accent-accent cursor-pointer"
              />
              <span className="font-mono tabular-nums">
                {o.side.toUpperCase()} {o.notionalUsd > 0 ? `$${Math.round(o.notionalUsd)}` : 'Full'}
              </span>
            </label>
          ))}
        </div>
      </div>

      {/* Running Position & Avg Entry */}
      <div className="lg:col-span-2 lg:text-right font-mono tabular-nums">
        <div className="text-fg">{sizeAfter.coin}</div>
        <div className="text-[11px] text-fg-muted">
          Avg: {step.avgEntryAfter > 0 ? formatPriceVal(step.avgEntryAfter) : '--'}
        </div>
      </div>

      {/* Step Realized PnL */}
      <div className="lg:col-span-2 lg:text-right font-mono tabular-nums">
        {step.stepRealizedPnlCoin === 0 ? (
          <span className="text-fg-muted">Accumulating</span>
        ) : (
          <>
            <div className={isPositivePnl ? 'text-success font-semibold' : 'text-danger font-semibold'}>
              {stepPnl.primary}
            </div>
            {stepPnl.secondary && (
              <div className="text-[11px] text-fg-muted">{stepPnl.secondary}</div>
            )}
          </>
        )}
      </div>

      {/* Running Balance */}
      <div className="lg:col-span-2 lg:text-right font-mono tabular-nums">
        <div className="text-fg font-semibold">{runBal.primary}</div>
        {runBal.secondary && <div className="text-[11px] text-fg-muted">{runBal.secondary}</div>}
      </div>
    </div>
  );
}

export function PriceLadderView() {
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

  const selected = filteredGroups.find(g => g.id === selectedId) || null;
  const hasAnyOverrides = Object.keys(overridesByGroupId).length > 0;

  // Upside ladder displays highest price on top down to Mark Price
  const upsideDescending = selected ? [...selected.upsidePath].reverse() : [];
  // Downside ladder displays highest price below Mark down to lowest price at the bottom
  const downsideDescending = selected ? [...selected.downsidePath] : [];

  return (
    <div className="space-y-4 pb-8">
      <ProjectionToolbar
        modelTitle="Model 2 · Visual Price-Ladder Timeline"
        modelSubtitle="Spatial price axis centered on Current Mark Price—watch entries, stop-opens, partial realizations, and final TP/SL balance checkpoints unfold vertically."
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
          {/* Horizontal Trade Pill Strip */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1 hide-scrollbar">
            {filteredGroups.map(g => {
              const isSelected = g.id === selectedId;
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setSelectedId(g.id)}
                  className={`px-3.5 py-2 rounded-lg border text-xs flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isSelected
                      ? 'bg-elevated border-accent text-fg font-semibold'
                      : 'bg-surface border-line text-fg-muted hover:text-fg'
                  }`}
                >
                  <CoinIcon symbol={g.baseCoin} size={16} className="w-4 h-4 shrink-0" />
                  <span>{g.symbol}</span>
                  <span className={g.side === 'long' ? 'text-success font-mono' : 'text-danger font-mono'}>
                    {g.side.toUpperCase()}
                  </span>
                  <span className="text-fg-muted">· {g.kind === 'ACTIVE' ? 'Active' : 'Pending'}</span>
                </button>
              );
            })}
          </div>

          {selected && (
            <div className="space-y-4">
              {/* Top 4-Card Summary */}
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
                <div className="bg-surface border border-line rounded-xl p-4">
                  <span className="text-xs text-fg-muted block">Projected Full Avg Entry</span>
                  <span className="text-lg font-mono tabular-nums font-bold text-fg mt-1 block">
                    {formatPriceVal(selected.projectedAvgEntry)}
                  </span>
                  <span className="text-xs font-mono tabular-nums text-fg-muted">
                    {(() => {
                      const s = formatSizePair(
                        selected.projectedCoinQty,
                        selected.projectedNotionalUsd,
                        selected.baseCoin
                      );
                      return `${s.coin} · ${s.usd}`;
                    })()}
                  </span>
                </div>

                <div className="bg-surface border border-line rounded-xl p-4">
                  <span className="text-xs text-fg-muted block">Wallet Margin Balance ({selected.marginCcy})</span>
                  {(() => {
                    const bal = formatDualAmount(
                      selected.walletBalanceCcy,
                      selected.walletBalanceUsdAtMark,
                      selected.marginCcy
                    );
                    return (
                      <>
                        <span className="text-lg font-mono tabular-nums font-bold text-fg mt-1 block">
                          {bal.primary}
                        </span>
                        <span className="text-xs font-mono tabular-nums text-fg-muted">
                          {bal.secondary || `${selected.accountLabel}`}
                        </span>
                      </>
                    );
                  })()}
                </div>

                <div className="bg-surface border border-line rounded-xl p-4">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-success font-semibold">If TP Hit</span>
                    <span className="font-mono tabular-nums text-fg-muted">
                      {selected.tpOutcome.available ? formatPriceVal(selected.tpOutcome.targetPrice) : '--'}
                    </span>
                  </div>
                  {selected.tpOutcome.available ? (
                    (() => {
                      const pnl = formatDualAmount(
                        selected.tpOutcome.pnlMarginCcy,
                        selected.tpOutcome.pnlUsdAtTarget,
                        selected.marginCcy,
                        true
                      );
                      const fin = formatDualAmount(
                        selected.tpOutcome.finalBalanceMarginCcy,
                        selected.tpOutcome.finalBalanceUsdAtTarget,
                        selected.marginCcy
                      );
                      return (
                        <div className="mt-1 font-mono tabular-nums">
                          <span className="text-lg font-bold text-success block">{pnl.primary}</span>
                          <span className="text-xs text-fg-muted block">
                            {pnl.secondary ? `${pnl.secondary} · ` : ''}Final: {fin.primary}
                          </span>
                        </div>
                      );
                    })()
                  ) : (
                    <span className="text-xs text-fg-muted mt-2 block">No TP set</span>
                  )}
                </div>

                <div className="bg-surface border border-line rounded-xl p-4">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-danger font-semibold">If SL Hit</span>
                    <span className="font-mono tabular-nums text-fg-muted">
                      {selected.slOutcome.available ? formatPriceVal(selected.slOutcome.targetPrice) : '--'}
                    </span>
                  </div>
                  {selected.slOutcome.available ? (
                    (() => {
                      const pnl = formatDualAmount(
                        selected.slOutcome.pnlMarginCcy,
                        selected.slOutcome.pnlUsdAtTarget,
                        selected.marginCcy,
                        true
                      );
                      const fin = formatDualAmount(
                        selected.slOutcome.finalBalanceMarginCcy,
                        selected.slOutcome.finalBalanceUsdAtTarget,
                        selected.marginCcy
                      );
                      return (
                        <div className="mt-1 font-mono tabular-nums">
                          <span className="text-lg font-bold text-danger block">{pnl.primary}</span>
                          <span className="text-xs text-fg-muted block">
                            {pnl.secondary ? `${pnl.secondary} · ` : ''}Final: {fin.primary}
                          </span>
                        </div>
                      );
                    })()
                  ) : (
                    <span className="text-xs text-fg-muted mt-2 block">No SL set</span>
                  )}
                </div>
              </div>

              {/* Action Bar for What-If */}
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs text-fg-muted">
                  Account: <span className="text-fg font-medium">{selected.accountLabel}</span> · Disabled orders are tracked cleanly if toggled off below.
                </div>
                <button
                  type="button"
                  onClick={() => setShowWhatIf(prev => !prev)}
                  className={`px-3 py-2 rounded-lg text-xs font-medium border transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                    showWhatIf || selected.hasOverrides
                      ? 'bg-accent text-white border-accent'
                      : 'bg-elevated text-fg border-line hover:bg-elevated-hover'
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{showWhatIf ? 'Hide What-If' : 'Edit Prices / Add Order'}</span>
                </button>
              </div>

              {showWhatIf && (
                <WhatIfEditorPanel
                  key={selected.id}
                  group={selected}
                  override={overridesByGroupId[selected.id]}
                  onUpdatePrices={setGroupPriceOverrides}
                  onAddOrder={addSimulatedOrder}
                  onRemoveSimulatedOrder={removeSimulatedOrder}
                  onReset={resetGroupOverrides}
                />
              )}

              {/* Spatial Vertical Price Ladder */}
              <div className="bg-surface border border-line rounded-xl overflow-hidden">
                <div className="hidden lg:grid grid-cols-12 gap-3 px-4 py-2.5 bg-elevated border-b border-line text-xs font-medium text-fg-muted">
                  <div className="col-span-3">Price Level</div>
                  <div className="col-span-3">Order Role & Toggles</div>
                  <div className="col-span-2 text-right">Size & Avg Entry</div>
                  <div className="col-span-2 text-right">Step Realized PnL</div>
                  <div className="col-span-2 text-right">Est. Account Balance</div>
                </div>

                {/* Upside Rungs (High -> Mark) */}
                {upsideDescending.length > 0 ? (
                  upsideDescending.map(step => (
                    <LadderRungRow
                      key={`up-${step.stepIndex}`}
                      step={step}
                      group={selected}
                      onToggleOrder={toggleOrderEnabled}
                    />
                  ))
                ) : (
                  <div className="px-4 py-4 text-xs text-fg-muted border-b border-line text-center">
                    No active orders positioned above current Mark Price.
                  </div>
                )}

                {/* Mark Price Anchor Divider */}
                <div className="px-4 py-3 bg-accent/10 border-b border-line flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-accent">
                    <span>Current Mark Price Anchor</span>
                    <span className="font-mono tabular-nums text-sm text-fg">
                      {formatPriceVal(selected.currentMarkPrice)}
                    </span>
                  </div>
                  <div className="text-xs font-mono tabular-nums text-fg-muted flex flex-wrap gap-3">
                    <span>
                      Current Size:{' '}
                      <strong className="text-fg">
                        {formatSizePair(selected.currentCoinQty, selected.currentNotionalUsd, selected.baseCoin).coin}
                      </strong>
                    </span>
                    {selected.kind === 'ACTIVE' && (
                      <span>
                        Open Entry: <strong className="text-fg">{formatPriceVal(selected.currentEntryPrice)}</strong>
                      </span>
                    )}
                    {selected.kind === 'ACTIVE' && (
                      <span>
                        Unrealized PnL:{' '}
                        <strong className={selected.currentUnrealizedPnlCcy >= 0 ? 'text-success' : 'text-danger'}>
                          {
                            formatDualAmount(
                              selected.currentUnrealizedPnlCcy,
                              selected.currentUnrealizedPnlUsd,
                              selected.marginCcy,
                              true
                            ).primary
                          }
                        </strong>
                      </span>
                    )}
                  </div>
                </div>

                {/* Downside Rungs (Mark -> Low) */}
                {downsideDescending.length > 0 ? (
                  downsideDescending.map(step => (
                    <LadderRungRow
                      key={`down-${step.stepIndex}`}
                      step={step}
                      group={selected}
                      onToggleOrder={toggleOrderEnabled}
                    />
                  ))
                ) : (
                  <div className="px-4 py-4 text-xs text-fg-muted text-center">
                    No active orders positioned below current Mark Price.
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
