import Big from 'big.js';
import { UnifiedOrder, UnifiedPosition, ExchangeName } from '../types';
import { BalanceItem } from '../store/balancesStore';
import { detectQtyIsCoin, isInverseSymbol } from './inverseUtils';
import { extractBaseCoin } from './unifiers';

export type OrderProjectionRole =
  | 'ENTRY_LIMIT'
  | 'STOP_OPEN'
  | 'PARTIAL_TP'
  | 'FULL_TP'
  | 'PARTIAL_SL'
  | 'FULL_SL'
  | 'REDUCE';

export interface NormalizedOrderItem {
  id: string;
  exchangeOrderId: string;
  symbol: string;
  exchange: ExchangeName;
  connectionId: string;
  accountLabel: string;
  side: 'buy' | 'sell';
  positionSide: 'long' | 'short';
  type: string;
  status: string;
  role: OrderProjectionRole;
  isEntry: boolean;
  isReduce: boolean;
  isConditional: boolean;
  executionPrice: number;
  triggerPrice?: number;
  /** Remaining unfilled quantity in base coin (at executionPrice for inverse). */
  coinQty: number;
  /** Remaining unfilled notional value in USD. */
  notionalUsd: number;
  /** Optional explicit fraction (0..1) if closeFraction or full-position TP/SL. */
  closeFraction?: number;
  isPositionTpsl?: boolean;
  isSimulated?: boolean;
  isEnabled: boolean;
  createdTime: number;
  rawOrder?: UnifiedOrder;
}

export interface LadderStep {
  stepIndex: number;
  direction: 'upside' | 'downside';
  price: number;
  orders: NormalizedOrderItem[];
  action: 'SCALE_IN' | 'REDUCE' | 'CLOSE_ALL' | 'MIXED';
  roleSummary: string;
  /** Position size before this step (coin & USD notional). */
  prevCoinQty: number;
  prevNotionalUsd: number;
  /** Delta applied at this price level. */
  deltaCoinQty: number;
  deltaNotionalUsd: number;
  /** Resulting position size after this step. */
  nextCoinQty: number;
  nextNotionalUsd: number;
  /** Weighted / harmonic average entry after this step. */
  avgEntryAfter: number;
  /** Realized PnL at this specific step (0 if pure scale-in). */
  stepRealizedPnlCoin: number;
  stepRealizedPnlUsd: number;
  /** Cumulative realized PnL along this path up to and including this step. */
  cumulativeRealizedPnlCoin: number;
  cumulativeRealizedPnlUsd: number;
  /** Unrealized PnL on remaining open size at this step's price. */
  unrealizedPnlAtStepCoin: number;
  unrealizedPnlAtStepUsd: number;
  /** Estimated wallet balance (margin currency) after this step's realized PnL. */
  runningBalanceCcy: number;
  /** Estimated wallet balance USD equivalent at this step's price. */
  runningBalanceUsd: number;
}

export interface ScenarioOutcome {
  available: boolean;
  targetPrice: number;
  sourceLabel: string;
  /** Total PnL (realized from intermediate steps + close at target) in margin currency. */
  pnlMarginCcy: number;
  /** Equivalent USD value of PnL converted at targetPrice (for inverse) or 1:1 (for linear). */
  pnlUsdAtTarget: number;
  /** Return percentage relative to initial margin wallet balance (or notional if balance is 0). */
  roiPct: number;
  /** Estimated final wallet balance in margin currency. */
  finalBalanceMarginCcy: number;
  /** Estimated final wallet balance in USD converted at targetPrice. */
  finalBalanceUsdAtTarget: number;
  /** Number of intermediate steps triggered along the path to this target. */
  stepsCount: number;
  /** Peak position size reached along the path before closing at target. */
  peakCoinQty: number;
  peakNotionalUsd: number;
  /** Effective average entry price across entries triggered on this path. */
  effectiveAvgEntry: number;
}

export interface WhatIfOverride {
  markPriceOverride?: number;
  tpOverride?: number;
  slOverride?: number;
  disabledOrderIds?: string[];
  simulatedOrders?: SimulatedOrderInput[];
}

export interface SimulatedOrderInput {
  id: string;
  role: OrderProjectionRole;
  price: number;
  /** For inverse: USD notional; for linear: coin qty (or USD if entered as USD). */
  amount: number;
  amountUnit: 'COIN' | 'USD';
  closeFraction?: number;
}

export interface ProjectedTradeGroup {
  id: string;
  kind: 'ACTIVE' | 'PENDING';
  connectionId: string;
  exchange: ExchangeName;
  accountLabel: string;
  symbol: string;
  baseCoin: string;
  quoteCoin: string;
  marginCcy: string;
  isInverse: boolean;
  instrumentType: string;
  side: 'long' | 'short';
  leverage: number;
  marginMode: string;
  /** Wallet balance in the matching margin currency for this connection. */
  walletBalanceCcy: number;
  walletBalanceUsdAtMark: number;
  /** Current position metrics (0 when kind === 'PENDING'). */
  currentCoinQty: number;
  currentNotionalUsd: number;
  currentEntryPrice: number;
  currentMarkPrice: number;
  currentUnrealizedPnlCcy: number;
  currentUnrealizedPnlUsd: number;
  liquidationPrice?: number;
  /** Full-fill metrics assuming all enabled entry orders execute. */
  projectedCoinQty: number;
  projectedNotionalUsd: number;
  projectedAvgEntry: number;
  entryOrdersCount: number;
  exitOrdersCount: number;
  stopOpenOrdersCount: number;
  partialExitOrdersCount: number;
  /** All normalized orders attached to this trade group. */
  orders: NormalizedOrderItem[];
  /** Price ladder steps moving upward from Mark Price. */
  upsidePath: LadderStep[];
  /** Price ladder steps moving downward from Mark Price. */
  downsidePath: LadderStep[];
  /** Summary outcomes for TP and SL. */
  tpOutcome: ScenarioOutcome;
  slOutcome: ScenarioOutcome;
  /** Active overrides applied (for UI reset indicator). */
  hasOverrides: boolean;
  /** Underlying raw position if ACTIVE. */
  position?: UnifiedPosition;
}

const USD_PEGGED_REGEX = /^(USD|USDT|USDC|BUSD|FDUSD|TUSD|USDE|USDD|PYUSD|USDP|GUSD)$/i;

export function isUsdMarginCcy(ccy: string): boolean {
  return USD_PEGGED_REGEX.test((ccy || '').toUpperCase());
}

/**
 * Computes PnL in margin currency for closing a specific slice of a position.
 * - Inverse: settled in base coin -> ContractsUSD * (1/entry - 1/exit) for Long; inverted for Short.
 * - Linear: settled in quote stablecoin -> CoinQty * (exit - entry) for Long; inverted for Short.
 */
export function computeSlicePnl(params: {
  isInverse: boolean;
  side: 'long' | 'short';
  entryPrice: number;
  exitPrice: number;
  coinQty: number;
  notionalUsd: number;
}): { pnlMarginCcy: number; pnlUsdAtExit: number } {
  const { isInverse, side, entryPrice, exitPrice, coinQty, notionalUsd } = params;
  if (entryPrice <= 0 || exitPrice <= 0) {
    return { pnlMarginCcy: 0, pnlUsdAtExit: 0 };
  }

  if (isInverse) {
    if (notionalUsd <= 0) return { pnlMarginCcy: 0, pnlUsdAtExit: 0 };
    const invEntry = new Big(1).div(entryPrice);
    const invExit = new Big(1).div(exitPrice);
    const diff = side === 'long' ? invEntry.minus(invExit) : invExit.minus(invEntry);
    const pnlCoin = new Big(notionalUsd).times(diff).toNumber();
    const pnlUsd = new Big(pnlCoin).times(exitPrice).toNumber();
    return { pnlMarginCcy: pnlCoin, pnlUsdAtExit: pnlUsd };
  } else {
    if (coinQty <= 0) return { pnlMarginCcy: 0, pnlUsdAtExit: 0 };
    const priceDiff = side === 'long'
      ? new Big(exitPrice).minus(entryPrice)
      : new Big(entryPrice).minus(exitPrice);
    const pnlUsd = new Big(coinQty).times(priceDiff).toNumber();
    return { pnlMarginCcy: pnlUsd, pnlUsdAtExit: pnlUsd };
  }
}

