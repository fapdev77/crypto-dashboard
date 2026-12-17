import React, { useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { SlidersHorizontal } from 'lucide-react';
import { useTradeProjections } from '../../hooks/useTradeProjections';
import {
  computeSlicePnl,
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

interface PayoffPoint {
  price: number;
  priceLabel: string;
  pnlUsd: number;
  pnlCcy: number;
  balanceUsd: number;
  balanceCcy: number;
}

/**
 * Evaluates a trade group's projected PnL & Final Balance at an arbitrary testPrice,
 * walking the directional path from Mark Price so intermediate partial TPs/SLs and entries are honored.
 */
function evaluateAtTestPrice(
  group: ProjectedTradeGroup,
  testPrice: number
): { pnlCcy: number; pnlUsd: number; balanceCcy: number; balanceUsd: number; activeCoin: number } {
  const mark = group.currentMarkPrice > 0 ? group.currentMarkPrice : testPrice;
  const isUp = testPrice >= mark;
  const path = isUp ? group.upsidePath : group.downsidePath;
  const triggered = path.filter(s => (isUp ? s.price <= testPrice + 1e-8 : s.price >= testPrice - 1e-8));
  const last = triggered[triggered.length - 1];

  if (last && (last.prevCoinQty > 0 || last.nextCoinQty > 0 || last.cumulativeRealizedPnlCoin !== 0)) {
    let totalPnlCcy = last.cumulativeRealizedPnlCoin;
    let totalPnlUsd = last.cumulativeRealizedPnlUsd;
    if (last.nextCoinQty > 0 || last.nextNotionalUsd > 0) {
      const openSlice = computeSlicePnl({
        isInverse: group.isInverse,
        side: group.side,
        entryPrice: last.avgEntryAfter,
        exitPrice: testPrice,
        coinQty: last.nextCoinQty,
        notionalUsd: last.nextNotionalUsd,
      });
      totalPnlCcy += openSlice.pnlMarginCcy;
      totalPnlUsd += openSlice.pnlUsdAtExit;
    }
    const balCcy = group.walletBalanceCcy + totalPnlCcy;
    const balUsd = group.isInverse ? balCcy * testPrice : balCcy;
    return {
      pnlCcy: totalPnlCcy,
      pnlUsd: totalPnlUsd,
      balanceCcy: balCcy,
      balanceUsd: balUsd,
      activeCoin: last.nextCoinQty,
    };
  }

  // Fallback for Pending setup when probing profit side beyond entries
  const fallback = computeSlicePnl({
    isInverse: group.isInverse,
    side: group.side,
    entryPrice: group.projectedAvgEntry,
    exitPrice: testPrice,
    coinQty: group.projectedCoinQty,
    notionalUsd: group.projectedNotionalUsd,
  });
  const balCcy = group.walletBalanceCcy + fallback.pnlMarginCcy;
  const balUsd = group.isInverse ? balCcy * testPrice : balCcy;
  return {
    pnlCcy: fallback.pnlMarginCcy,
    pnlUsd: fallback.pnlUsdAtExit,
    balanceCcy: balCcy,
    balanceUsd: balUsd,
    activeCoin: group.projectedCoinQty,
  };
}

function ScenarioWaterfallCard({
  title,
  accentClass,
  steps,
  group,
}: {
  title: string;
  accentClass: string;
  steps: LadderStep[];
  group: ProjectedTradeGroup;
}) {
  const { formatPriceVal, formatDualAmount, formatSizePair } = useProjectionFormatters();

  return (
    <div className="bg-surface border border-line rounded-xl p-4 space-y-3">
      <div className="flex items-center justify-between">
        <h4 className={`text-sm font-semibold ${accentClass}`}>{title}</h4>
        <span className="text-xs text-fg-muted">{steps.length} step{steps.length === 1 ? '' : 's'}</span>
      </div>

      {steps.length === 0 ? (
        <div className="p-6 text-center text-xs text-fg-muted border border-line rounded-lg bg-canvas/40">
          No active orders on this price trajectory.
        </div>
      ) : (
        <div className="space-y-2">
          {steps.map(s => {
            const size = formatSizePair(s.nextCoinQty, s.nextNotionalUsd, group.baseCoin);
            const pnl = formatDualAmount(s.stepRealizedPnlCoin, s.stepRealizedPnlUsd, group.marginCcy, true);
            const bal = formatDualAmount(s.runningBalanceCcy, s.runningBalanceUsd, group.marginCcy);
            return (
              <div
                key={`${s.direction}-${s.stepIndex}`}
                className="p-3 rounded-lg bg-elevated border border-line flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono tabular-nums font-semibold text-fg">
                      {formatPriceVal(s.price)}
                    </span>
                    <span className="text-fg-muted">·</span>
                    <span className="font-medium text-fg">{s.roleSummary}</span>
                  </div>
                  <div className="text-[11px] text-fg-muted font-mono tabular-nums mt-0.5">
                    Size: {size.coin} ({size.usd}) · Avg: {s.avgEntryAfter > 0 ? formatPriceVal(s.avgEntryAfter) : '--'}
                  </div>
                </div>
                <div className="sm:text-right font-mono tabular-nums">
                  <div
                    className={
                      s.stepRealizedPnlCoin > 0
                        ? 'text-success font-semibold'
                        : s.stepRealizedPnlCoin < 0
                        ? 'text-danger font-semibold'
                        : 'text-fg-muted'
                    }
                  >
                    {s.stepRealizedPnlCoin === 0 ? 'Position Updated' : `PnL: ${pnl.primary}`}
                  </div>
                  <div className="text-[11px] text-fg-muted">
                    Est. Bal: <span className="text-fg font-medium">{bal.primary}</span>
                    {bal.secondary ? ` (${bal.secondary})` : ''}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function PayoffSimulatorView() {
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
    addSimulatedOrder,
    removeSimulatedOrder,
    resetGroupOverrides,
    resetAllOverrides,
  } = useTradeProjections();

  const { formatPriceVal, formatDualAmount } = useProjectionFormatters();

  const [selectedId, setSelectedId] = useState<string>('');
  const [chartMetric, setChartMetric] = useState<'pnlUsd' | 'balanceUsd'>('pnlUsd');
  const [probePrice, setProbePrice] = useState<number>(0);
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

  // Compute price bounds for curve and slider
  const { minPrice, maxPrice, curveData } = useMemo(() => {
    if (!selected) return { minPrice: 0, maxPrice: 100, curveData: [] as PayoffPoint[] };
    const refs = [
      selected.currentMarkPrice,
      selected.projectedAvgEntry,
      selected.tpOutcome.available ? selected.tpOutcome.targetPrice : 0,
      selected.slOutcome.available ? selected.slOutcome.targetPrice : 0,
      ...selected.orders.map(o => o.executionPrice),
    ].filter(p => p > 0);

    const rawMin = refs.length > 0 ? Math.min(...refs) : 100;
    const rawMax = refs.length > 0 ? Math.max(...refs) : 200;
    const lo = Math.max(0.0001, rawMin * 0.85);
    const hi = rawMax * 1.15;

    const points: PayoffPoint[] = [];
    const stepsCount = 32;
    for (let i = 0; i <= stepsCount; i++) {
      const p = lo + ((hi - lo) * i) / stepsCount;
      const res = evaluateAtTestPrice(selected, p);
      points.push({
        price: Number(p.toPrecision(6)),
        priceLabel: formatPriceVal(p),
        pnlUsd: Number(res.pnlUsd.toFixed(2)),
        pnlCcy: Number(res.pnlCcy.toFixed(6)),
        balanceUsd: Number(res.balanceUsd.toFixed(2)),
        balanceCcy: Number(res.balanceCcy.toFixed(6)),
      });
    }
    return { minPrice: lo, maxPrice: hi, curveData: points };
  }, [selected, formatPriceVal]);

  useEffect(() => {
    if (selected) {
      setProbePrice(selected.currentMarkPrice || selected.projectedAvgEntry || (minPrice + maxPrice) / 2);
    }
  }, [selected?.id]);

  const probeStats = useMemo(() => {
    if (!selected || probePrice <= 0) return null;
    return evaluateAtTestPrice(selected, probePrice);
  }, [selected, probePrice]);

  return (
    <div className="space-y-4 pb-8">
      <ProjectionToolbar
        modelTitle="Model 4 · Scenario Payoff Simulator"
        modelSubtitle="Visual payoff curve & live target-price scrubber across your full order ladder, paired with side-by-side Upside and Downside execution waterfalls."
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
          {/* Selector Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 overflow-x-auto pb-1 hide-scrollbar">
              {filteredGroups.map(g => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setSelectedId(g.id)}
                  className={`px-3.5 py-2 rounded-lg border text-xs flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    g.id === selectedId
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
              ))}
            </div>

            {selected && (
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
                <span>{showWhatIf ? 'Hide What-If' : 'What-If Simulator'}</span>
              </button>
            )}
          </div>

          {selected && showWhatIf && (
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

          {selected && (
            <>
              {/* Payoff Chart + Interactive Price Scrubber */}
              <div className="bg-surface border border-line rounded-xl p-4 sm:p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-fg">
                      Projected Payoff Curve · {selected.symbol} ({selected.side.toUpperCase()})
                    </h3>
                    <p className="text-xs text-fg-muted">
                      Avg Entry (Full Fill): {formatPriceVal(selected.projectedAvgEntry)} · Current Mark: {formatPriceVal(selected.currentMarkPrice)}
                    </p>
                  </div>

                  <div className="flex items-center bg-canvas p-1 rounded-lg border border-line w-max">
                    <button
                      type="button"
                      onClick={() => setChartMetric('pnlUsd')}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        chartMetric === 'pnlUsd' ? 'bg-elevated text-fg font-semibold' : 'text-fg-muted hover:text-fg'
                      }`}
                    >
                      Trade PnL (USD)
                    </button>
                    <button
                      type="button"
                      onClick={() => setChartMetric('balanceUsd')}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        chartMetric === 'balanceUsd' ? 'bg-elevated text-fg font-semibold' : 'text-fg-muted hover:text-fg'
                      }`}
                    >
                      Est. Final Balance (USD)
                    </button>
                  </div>
                </div>

                <div className="h-[260px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={curveData} margin={{ top: 10, right: 16, left: 8, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" />
                      <XAxis
                        dataKey="price"
                        tickFormatter={v => formatPriceVal(Number(v))}
                        tick={{ fill: 'var(--fg-muted)', fontSize: 11 }}
                        stroke="var(--line)"
                      />
                      <YAxis
                        tick={{ fill: 'var(--fg-muted)', fontSize: 11 }}
                        stroke="var(--line)"
                        tickFormatter={v => `$${Number(v).toLocaleString()}`}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: 'var(--elevated)',
                          border: '1px solid var(--line-strong)',
                          borderRadius: '8px',
                          fontSize: '12px',
                          color: 'var(--fg)',
                        }}
                        formatter={(val) => {
                          const num = Number(val ?? 0);
                          return [
                            `$${num.toLocaleString(undefined, { maximumFractionDigits: 2 })}`,
                            chartMetric === 'pnlUsd' ? 'Projected PnL' : 'Est. Balance',
                          ];
                        }}
                        labelFormatter={lbl => `Price: ${formatPriceVal(Number(lbl))}`}
                      />
                      <ReferenceLine y={0} stroke="var(--line-strong)" />
                      <Area
                        type="monotone"
                        dataKey={chartMetric}
                        stroke="var(--accent)"
                        fill="var(--accent)"
                        fillOpacity={0.14}
                        strokeWidth={2}
                        isAnimationActive={false}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>

                {/* Interactive Target Price Scrubber */}
                <div className="pt-3 border-t border-line grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
                  <div className="lg:col-span-6 space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-fg-muted">Probe Target Price</span>
                      <span className="font-mono tabular-nums font-semibold text-fg">
                        {formatPriceVal(probePrice)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={minPrice}
                      max={maxPrice}
                      step={(maxPrice - minPrice) / 200}
                      value={probePrice}
                      onChange={e => setProbePrice(parseFloat(e.target.value))}
                      className="w-full accent-accent cursor-pointer"
                    />
                  </div>

                  {probeStats && (
                    <div className="lg:col-span-6 grid grid-cols-2 gap-3 font-mono tabular-nums text-xs">
                      <div className="p-3 rounded-lg bg-elevated border border-line">
                        <span className="text-fg-muted font-sans block">PnL at Scrubber Price</span>
                        {(() => {
                          const p = formatDualAmount(probeStats.pnlCcy, probeStats.pnlUsd, selected.marginCcy, true);
                          return (
                            <>
                              <span className={`text-sm font-bold block mt-0.5 ${probeStats.pnlCcy >= 0 ? 'text-success' : 'text-danger'}`}>
                                {p.primary}
                              </span>
                              {p.secondary && <span className="text-[11px] text-fg-muted">{p.secondary}</span>}
                            </>
                          );
                        })()}
                      </div>
                      <div className="p-3 rounded-lg bg-elevated border border-line">
                        <span className="text-fg-muted font-sans block">Est. Balance at Scrubber</span>
                        {(() => {
                          const b = formatDualAmount(probeStats.balanceCcy, probeStats.balanceUsd, selected.marginCcy);
                          return (
                            <>
                              <span className="text-sm font-bold text-fg block mt-0.5">{b.primary}</span>
                              {b.secondary && <span className="text-[11px] text-fg-muted">{b.secondary}</span>}
                            </>
                          );
                        })()}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Dual-Path Waterfalls */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <ScenarioWaterfallCard
                  title={`Upside Scenario (Mark ${formatPriceVal(selected.currentMarkPrice)} → Higher)`}
                  accentClass="text-success"
                  steps={selected.upsidePath}
                  group={selected}
                />
                <ScenarioWaterfallCard
                  title={`Downside Scenario (Mark ${formatPriceVal(selected.currentMarkPrice)} → Lower)`}
                  accentClass="text-danger"
                  steps={selected.downsidePath}
                  group={selected}
                />
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
