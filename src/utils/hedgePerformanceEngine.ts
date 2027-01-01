import Big from 'big.js';
import type {
  BybitTransactionLogEntry,
  BitgetTransactionLogEntry,
  OkxTransactionLogEntry,
  UnifiedPosition,
} from '../types';
import type {
  DailyUtcPriceCandle,
  HourlyUtcPriceCandle,
} from '../services/pricing/historicalDailyPrice';
import {
  ONE_HOUR_MS,
  enumerateUtcDateKeys,
  enumerateUtcHourKeys,
  formatUtcHourDateTimeLabel,
  toUtcDateKey,
  toUtcHourKey,
  utcDateKeyToMidnightMs,
  utcHourKeyToMs,
} from '../services/pricing/historicalDailyPrice';
import {
  normalizeAllPerformanceEntries,
  type NormalizedPerfTx,
  type ExchangeVenue,
} from './portfolioPerformanceEngine';
import { isInverseSymbol, getOpenPositionSizeAndValue, getInverseShortUsdEntryValue } from './inverseUtils';
import { isUsdPeggedStablecoin } from './usdAggregation';
import {
  ONE_DAY_MS,
  formatDateOnly,
  resolveUtcPeriodDateRange,
  type ResolvedDateRange,
} from './dateTimeHelper';

export type HedgeBalanceScope = 'total' | 'coin-m';
export type HedgePerformanceGranularity = 'daily' | 'hourly';

export interface HedgePerformanceFilters {
  exchange: string; // 'All' | 'bybit' | 'bitget' | 'okx'
  accountId: string; // 'All' | connectionId
  coin: string; // 'BTC' | 'ETH' | ...
  timePeriod: number | string; // ms (7D default), 'mtd', 'ytd', 'custom', '0'
  customStartDate?: string;
  customEndDate?: string;
  balanceScope: HedgeBalanceScope; // 'total' | 'coin-m'
}

export const defaultHedgePerformanceFilters: HedgePerformanceFilters = {
  exchange: 'All',
  accountId: 'All',
  coin: 'BTC',
  timePeriod: 7 * ONE_DAY_MS,
  balanceScope: 'total',
};

export interface HedgeBalanceSnapshotInput {
  connectionId: string;
  exchange: ExchangeVenue | string;
  ccy: string;
  amount: number;
  walletBalance?: number;
  accountType?: string;
}

export interface OpenInversePositionNoticeItem {
  id: string;
  exchange: ExchangeVenue;
  label: string;
  symbol: string;
  side: 'long' | 'short' | 'net';
  sizeCoin: number;
  notionalUsd: number;
  protectedUsd: number;
  entryPrice: number;
  markPrice: number;
  unrealizedPnlCoin: number;
  unrealizedPnlUsd: number;
  leverage: number;
}

export interface OpenInverseSideSummary {
  side: 'short' | 'long';
  count: number;
  sizeCoin: number;
  notionalUsd: number;
  protectedUsd: number;
  unrealizedPnlCoin: number;
  unrealizedPnlUsd: number;
  items: OpenInversePositionNoticeItem[];
}

export interface OpenInverseConsolidatedSummary {
  count: number;
  netSide: 'short' | 'long' | 'neutral';
  netSizeCoin: number;
  netNotionalUsd: number;
  signedNetCoin: number;
  signedNetUsd: number;
  grossSizeCoin: number;
  grossNotionalUsd: number;
  protectedUsd: number;
  unrealizedPnlCoin: number;
  unrealizedPnlUsd: number;
}

export interface OpenInversePositionsNotice {
  count: number;
  totalOpenSizeCoin: number;
  totalNotionalUsd: number;
  totalProtectedUsd: number;
  totalUnrealizedPnlCoin: number;
  totalUnrealizedPnlUsd: number;
  shortGroup: OpenInverseSideSummary;
  longGroup: OpenInverseSideSummary;
  consolidated: OpenInverseConsolidatedSummary;
  items: OpenInversePositionNoticeItem[];
}

export interface HedgePerformanceDailyRow {
  dateKey: string; // 'YYYY-MM-DD' UTC-0
  timestamp: number; // UTC midnight ms
  dateLabel: string;
  isTodayPartial: boolean;

  // Real daily market price (UTC close or live partial)
  priceUsd: number | null;
  priceSource: string | null;
  priceConfirmed: boolean;

  // Daily flows & Coin-M operations (in native coin)
  externalNetFlowCoin: number;
  depositsCoin: number;
  withdrawalsCoin: number;
  otherAccountAdjCoin: number;

  grossTradePnlCoin: number;
  tradingFeeCoin: number;
  netTradePnlCoin: number;
  fundingFeeCoin: number;
  otherCoinMCoin: number;
  dailyCoinMNetCoin: number;
  tradesCount: number;

  // Cumulative balances (in native coin)
  holdCoin: number;
  withTradeCoin: number;
  deltaCoin: number; // withTradeCoin - holdCoin (cumulative Coin-M net)

  // Daily USD valuations (balance * priceUsd)
  holdUsd: number | null;
  withTradeUsd: number | null;
  deltaUsd: number | null; // withTradeUsd - holdUsd
  deltaPctVsHold: number | null;

  // Cumulative Coin-M operational breakdown (in native coin)
  cumGrossTradePnlCoin: number;
  cumTradingFeeCoin: number;
  cumNetTradePnlCoin: number;
  cumFundingFeeCoin: number;
  cumOtherCoinMCoin: number;
}