/**
 * Extracts normalized position coin size, USD notional at entry, and margin currency.
 */
export function extractNormalizedPosition(pos: UnifiedPosition): {
  isInverse: boolean;
  side: 'long' | 'short';
  marginCcy: string;
  baseCoin: string;
  quoteCoin: string;
  entryPrice: number;
  markPrice: number;
  coinQty: number;
  notionalUsd: number;
} {
  const isInverse = pos.instrumentType === 'INVERSE' || isInverseSymbol(pos.symbol);
  const side: 'long' | 'short' =
    pos.side === 'short' ? 'short' : pos.side === 'long' ? 'long' : pos.size < 0 ? 'short' : 'long';
  const baseCoin = (pos.baseCoin || extractBaseCoin(pos.exchange, pos.symbol) || 'BTC').toUpperCase();
  const quoteCoin = (pos.quoteCoin || (isInverse ? 'USD' : 'USDT')).toUpperCase();
  const marginCcy = (pos.ccy || (isInverse ? baseCoin : quoteCoin)).toUpperCase();
  const entryPrice = pos.entryPrice || pos.markPrice || 0;
  const markPrice = pos.markPrice || pos.entryPrice || 0;

  let notionalUsd = 0;
  let coinQty = 0;

  if (isInverse) {
    if (pos.notionalUsd && pos.notionalUsd > 0) {
      notionalUsd = pos.notionalUsd;
    } else if (pos.exchange === 'bybit' && Math.abs(pos.size) >= 100) {
      notionalUsd = Math.abs(pos.size);
    } else {
      notionalUsd = Math.abs(pos.size) * (entryPrice || markPrice || 0);
    }
    coinQty = entryPrice > 0 ? notionalUsd / entryPrice : Math.abs(pos.size);
  } else {
    coinQty = Math.abs(pos.size);
    if (coinQty <= 0 && pos.notionalUsd && entryPrice > 0) {
      coinQty = pos.notionalUsd / entryPrice;
    }
    notionalUsd = coinQty * entryPrice;
  }

  return {
    isInverse,
    side,
    marginCcy,
    baseCoin,
    quoteCoin,
    entryPrice,
    markPrice,
    coinQty,
    notionalUsd,
  };
}

/**
 * Extracts normalized remaining coin qty and USD notional from a UnifiedOrder.
 */
export function extractOrderQuantities(order: UnifiedOrder, fallbackPrice: number): {
  executionPrice: number;
  coinQty: number;
  notionalUsd: number;
} {
  const isInverse = order.category === 'INVERSE' || isInverseSymbol(order.symbol);
  const effPrice =
    (order.price && order.price > 0 ? order.price : 0) ||
    (order.triggerPrice && order.triggerPrice > 0 ? order.triggerPrice : 0) ||
    (order.avgPrice && order.avgPrice > 0 ? order.avgPrice : 0) ||
    fallbackPrice ||
    0;

  const totalQty = order.qty || 0;
  const filledQty = order.filledQty || 0;
  const remainingRatio = totalQty > 0 ? Math.max(0, (totalQty - filledQty) / totalQty) : 1;

  let totalUsd = 0;
  let totalCoin = 0;

  if (order.exchange === 'bybit') {
    if (isInverse) {
      totalUsd = order.value && order.value > 0 && effPrice > 0 ? order.value * effPrice : totalQty;
      totalCoin = order.value && order.value > 0 ? order.value : effPrice > 0 ? totalQty / effPrice : 0;
    } else {
      totalUsd = order.value && order.value > 0 ? order.value : effPrice > 0 ? totalQty * effPrice : 0;
      totalCoin = totalQty;
    }
  } else if (order.exchange === 'bitget') {
    if (isInverse) {
      const rawQuoteVol = order.raw?.quoteVolume ? parseFloat(String(order.raw.quoteVolume)) : 0;
      totalUsd =
        rawQuoteVol > 0
          ? rawQuoteVol
          : order.value && order.value > 0 && order.value !== totalQty * effPrice
          ? order.value
          : totalQty;
      totalCoin = effPrice > 0 ? totalUsd / effPrice : 0;
    } else {
      totalUsd = order.value && order.value > 0 ? order.value : effPrice > 0 ? totalQty * effPrice : 0;
      totalCoin = totalQty;
    }
  } else if (order.value && order.value > 0) {
    totalUsd = order.value;
    totalCoin = isInverse ? (effPrice > 0 ? order.value / effPrice : totalQty) : totalQty;
  } else if (isInverse && !detectQtyIsCoin({ exchange: order.exchange, qty: totalQty, price: effPrice, value: order.value })) {
    totalUsd = totalQty;
    totalCoin = effPrice > 0 ? totalQty / effPrice : 0;
  } else {
    totalCoin = totalQty;
    totalUsd = effPrice > 0 ? totalQty * effPrice : 0;
  }

  return {
    executionPrice: effPrice,
    coinQty: totalCoin * remainingRatio,
    notionalUsd: totalUsd * remainingRatio,
  };
}

/**
 * Infers the effective trade position side ('long' | 'short') for an order.
 */
function resolveOrderPositionSide(
  order: UnifiedOrder,
  existingSide?: 'long' | 'short'
): 'long' | 'short' {
  if (order.positionSide === 'long' || order.positionSide === 'short') {
    return order.positionSide;
  }
  if (existingSide) {
    return existingSide;
  }
  // One-way mode without an open position: buy -> long, sell -> short (unless reduceOnly)
  if (order.reduceOnly) {
    return order.side === 'buy' ? 'short' : 'long';
  }
  return order.side === 'buy' ? 'long' : 'short';
}

function classifyOrderRole(params: {
  order: UnifiedOrder;
  tradeSide: 'long' | 'short';
  referencePrice: number;
  execPrice: number;
}): { role: OrderProjectionRole; isEntry: boolean; isReduce: boolean; isConditional: boolean } {
  const { order, tradeSide, referencePrice, execPrice } = params;
  const typeUpper = (order.type || '').toUpperCase();
  const isTpType = typeUpper === 'TP' || typeUpper.includes('TAKE_PROFIT');
  const isSlType = typeUpper === 'SL' || typeUpper.includes('STOP_LOSS') || typeUpper.includes('TRAILING');
  const isConditionalType =
    typeUpper === 'CONDITIONAL' ||
    typeUpper.includes('STOP') ||
    order.status === 'UNTRIGGERED' ||
    Boolean(order.triggerPrice && order.triggerPrice > 0);

  const entrySide = tradeSide === 'long' ? 'buy' : 'sell';
  const matchesEntrySide = order.side === entrySide;
  const isReduceFlag = Boolean(order.reduceOnly || order.isPositionTpsl || order.executionScope || !matchesEntrySide);

  if (isTpType) {
    const isFull =
      order.executionScope === 'FULL_POSITION' ||
      (order.closeFraction !== undefined && order.closeFraction >= 0.999);
    return {
      role: isFull ? 'FULL_TP' : 'PARTIAL_TP',
      isEntry: false,
      isReduce: true,
      isConditional: true,
    };
  }

  if (isSlType) {
    const isFull =
      order.executionScope === 'FULL_POSITION' ||
      (order.closeFraction !== undefined && order.closeFraction >= 0.999);
    return {
      role: isFull ? 'FULL_SL' : 'PARTIAL_SL',
      isEntry: false,
      isReduce: true,
      isConditional: true,
    };
  }

  if (isReduceFlag) {
    // Distinguish reduce-only limit on profit side vs loss side
    if (referencePrice > 0 && execPrice > 0) {
      const isProfitSide =
        tradeSide === 'long' ? execPrice > referencePrice : execPrice < referencePrice;
      if (isConditionalType && !isProfitSide) {
        return {
          role: order.executionScope === 'FULL_POSITION' ? 'FULL_SL' : 'PARTIAL_SL',
          isEntry: false,
          isReduce: true,
          isConditional: true,
        };
      }
      if (isProfitSide) {
        return {
          role: order.executionScope === 'FULL_POSITION' ? 'FULL_TP' : 'PARTIAL_TP',
          isEntry: false,
          isReduce: true,
          isConditional: isConditionalType,
        };
      }
    }
    return {
      role: 'REDUCE',
      isEntry: false,
      isReduce: true,
      isConditional: isConditionalType,
    };
  }

  // Entry order (matches entry side and not reduceOnly)
  if (isConditionalType) {
    return {
      role: 'STOP_OPEN',
      isEntry: true,
      isReduce: false,
      isConditional: true,
    };
  }

  return {
    role: 'ENTRY_LIMIT',
    isEntry: true,
    isReduce: false,
    isConditional: false,
  };
}

