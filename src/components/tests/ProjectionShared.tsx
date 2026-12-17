import React, { useState } from 'react';
import {
  AlertCircle,
  FlaskConical,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import {
  formatOrderRole,
  isUsdMarginCcy,
  OrderProjectionRole,
  ProjectedTradeGroup,
  WhatIfOverride,
} from '../../utils/tradeProjectionEngine';
import { ProjectionStatusFilter } from '../../hooks/useTradeProjections';
import { FilterBar } from '../ui/FilterBar';
import { useFormatCurrency } from '../../hooks/useFormatCurrency';

export function useProjectionFormatters() {
  const formatCurrency = useFormatCurrency();

  const formatPriceVal = (price: number | undefined | null) => {
    if (!price || price <= 0) return '--';
    return formatCurrency(price, 'priceFiat', true);
  };

  const formatDualAmount = (
    amountCcy: number,
    usdValue: number,
    marginCcy: string,
    signed = false
  ): { primary: string; secondary: string | null } => {
    const ccyUpper = (marginCcy || 'USDT').toUpperCase();
    const isUsd = isUsdMarginCcy(ccyUpper);
    const signPrefix = signed ? (amountCcy > 0 ? '+' : amountCcy < 0 ? '-' : '') : amountCcy < 0 ? '-' : '';
    const absCcy = Math.abs(amountCcy);

    if (isUsd) {
      return {
        primary: `${signPrefix}${formatCurrency(absCcy, 'usd', 2)}`,
        secondary: `${ccyUpper}`,
      };
    }

    const coinStr = `${signPrefix}${formatCurrency(absCcy, 'crypto', 6)} ${ccyUpper}`;
    const usdSign = signed ? (usdValue > 0 ? '+' : usdValue < 0 ? '-' : '') : usdValue < 0 ? '-' : '';
    const usdStr = `≈ ${usdSign}${formatCurrency(Math.abs(usdValue), 'usd', 2)}`;
    return { primary: coinStr, secondary: usdStr };
  };

  const formatSizePair = (coinQty: number, notionalUsd: number, baseCoin: string) => {
    return {
      coin: `${formatCurrency(coinQty, 'crypto', 4)} ${baseCoin}`,
      usd: formatCurrency(notionalUsd, 'usd', 2),
    };
  };

  return { formatCurrency, formatPriceVal, formatDualAmount, formatSizePair };
}

export function FeesExcludedDisclaimer() {
  return (
    <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-lg bg-elevated border border-line text-xs text-fg-muted">
      <AlertCircle className="w-4 h-4 text-tone-amber shrink-0" aria-hidden="true" />
      <span>
        Projections exclude trading fees and funding rates. Calculations reflect pure entry/exit price math and current wallet margin balances.
      </span>
    </div>
  );
}

interface ProjectionToolbarProps {
  modelTitle: string;
  modelSubtitle: string;
  activeCount: number;
  pendingCount: number;
  statusFilter: ProjectionStatusFilter;
  setStatusFilter: (v: ProjectionStatusFilter) => void;
  exchangeFilter: string;
  setExchangeFilter: (v: string) => void;
  searchText: string;
  setSearchText: (v: string) => void;
  useSampleScenario: boolean;
  setUseSampleScenario: (v: boolean) => void;
  hasAnyOverrides: boolean;
  onResetAllOverrides: () => void;
}

export function ProjectionToolbar({
  modelTitle,
  modelSubtitle,
  activeCount,
  pendingCount,
  statusFilter,
  setStatusFilter,
  exchangeFilter,
  setExchangeFilter,
  searchText,
  setSearchText,
  useSampleScenario,
  setUseSampleScenario,
  hasAnyOverrides,
  onResetAllOverrides,
}: ProjectionToolbarProps) {
  return (
    <div className="space-y-3">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-fg tracking-tight">{modelTitle}</h2>
          <p className="text-xs text-fg-muted mt-0.5">{modelSubtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center bg-canvas p-1 rounded-lg border border-line">
            <button
              type="button"
              onClick={() => setUseSampleScenario(false)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                !useSampleScenario
                  ? 'bg-elevated text-fg shadow-sm font-semibold'
                  : 'text-fg-muted hover:text-fg'
              }`}
            >
              App Data
            </button>
            <button
              type="button"
              onClick={() => setUseSampleScenario(true)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5 ${
                useSampleScenario
                  ? 'bg-accent text-white shadow-sm font-semibold'
                  : 'text-fg-muted hover:text-fg'
              }`}
            >
              <FlaskConical className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Sample 10-Order Ladder</span>
            </button>
          </div>

          {hasAnyOverrides && (
            <button
              type="button"
              onClick={onResetAllOverrides}
              className="px-3 py-2 rounded-lg text-xs font-medium bg-elevated border border-line text-fg hover:bg-elevated-hover transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Reset All What-If</span>
            </button>
          )}
        </div>
      </div>

      <FeesExcludedDisclaimer />

      <FilterBar
        prepend={
          <div className="flex items-center bg-canvas p-1 rounded-lg border border-line mr-auto sm:mr-0">
            {(
              [
                { id: 'ALL', label: `All (${activeCount + pendingCount})` },
                { id: 'ACTIVE', label: `Active (${activeCount})` },
                { id: 'PENDING', label: `Pending (${pendingCount})` },
              ] as const
            ).map(tab => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  statusFilter === tab.id
                    ? 'bg-elevated text-fg shadow-sm font-semibold'
                    : 'text-fg-muted hover:text-fg'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        }
        exchange={{
          value: exchangeFilter,
          onChange: setExchangeFilter,
          labelAll: 'All Exchanges',
          options: ['bybit', 'bitget', 'okx'],
        }}
        search={{
          value: searchText,
          onChange: setSearchText,
          placeholder: 'Search symbol or account...',
        }}
      />
    </div>
  );
}

interface WhatIfEditorPanelProps {
  group: ProjectedTradeGroup;
  override?: WhatIfOverride;
  onUpdatePrices: (
    groupId: string,
    patch: { markPriceOverride?: number; tpOverride?: number; slOverride?: number }
  ) => void;
  onAddOrder: (
    groupId: string,
    input: {
      role: OrderProjectionRole;
      price: number;
      amount: number;
      amountUnit: 'COIN' | 'USD';
      closeFraction?: number;
    }
  ) => void;
  onRemoveSimulatedOrder: (groupId: string, orderId: string) => void;
  onReset: (groupId: string) => void;
}

export function WhatIfEditorPanel({
  group,
  override,
  onUpdatePrices,
  onAddOrder,
  onRemoveSimulatedOrder,
  onReset,
}: WhatIfEditorPanelProps) {
  const [markInput, setMarkInput] = useState<string>(
    override?.markPriceOverride ? String(override.markPriceOverride) : ''
  );
  const [tpInput, setTpInput] = useState<string>(
    override?.tpOverride ? String(override.tpOverride) : ''
  );
  const [slInput, setSlInput] = useState<string>(
    override?.slOverride ? String(override.slOverride) : ''
  );

  const [newRole, setNewRole] = useState<OrderProjectionRole>('ENTRY_LIMIT');
  const [newPrice, setNewPrice] = useState<string>('');
  const [newAmount, setNewAmount] = useState<string>('');
  const [newUnit, setNewUnit] = useState<'COIN' | 'USD'>(group.isInverse ? 'USD' : 'COIN');
  const [newFractionPct, setNewFractionPct] = useState<string>('50');

  const applyPrices = (e: React.FormEvent) => {
    e.preventDefault();
    const markVal = parseFloat(markInput);
    const tpVal = parseFloat(tpInput);
    const slVal = parseFloat(slInput);
    onUpdatePrices(group.id, {
      markPriceOverride: Number.isFinite(markVal) && markVal > 0 ? markVal : undefined,
      tpOverride: Number.isFinite(tpVal) && tpVal > 0 ? tpVal : undefined,
      slOverride: Number.isFinite(slVal) && slVal > 0 ? slVal : undefined,
    });
  };

  const handleAddSimOrder = (e: React.FormEvent) => {
    e.preventDefault();
    const p = parseFloat(newPrice);
    const amt = parseFloat(newAmount);
    const frac = parseFloat(newFractionPct);
    const isPartialRole = newRole === 'PARTIAL_TP' || newRole === 'PARTIAL_SL';
    if (!Number.isFinite(p) || p <= 0) return;
    if (!isPartialRole && (!Number.isFinite(amt) || amt <= 0)) return;

    onAddOrder(group.id, {
      role: newRole,
      price: p,
      amount: Number.isFinite(amt) && amt > 0 ? amt : 1,
      amountUnit: newUnit,
      closeFraction: isPartialRole && Number.isFinite(frac) && frac > 0 ? Math.min(1, frac / 100) : undefined,
    });
    setNewPrice('');
    setNewAmount('');
  };

  const simulatedList = group.orders.filter(o => o.isSimulated && o.exchangeOrderId === 'SIMULATED');

  return (
    <div className="bg-elevated border border-line rounded-xl p-4 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-semibold text-fg">
          <SlidersHorizontal className="w-4 h-4 text-accent" aria-hidden="true" />
          <span>Quick What-If Simulator</span>
        </div>
        {group.hasOverrides && (
          <button
            type="button"
            onClick={() => {
              setMarkInput('');
              setTpInput('');
              setSlInput('');
              onReset(group.id);
            }}
            className="px-2.5 py-1 rounded-md text-xs font-medium bg-surface border border-line text-fg-muted hover:text-fg transition-colors flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" aria-hidden="true" />
            <span>Reset</span>
          </button>
        )}
      </div>

      {/* Price Overrides */}
      <form onSubmit={applyPrices} className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-end">
        <div>
          <label className="block text-xs text-fg-muted mb-1">
            Mark Price ({group.currentMarkPrice > 0 ? `Live: ${group.currentMarkPrice}` : 'Not set'})
          </label>
          <input
            type="number"
            step="any"
            placeholder={group.currentMarkPrice > 0 ? String(group.currentMarkPrice) : 'Mark price'}
            value={markInput}
            onChange={e => setMarkInput(e.target.value)}
            className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-surface border border-line rounded-lg text-fg focus:outline-none focus:border-accent"
          />
        </div>
        <div>
          <label className="block text-xs text-fg-muted mb-1">
            Take Profit ({group.tpOutcome.available ? `Active: ${group.tpOutcome.targetPrice}` : 'None'})
          </label>
          <input
            type="number"
            step="any"
            placeholder={group.tpOutcome.available ? String(group.tpOutcome.targetPrice) : 'Target TP'}
            value={tpInput}
            onChange={e => setTpInput(e.target.value)}
            className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-surface border border-line rounded-lg text-fg focus:outline-none focus:border-accent"
          />
        </div>
        <div>
          <label className="block text-xs text-fg-muted mb-1">
            Stop Loss ({group.slOutcome.available ? `Active: ${group.slOutcome.targetPrice}` : 'None'})
          </label>
          <input
            type="number"
            step="any"
            placeholder={group.slOutcome.available ? String(group.slOutcome.targetPrice) : 'Target SL'}
            value={slInput}
            onChange={e => setSlInput(e.target.value)}
            className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-surface border border-line rounded-lg text-fg focus:outline-none focus:border-accent"
          />
        </div>
        <button
          type="submit"
          className="px-4 py-2 rounded-lg text-xs font-semibold bg-accent hover:bg-accent-hover text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          Apply Prices
        </button>
      </form>

      {/* Add Hypothetical Order */}
      <form
        onSubmit={handleAddSimOrder}
        className="pt-3 border-t border-line grid grid-cols-1 sm:grid-cols-5 gap-2.5 items-end"
      >
        <div>
          <label className="block text-xs text-fg-muted mb-1">Order Role</label>
          <select
            value={newRole}
            onChange={e => setNewRole(e.target.value as OrderProjectionRole)}
            className="w-full px-2.5 py-2 text-xs bg-surface border border-line rounded-lg text-fg focus:outline-none focus:border-accent"
          >
            <option value="ENTRY_LIMIT">Entry Limit</option>
            <option value="STOP_OPEN">Stop-Open (Scale-In)</option>
            <option value="PARTIAL_TP">Partial TP (%)</option>
            <option value="PARTIAL_SL">Partial SL (%)</option>
            <option value="REDUCE">Reduce-Only Limit</option>
          </select>
        </div>
        <div>
          <label className="block text-xs text-fg-muted mb-1">Price</label>
          <input
            type="number"
            step="any"
            placeholder="Price"
            value={newPrice}
            onChange={e => setNewPrice(e.target.value)}
            className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-surface border border-line rounded-lg text-fg focus:outline-none focus:border-accent"
          />
        </div>
        {newRole === 'PARTIAL_TP' || newRole === 'PARTIAL_SL' ? (
          <div className="sm:col-span-2">
            <label className="block text-xs text-fg-muted mb-1">Close Fraction (%)</label>
            <input
              type="number"
              min="1"
              max="100"
              step="1"
              value={newFractionPct}
              onChange={e => setNewFractionPct(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-surface border border-line rounded-lg text-fg focus:outline-none focus:border-accent"
            />
          </div>
        ) : (
          <>
            <div>
              <label className="block text-xs text-fg-muted mb-1">Size</label>
              <input
                type="number"
                step="any"
                placeholder="Amount"
                value={newAmount}
                onChange={e => setNewAmount(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-surface border border-line rounded-lg text-fg focus:outline-none focus:border-accent"
              />
            </div>
            <div>
              <label className="block text-xs text-fg-muted mb-1">Unit</label>
              <select
                value={newUnit}
                onChange={e => setNewUnit(e.target.value as 'COIN' | 'USD')}
                className="w-full px-2.5 py-2 text-xs bg-surface border border-line rounded-lg text-fg focus:outline-none focus:border-accent"
              >
                <option value="USD">USD Notional</option>
                <option value="COIN">{group.baseCoin} Qty</option>
              </select>
            </div>
          </>
        )}
        <button
          type="submit"
          className="px-3 py-2 rounded-lg text-xs font-semibold bg-surface border border-line hover:bg-elevated-hover text-fg transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Add Order</span>
        </button>
      </form>

      {simulatedList.length > 0 && (
        <div className="pt-2 border-t border-line flex flex-wrap gap-2">
          {simulatedList.map(sim => (
            <div
              key={sim.id}
              className="flex items-center gap-2 px-2.5 py-1 rounded-md bg-surface border border-line text-xs font-mono tabular-nums"
            >
              <span className="text-accent font-sans font-medium">{formatOrderRole(sim.role)}</span>
              <span className="text-fg">@ {sim.executionPrice}</span>
              <button
                type="button"
                onClick={() => onRemoveSimulatedOrder(group.id, sim.id)}
                className="text-fg-muted hover:text-danger transition-colors cursor-pointer"
                aria-label="Remove simulated order"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

interface EmptyProjectionsStateProps {
  onLoadSample: () => void;
}

export function EmptyProjectionsState({ onLoadSample }: EmptyProjectionsStateProps) {
  return (
    <div className="bg-surface border border-line rounded-xl p-10 flex flex-col items-center justify-center text-center gap-3">
      <FlaskConical className="w-8 h-8 text-fg-muted" aria-hidden="true" />
      <div className="space-y-1 max-w-md">
        <h3 className="text-base font-semibold text-fg">No open positions or orders found</h3>
        <p className="text-xs text-fg-muted leading-relaxed">
          Connect an active API key, enable Simulation Mode in Settings, or load the built-in 10-order BTC Inverse + Partial TP/SL sample to inspect the projection math.
        </p>
      </div>
      <button
        type="button"
        onClick={onLoadSample}
        className="mt-1 px-4 py-2 rounded-lg text-xs font-semibold bg-accent hover:bg-accent-hover text-white transition-colors cursor-pointer"
      >
        Load Sample 10-Order Ladder
      </button>
    </div>
  );
}