export interface HedgePerformanceSummary {
  coin: string;
  balanceScope: HedgeBalanceScope;
  granularity: HedgePerformanceGranularity;
  startDateKey: string;
  endDateKey: string;
  durationDays: number;
  durationHours?: number;
  initialPriceUsd: number | null;
  finalPriceUsd: number | null;
  assetPriceChangePct: number | null;

  // Coin balances
  initialCoin: number;
  finalWithTradeCoin: number;
  finalHoldCoin: number;
  netCashFlowCoin: number;
  depositsCoin: number;
  withdrawalsCoin: number;

  // USD valuations
  initialUsd: number | null;
  finalWithTradeUsd: number | null;
  finalHoldUsd: number | null;
  withTradeUsdChange: number | null;
  withTradeUsdChangePct: number | null;
  holdUsdChange: number | null;
  holdUsdChangePct: number | null;

  // Hedge Alpha (With Trade vs. Hold Adjusted)
  alphaCoin: number;
  alphaCoinPct: number | null;
  alphaUsd: number | null;
  alphaUsdPct: number | null;

  // Coin-M Operational Breakdown
  grossTradePnlCoin: number;
  tradingFeeCoin: number;
  netTradePnlCoin: number;
  fundingFeeCoin: number;
  otherCoinMCoin: number;
  totalCoinMTrades: number;
  totalCoinMNetCoin: number;
  totalCoinMNetUsdAtFinalPrice: number | null;

  hasMissingPrices: boolean;
  missingPriceDates: string[];
}

export interface HedgePerformanceResult {
  summary: HedgePerformanceSummary;
  dailyRows: HedgePerformanceDailyRow[];
  openPositionsNotice: OpenInversePositionsNotice;
  hasAnyActivity: boolean;
}

/**
 * Determines strictly whether a normalized transaction entry belongs to a Coin-M / Inverse
 * derivative instrument (excluding Spot trades, Linear USDT/USDC contracts, and generic transfers).
 */
export function isCoinMOperationalEntry(tx: Pick<NormalizedPerfTx, 'exchange' | 'category' | 'symbol' | 'currency' | 'operationalBucket'>): boolean {
  const ccy = (tx.currency || '').toUpperCase().trim();
  if (!ccy || ccy === 'USD' || isUsdPeggedStablecoin(ccy)) return false;

  // Transfers and Spot swaps are capital flows, never Coin-M derivative PnL/Funding/Fees
  if (tx.operationalBucket === 'inflow' || tx.operationalBucket === 'outflow') {
    return false;
  }

  const cat = (tx.category || '').toLowerCase().trim();
  const sym = (tx.symbol || '').toUpperCase().trim();

  if (cat === 'spot' || cat === 'linear' || cat === 'usdt-futures' || cat === 'usdc-futures' || cat === 'margin') {
    return false;
  }

  if (cat === 'inverse' || cat === 'coin-futures' || cat === 'coin_futures') {
    return true;
  }

  if (sym.includes('_DMCBL') || sym.includes('USD_CM') || sym.includes('COIN-M')) {
    return true;
  }

  // OKX bills use category 'SWAP' / 'FUTURES' for both USDT-M and Coin-M; disambiguate via symbol
  if (cat === 'swap' || cat === 'futures' || cat === '') {
    return isInverseSymbol(sym);
  }

  return isInverseSymbol(sym);
}

/**
 * Checks whether a transfer/cashflow entry belongs specifically to a Coin-M / Inverse wallet.
 */
export function isCoinMWalletTransfer(tx: Pick<NormalizedPerfTx, 'category' | 'symbol' | 'type' | 'currency' | 'operationalBucket'>): boolean {
  if (tx.operationalBucket !== 'inflow' && tx.operationalBucket !== 'outflow') return false;
  const ccy = (tx.currency || '').toUpperCase().trim();
  if (!ccy || ccy === 'USD' || isUsdPeggedStablecoin(ccy)) return false;

  const cat = (tx.category || '').toLowerCase().trim();
  const typeUpper = (tx.type || '').toUpperCase().trim();
  const sym = (tx.symbol || '').toUpperCase().trim();

  if (cat === 'inverse' || cat === 'coin-futures' || cat === 'coin_futures') return true;
  if (sym && isInverseSymbol(sym)) return true;
  if (typeUpper.includes('CONTRACT')) return true;
  return false;
}

/**
 * Discovers all Coin-M eligible base assets present in transaction logs, balances, or open positions.
 */