/**
 * Looks up the wallet balance in the matching margin currency for a specific connectionId.
 */
function findMarginWalletBalance(
  balances: BalanceItem[],
  connectionId: string,
  marginCcy: string,
  markPrice: number
): { amountCcy: number; usdAtMark: number } {
  const target = marginCcy.toUpperCase();
  const matching = balances.filter(
    b => b.connectionId === connectionId && (b.ccy || '').toUpperCase() === target
  );

  if (matching.length === 0) {
    return { amountCcy: 0, usdAtMark: 0 };
  }

  const amountCcy = matching.reduce((acc, b) => acc.plus(b.amount || 0), new Big(0)).toNumber();
  const usdAtMark = isUsdMarginCcy(target)
    ? amountCcy
    : markPrice > 0
    ? new Big(amountCcy).times(markPrice).toNumber()
    : matching.reduce((acc, b) => acc.plus(b.usdValue || 0), new Big(0)).toNumber();

  return { amountCcy, usdAtMark };
}

/**
 * Updates average entry price when scaling into a position.
 */
function blendAverageEntry(params: {
  isInverse: boolean;
  currentCoinQty: number;
  currentNotionalUsd: number;
  currentAvgEntry: number;
  addCoinQty: number;
  addNotionalUsd: number;
  addPrice: number;
}): { nextCoinQty: number; nextNotionalUsd: number; nextAvgEntry: number } {
  const {
    isInverse,
    currentCoinQty,
    currentNotionalUsd,
    currentAvgEntry,
    addCoinQty,
    addNotionalUsd,
    addPrice,
  } = params;

  if (addPrice <= 0) {
    return {
      nextCoinQty: currentCoinQty,
      nextNotionalUsd: currentNotionalUsd,
      nextAvgEntry: currentAvgEntry,
    };
  }

  if (isInverse) {
    const nextUsd = new Big(currentNotionalUsd).plus(addNotionalUsd).toNumber();
    const prevCoinAtEntry =
      currentAvgEntry > 0 && currentNotionalUsd > 0
        ? new Big(currentNotionalUsd).div(currentAvgEntry)
        : new Big(currentCoinQty);
    const addCoinAtEntry = new Big(addNotionalUsd).div(addPrice);
    const totalCoinAtEntry = prevCoinAtEntry.plus(addCoinAtEntry);
    const nextAvgEntry = totalCoinAtEntry.gt(0)
      ? new Big(nextUsd).div(totalCoinAtEntry).toNumber()
      : addPrice;
    return {
      nextCoinQty: totalCoinAtEntry.toNumber(),
      nextNotionalUsd: nextUsd,
      nextAvgEntry,
    };
  } else {
    const nextCoin = new Big(currentCoinQty).plus(addCoinQty).toNumber();
    const prevCost = new Big(currentCoinQty).times(currentAvgEntry > 0 ? currentAvgEntry : addPrice);
    const addCost = new Big(addCoinQty).times(addPrice);
    const nextUsd = prevCost.plus(addCost).toNumber();
    const nextAvgEntry = nextCoin > 0 ? new Big(nextUsd).div(nextCoin).toNumber() : addPrice;
    return {
      nextCoinQty: nextCoin,
      nextNotionalUsd: nextUsd,
      nextAvgEntry,
    };
  }
}

/**
 * Simulates a directional price path (upside or downside) starting from Mark Price.
 */
function simulateDirectionalPath(params: {
  direction: 'upside' | 'downside';
  isInverse: boolean;
  side: 'long' | 'short';
  initialCoinQty: number;
  initialNotionalUsd: number;
  initialAvgEntry: number;
  walletBalanceCcy: number;
  orders: NormalizedOrderItem[];
}): LadderStep[] {
  const {
    direction,
    isInverse,
    side,
    initialCoinQty,
    initialNotionalUsd,
    initialAvgEntry,
    walletBalanceCcy,
    orders,
  } = params;

  if (orders.length === 0) return [];

  // Group orders by exact price bucket
  const priceMap = new Map<number, NormalizedOrderItem[]>();
  for (const ord of orders) {
    if (!ord.isEnabled || ord.executionPrice <= 0) continue;
    const list = priceMap.get(ord.executionPrice) || [];
    list.push(ord);
    priceMap.set(ord.executionPrice, list);
  }

  const sortedPrices = Array.from(priceMap.keys()).sort((a, b) =>
    direction === 'upside' ? a - b : b - a
  );

  let runningCoinQty = initialCoinQty;
  let runningNotionalUsd = initialNotionalUsd;
  let runningAvgEntry = initialAvgEntry;
  let cumRealizedCoin = 0;
  let cumRealizedUsd = 0;
  let closedAll = false;

  const steps: LadderStep[] = [];

  sortedPrices.forEach((price, idx) => {
    if (closedAll) return;
    const levelOrders = priceMap.get(price) || [];
    // Process entries at this price level before exits at the same price level
    const entries = levelOrders.filter(o => o.isEntry);
    const exits = levelOrders.filter(o => !o.isEntry);

    const prevCoinQty = runningCoinQty;
    const prevNotionalUsd = runningNotionalUsd;
    let deltaCoin = 0;
    let deltaUsd = 0;
    let stepRealizedCoin = 0;
    let stepRealizedUsd = 0;

    for (const entryOrd of entries) {
      const blended = blendAverageEntry({
        isInverse,
        currentCoinQty: runningCoinQty,
        currentNotionalUsd: runningNotionalUsd,
        currentAvgEntry: runningAvgEntry,
        addCoinQty: entryOrd.coinQty,
        addNotionalUsd: entryOrd.notionalUsd,
        addPrice: price,
      });
      deltaCoin += entryOrd.coinQty;
      deltaUsd += entryOrd.notionalUsd;
      runningCoinQty = blended.nextCoinQty;
      runningNotionalUsd = blended.nextNotionalUsd;
      runningAvgEntry = blended.nextAvgEntry;
    }

    for (const exitOrd of exits) {
      if (runningCoinQty <= 0 && runningNotionalUsd <= 0) continue;

      let closeCoin = 0;
      let closeUsd = 0;
      const isFullClose =
        exitOrd.role === 'FULL_TP' ||
        exitOrd.role === 'FULL_SL' ||
        (exitOrd.closeFraction !== undefined && exitOrd.closeFraction >= 0.999);

      if (isFullClose) {
        closeCoin = runningCoinQty;
        closeUsd = runningNotionalUsd;
      } else if (exitOrd.closeFraction && exitOrd.closeFraction > 0 && exitOrd.closeFraction < 1) {
        closeCoin = runningCoinQty * exitOrd.closeFraction;
        closeUsd = runningNotionalUsd * exitOrd.closeFraction;
      } else if (isInverse) {
        const ordUsd = exitOrd.notionalUsd > 0 ? exitOrd.notionalUsd : exitOrd.coinQty * price;
        closeUsd = Math.min(runningNotionalUsd, ordUsd);
        const frac = runningNotionalUsd > 0 ? closeUsd / runningNotionalUsd : 0;
        closeCoin = runningCoinQty * frac;
      } else {
        closeCoin = Math.min(runningCoinQty, exitOrd.coinQty);
        const frac = runningCoinQty > 0 ? closeCoin / runningCoinQty : 0;
        closeUsd = runningNotionalUsd * frac;
      }

      const { pnlMarginCcy, pnlUsdAtExit } = computeSlicePnl({
        isInverse,
        side,
        entryPrice: runningAvgEntry,
        exitPrice: price,
        coinQty: closeCoin,
        notionalUsd: closeUsd,
      });

      stepRealizedCoin += pnlMarginCcy;
      stepRealizedUsd += pnlUsdAtExit;
      deltaCoin -= closeCoin;
      deltaUsd -= closeUsd;

      runningCoinQty = Math.max(0, runningCoinQty - closeCoin);
      runningNotionalUsd = Math.max(0, runningNotionalUsd - closeUsd);

      if (isFullClose || (runningCoinQty <= 1e-9 && runningNotionalUsd <= 1e-4)) {
        runningCoinQty = 0;
        runningNotionalUsd = 0;
        closedAll = true;
      }
    }

    cumRealizedCoin += stepRealizedCoin;
    cumRealizedUsd += stepRealizedUsd;

    const unrealized =
      runningCoinQty > 0 || runningNotionalUsd > 0
        ? computeSlicePnl({
            isInverse,
            side,
            entryPrice: runningAvgEntry,
            exitPrice: price,
            coinQty: runningCoinQty,
            notionalUsd: runningNotionalUsd,
          })
        : { pnlMarginCcy: 0, pnlUsdAtExit: 0 };

    const runningBalanceCcy = walletBalanceCcy + cumRealizedCoin;
    const runningBalanceUsd = isInverse ? runningBalanceCcy * price : runningBalanceCcy;

    let action: LadderStep['action'] = 'SCALE_IN';
    if (entries.length > 0 && exits.length > 0) action = 'MIXED';
    else if (closedAll) action = 'CLOSE_ALL';
    else if (exits.length > 0) action = 'REDUCE';

    const roles = Array.from(new Set(levelOrders.map(o => formatOrderRole(o.role))));

    steps.push({
      stepIndex: idx + 1,
      direction,
      price,
      orders: levelOrders,
      action,
      roleSummary: roles.join(' + '),
      prevCoinQty,
      prevNotionalUsd,
      deltaCoinQty: deltaCoin,
      deltaNotionalUsd: deltaUsd,
      nextCoinQty: runningCoinQty,
      nextNotionalUsd: runningNotionalUsd,
      avgEntryAfter: runningAvgEntry,
      stepRealizedPnlCoin: stepRealizedCoin,
      stepRealizedPnlUsd: stepRealizedUsd,
      cumulativeRealizedPnlCoin: cumRealizedCoin,
      cumulativeRealizedPnlUsd: cumRealizedUsd,
      unrealizedPnlAtStepCoin: unrealized.pnlMarginCcy,
      unrealizedPnlAtStepUsd: unrealized.pnlUsdAtExit,
      runningBalanceCcy,
      runningBalanceUsd,
    });
  });

  return steps;
}

export function formatOrderRole(role: OrderProjectionRole): string {
  switch (role) {
    case 'ENTRY_LIMIT':
      return 'Entry Limit';
    case 'STOP_OPEN':
      return 'Stop-Open';
    case 'PARTIAL_TP':
      return 'Partial TP';
    case 'FULL_TP':
      return 'Full TP';
    case 'PARTIAL_SL':
      return 'Partial SL';
    case 'FULL_SL':
      return 'Full SL';
    case 'REDUCE':
      return 'Reduce-Only';
  }
}

/**
 * Evaluates a target outcome (TP or SL) using the matching directional path when available,
 * plus full-fill fallback when pending entry orders haven't yet triggered on the exit direction.
 */
function buildTargetOutcome(params: {
  kind: 'TP' | 'SL';
  targetPrice: number | undefined;
  sourceLabel: string;
  isInverse: boolean;
  side: 'long' | 'short';
  markPrice: number;
  walletBalanceCcy: number;
  pathSteps: LadderStep[];
  fullFillCoinQty: number;
  fullFillNotionalUsd: number;
  fullFillAvgEntry: number;
  isPendingSetup: boolean;
}): ScenarioOutcome {
  const {
    kind,
    targetPrice,
    sourceLabel,
    isInverse,
    side,
    markPrice,
    walletBalanceCcy,
    pathSteps,
    fullFillCoinQty,
    fullFillNotionalUsd,
    fullFillAvgEntry,
    isPendingSetup,
  } = params;

  if (!targetPrice || targetPrice <= 0) {
    return {
      available: false,
      targetPrice: 0,
      sourceLabel: 'Not set',
      pnlMarginCcy: 0,
      pnlUsdAtTarget: 0,
      roiPct: 0,
      finalBalanceMarginCcy: walletBalanceCcy,
      finalBalanceUsdAtTarget: isInverse ? walletBalanceCcy * markPrice : walletBalanceCcy,
      stepsCount: 0,
      peakCoinQty: fullFillCoinQty,
      peakNotionalUsd: fullFillNotionalUsd,
      effectiveAvgEntry: fullFillAvgEntry,
    };
  }

  // Check how the directional path reaches or passes the target price
  const isAscending = targetPrice >= markPrice;
  const relevantSteps = pathSteps.filter(s =>
    isAscending ? s.price <= targetPrice + 1e-8 : s.price >= targetPrice - 1e-8
  );

  // If the directional path actually accumulated/managed position size up to targetPrice, use exact path simulation
  const lastStep = relevantSteps[relevantSteps.length - 1];
  const pathHasActivity =
    relevantSteps.length > 0 &&
    (lastStep.prevCoinQty > 0 || lastStep.nextCoinQty > 0 || lastStep.cumulativeRealizedPnlCoin !== 0);

  if (pathHasActivity) {
    let totalPnlCcy = lastStep.cumulativeRealizedPnlCoin;
    let totalPnlUsd = lastStep.cumulativeRealizedPnlUsd;

    // If position is still partially/fully open at the last step before/at targetPrice, close remainder at targetPrice
    if (lastStep.nextCoinQty > 0 || lastStep.nextNotionalUsd > 0) {
      const rem = computeSlicePnl({
        isInverse,
        side,
        entryPrice: lastStep.avgEntryAfter,
        exitPrice: targetPrice,
        coinQty: lastStep.nextCoinQty,
        notionalUsd: lastStep.nextNotionalUsd,
      });
      totalPnlCcy += rem.pnlMarginCcy;
      totalPnlUsd += rem.pnlUsdAtExit;
    }

    const peakCoin = relevantSteps.reduce(
      (max, s) => Math.max(max, s.prevCoinQty, s.nextCoinQty),
      0
    );
    const peakUsd = relevantSteps.reduce(
      (max, s) => Math.max(max, s.prevNotionalUsd, s.nextNotionalUsd),
      0
    );
    const finalBalanceCcy = walletBalanceCcy + totalPnlCcy;
    const finalBalanceUsd = isInverse ? finalBalanceCcy * targetPrice : finalBalanceCcy;
    const baseRef =
      walletBalanceCcy > 0
        ? walletBalanceCcy
        : isInverse
        ? peakCoin || fullFillCoinQty
        : peakUsd || fullFillNotionalUsd;
    const roiPct = baseRef > 0 ? (totalPnlCcy / baseRef) * 100 : 0;

    return {
      available: true,
      targetPrice,
      sourceLabel,
      pnlMarginCcy: totalPnlCcy,
      pnlUsdAtTarget: totalPnlUsd,
      roiPct,
      finalBalanceMarginCcy: finalBalanceCcy,
      finalBalanceUsdAtTarget: finalBalanceUsd,
      stepsCount: relevantSteps.length,
      peakCoinQty: peakCoin,
      peakNotionalUsd: peakUsd,
      effectiveAvgEntry: lastStep.avgEntryAfter || fullFillAvgEntry,
    };
  }

  // Fallback for setups where entries are on the opposite side of Mark from TP/SL
  // (e.g., Pending Short entries 10k-20k when Mark is 9.5k and TP is 5k -> assume all entries fill first, then TP hits)
  const useCoin = fullFillCoinQty;
  const useUsd = fullFillNotionalUsd;
  const useEntry = fullFillAvgEntry;

  const { pnlMarginCcy, pnlUsdAtExit } = computeSlicePnl({
    isInverse,
    side,
    entryPrice: useEntry,
    exitPrice: targetPrice,
    coinQty: useCoin,
    notionalUsd: useUsd,
  });

  const finalBalanceCcy = walletBalanceCcy + pnlMarginCcy;
  const finalBalanceUsd = isInverse ? finalBalanceCcy * targetPrice : finalBalanceCcy;
  const baseRef =
    walletBalanceCcy > 0
      ? walletBalanceCcy
      : isInverse
      ? useCoin
      : useUsd;
  const roiPct = baseRef > 0 ? (pnlMarginCcy / baseRef) * 100 : 0;

  return {
    available: true,
    targetPrice,
    sourceLabel: isPendingSetup ? `${sourceLabel} (After Full Fill)` : sourceLabel,
    pnlMarginCcy,
    pnlUsdAtTarget: pnlUsdAtExit,
    roiPct,
    finalBalanceMarginCcy: finalBalanceCcy,
    finalBalanceUsdAtTarget: finalBalanceUsd,
    stepsCount: relevantSteps.length,
    peakCoinQty: useCoin,
    peakNotionalUsd: useUsd,
    effectiveAvgEntry: useEntry,
  };
}