export function getAvailableCoinMAssets(params: {
  unifiedEntries: NormalizedPerfTx[];
  balances?: HedgeBalanceSnapshotInput[];
  positions?: UnifiedPosition[];
  exchange?: string;
  accountId?: string;
}): string[] {
  const { unifiedEntries, balances = [], positions = [], exchange = 'All', accountId = 'All' } = params;
  const exchFilter = exchange.toLowerCase();
  const accFilter = accountId.toLowerCase();
  const coins = new Set<string>();

  const matchesScope = (ex: string, connId: string) => {
    if (exchFilter !== 'all' && ex.toLowerCase() !== exchFilter) return false;
    if (accFilter !== 'all' && connId.toLowerCase() !== accFilter) return false;
    return true;
  };

  unifiedEntries.forEach((tx) => {
    if (!matchesScope(tx.exchange, tx.connectionId)) return;
    const ccy = (tx.currency || '').toUpperCase().trim();
    if (!ccy || ccy === 'USD' || isUsdPeggedStablecoin(ccy)) return;
    if (isCoinMOperationalEntry(tx) || isCoinMWalletTransfer(tx)) {
      coins.add(ccy);
    }
  });

  positions.forEach((p) => {
    if (!matchesScope(p.exchange, p.connectionId)) return;
    if (Math.abs(p.size || 0) <= 0) return;
    if (p.instrumentType !== 'INVERSE' && !isInverseSymbol(p.symbol)) return;
    const ccy = (p.ccy || p.baseCoin || '').toUpperCase().trim();
    if (ccy && ccy !== 'USD' && !isUsdPeggedStablecoin(ccy)) {
      coins.add(ccy);
    }
  });

  balances.forEach((b) => {
    if (!matchesScope(b.exchange, b.connectionId)) return;
    const ccy = (b.ccy || '').toUpperCase().trim();
    const bal = b.walletBalance ?? b.amount ?? 0;
    if (ccy && ccy !== 'USD' && !isUsdPeggedStablecoin(ccy) && bal > 0) {
      coins.add(ccy);
    }
  });

  const priority = ['BTC', 'ETH', 'SOL', 'XRP', 'BNB', 'LINK', 'AVAX', 'DOGE', 'ADA', 'LTC'];
  return Array.from(coins).sort((a, b) => {
    const idxA = priority.indexOf(a);
    const idxB = priority.indexOf(b);
    if (idxA !== -1 && idxB !== -1) return idxA - idxB;
    if (idxA !== -1) return -1;
    if (idxB !== -1) return 1;
    return a.localeCompare(b);
  });
}

/**
 * Extracts currently open Coin-M / Inverse positions for the target coin and account scope.
 */
export function buildOpenInversePositionsNotice(params: {
  positions: UnifiedPosition[];
  coin: string;
  exchange: string;
  accountId: string;
}): OpenInversePositionsNotice {
  const targetCoin = (params.coin || '').toUpperCase().trim();
  const exchFilter = params.exchange.toLowerCase();
  const accFilter = params.accountId.toLowerCase();

  const matching = params.positions.filter((p) => {
    if (Math.abs(p.size || 0) <= 0) return false;
    if (exchFilter !== 'all' && p.exchange.toLowerCase() !== exchFilter) return false;
    if (accFilter !== 'all' && p.connectionId.toLowerCase() !== accFilter) return false;
    const isInv = p.instrumentType === 'INVERSE' || isInverseSymbol(p.symbol);
    if (!isInv) return false;
    const posCoin = (p.ccy || p.baseCoin || '').toUpperCase().trim();
    return posCoin === targetCoin;
  });

  let totalSizeCoin = new Big(0);
  let totalNotionalUsd = new Big(0);
  let totalProtectedUsd = new Big(0);
  let totalUnrealizedCoin = new Big(0);
  let totalUnrealizedUsd = new Big(0);

  const items: OpenInversePositionNoticeItem[] = matching.map((p) => {
    const { actualCoinSize, positionValueUsd } = getOpenPositionSizeAndValue(p);
    const protectedUsd = p.side === 'short' ? getInverseShortUsdEntryValue(p) : 0;
    const markPrice = p.markPrice || p.entryPrice || 0;
    const sizeCoin = markPrice > 0 && positionValueUsd > 0 ? positionValueUsd / markPrice : actualCoinSize;
    const unrealizedCoin = p.unrealizedPnl || 0;
    const unrealizedUsd = markPrice > 0 ? unrealizedCoin * markPrice : 0;

    totalSizeCoin = totalSizeCoin.plus(sizeCoin);
    totalNotionalUsd = totalNotionalUsd.plus(positionValueUsd);
    totalProtectedUsd = totalProtectedUsd.plus(protectedUsd);
    totalUnrealizedCoin = totalUnrealizedCoin.plus(unrealizedCoin);
    totalUnrealizedUsd = totalUnrealizedUsd.plus(unrealizedUsd);

    return {
      id: p.id,
      exchange: p.exchange,
      label: p.label,
      symbol: p.symbol,
      side: p.side,
      sizeCoin,
      notionalUsd: positionValueUsd,
      protectedUsd,
      entryPrice: p.entryPrice || 0,
      markPrice,
      unrealizedPnlCoin: unrealizedCoin,
      unrealizedPnlUsd: unrealizedUsd,
      leverage: p.leverage || 1,
    };
  });

  const sortItems = (list: OpenInversePositionNoticeItem[]) =>
    [...list].sort(
      (a, b) =>
        b.notionalUsd - a.notionalUsd ||
        a.symbol.localeCompare(b.symbol) ||
        a.exchange.localeCompare(b.exchange)
    );

  const buildSideGroup = (side: 'short' | 'long'): OpenInverseSideSummary => {
    const groupItems = sortItems(items.filter((i) => i.side === side));
    let sizeCoin = new Big(0);
    let notionalUsd = new Big(0);
    let protectedUsd = new Big(0);
    let unrealizedPnlCoin = new Big(0);
    let unrealizedPnlUsd = new Big(0);

    groupItems.forEach((item) => {
      sizeCoin = sizeCoin.plus(item.sizeCoin);
      notionalUsd = notionalUsd.plus(item.notionalUsd);
      protectedUsd = protectedUsd.plus(item.protectedUsd);
      unrealizedPnlCoin = unrealizedPnlCoin.plus(item.unrealizedPnlCoin);
      unrealizedPnlUsd = unrealizedPnlUsd.plus(item.unrealizedPnlUsd);
    });

    return {
      side,
      count: groupItems.length,
      sizeCoin: sizeCoin.toNumber(),
      notionalUsd: notionalUsd.toNumber(),
      protectedUsd: protectedUsd.toNumber(),
      unrealizedPnlCoin: unrealizedPnlCoin.toNumber(),
      unrealizedPnlUsd: unrealizedPnlUsd.toNumber(),
      items: groupItems,
    };
  };

  const shortGroup = buildSideGroup('short');
  const longGroup = buildSideGroup('long');

  // Net exposure directional convention: Short - Long (positive = Net Short hedge, negative = Net Long directional)
  const signedNetCoin = new Big(shortGroup.sizeCoin).minus(longGroup.sizeCoin).toNumber();
  const signedNetUsd = new Big(shortGroup.notionalUsd).minus(longGroup.notionalUsd).toNumber();
  const isNeutralNet = Math.abs(signedNetCoin) <= 1e-9 && Math.abs(signedNetUsd) <= 0.005;
  const netSide: 'short' | 'long' | 'neutral' = isNeutralNet
    ? 'neutral'
    : signedNetCoin > 1e-9 || (Math.abs(signedNetCoin) <= 1e-9 && signedNetUsd > 0.005)
      ? 'short'
      : 'long';

  const consolidated: OpenInverseConsolidatedSummary = {
    count: items.length,
    netSide,
    netSizeCoin: Math.abs(signedNetCoin),
    netNotionalUsd: Math.abs(signedNetUsd),
    signedNetCoin,
    signedNetUsd,
    grossSizeCoin: totalSizeCoin.toNumber(),
    grossNotionalUsd: totalNotionalUsd.toNumber(),
    protectedUsd: shortGroup.protectedUsd,
    unrealizedPnlCoin: totalUnrealizedCoin.toNumber(),
    unrealizedPnlUsd: totalUnrealizedUsd.toNumber(),
  };

  return {
    count: items.length,
    totalOpenSizeCoin: totalSizeCoin.toNumber(),
    totalNotionalUsd: totalNotionalUsd.toNumber(),
    totalProtectedUsd: totalProtectedUsd.toNumber(),
    totalUnrealizedPnlCoin: totalUnrealizedCoin.toNumber(),
    totalUnrealizedPnlUsd: totalUnrealizedUsd.toNumber(),
    shortGroup,
    longGroup,
    consolidated,
    items,
  };
}