/**
 * Main projection builder: transforms live/mock positions, orders, balances, and What-If overrides
 * into grouped Active and Pending Trade Projections.
 */
export function buildProjectedTradeGroups(params: {
  positions: UnifiedPosition[];
  orders: UnifiedOrder[];
  balances: BalanceItem[];
  overridesByGroupId?: Record<string, WhatIfOverride>;
  accountLabels?: Record<string, string>;
}): ProjectedTradeGroup[] {
  const { positions, orders, balances, overridesByGroupId = {}, accountLabels = {} } = params;

  type Bucket = {
    id: string;
    connectionId: string;
    exchange: ExchangeName;
    accountLabel: string;
    symbol: string;
    side: 'long' | 'short';
    position?: UnifiedPosition;
    rawOrders: UnifiedOrder[];
  };

  const buckets = new Map<string, Bucket>();

  // 1. Seed buckets from open positions
  for (const pos of positions) {
    if (Math.abs(pos.size) <= 0) continue;
    const norm = extractNormalizedPosition(pos);
    const key = `${pos.connectionId}::${pos.symbol.toUpperCase()}::${norm.side}`;
    buckets.set(key, {
      id: key,
      connectionId: pos.connectionId,
      exchange: pos.exchange,
      accountLabel: pos.label || accountLabels[pos.connectionId] || pos.connectionId,
      symbol: pos.symbol,
      side: norm.side,
      position: pos,
      rawOrders: [],
    });
  }

  // 2. Attach open orders to matching position bucket or create PENDING bucket
  for (const ord of orders) {
    const symUpper = (ord.symbol || '').toUpperCase();
    const explicitSide =
      ord.positionSide === 'long' || ord.positionSide === 'short' ? ord.positionSide : undefined;

    let targetKey: string | null = null;
    if (explicitSide) {
      const k = `${ord.connectionId}::${symUpper}::${explicitSide}`;
      if (buckets.has(k)) targetKey = k;
    } else {
      // One-way mode: attach to whichever active position exists on that connection + symbol
      const longKey = `${ord.connectionId}::${symUpper}::long`;
      const shortKey = `${ord.connectionId}::${symUpper}::short`;
      if (buckets.has(longKey)) targetKey = longKey;
      else if (buckets.has(shortKey)) targetKey = shortKey;
    }

    if (targetKey) {
      buckets.get(targetKey)!.rawOrders.push(ord);
    } else {
      const inferredSide = resolveOrderPositionSide(ord);
      const pendingKey = `${ord.connectionId}::${symUpper}::${inferredSide}`;
      if (!buckets.has(pendingKey)) {
        buckets.set(pendingKey, {
          id: pendingKey,
          connectionId: ord.connectionId,
          exchange: ord.exchange,
          accountLabel: ord.label || accountLabels[ord.connectionId] || ord.connectionId,
          symbol: ord.symbol,
          side: inferredSide,
          rawOrders: [],
        });
      }
      buckets.get(pendingKey)!.rawOrders.push(ord);
    }
  }

  // 3. Build full ProjectedTradeGroup for each bucket
  const results: ProjectedTradeGroup[] = [];

  for (const bucket of buckets.values()) {
    const pos = bucket.position;
    const normPos = pos ? extractNormalizedPosition(pos) : null;
    const override = overridesByGroupId[bucket.id];

    const firstOrd = bucket.rawOrders[0];
    const isInverse = normPos
      ? normPos.isInverse
      : firstOrd?.category === 'INVERSE' || isInverseSymbol(bucket.symbol);
    const baseCoin = normPos
      ? normPos.baseCoin
      : extractBaseCoin(bucket.exchange, bucket.symbol).toUpperCase();
    const quoteCoin = normPos
      ? normPos.quoteCoin
      : isInverse
      ? 'USD'
      : bucket.symbol.toUpperCase().includes('USDC')
      ? 'USDC'
      : 'USDT';
    const marginCcy = normPos ? normPos.marginCcy : isInverse ? baseCoin : quoteCoin;

    // Infer markPrice when pending-only
    const orderPrices = bucket.rawOrders
      .map(o => o.price || o.triggerPrice || o.avgPrice || 0)
      .filter(p => p > 0);
    const inferredMark =
      orderPrices.length > 0
        ? orderPrices.reduce((s, p) => s + p, 0) / orderPrices.length
        : 0;

    const currentMarkPrice =
      override?.markPriceOverride && override.markPriceOverride > 0
        ? override.markPriceOverride
        : normPos?.markPrice || inferredMark;

    const walletBal = findMarginWalletBalance(
      balances,
      bucket.connectionId,
      marginCcy,
      currentMarkPrice
    );

    const disabledSet = new Set(override?.disabledOrderIds || []);

    // Normalize existing open orders
    const normalizedOrders: NormalizedOrderItem[] = bucket.rawOrders.map(ord => {
      const qtyInfo = extractOrderQuantities(ord, currentMarkPrice);
      const cls = classifyOrderRole({
        order: ord,
        tradeSide: bucket.side,
        referencePrice: currentMarkPrice,
        execPrice: qtyInfo.executionPrice,
      });

      return {
        id: ord.id,
        exchangeOrderId: ord.exchangeOrderId,
        symbol: ord.symbol,
        exchange: ord.exchange,
        connectionId: ord.connectionId,
        accountLabel: bucket.accountLabel,
        side: ord.side,
        positionSide: bucket.side,
        type: ord.type,
        status: ord.status,
        role: cls.role,
        isEntry: cls.isEntry,
        isReduce: cls.isReduce,
        isConditional: cls.isConditional,
        executionPrice: qtyInfo.executionPrice,
        triggerPrice: ord.triggerPrice,
        coinQty: qtyInfo.coinQty,
        notionalUsd: qtyInfo.notionalUsd,
        closeFraction: ord.closeFraction,
        isPositionTpsl: ord.isPositionTpsl,
        isSimulated: false,
        isEnabled: !disabledSet.has(ord.id),
        createdTime: ord.createdTime,
        rawOrder: ord,
      };
    });

    // Inject synthetic position-level TP/SL if pos.tp / pos.sl is present and not duplicated by an order
    if (pos && pos.tp && pos.tp > 0) {
      const hasMatchingTpOrder = normalizedOrders.some(
        o => (o.role === 'FULL_TP' || o.role === 'PARTIAL_TP') && Math.abs(o.executionPrice - pos.tp!) < 1e-6
      );
      if (!hasMatchingTpOrder && !(override?.tpOverride && override.tpOverride > 0)) {
        const isPartial = pos.tpMode === 'partial';
        normalizedOrders.push({
          id: `${bucket.id}::pos-tp`,
          exchangeOrderId: 'POSITION-TP',
          symbol: bucket.symbol,
          exchange: bucket.exchange,
          connectionId: bucket.connectionId,
          accountLabel: bucket.accountLabel,
          side: bucket.side === 'long' ? 'sell' : 'buy',
          positionSide: bucket.side,
          type: 'TP',
          status: 'UNTRIGGERED',
          role: isPartial ? 'PARTIAL_TP' : 'FULL_TP',
          isEntry: false,
          isReduce: true,
          isConditional: true,
          executionPrice: pos.tp,
          triggerPrice: pos.tp,
          coinQty: normPos!.coinQty,
          notionalUsd: normPos!.notionalUsd,
          closeFraction: isPartial ? 0.5 : 1,
          isPositionTpsl: true,
          isSimulated: false,
          isEnabled: !disabledSet.has(`${bucket.id}::pos-tp`),
          createdTime: Date.now(),
        });
      }
    }

    if (pos && pos.sl && pos.sl > 0) {
      const hasMatchingSlOrder = normalizedOrders.some(
        o => (o.role === 'FULL_SL' || o.role === 'PARTIAL_SL') && Math.abs(o.executionPrice - pos.sl!) < 1e-6
      );
      if (!hasMatchingSlOrder && !(override?.slOverride && override.slOverride > 0)) {
        const isPartial = pos.slMode === 'partial';
        normalizedOrders.push({
          id: `${bucket.id}::pos-sl`,
          exchangeOrderId: 'POSITION-SL',
          symbol: bucket.symbol,
          exchange: bucket.exchange,
          connectionId: bucket.connectionId,
          accountLabel: bucket.accountLabel,
          side: bucket.side === 'long' ? 'sell' : 'buy',
          positionSide: bucket.side,
          type: 'SL',
          status: 'UNTRIGGERED',
          role: isPartial ? 'PARTIAL_SL' : 'FULL_SL',
          isEntry: false,
          isReduce: true,
          isConditional: true,
          executionPrice: pos.sl,
          triggerPrice: pos.sl,
          coinQty: normPos!.coinQty,
          notionalUsd: normPos!.notionalUsd,
          closeFraction: isPartial ? 0.5 : 1,
          isPositionTpsl: true,
          isSimulated: false,
          isEnabled: !disabledSet.has(`${bucket.id}::pos-sl`),
          createdTime: Date.now(),
        });
      }
    }

    // Add What-If simulated orders
    if (override?.simulatedOrders && override.simulatedOrders.length > 0) {
      for (const sim of override.simulatedOrders) {
        if (sim.price <= 0 || sim.amount <= 0) continue;
        const isEntry = sim.role === 'ENTRY_LIMIT' || sim.role === 'STOP_OPEN';
        const isConditional = sim.role !== 'ENTRY_LIMIT' && sim.role !== 'REDUCE';
        const coinQty =
          sim.amountUnit === 'COIN'
            ? sim.amount
            : sim.price > 0
            ? sim.amount / sim.price
            : 0;
        const notionalUsd =
          sim.amountUnit === 'USD'
            ? sim.amount
            : sim.amount * sim.price;

        normalizedOrders.push({
          id: sim.id,
          exchangeOrderId: 'SIMULATED',
          symbol: bucket.symbol,
          exchange: bucket.exchange,
          connectionId: bucket.connectionId,
          accountLabel: bucket.accountLabel,
          side: isEntry
            ? bucket.side === 'long'
              ? 'buy'
              : 'sell'
            : bucket.side === 'long'
            ? 'sell'
            : 'buy',
          positionSide: bucket.side,
          type: sim.role,
          status: 'SIMULATED',
          role: sim.role,
          isEntry,
          isReduce: !isEntry,
          isConditional,
          executionPrice: sim.price,
          triggerPrice: isConditional ? sim.price : undefined,
          coinQty,
          notionalUsd,
          closeFraction:
            sim.role === 'FULL_TP' || sim.role === 'FULL_SL'
              ? 1
              : sim.closeFraction,
          isSimulated: true,
          isEnabled: !disabledSet.has(sim.id),
          createdTime: Date.now(),
        });
      }
    }

    // Add What-If TP / SL overrides as synthetic Full TP / SL if set
    if (override?.tpOverride && override.tpOverride > 0) {
      normalizedOrders.push({
        id: `${bucket.id}::whatif-tp`,
        exchangeOrderId: 'WHAT-IF TP',
        symbol: bucket.symbol,
        exchange: bucket.exchange,
        connectionId: bucket.connectionId,
        accountLabel: bucket.accountLabel,
        side: bucket.side === 'long' ? 'sell' : 'buy',
        positionSide: bucket.side,
        type: 'TP',
        status: 'SIMULATED',
        role: 'FULL_TP',
        isEntry: false,
        isReduce: true,
        isConditional: true,
        executionPrice: override.tpOverride,
        triggerPrice: override.tpOverride,
        coinQty: 0,
        notionalUsd: 0,
        closeFraction: 1,
        isPositionTpsl: true,
        isSimulated: true,
        isEnabled: true,
        createdTime: Date.now(),
      });
    }

    if (override?.slOverride && override.slOverride > 0) {
      normalizedOrders.push({
        id: `${bucket.id}::whatif-sl`,
        exchangeOrderId: 'WHAT-IF SL',
        symbol: bucket.symbol,
        exchange: bucket.exchange,
        connectionId: bucket.connectionId,
        accountLabel: bucket.accountLabel,
        side: bucket.side === 'long' ? 'sell' : 'buy',
        positionSide: bucket.side,
        type: 'SL',
        status: 'SIMULATED',
        role: 'FULL_SL',
        isEntry: false,
        isReduce: true,
        isConditional: true,
        executionPrice: override.slOverride,
        triggerPrice: override.slOverride,
        coinQty: 0,
        notionalUsd: 0,
        closeFraction: 1,
        isPositionTpsl: true,
        isSimulated: true,
        isEnabled: true,
        createdTime: Date.now(),
      });
    }

    // Sort orders visually by price descending
    normalizedOrders.sort((a, b) => b.executionPrice - a.executionPrice);

    // Calculate projected full-fill position (current position + all enabled entry orders)
    const initialCoinQty = normPos?.coinQty || 0;
    const initialNotionalUsd = normPos?.notionalUsd || 0;
    const initialAvgEntry = normPos?.entryPrice || 0;

    let projectedCoinQty = initialCoinQty;
    let projectedNotionalUsd = initialNotionalUsd;
    let projectedAvgEntry = initialAvgEntry;

    const enabledEntryOrders = normalizedOrders.filter(o => o.isEnabled && o.isEntry);
    for (const ent of enabledEntryOrders) {
      const blended = blendAverageEntry({
        isInverse,
        currentCoinQty: projectedCoinQty,
        currentNotionalUsd: projectedNotionalUsd,
        currentAvgEntry: projectedAvgEntry,
        addCoinQty: ent.coinQty,
        addNotionalUsd: ent.notionalUsd,
        addPrice: ent.executionPrice,
      });
      projectedCoinQty = blended.nextCoinQty;
      projectedNotionalUsd = blended.nextNotionalUsd;
      projectedAvgEntry = blended.nextAvgEntry;
    }

    // Current Unrealized PnL
    let currentUnrealizedPnlCcy = pos?.unrealizedPnl || 0;
    let currentUnrealizedPnlUsd = isInverse
      ? currentUnrealizedPnlCcy * currentMarkPrice
      : currentUnrealizedPnlCcy;
    if (normPos && override?.markPriceOverride && override.markPriceOverride > 0) {
      const recomputed = computeSlicePnl({
        isInverse,
        side: bucket.side,
        entryPrice: normPos.entryPrice,
        exitPrice: currentMarkPrice,
        coinQty: normPos.coinQty,
        notionalUsd: normPos.notionalUsd,
      });
      currentUnrealizedPnlCcy = recomputed.pnlMarginCcy;
      currentUnrealizedPnlUsd = recomputed.pnlUsdAtExit;
    }

    // Split enabled orders into Upside (>= Mark) and Downside (< Mark) for ladder simulation
    const enabledOrders = normalizedOrders.filter(o => o.isEnabled);
    const upsideOrders = enabledOrders.filter(o => o.executionPrice >= currentMarkPrice);
    const downsideOrders = enabledOrders.filter(o => o.executionPrice < currentMarkPrice);

    const upsidePath = simulateDirectionalPath({
      direction: 'upside',
      isInverse,
      side: bucket.side,
      initialCoinQty,
      initialNotionalUsd,
      initialAvgEntry,
      walletBalanceCcy: walletBal.amountCcy,
      orders: upsideOrders,
    });

    const downsidePath = simulateDirectionalPath({
      direction: 'downside',
      isInverse,
      side: bucket.side,
      initialCoinQty,
      initialNotionalUsd,
      initialAvgEntry,
      walletBalanceCcy: walletBal.amountCcy,
      orders: downsideOrders,
    });

    // Determine primary TP & SL target prices
    const tpCandidates = enabledOrders.filter(
      o => o.role === 'FULL_TP' || o.role === 'PARTIAL_TP'
    );
    const attachedTp = bucket.rawOrders.find(o => o.tpTriggerPrice && o.tpTriggerPrice > 0)?.tpTriggerPrice;
    const explicitFullTp =
      override?.tpOverride && override.tpOverride > 0
        ? { price: override.tpOverride, label: 'What-If TP' }
        : tpCandidates.length > 0
        ? (() => {
            // Pick furthest TP in profit direction
            const sorted = [...tpCandidates].sort((a, b) =>
              bucket.side === 'long'
                ? b.executionPrice - a.executionPrice
                : a.executionPrice - b.executionPrice
            );
            return {
              price: sorted[0].executionPrice,
              label: sorted[0].role === 'FULL_TP' ? 'Full TP Order' : 'Furthest TP Order',
            };
          })()
        : pos?.tp && pos.tp > 0
        ? { price: pos.tp, label: 'Position TP' }
        : attachedTp && attachedTp > 0
        ? { price: attachedTp, label: 'Order Attached TP' }
        : undefined;

    const slCandidates = enabledOrders.filter(
      o => o.role === 'FULL_SL' || o.role === 'PARTIAL_SL'
    );
    const attachedSl = bucket.rawOrders.find(o => o.slTriggerPrice && o.slTriggerPrice > 0)?.slTriggerPrice;
    const explicitFullSl =
      override?.slOverride && override.slOverride > 0
        ? { price: override.slOverride, label: 'What-If SL' }
        : slCandidates.length > 0
        ? (() => {
            // Pick furthest SL in loss direction
            const sorted = [...slCandidates].sort((a, b) =>
              bucket.side === 'long'
                ? a.executionPrice - b.executionPrice
                : b.executionPrice - a.executionPrice
            );
            return {
              price: sorted[0].executionPrice,
              label: sorted[0].role === 'FULL_SL' ? 'Full SL Order' : 'Furthest SL Order',
            };
          })()
        : pos?.sl && pos.sl > 0
        ? { price: pos.sl, label: 'Position SL' }
        : attachedSl && attachedSl > 0
        ? { price: attachedSl, label: 'Order Attached SL' }
        : undefined;

    const tpPath =
      explicitFullTp && explicitFullTp.price >= currentMarkPrice ? upsidePath : downsidePath;
    const slPath =
      explicitFullSl && explicitFullSl.price >= currentMarkPrice ? upsidePath : downsidePath;

    const tpOutcome = buildTargetOutcome({
      kind: 'TP',
      targetPrice: explicitFullTp?.price,
      sourceLabel: explicitFullTp?.label || 'Not set',
      isInverse,
      side: bucket.side,
      markPrice: currentMarkPrice,
      walletBalanceCcy: walletBal.amountCcy,
      pathSteps: tpPath,
      fullFillCoinQty: projectedCoinQty,
      fullFillNotionalUsd: projectedNotionalUsd,
      fullFillAvgEntry: projectedAvgEntry,
      isPendingSetup: !pos,
    });

    const slOutcome = buildTargetOutcome({
      kind: 'SL',
      targetPrice: explicitFullSl?.price,
      sourceLabel: explicitFullSl?.label || 'Not set',
      isInverse,
      side: bucket.side,
      markPrice: currentMarkPrice,
      walletBalanceCcy: walletBal.amountCcy,
      pathSteps: slPath,
      fullFillCoinQty: projectedCoinQty,
      fullFillNotionalUsd: projectedNotionalUsd,
      fullFillAvgEntry: projectedAvgEntry,
      isPendingSetup: !pos,
    });

    const hasOverrides = Boolean(
      override &&
        ((override.markPriceOverride && override.markPriceOverride > 0) ||
          (override.tpOverride && override.tpOverride > 0) ||
          (override.slOverride && override.slOverride > 0) ||
          (override.disabledOrderIds && override.disabledOrderIds.length > 0) ||
          (override.simulatedOrders && override.simulatedOrders.length > 0))
    );

    results.push({
      id: bucket.id,
      kind: pos ? 'ACTIVE' : 'PENDING',
      connectionId: bucket.connectionId,
      exchange: bucket.exchange,
      accountLabel: bucket.accountLabel,
      symbol: bucket.symbol,
      baseCoin,
      quoteCoin,
      marginCcy,
      isInverse,
      instrumentType: pos?.instrumentType || (isInverse ? 'INVERSE' : 'PERP'),
      side: bucket.side,
      leverage: pos?.leverage || firstOrd?.leverage || 1,
      marginMode: pos?.marginMode || firstOrd?.marginMode || 'cross',
      walletBalanceCcy: walletBal.amountCcy,
      walletBalanceUsdAtMark: walletBal.usdAtMark,
      currentCoinQty: initialCoinQty,
      currentNotionalUsd: initialNotionalUsd,
      currentEntryPrice: initialAvgEntry,
      currentMarkPrice,
      currentUnrealizedPnlCcy,
      currentUnrealizedPnlUsd,
      liquidationPrice: pos?.liquidationPrice,
      projectedCoinQty,
      projectedNotionalUsd,
      projectedAvgEntry,
      entryOrdersCount: normalizedOrders.filter(o => o.isEntry).length,
      exitOrdersCount: normalizedOrders.filter(o => !o.isEntry).length,
      stopOpenOrdersCount: normalizedOrders.filter(o => o.role === 'STOP_OPEN').length,
      partialExitOrdersCount: normalizedOrders.filter(
        o => o.role === 'PARTIAL_TP' || o.role === 'PARTIAL_SL' || o.role === 'REDUCE'
      ).length,
      orders: normalizedOrders,
      upsidePath,
      downsidePath,
      tpOutcome,
      slOutcome,
      hasOverrides,
      position: pos,
    });
  }

  // Sort: ACTIVE first, then by projected USD notional descending
  return results.sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === 'ACTIVE' ? -1 : 1;
    return b.projectedNotionalUsd - a.projectedNotionalUsd;
  });
}

/**
 * Generates a realistic 10-order BTCUSD Inverse Short example setup (10k–20k ladder, SL 21k, TP 5k)
 * plus an active Linear ETHUSDT setup with partial TP & Stop-Open so users can test complex scenarios
 * on-demand if their live/mock stores are empty or lack multi-leg ladders.
 */
export function createSampleComplexScenario(): {
  positions: UnifiedPosition[];
  orders: UnifiedOrder[];
  balances: BalanceItem[];
} {
  const now = Date.now();
  const btcOrders: UnifiedOrder[] = [];
  // 10 orders from $10,000 to $20,000 shorting $1,500 USD each (total $15,000 USD -> 1.00 BTC at $15k average)
  for (let i = 0; i < 10; i++) {
    const price = Math.round(10000 + (10000 / 9) * i);
    btcOrders.push({
      id: `sample-btc-ord-${i + 1}`,
      exchangeOrderId: `SAMPLE-BTC-${i + 1}`,
      connectionId: 'sample-bybit-inv',
      exchange: 'bybit',
      label: 'Sample BTC Inverse',
      symbol: 'BTCUSD',
      category: 'INVERSE',
      side: 'sell',
      positionSide: 'short',
      type: 'LIMIT',
      status: 'NEW',
      price,
      avgPrice: 0,
      qty: 1500,
      filledQty: 0,
      value: 1500 / price,
      reduceOnly: false,
      timeInForce: 'GTC',
      createdTime: now - (10 - i) * 60000,
      updatedTime: now,
      leverage: 5,
      marginMode: 'cross',
    });
  }

  // Partial TP (40% at $8,000) + Full TP ($5,000) + Partial SL (30% at $18,500) + Full SL ($21,000)
  btcOrders.push(
    {
      id: 'sample-btc-ptp-1',
      exchangeOrderId: 'SAMPLE-PTP-1',
      connectionId: 'sample-bybit-inv',
      exchange: 'bybit',
      label: 'Sample BTC Inverse',
      symbol: 'BTCUSD',
      category: 'INVERSE',
      side: 'buy',
      positionSide: 'short',
      type: 'TP',
      status: 'UNTRIGGERED',
      price: 8000,
      triggerPrice: 8000,
      avgPrice: 0,
      qty: 6000,
      filledQty: 0,
      value: 6000 / 8000,
      executionScope: 'PARTIAL',
      closeFraction: 0.4,
      reduceOnly: true,
      createdTime: now,
      updatedTime: now,
      leverage: 5,
      marginMode: 'cross',
    },
    {
      id: 'sample-btc-tp-full',
      exchangeOrderId: 'SAMPLE-TP-FULL',
      connectionId: 'sample-bybit-inv',
      exchange: 'bybit',
      label: 'Sample BTC Inverse',
      symbol: 'BTCUSD',
      category: 'INVERSE',
      side: 'buy',
      positionSide: 'short',
      type: 'TP',
      status: 'UNTRIGGERED',
      price: 5000,
      triggerPrice: 5000,
      avgPrice: 0,
      qty: 15000,
      filledQty: 0,
      value: 15000 / 5000,
      executionScope: 'FULL_POSITION',
      closeFraction: 1,
      reduceOnly: true,
      createdTime: now,
      updatedTime: now,
      leverage: 5,
      marginMode: 'cross',
    },
    {
      id: 'sample-btc-psl-1',
      exchangeOrderId: 'SAMPLE-PSL-1',
      connectionId: 'sample-bybit-inv',
      exchange: 'bybit',
      label: 'Sample BTC Inverse',
      symbol: 'BTCUSD',
      category: 'INVERSE',
      side: 'buy',
      positionSide: 'short',
      type: 'SL',
      status: 'UNTRIGGERED',
      price: 18500,
      triggerPrice: 18500,
      avgPrice: 0,
      qty: 4500,
      filledQty: 0,
      value: 4500 / 18500,
      executionScope: 'PARTIAL',
      closeFraction: 0.3,
      reduceOnly: true,
      createdTime: now,
      updatedTime: now,
      leverage: 5,
      marginMode: 'cross',
    },
    {
      id: 'sample-btc-sl-full',
      exchangeOrderId: 'SAMPLE-SL-FULL',
      connectionId: 'sample-bybit-inv',
      exchange: 'bybit',
      label: 'Sample BTC Inverse',
      symbol: 'BTCUSD',
      category: 'INVERSE',
      side: 'buy',
      positionSide: 'short',
      type: 'SL',
      status: 'UNTRIGGERED',
      price: 21000,
      triggerPrice: 21000,
      avgPrice: 0,
      qty: 15000,
      filledQty: 0,
      value: 15000 / 21000,
      executionScope: 'FULL_POSITION',
      closeFraction: 1,
      reduceOnly: true,
      createdTime: now,
      updatedTime: now,
      leverage: 5,
      marginMode: 'cross',
    }
  );

  // Active Linear ETHUSDT Long with Limit Scale-in, Stop-Open breakout, Partial TP, and SL
  const ethPos: UnifiedPosition = {
    id: 'sample-eth-pos',
    connectionId: 'sample-okx-lin',
    exchange: 'okx',
    label: 'Sample OKX Linear',
    symbol: 'ETH-USDT-SWAP',
    baseCoin: 'ETH',
    quoteCoin: 'USDT',
    ccy: 'USDT',
    side: 'long',
    size: 4,
    notionalUsd: 13600,
    entryPrice: 3250,
    markPrice: 3400,
    unrealizedPnl: 600,
    realizedPnl: 0,
    leverage: 10,
    marginMode: 'cross',
    positionMode: 'hedge',
    liquidationPrice: 2780,
    tp: 3900,
    sl: 3000,
    instrumentType: 'PERP',
  };

  const ethOrders: UnifiedOrder[] = [
    {
      id: 'sample-eth-limit-1',
      exchangeOrderId: 'SAMPLE-ETH-L1',
      connectionId: 'sample-okx-lin',
      exchange: 'okx',
      label: 'Sample OKX Linear',
      symbol: 'ETH-USDT-SWAP',
      category: 'PERP',
      side: 'buy',
      positionSide: 'long',
      type: 'LIMIT',
      status: 'NEW',
      price: 3200,
      avgPrice: 0,
      qty: 2,
      filledQty: 0,
      value: 6400,
      reduceOnly: false,
      createdTime: now - 50000,
      updatedTime: now,
      leverage: 10,
      marginMode: 'cross',
    },
    {
      id: 'sample-eth-stopopen-1',
      exchangeOrderId: 'SAMPLE-ETH-SO1',
      connectionId: 'sample-okx-lin',
      exchange: 'okx',
      label: 'Sample OKX Linear',
      symbol: 'ETH-USDT-SWAP',
      category: 'PERP',
      side: 'buy',
      positionSide: 'long',
      type: 'CONDITIONAL',
      status: 'UNTRIGGERED',
      price: 3550,
      triggerPrice: 3550,
      avgPrice: 0,
      qty: 2,
      filledQty: 0,
      value: 7100,
      reduceOnly: false,
      createdTime: now - 40000,
      updatedTime: now,
      leverage: 10,
      marginMode: 'cross',
    },
    {
      id: 'sample-eth-ptp-1',
      exchangeOrderId: 'SAMPLE-ETH-PTP1',
      connectionId: 'sample-okx-lin',
      exchange: 'okx',
      label: 'Sample OKX Linear',
      symbol: 'ETH-USDT-SWAP',
      category: 'PERP',
      side: 'sell',
      positionSide: 'long',
      type: 'TP',
      status: 'UNTRIGGERED',
      price: 3700,
      triggerPrice: 3700,
      avgPrice: 0,
      qty: 3,
      filledQty: 0,
      value: 11100,
      executionScope: 'PARTIAL',
      closeFraction: 0.5,
      reduceOnly: true,
      createdTime: now - 30000,
      updatedTime: now,
      leverage: 10,
      marginMode: 'cross',
    },
  ];

  const sampleBalances: BalanceItem[] = [
    {
      id: 'sample-bybit-inv-BTC',
      connectionId: 'sample-bybit-inv',
      exchange: 'bybit',
      label: 'Sample BTC Inverse',
      ccy: 'BTC',
      amount: 1.0,
      usdValue: 9500,
    },
    {
      id: 'sample-okx-lin-USDT',
      connectionId: 'sample-okx-lin',
      exchange: 'okx',
      label: 'Sample OKX Linear',
      ccy: 'USDT',
      amount: 12000,
      usdValue: 12000,
    },
  ];

  return {
    positions: [ethPos],
    orders: [...btcOrders, ...ethOrders],
    balances: sampleBalances,
  };
}