/**
 * Pure financial calculation engine for Hedge Pro -> Hedge Performance (Coin-M / Inverse).
 *
 * Financial Guarantees:
 * 1. Only settled/realized Coin-M ledger activity impacts Hedge Alpha (open positions appear solely in the contextual warning banner).
 * 2. Both "With Trade" and "Hold Adjusted" curves share identical external cashflows (deposits, withdrawals, spot swaps),
 *    so `With Trade - Hold` isolates pure Coin-M Trade PnL + Funding + Trading Fees + Coin-M Liquidation/Delivery.
 * 3. Every UTC calendar day is valued by multiplying the day's real coin balance by that day's real UTC close price.
 */
export function computeHedgePerformance(params: {
  unifiedEntries: NormalizedPerfTx[];
  filters: HedgePerformanceFilters;
  pricesByDate: Record<string, DailyUtcPriceCandle>;
  pricesByHour?: Record<string, HourlyUtcPriceCandle>;
  openingAnchorPriceUsd?: number | null;
  balances?: HedgeBalanceSnapshotInput[];
  positions?: UnifiedPosition[];
  dateRange?: ResolvedDateRange;
  nowMs?: number;
  locale?: string;
}): HedgePerformanceResult {
  const {
    unifiedEntries,
    filters,
    pricesByDate,
    pricesByHour = {},
    openingAnchorPriceUsd: providedOpeningAnchorPriceUsd,
    balances = [],
    positions = [],
    dateRange,
    nowMs = Date.now(),
    locale = 'en-US',
  } = params;

  const coin = (filters.coin || 'BTC').toUpperCase().trim();
  const exchFilter = filters.exchange.toLowerCase();
  const accFilter = filters.accountId.toLowerCase();
  const scope = filters.balanceScope;

  const openPositionsNotice = buildOpenInversePositionsNotice({
    positions,
    coin,
    exchange: filters.exchange,
    accountId: filters.accountId,
  });

  const effectiveRange =
    dateRange ??
    resolveUtcPeriodDateRange(
      filters.timePeriod,
      filters.customStartDate,
      filters.customEndDate,
      new Date(nowMs)
    );

  // Filter all entries for target coin + exchange + account
  const coinEntriesAll = unifiedEntries.filter((e) => {
    if (exchFilter !== 'all' && e.exchange.toLowerCase() !== exchFilter) return false;
    if (accFilter !== 'all' && e.connectionId.toLowerCase() !== accFilter) return false;
    if ((e.currency || '').toUpperCase().trim() !== coin) return false;
    return true;
  });

  // For 'coin-m' scope, filter to Coin-M operational events + Coin-M wallet transfers (when segregated)
  const relevantEntriesAll =
    scope === 'coin-m'
      ? coinEntriesAll.filter((e) => isCoinMOperationalEntry(e) || isCoinMWalletTransfer(e))
      : coinEntriesAll;

  // Resolve exact UTC start/end timestamps
  let startMs = effectiveRange.startTime;
  let endMs = effectiveRange.endTime;

  if (startMs === null) {
    if (relevantEntriesAll.length > 0) {
      startMs = relevantEntriesAll[0].transactionTime;
    } else {
      startMs = Date.UTC(
        new Date(nowMs).getUTCFullYear(),
        new Date(nowMs).getUTCMonth(),
        new Date(nowMs).getUTCDate() - 6,
        0,
        0,
        0,
        0
      );
    }
  }
  if (endMs === null) {
    if (relevantEntriesAll.length > 0) {
      endMs = Math.max(relevantEntriesAll[relevantEntriesAll.length - 1].transactionTime, nowMs);
    } else {
      endMs = nowMs;
    }
  }
  if (startMs > endMs) {
    const tmp = startMs;
    startMs = endMs;
    endMs = tmp;
  }

  const startDateObj = new Date(startMs);
  const startMidnightMs = Date.UTC(
    startDateObj.getUTCFullYear(),
    startDateObj.getUTCMonth(),
    startDateObj.getUTCDate()
  );
  const endDateObj = new Date(endMs);
  const endMidnightMs = Date.UTC(
    endDateObj.getUTCFullYear(),
    endDateObj.getUTCMonth(),
    endDateObj.getUTCDate()
  );

  const dateKeys = enumerateUtcDateKeys(startMidnightMs, endMidnightMs);
  const anchorBeforeStartKey = toUtcDateKey(startMidnightMs - ONE_DAY_MS);
  const todayUtcKey = toUtcDateKey(nowMs);
  const isHourlyMode = startMidnightMs === endMidnightMs;
  const granularity: HedgePerformanceGranularity = isHourlyMode ? 'hourly' : 'daily';

  const singleDayKey = toUtcDateKey(startMidnightMs);
  const hourlyEndBoundMs =
    singleDayKey === todayUtcKey
      ? Math.min(endMs, Math.max(startMidnightMs, nowMs))
      : singleDayKey < todayUtcKey
        ? startMidnightMs + ONE_DAY_MS - 1
        : startMidnightMs;
  const hourKeys = isHourlyMode ? enumerateUtcHourKeys(startMidnightMs, hourlyEndBoundMs) : [];
  const currentHourUtcKey = toUtcHourKey(nowMs);

  const scopedUpToEnd = relevantEntriesAll.filter((e) => e.transactionTime <= endMs!);
  const periodEntries = scopedUpToEnd.filter((e) => e.transactionTime >= startMidnightMs);

  // ── 1. Wallet Balance Reconstruction ──
  // On Coin-M scope, unified accounts (Bybit UTA / OKX) share cashBalance across Spot and Linear.
  // Check whether non-Coin-M entries exist on the same walletKey before computing Coin-M initial capital.
  const hasNonCoinMEntriesByWallet = new Map<string, boolean>();
  if (scope === 'coin-m') {
    coinEntriesAll.forEach((e) => {
      if (!isCoinMOperationalEntry(e) && !isCoinMWalletTransfer(e)) {
        hasNonCoinMEntriesByWallet.set(e.walletKey, true);
      }
    });
  }

  interface WalletAcc {
    finalRaw: number | null;
    hasExplicitBalance: boolean;
    periodDeltaTotal: number;
  }

  const wallets = new Map<string, WalletAcc>();
  const ensureWallet = (walletKey: string): WalletAcc => {
    let w = wallets.get(walletKey);
    if (!w) {
      w = { finalRaw: null, hasExplicitBalance: false, periodDeltaTotal: 0 };
      wallets.set(walletKey, w);
    }
    return w;
  };

  scopedUpToEnd.forEach((e) => {
    const w = ensureWallet(e.walletKey);
    const isUnifiedMixedWallet = scope === 'coin-m' && hasNonCoinMEntriesByWallet.get(e.walletKey);
    if (!isUnifiedMixedWallet && e.hasExplicitBalance && e.cashBalance !== null) {
      w.finalRaw = e.cashBalance;
      w.hasExplicitBalance = true;
    }
  });

  // In 'total' scope, seed any quiet live wallet in balancesStore that had 0 transactions up to endMs
  if (scope === 'total' && endMs >= Date.UTC(new Date(nowMs).getUTCFullYear(), new Date(nowMs).getUTCMonth(), new Date(nowMs).getUTCDate())) {
    const seededSums = new Map<string, Big>();
    balances.forEach((b) => {
      if (exchFilter !== 'all' && String(b.exchange).toLowerCase() !== exchFilter) return;
      if (accFilter !== 'all' && b.connectionId.toLowerCase() !== accFilter) return;
      if ((b.ccy || '').toUpperCase().trim() !== coin) return;
      const wKey = `${String(b.exchange).toLowerCase()}:${b.connectionId}:${coin}`;
      const w = ensureWallet(wKey);
      if (w.hasExplicitBalance) return;
      const bal = b.walletBalance ?? b.amount ?? 0;
      if (Number.isFinite(bal) && bal > 0) {
        const prev = seededSums.get(wKey) ?? new Big(0);
        seededSums.set(wKey, prev.plus(bal));
      }
    });
    seededSums.forEach((sum, wKey) => {
      const w = ensureWallet(wKey);
      w.finalRaw = sum.toNumber();
      w.hasExplicitBalance = true;
    });
  }

  periodEntries.forEach((e) => {
    const w = ensureWallet(e.walletKey);
    w.periodDeltaTotal += e.change;
  });

  let initialCoinBig = new Big(0);
  wallets.forEach((w, wKey) => {
    const isUnifiedMixedWallet = scope === 'coin-m' && hasNonCoinMEntriesByWallet.get(wKey);
    if (isUnifiedMixedWallet) {
      // On unified accounts without segregated Coin-M wallet balance in Coin-M-only scope,
      // fallback to latest full coin balance up to startTime if available, else 0-base Coin-M delta.
      const preEntries = coinEntriesAll.filter(
        (e) => e.walletKey === wKey && e.transactionTime < startMidnightMs && e.hasExplicitBalance && e.cashBalance !== null
      );
      if (preEntries.length > 0) {
        initialCoinBig = initialCoinBig.plus(preEntries[preEntries.length - 1].cashBalance!);
      } else {
        const firstCoinEntry = coinEntriesAll.find((e) => e.walletKey === wKey && e.hasExplicitBalance && e.cashBalance !== null);
        if (firstCoinEntry && firstCoinEntry.cashBalance !== null) {
          initialCoinBig = initialCoinBig.plus(firstCoinEntry.cashBalance - firstCoinEntry.change);
        }
      }
      return;
    }

    if (w.hasExplicitBalance && w.finalRaw !== null) {
      initialCoinBig = initialCoinBig.plus(w.finalRaw - w.periodDeltaTotal);
    }
  });

  // Fallback: if Coin-M scope has no log balances at all, check Coin-M/all balances or initial=0
  if (wallets.size === 0 && scope === 'total') {
    balances.forEach((b) => {
      if (exchFilter !== 'all' && String(b.exchange).toLowerCase() !== exchFilter) return;
      if (accFilter !== 'all' && b.connectionId.toLowerCase() !== accFilter) return;
      if ((b.ccy || '').toUpperCase().trim() !== coin) return;
      const bal = b.walletBalance ?? b.amount ?? 0;
      if (Number.isFinite(bal) && bal > 0) {
        initialCoinBig = initialCoinBig.plus(bal);
      }
    });
  }

  // ── 2. Bucket Period Transactions into Strict UTC Calendar Days ──
  interface DailyBucket {
    deposits: Big;
    withdrawals: Big;
    otherAccountAdj: Big;
    grossTradePnl: Big;
    tradingFee: Big;
    netTradePnl: Big;
    fundingFee: Big;
    otherCoinM: Big;
    tradesCount: number;
  }

  const emptyBucket = (): DailyBucket => ({
    deposits: new Big(0),
    withdrawals: new Big(0),
    otherAccountAdj: new Big(0),
    grossTradePnl: new Big(0),
    tradingFee: new Big(0),
    netTradePnl: new Big(0),
    fundingFee: new Big(0),
    otherCoinM: new Big(0),
    tradesCount: 0,
  });

  const bucketKeys = isHourlyMode ? hourKeys : dateKeys;
  const dailyBuckets = new Map<string, DailyBucket>();
  bucketKeys.forEach((k) => dailyBuckets.set(k, emptyBucket()));

  periodEntries.forEach((e) => {
    const dKey = isHourlyMode ? toUtcHourKey(e.transactionTime) : toUtcDateKey(e.transactionTime);
    const b = dailyBuckets.get(dKey) ?? emptyBucket();
    if (!dailyBuckets.has(dKey)) dailyBuckets.set(dKey, b);

    if (e.operationalBucket === 'inflow') {
      b.deposits = b.deposits.plus(Math.abs(e.change));
      return;
    }
    if (e.operationalBucket === 'outflow') {
      b.withdrawals = b.withdrawals.plus(Math.abs(e.change));
      return;
    }

    if (!isCoinMOperationalEntry(e)) {
      // Non-Coin-M operational event on the same coin (e.g. Margin interest / bonus / linear residual)
      b.otherAccountAdj = b.otherAccountAdj.plus(e.change);
      return;
    }

    if (e.operationalBucket === 'trade') {
      b.tradesCount += 1;
      const deltaFunding = e.funding;
      const deltaNetTrade = e.change - deltaFunding;
      const deltaTradingFee = -e.feeCost; // signed cash impact: paid fees are negative
      const deltaGrossTrade = deltaNetTrade + e.feeCost;

      b.grossTradePnl = b.grossTradePnl.plus(deltaGrossTrade);
      b.tradingFee = b.tradingFee.plus(deltaTradingFee);
      b.netTradePnl = b.netTradePnl.plus(deltaNetTrade);
      if (deltaFunding !== 0) {
        b.fundingFee = b.fundingFee.plus(deltaFunding);
      }
    } else if (e.operationalBucket === 'funding') {
      const deltaFunding = e.funding !== 0 ? e.funding : e.change;
      b.fundingFee = b.fundingFee.plus(deltaFunding);
      if (e.settlementResidual !== 0) {
        b.otherCoinM = b.otherCoinM.plus(e.settlementResidual);
      }
    } else {
      // Liquidation, Delivery, or standalone Coin-M fee/adjustment
      b.otherCoinM = b.otherCoinM.plus(e.change);
    }
  });

  // ── 3. Walk Chronological Days & Cross With Real UTC Daily Prices ──
  const initialCoin = initialCoinBig.toNumber();
  let runningHold = initialCoinBig;
  let runningWithTrade = initialCoinBig;

  let cumGrossTrade = new Big(0);
  let cumTradingFee = new Big(0);
  let cumNetTrade = new Big(0);
  let cumFunding = new Big(0);
  let cumOtherCoinM = new Big(0);

  let totalDeposits = new Big(0);
  let totalWithdrawals = new Big(0);
  let totalCoinMTrades = 0;

  const missingPriceDates: string[] = [];

  const dailyRows: HedgePerformanceDailyRow[] = bucketKeys.map((bucketKey) => {
    const b = dailyBuckets.get(bucketKey) ?? emptyBucket();
    const rowTimestampMs = isHourlyMode
      ? utcHourKeyToMs(bucketKey)
      : utcDateKeyToMidnightMs(bucketKey);

    const externalNetFlow = b.deposits.minus(b.withdrawals);
    totalDeposits = totalDeposits.plus(b.deposits);
    totalWithdrawals = totalWithdrawals.plus(b.withdrawals);
    totalCoinMTrades += b.tradesCount;

    // Hold Adjusted applies external inflows/outflows & non-Coin-M account adjustments equally
    runningHold = runningHold.plus(externalNetFlow).plus(b.otherAccountAdj);

    const dailyCoinMNet = b.netTradePnl.plus(b.fundingFee).plus(b.otherCoinM);
    runningWithTrade = runningWithTrade.plus(externalNetFlow).plus(b.otherAccountAdj).plus(dailyCoinMNet);

    cumGrossTrade = cumGrossTrade.plus(b.grossTradePnl);
    cumTradingFee = cumTradingFee.plus(b.tradingFee);
    cumNetTrade = cumNetTrade.plus(b.netTradePnl);
    cumFunding = cumFunding.plus(b.fundingFee);
    cumOtherCoinM = cumOtherCoinM.plus(b.otherCoinM);

    const holdCoinNum = runningHold.toNumber();
    const withTradeCoinNum = runningWithTrade.toNumber();
    const deltaCoinNum = runningWithTrade.minus(runningHold).toNumber();

    const rowKey = isHourlyMode ? formatUtcHourDateTimeLabel(rowTimestampMs) : bucketKey;
    const candle = isHourlyMode ? pricesByHour[bucketKey] : pricesByDate[bucketKey];
    const priceUsd = candle && Number.isFinite(candle.close) && candle.close > 0 ? candle.close : null;
    if (priceUsd === null) {
      missingPriceDates.push(rowKey);
    }

    const holdUsd = priceUsd !== null ? holdCoinNum * priceUsd : null;
    const withTradeUsd = priceUsd !== null ? withTradeCoinNum * priceUsd : null;
    const deltaUsd = holdUsd !== null && withTradeUsd !== null ? withTradeUsd - holdUsd : null;
    const deltaPctVsHold =
      holdUsd !== null && holdUsd > 0 && deltaUsd !== null
        ? (deltaUsd / holdUsd) * 100
        : holdCoinNum > 0
          ? (deltaCoinNum / holdCoinNum) * 100
          : null;

    const dateLabel = isHourlyMode
      ? rowKey.slice(11, 16)
      : formatDateOnly(rowTimestampMs, {
          locale,
          monthFormat: 'short',
          includeYear: false,
          timeZone: 'UTC',
        });

    return {
      dateKey: rowKey,
      timestamp: rowTimestampMs,
      dateLabel,
      isTodayPartial: isHourlyMode ? bucketKey === currentHourUtcKey : bucketKey === todayUtcKey,
      priceUsd,
      priceSource: candle?.source ?? null,
      priceConfirmed: candle?.isConfirmed ?? false,
      externalNetFlowCoin: externalNetFlow.toNumber(),
      depositsCoin: b.deposits.toNumber(),
      withdrawalsCoin: b.withdrawals.toNumber(),
      otherAccountAdjCoin: b.otherAccountAdj.toNumber(),
      grossTradePnlCoin: b.grossTradePnl.toNumber(),
      tradingFeeCoin: b.tradingFee.toNumber(),
      netTradePnlCoin: b.netTradePnl.toNumber(),
      fundingFeeCoin: b.fundingFee.toNumber(),
      otherCoinMCoin: b.otherCoinM.toNumber(),
      dailyCoinMNetCoin: dailyCoinMNet.toNumber(),
      tradesCount: b.tradesCount,
      holdCoin: holdCoinNum,
      withTradeCoin: withTradeCoinNum,
      deltaCoin: deltaCoinNum,
      holdUsd,
      withTradeUsd,
      deltaUsd,
      deltaPctVsHold,
      cumGrossTradePnlCoin: cumGrossTrade.toNumber(),
      cumTradingFeeCoin: cumTradingFee.toNumber(),
      cumNetTradePnlCoin: cumNetTrade.toNumber(),
      cumFundingFeeCoin: cumFunding.toNumber(),
      cumOtherCoinMCoin: cumOtherCoinM.toNumber(),
    };
  });

  // Initial price anchor: prefer previous UTC day/hour close (= day 0 UTC open), else first candle open, else first close
  const anchorCandle = pricesByDate[anchorBeforeStartKey];
  const firstDayCandle = dateKeys.length > 0 ? pricesByDate[dateKeys[0]] : undefined;
  const firstHourCandle = hourKeys.length > 0 ? pricesByHour[hourKeys[0]] : undefined;
  const initialPriceUsd = isHourlyMode
    ? providedOpeningAnchorPriceUsd && providedOpeningAnchorPriceUsd > 0
      ? providedOpeningAnchorPriceUsd
      : firstHourCandle?.open && firstHourCandle.open > 0
        ? firstHourCandle.open
        : anchorCandle?.close && anchorCandle.close > 0
          ? anchorCandle.close
          : firstHourCandle?.close && firstHourCandle.close > 0
            ? firstHourCandle.close
            : firstDayCandle?.open && firstDayCandle.open > 0
              ? firstDayCandle.open
              : firstDayCandle?.close && firstDayCandle.close > 0
                ? firstDayCandle.close
                : null
    : anchorCandle?.close && anchorCandle.close > 0
      ? anchorCandle.close
      : firstDayCandle?.open && firstDayCandle.open > 0
        ? firstDayCandle.open
        : firstDayCandle?.close && firstDayCandle.close > 0
          ? firstDayCandle.close
          : null;

  const lastRow = dailyRows[dailyRows.length - 1];
  const finalPriceUsd = lastRow?.priceUsd ?? null;
  const assetPriceChangePct =
    initialPriceUsd !== null && initialPriceUsd > 0 && finalPriceUsd !== null
      ? ((finalPriceUsd - initialPriceUsd) / initialPriceUsd) * 100
      : null;

  const finalHoldCoin = lastRow?.holdCoin ?? initialCoin;
  const finalWithTradeCoin = lastRow?.withTradeCoin ?? initialCoin;
  const netCashFlowCoin = totalDeposits.minus(totalWithdrawals).toNumber();

  const initialUsd = initialPriceUsd !== null ? initialCoin * initialPriceUsd : null;
  const finalWithTradeUsd = lastRow?.withTradeUsd ?? null;
  const finalHoldUsd = lastRow?.holdUsd ?? null;

  const withTradeUsdChange =
    initialUsd !== null && finalWithTradeUsd !== null ? finalWithTradeUsd - initialUsd : null;
  const withTradeUsdChangePct =
    initialUsd !== null && initialUsd > 0 && withTradeUsdChange !== null
      ? (withTradeUsdChange / initialUsd) * 100
      : null;

  const holdUsdChange = initialUsd !== null && finalHoldUsd !== null ? finalHoldUsd - initialUsd : null;
  const holdUsdChangePct =
    initialUsd !== null && initialUsd > 0 && holdUsdChange !== null
      ? (holdUsdChange / initialUsd) * 100
      : null;

  const alphaCoin = finalWithTradeCoin - finalHoldCoin;
  const alphaCoinPct = finalHoldCoin > 0 ? (alphaCoin / finalHoldCoin) * 100 : null;
  const alphaUsd =
    finalWithTradeUsd !== null && finalHoldUsd !== null ? finalWithTradeUsd - finalHoldUsd : null;
  const alphaUsdPct =
    finalHoldUsd !== null && finalHoldUsd > 0 && alphaUsd !== null
      ? (alphaUsd / finalHoldUsd) * 100
      : alphaCoinPct;

  const totalCoinMNetCoin = cumNetTrade.plus(cumFunding).plus(cumOtherCoinM).toNumber();
  const totalCoinMNetUsdAtFinalPrice = finalPriceUsd !== null ? totalCoinMNetCoin * finalPriceUsd : null;

  const hasAnyActivity =
    periodEntries.length > 0 ||
    Math.abs(initialCoin) > 0 ||
    openPositionsNotice.count > 0;

  return {
    summary: {
      coin,
      balanceScope: scope,
      granularity,
      startDateKey: dateKeys[0] ?? toUtcDateKey(startMidnightMs),
      endDateKey: dateKeys[dateKeys.length - 1] ?? toUtcDateKey(endMidnightMs),
      durationDays: dateKeys.length,
      durationHours: isHourlyMode ? hourKeys.length : undefined,
      initialPriceUsd,
      finalPriceUsd,
      assetPriceChangePct,
      initialCoin,
      finalWithTradeCoin,
      finalHoldCoin,
      netCashFlowCoin,
      depositsCoin: totalDeposits.toNumber(),
      withdrawalsCoin: totalWithdrawals.toNumber(),
      initialUsd,
      finalWithTradeUsd,
      finalHoldUsd,
      withTradeUsdChange,
      withTradeUsdChangePct,
      holdUsdChange,
      holdUsdChangePct,
      alphaCoin,
      alphaCoinPct,
      alphaUsd,
      alphaUsdPct,
      grossTradePnlCoin: cumGrossTrade.toNumber(),
      tradingFeeCoin: cumTradingFee.toNumber(),
      netTradePnlCoin: cumNetTrade.toNumber(),
      fundingFeeCoin: cumFunding.toNumber(),
      otherCoinMCoin: cumOtherCoinM.toNumber(),
      totalCoinMTrades,
      totalCoinMNetCoin,
      totalCoinMNetUsdAtFinalPrice,
      hasMissingPrices: missingPriceDates.length > 0,
      missingPriceDates,
    },
    dailyRows,
    openPositionsNotice,
    hasAnyActivity,
  };
}

export function normalizeEntriesForHedgePerformance(params: {
  bybitEntries: BybitTransactionLogEntry[];
  bitgetEntries: BitgetTransactionLogEntry[];
  okxEntries: OkxTransactionLogEntry[];
}): NormalizedPerfTx[] {
  return normalizeAllPerformanceEntries(params);
}
