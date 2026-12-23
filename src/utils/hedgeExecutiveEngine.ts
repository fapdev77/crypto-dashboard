import Big from 'big.js';
import type {
  HedgePerformanceSummary,
  OpenInversePositionNoticeItem,
  OpenInversePositionsNotice,
} from './hedgePerformanceEngine';

export type AlphaVerdictTier =
  | 'very-good'
  | 'good'
  | 'neutral'
  | 'attention'
  | 'extreme-attention';

export type BreakEvenStatus =
  | 'reachable'
  | 'reachable-inverse'
  | 'protected-above'
  | 'price-invariant'
  | 'unreachable'
  | 'unavailable';

export interface BreakEvenAnalysis {
  status: BreakEvenStatus;
  priceUsd: number | null;
  distanceFromCurrentPct: number | null;
  isAlreadyReached: boolean;
  targetUsd: number | null;
}

export interface HedgeOutcomeSnapshot {
  coin: number;
  usd: number | null;
  vsInitialUsd: number | null;
  vsInitialUsdPct: number | null;
  alphaCoin: number;
  alphaUsd: number | null;
  alphaPct: number | null;
  verdictTier: AlphaVerdictTier;
}

export interface HedgeHoldSnapshot {
  coin: number;
  usd: number | null;
  vsInitialUsd: number | null;
  vsInitialUsdPct: number | null;
}

export interface HedgeExecutiveMetrics {
  coin: string;
  startDateKey: string;
  endDateKey: string;
  isSingleDayHourly: boolean;
  durationDays: number;
  durationHours?: number;
  initialPriceUsd: number | null;
  currentPriceUsd: number | null;
  assetPriceChangePct: number | null;
  initialCoin: number;
  initialUsd: number | null;
  depositsCoin: number;
  withdrawalsCoin: number;
  netCashFlowCoin: number;
  hasExternalFlows: boolean;
  hasOpenPositions: boolean;
  openPositionsCount: number;
  openUnrealizedCoin: number;
  openUnrealizedUsd: number | null;
  openShortProtectedUsd: number;
  openLongNotionalUsd: number;
  netOpenSide: 'short' | 'long' | 'neutral';
  hasShortPositions: boolean;
  hasLongPositions: boolean;
  isLongOnly: boolean;
  isShortOnly: boolean;
  isHedgeModeDualSide: boolean;
  isNetLong: boolean;
  isNetShort: boolean;
  grossShortProtectedUsd: number;
  netShortProtectedUsd: number;
  netLongExposureUsd: number;
  actualRawShortCoveragePct: number;
  isOverHedgedShort: boolean;
  /** Theoretical 100% collateral depletion price (-L_usd / K_coin) for Net Long inverse exposure; ignores maintenance margin/fees. */
  theoreticalDepletionPriceUsd: number | null;
  hold: HedgeHoldSnapshot;
  realized: HedgeOutcomeSnapshot;
  withOpenPositions: HedgeOutcomeSnapshot;
  primaryVerdictTier: AlphaVerdictTier;
  breakEvenHold: BreakEvenAnalysis;
  breakEvenRealized: BreakEvenAnalysis;
  breakEvenWithOpen: BreakEvenAnalysis;
  /** Floating coin slope K in Equity_usd(P) = K * P + L_usd */
  openFloatingSlopeCoin: number;
  /** Locked USD offset L_usd in Equity_usd(P) = K * P + L_usd (Short USD - Long USD) */
  openLockedUsdOffset: number;
}

export interface FutureSimulationResult {
  isValid: boolean;
  targetPriceUsd: number;
  includeOpenPositions: boolean;
  priceChangeFromCurrentPct: number | null;
  priceChangeFromInitialPct: number | null;
  projectedHoldCoin: number;
  projectedHoldUsd: number;
  holdVsInitialUsd: number | null;
  holdVsInitialPct: number | null;
  projectedWithHedgeCoin: number;
  projectedWithHedgeUsd: number;
  withHedgeVsInitialUsd: number | null;
  withHedgeVsInitialPct: number | null;
  withHedgeVsCurrentUsd: number | null;
  withHedgeVsCurrentPct: number | null;
  openPositionsTotalUnrealizedCoin: number;
  openPositionsTotalUnrealizedUsd: number;
  openPositionsStepDeltaCoin: number;
  openPositionsStepDeltaUsd: number;
  projectedAlphaCoin: number;
  projectedAlphaUsd: number;
  projectedAlphaPct: number | null;
  projectedVerdictTier: AlphaVerdictTier;
  isCoinDepleted: boolean;
  appliedShortCoveragePct: number | null;
}

export interface ShortCoverageSnapshot {
  pct: number;
  rawPct: number;
  protectedUsd: number;
  exposedUsd: number;
  equityUsd: number;
}

export interface HedgeScenarioMatrixRow {
  key: string;
  scenarioPct: number;
  priceUsd: number;
  isCurrent: boolean;
  isSimulated: boolean;
  hedgeUsd: number;
  hedgeUsdPct: number | null;
  hedgeCoin: number;
  hedgeCoinPct: number | null;
  holdUsd: number;
  holdUsdPct: number | null;
  holdCoin: number;
  holdCoinPct: number;
  hedgeEffectUsd: number;
  hedgeEffectCoin: number;
  isCoinDepleted: boolean;
}

export const SCENARIO_MATRIX_PRESETS = [-30, -20, -10, 0, 10, 20, 30] as const;

export function computeActualShortCoverage(
  metrics: HedgeExecutiveMetrics,
  includeOpenPositions: boolean
): ShortCoverageSnapshot {
  const applyOpen = includeOpenPositions && metrics.hasOpenPositions;
  const equityUsd = Math.max(
    0,
    (applyOpen ? metrics.withOpenPositions.usd : metrics.realized.usd) ?? 0
  );
  if (!applyOpen || equityUsd <= 0) {
    return {
      pct: 0,
      rawPct: 0,
      protectedUsd: 0,
      exposedUsd: equityUsd,
      equityUsd,
    };
  }
  const protectedUsd = Math.max(0, metrics.openLockedUsdOffset);
  const rawPct = (protectedUsd / equityUsd) * 100;
  const pct = Math.min(100, Math.max(0, Math.round(rawPct)));
  const exposedUsd = Math.max(0, equityUsd - protectedUsd);
  return {
    pct,
    rawPct,
    protectedUsd,
    exposedUsd,
    equityUsd,
  };
}

export function classifyAlphaVerdictTier(alphaPct: number | null): AlphaVerdictTier {
  if (alphaPct === null || !Number.isFinite(alphaPct)) return 'neutral';
  if (alphaPct >= 2.0) return 'very-good';
  if (alphaPct >= 0.25) return 'good';
  if (alphaPct > -0.25) return 'neutral';
  if (alphaPct > -2.0) return 'attention';
  return 'extreme-attention';
}

function getEffectiveAnchorPrice(
  summary: HedgePerformanceSummary,
  openPositionsNotice: OpenInversePositionsNotice
): number | null {
  if (summary.finalPriceUsd !== null && Number.isFinite(summary.finalPriceUsd) && summary.finalPriceUsd > 0) {
    return summary.finalPriceUsd;
  }
  const firstWithMark = openPositionsNotice.items.find(
    (item) => Number.isFinite(item.markPrice) && item.markPrice > 0
  );
  if (firstWithMark) return firstWithMark.markPrice;
  const firstWithEntry = openPositionsNotice.items.find(
    (item) => Number.isFinite(item.entryPrice) && item.entryPrice > 0
  );
  return firstWithEntry ? firstWithEntry.entryPrice : null;
}

/**
 * Computes exact inverse-contract USD equity coefficients:
 *   Equity_coin(P) = K_coin - (-L_usd) / P = K_coin + L_usd / P
 *   Equity_usd(P)  = K_coin * P + L_usd
 * where L_usd = sum(Short Notional USD) - sum(Long Notional USD).
 */
export function computeOpenInverseLinearCoefficients(
  realizedCoin: number,
  openItems: OpenInversePositionNoticeItem[],
  fallbackPriceUsd: number | null
): { floatingSlopeCoin: number; lockedUsdOffset: number } {
  let slopeBig = new Big(Number.isFinite(realizedCoin) ? realizedCoin : 0);
  let lockedUsdBig = new Big(0);

  for (const pos of openItems) {
    const sign = pos.side === 'short' ? -1 : 1; // +1 Long, -1 Short
    const notionalUsd = Number.isFinite(pos.notionalUsd) && pos.notionalUsd > 0 ? pos.notionalUsd : 0;
    const anchorMark =
      pos.markPrice > 0
        ? pos.markPrice
        : pos.entryPrice > 0
          ? pos.entryPrice
          : fallbackPriceUsd && fallbackPriceUsd > 0
            ? fallbackPriceUsd
            : 0;
    const uPnl = Number.isFinite(pos.unrealizedPnlCoin) ? pos.unrealizedPnlCoin : 0;

    slopeBig = slopeBig.plus(uPnl);
    if (anchorMark > 0 && notionalUsd > 0) {
      slopeBig = slopeBig.plus(new Big(sign).times(notionalUsd).div(anchorMark));
    }
    // Since Equity_usd(P) = slope * P - sum(sign * notionalUsd), L_usd = -sum(sign * notionalUsd)
    lockedUsdBig = lockedUsdBig.minus(new Big(sign).times(notionalUsd));
  }

  return {
    floatingSlopeCoin: slopeBig.toNumber(),
    lockedUsdOffset: lockedUsdBig.toNumber(),
  };
}

function solveLinearBreakEven(params: {
  targetUsd: number | null;
  slopeCoin: number;
  lockedUsdOffset: number;
  currentEquityUsd: number | null;
  currentPriceUsd: number | null;
}): BreakEvenAnalysis {
  const { targetUsd, slopeCoin, lockedUsdOffset, currentEquityUsd, currentPriceUsd } = params;

  if (targetUsd === null || !Number.isFinite(targetUsd) || targetUsd <= 0) {
    return {
      status: 'unavailable',
      priceUsd: null,
      distanceFromCurrentPct: null,
      isAlreadyReached: false,
      targetUsd: null,
    };
  }

  const isAlreadyReached =
    currentEquityUsd !== null && Number.isFinite(currentEquityUsd)
      ? currentEquityUsd >= targetUsd - 0.005
      : false;

  const eps = 1e-9;
  if (Math.abs(slopeCoin) <= eps) {
    return {
      status: 'price-invariant',
      priceUsd: null,
      distanceFromCurrentPct: null,
      isAlreadyReached: lockedUsdOffset >= targetUsd - 0.005,
      targetUsd,
    };
  }

  const rawBreakEven = (targetUsd - lockedUsdOffset) / slopeCoin;

  if (slopeCoin > eps) {
    if (!Number.isFinite(rawBreakEven) || rawBreakEven <= 0) {
      return {
        status: 'protected-above',
        priceUsd: null,
        distanceFromCurrentPct: null,
        isAlreadyReached: true,
        targetUsd,
      };
    }
    const distancePct =
      currentPriceUsd !== null && currentPriceUsd > 0
        ? ((rawBreakEven - currentPriceUsd) / currentPriceUsd) * 100
        : null;
    return {
      status: 'reachable',
      priceUsd: rawBreakEven,
      distanceFromCurrentPct: distancePct,
      isAlreadyReached,
      targetUsd,
    };
  }

  // Negative floating slope (net over-hedged short: USD equity rises as spot price drops)
  if (!Number.isFinite(rawBreakEven) || rawBreakEven <= 0) {
    return {
      status: 'unreachable',
      priceUsd: null,
      distanceFromCurrentPct: null,
      isAlreadyReached,
      targetUsd,
    };
  }

  const distancePct =
    currentPriceUsd !== null && currentPriceUsd > 0
      ? ((rawBreakEven - currentPriceUsd) / currentPriceUsd) * 100
      : null;

  return {
    status: 'reachable-inverse',
    priceUsd: rawBreakEven,
    distanceFromCurrentPct: distancePct,
    isAlreadyReached,
    targetUsd,
  };
}

export function computeHedgeExecutiveMetrics(params: {
  summary: HedgePerformanceSummary;
  openPositionsNotice: OpenInversePositionsNotice;
}): HedgeExecutiveMetrics {
  const { summary, openPositionsNotice } = params;
  const currentPriceUsd = getEffectiveAnchorPrice(summary, openPositionsNotice);
  const initialUsd =
    summary.initialUsd !== null && Number.isFinite(summary.initialUsd) ? summary.initialUsd : null;

  const hasOpenPositions = openPositionsNotice.count > 0;
  const openUnrealizedCoin = hasOpenPositions ? openPositionsNotice.totalUnrealizedPnlCoin : 0;

  const realizedCoin = summary.finalWithTradeCoin;
  const realizedUsd =
    summary.finalWithTradeUsd !== null
      ? summary.finalWithTradeUsd
      : currentPriceUsd !== null
        ? realizedCoin * currentPriceUsd
        : null;

  const holdCoin = summary.finalHoldCoin;
  const holdUsd =
    summary.finalHoldUsd !== null
      ? summary.finalHoldUsd
      : currentPriceUsd !== null
        ? holdCoin * currentPriceUsd
        : null;

  const holdVsInitialUsd =
    initialUsd !== null && holdUsd !== null ? holdUsd - initialUsd : summary.holdUsdChange;
  const holdVsInitialUsdPct =
    initialUsd !== null && initialUsd > 0 && holdVsInitialUsd !== null
      ? (holdVsInitialUsd / initialUsd) * 100
      : summary.holdUsdChangePct;

  const realizedAlphaPct = summary.alphaUsdPct ?? summary.alphaCoinPct;
  const realizedSnapshot: HedgeOutcomeSnapshot = {
    coin: realizedCoin,
    usd: realizedUsd,
    vsInitialUsd:
      initialUsd !== null && realizedUsd !== null
        ? realizedUsd - initialUsd
        : summary.withTradeUsdChange,
    vsInitialUsdPct:
      initialUsd !== null && initialUsd > 0 && realizedUsd !== null
        ? ((realizedUsd - initialUsd) / initialUsd) * 100
        : summary.withTradeUsdChangePct,
    alphaCoin: summary.alphaCoin,
    alphaUsd: summary.alphaUsd,
    alphaPct: realizedAlphaPct,
    verdictTier: classifyAlphaVerdictTier(realizedAlphaPct),
  };

  // Combine settled ledger balance + open inverse positions unrealized PnL
  const effectiveCoin = new Big(realizedCoin).plus(openUnrealizedCoin).toNumber();
  const effectiveUsd = currentPriceUsd !== null ? effectiveCoin * currentPriceUsd : null;
  const openUnrealizedUsd =
    currentPriceUsd !== null
      ? openUnrealizedCoin * currentPriceUsd
      : hasOpenPositions
        ? openPositionsNotice.totalUnrealizedPnlUsd
        : 0;

  const effectiveVsInitialUsd =
    initialUsd !== null && effectiveUsd !== null ? effectiveUsd - initialUsd : null;
  const effectiveVsInitialUsdPct =
    initialUsd !== null && initialUsd > 0 && effectiveVsInitialUsd !== null
      ? (effectiveVsInitialUsd / initialUsd) * 100
      : null;

  const effectiveAlphaCoin = new Big(effectiveCoin).minus(holdCoin).toNumber();
  const effectiveAlphaUsd =
    effectiveUsd !== null && holdUsd !== null ? effectiveUsd - holdUsd : null;
  const effectiveAlphaPct =
    holdUsd !== null && holdUsd > 0 && effectiveAlphaUsd !== null
      ? (effectiveAlphaUsd / holdUsd) * 100
      : holdCoin > 0
        ? (effectiveAlphaCoin / holdCoin) * 100
        : null;

  const withOpenSnapshot: HedgeOutcomeSnapshot = hasOpenPositions
    ? {
        coin: effectiveCoin,
        usd: effectiveUsd,
        vsInitialUsd: effectiveVsInitialUsd,
        vsInitialUsdPct: effectiveVsInitialUsdPct,
        alphaCoin: effectiveAlphaCoin,
        alphaUsd: effectiveAlphaUsd,
        alphaPct: effectiveAlphaPct,
        verdictTier: classifyAlphaVerdictTier(effectiveAlphaPct),
      }
    : { ...realizedSnapshot };

  const { floatingSlopeCoin, lockedUsdOffset } = computeOpenInverseLinearCoefficients(
    realizedCoin,
    openPositionsNotice.items,
    currentPriceUsd
  );

  const breakEvenHold = solveLinearBreakEven({
    targetUsd: initialUsd,
    slopeCoin: holdCoin,
    lockedUsdOffset: 0,
    currentEquityUsd: holdUsd,
    currentPriceUsd,
  });

  const breakEvenRealized = solveLinearBreakEven({
    targetUsd: initialUsd,
    slopeCoin: realizedCoin,
    lockedUsdOffset: 0,
    currentEquityUsd: realizedUsd,
    currentPriceUsd,
  });

  const breakEvenWithOpen = hasOpenPositions
    ? solveLinearBreakEven({
        targetUsd: initialUsd,
        slopeCoin: floatingSlopeCoin,
        lockedUsdOffset,
        currentEquityUsd: effectiveUsd,
        currentPriceUsd,
      })
    : { ...breakEvenRealized };

  // Derive unified directional posture directly from open items so callers stay consistent
  // even when fixture summaries omit shortGroup/longGroup counts.
  const shortItemsCount =
    openPositionsNotice.shortGroup.count > 0
      ? openPositionsNotice.shortGroup.count
      : openPositionsNotice.items.filter((i) => i.side === 'short').length;
  const longItemsCount =
    openPositionsNotice.longGroup.count > 0
      ? openPositionsNotice.longGroup.count
      : openPositionsNotice.items.filter((i) => i.side === 'long').length;

  const hasShortPositions = shortItemsCount > 0;
  const hasLongPositions = longItemsCount > 0;
  const isHedgeModeDualSide = hasShortPositions && hasLongPositions;
  const isLongOnly = hasLongPositions && !hasShortPositions;
  const isShortOnly = hasShortPositions && !hasLongPositions;

  const grossShortProtectedUsd =
    openPositionsNotice.shortGroup.protectedUsd > 0
      ? openPositionsNotice.shortGroup.protectedUsd
      : openPositionsNotice.items
          .filter((i) => i.side === 'short')
          .reduce((acc, i) => acc + (Number.isFinite(i.protectedUsd) ? i.protectedUsd : 0), 0);

  const openLongNotionalUsd =
    openPositionsNotice.longGroup.notionalUsd > 0
      ? openPositionsNotice.longGroup.notionalUsd
      : openPositionsNotice.items
          .filter((i) => i.side === 'long')
          .reduce((acc, i) => acc + (Number.isFinite(i.notionalUsd) ? i.notionalUsd : 0), 0);

  const netShortProtectedUsd = hasOpenPositions ? Math.max(0, lockedUsdOffset) : 0;
  const netLongExposureUsd = hasOpenPositions ? Math.max(0, -lockedUsdOffset) : 0;

  const isNetLong = hasOpenPositions && lockedUsdOffset < -0.01;
  const isNetShort = hasOpenPositions && lockedUsdOffset > 0.01;
  const netOpenSide: 'short' | 'long' | 'neutral' = isNetShort
    ? 'short'
    : isNetLong
      ? 'long'
      : 'neutral';

  const actualEquityUsd = Math.max(0, (hasOpenPositions ? effectiveUsd : realizedUsd) ?? 0);
  const actualRawShortCoveragePct =
    hasOpenPositions && actualEquityUsd > 0 ? (netShortProtectedUsd / actualEquityUsd) * 100 : 0;
  const isOverHedgedShort =
    hasOpenPositions &&
    isNetShort &&
    ((actualEquityUsd > 0 && actualRawShortCoveragePct > 100.5) ||
      floatingSlopeCoin < -1e-9);

  // Theoretical collateral depletion price where K_coin + L_usd / P = 0 => P = -L_usd / K_coin.
  // Applies to Net Long inverse exposure (L_usd < 0, K_coin > 0); real liquidation occurs earlier.
  const theoreticalDepletionPriceUsd =
    hasOpenPositions && floatingSlopeCoin > 1e-9 && lockedUsdOffset < -0.01
      ? -lockedUsdOffset / floatingSlopeCoin
      : null;

  return {
    coin: summary.coin,
    startDateKey: summary.startDateKey,
    endDateKey: summary.endDateKey,
    isSingleDayHourly: summary.granularity === 'hourly',
    durationDays: summary.durationDays,
    durationHours: summary.durationHours,
    initialPriceUsd: summary.initialPriceUsd,
    currentPriceUsd,
    assetPriceChangePct: summary.assetPriceChangePct,
    initialCoin: summary.initialCoin,
    initialUsd,
    depositsCoin: summary.depositsCoin,
    withdrawalsCoin: summary.withdrawalsCoin,
    netCashFlowCoin: summary.netCashFlowCoin,
    hasExternalFlows:
      Math.abs(summary.depositsCoin) > 1e-9 || Math.abs(summary.withdrawalsCoin) > 1e-9,
    hasOpenPositions,
    openPositionsCount: openPositionsNotice.count,
    openUnrealizedCoin,
    openUnrealizedUsd,
    openShortProtectedUsd: grossShortProtectedUsd,
    openLongNotionalUsd,
    netOpenSide,
    hasShortPositions,
    hasLongPositions,
    isLongOnly,
    isShortOnly,
    isHedgeModeDualSide,
    isNetLong,
    isNetShort,
    grossShortProtectedUsd,
    netShortProtectedUsd,
    netLongExposureUsd,
    actualRawShortCoveragePct,
    isOverHedgedShort,
    theoreticalDepletionPriceUsd,
    hold: {
      coin: holdCoin,
      usd: holdUsd,
      vsInitialUsd: holdVsInitialUsd,
      vsInitialUsdPct: holdVsInitialUsdPct,
    },
    realized: realizedSnapshot,
    withOpenPositions: withOpenSnapshot,
    primaryVerdictTier: hasOpenPositions
      ? withOpenSnapshot.verdictTier
      : realizedSnapshot.verdictTier,
    breakEvenHold,
    breakEvenRealized,
    breakEvenWithOpen,
    openFloatingSlopeCoin: floatingSlopeCoin,
    openLockedUsdOffset: lockedUsdOffset,
  };
}

export function simulateHedgeFuturePrice(params: {
  metrics: HedgeExecutiveMetrics;
  targetPriceUsd: number;
  includeOpenPositions: boolean;
  customShortCoveragePct?: number | null;
}): FutureSimulationResult {
  const { metrics, targetPriceUsd, includeOpenPositions, customShortCoveragePct } = params;
  const applyOpen = includeOpenPositions && metrics.hasOpenPositions;
  const useCustomCoverage =
    customShortCoveragePct !== undefined &&
    customShortCoveragePct !== null &&
    Number.isFinite(customShortCoveragePct);
  const clampedCoveragePct = useCustomCoverage
    ? Math.min(100, Math.max(0, customShortCoveragePct))
    : null;

  if (!Number.isFinite(targetPriceUsd) || targetPriceUsd <= 0) {
    return {
      isValid: false,
      targetPriceUsd: 0,
      includeOpenPositions: applyOpen,
      priceChangeFromCurrentPct: null,
      priceChangeFromInitialPct: null,
      projectedHoldCoin: metrics.hold.coin,
      projectedHoldUsd: 0,
      holdVsInitialUsd: null,
      holdVsInitialPct: null,
      projectedWithHedgeCoin: applyOpen ? metrics.withOpenPositions.coin : metrics.realized.coin,
      projectedWithHedgeUsd: 0,
      withHedgeVsInitialUsd: null,
      withHedgeVsInitialPct: null,
      withHedgeVsCurrentUsd: null,
      withHedgeVsCurrentPct: null,
      openPositionsTotalUnrealizedCoin: applyOpen ? metrics.openUnrealizedCoin : 0,
      openPositionsTotalUnrealizedUsd: 0,
      openPositionsStepDeltaCoin: 0,
      openPositionsStepDeltaUsd: 0,
      projectedAlphaCoin: 0,
      projectedAlphaUsd: 0,
      projectedAlphaPct: null,
      projectedVerdictTier: 'neutral',
      isCoinDepleted: false,
      appliedShortCoveragePct: clampedCoveragePct,
    };
  }

  const priceChangeFromCurrentPct =
    metrics.currentPriceUsd !== null && metrics.currentPriceUsd > 0
      ? ((targetPriceUsd - metrics.currentPriceUsd) / metrics.currentPriceUsd) * 100
      : null;

  const priceChangeFromInitialPct =
    metrics.initialPriceUsd !== null && metrics.initialPriceUsd > 0
      ? ((targetPriceUsd - metrics.initialPriceUsd) / metrics.initialPriceUsd) * 100
      : null;

  const projectedHoldCoin = metrics.hold.coin;
  const projectedHoldUsd = projectedHoldCoin * targetPriceUsd;

  const holdVsInitialUsd =
    metrics.initialUsd !== null ? projectedHoldUsd - metrics.initialUsd : null;
  const holdVsInitialPct =
    metrics.initialUsd !== null && metrics.initialUsd > 0 && holdVsInitialUsd !== null
      ? (holdVsInitialUsd / metrics.initialUsd) * 100
      : null;

  const baseCoin = applyOpen ? metrics.withOpenPositions.coin : metrics.realized.coin;
  let projectedWithHedgeCoin: number;
  let projectedWithHedgeUsdRaw: number;
  let isCoinDepleted = false;

  if (clampedCoveragePct !== null) {
    const anchorPrice =
      metrics.currentPriceUsd !== null && metrics.currentPriceUsd > 0
        ? metrics.currentPriceUsd
        : targetPriceUsd;
    const ratio = clampedCoveragePct / 100;
    const lockedUsd = baseCoin * anchorPrice * ratio;
    const floatingSlope = baseCoin * (1 - ratio);
    projectedWithHedgeCoin = floatingSlope + lockedUsd / targetPriceUsd;
    projectedWithHedgeUsdRaw = floatingSlope * targetPriceUsd + lockedUsd;
    isCoinDepleted = baseCoin > 0 && projectedWithHedgeCoin <= 1e-12;
  } else {
    projectedWithHedgeCoin = applyOpen
      ? metrics.openFloatingSlopeCoin + metrics.openLockedUsdOffset / targetPriceUsd
      : metrics.realized.coin;
    isCoinDepleted = applyOpen && projectedWithHedgeCoin <= 1e-12;
    projectedWithHedgeUsdRaw = applyOpen
      ? metrics.openFloatingSlopeCoin * targetPriceUsd + metrics.openLockedUsdOffset
      : projectedWithHedgeCoin * targetPriceUsd;
  }

  const clampedCoin = isCoinDepleted ? 0 : projectedWithHedgeCoin;
  const projectedWithHedgeUsd = isCoinDepleted ? 0 : projectedWithHedgeUsdRaw;

  const withHedgeVsInitialUsd =
    metrics.initialUsd !== null ? projectedWithHedgeUsd - metrics.initialUsd : null;
  const withHedgeVsInitialPct =
    metrics.initialUsd !== null && metrics.initialUsd > 0 && withHedgeVsInitialUsd !== null
      ? (withHedgeVsInitialUsd / metrics.initialUsd) * 100
      : null;

  const currentBaselineUsd = applyOpen ? metrics.withOpenPositions.usd : metrics.realized.usd;
  const withHedgeVsCurrentUsd =
    currentBaselineUsd !== null ? projectedWithHedgeUsd - currentBaselineUsd : null;
  const withHedgeVsCurrentPct =
    currentBaselineUsd !== null && currentBaselineUsd > 0 && withHedgeVsCurrentUsd !== null
      ? (withHedgeVsCurrentUsd / currentBaselineUsd) * 100
      : null;

  const openPositionsTotalUnrealizedCoin =
    clampedCoveragePct !== null
      ? projectedWithHedgeCoin - baseCoin
      : applyOpen
        ? projectedWithHedgeCoin - metrics.realized.coin
        : 0;
  const openPositionsTotalUnrealizedUsd = openPositionsTotalUnrealizedCoin * targetPriceUsd;

  const openPositionsStepDeltaCoin =
    clampedCoveragePct !== null
      ? projectedWithHedgeCoin - baseCoin
      : applyOpen
        ? projectedWithHedgeCoin - metrics.withOpenPositions.coin
        : 0;
  const openPositionsStepDeltaUsd = openPositionsStepDeltaCoin * targetPriceUsd;

  const projectedAlphaCoin = clampedCoin - projectedHoldCoin;
  const projectedAlphaUsd = projectedWithHedgeUsd - projectedHoldUsd;
  const projectedAlphaPct =
    projectedHoldUsd > 0
      ? (projectedAlphaUsd / projectedHoldUsd) * 100
      : projectedHoldCoin > 0
        ? (projectedAlphaCoin / projectedHoldCoin) * 100
        : null;

  return {
    isValid: true,
    targetPriceUsd,
    includeOpenPositions: applyOpen,
    priceChangeFromCurrentPct,
    priceChangeFromInitialPct,
    projectedHoldCoin,
    projectedHoldUsd,
    holdVsInitialUsd,
    holdVsInitialPct,
    projectedWithHedgeCoin: clampedCoin,
    projectedWithHedgeUsd,
    withHedgeVsInitialUsd,
    withHedgeVsInitialPct,
    withHedgeVsCurrentUsd,
    withHedgeVsCurrentPct,
    openPositionsTotalUnrealizedCoin,
    openPositionsTotalUnrealizedUsd,
    openPositionsStepDeltaCoin,
    openPositionsStepDeltaUsd,
    projectedAlphaCoin,
    projectedAlphaUsd,
    projectedAlphaPct,
    projectedVerdictTier: classifyAlphaVerdictTier(projectedAlphaPct),
    isCoinDepleted,
    appliedShortCoveragePct: clampedCoveragePct,
  };
}

export function buildHedgeScenarioMatrix(params: {
  metrics: HedgeExecutiveMetrics;
  includeOpenPositions: boolean;
  customShortCoveragePct?: number | null;
  simulatedPriceUsd?: number | null;
}): HedgeScenarioMatrixRow[] {
  const { metrics, includeOpenPositions, customShortCoveragePct, simulatedPriceUsd } = params;
  const anchorPrice =
    metrics.initialPriceUsd !== null && Number.isFinite(metrics.initialPriceUsd) && metrics.initialPriceUsd > 0
      ? metrics.initialPriceUsd
      : metrics.currentPriceUsd !== null && Number.isFinite(metrics.currentPriceUsd) && metrics.currentPriceUsd > 0
        ? metrics.currentPriceUsd
        : null;

  if (anchorPrice === null) return [];

  const baselineUsd =
    metrics.initialUsd !== null && Number.isFinite(metrics.initialUsd) && metrics.initialUsd > 0
      ? metrics.initialUsd
      : metrics.hold.coin > 0
        ? metrics.hold.coin * anchorPrice
        : null;

  const isSamePrice = (a: number, b: number) =>
    Math.abs(a - b) / Math.max(a, b, 1) < 0.0005;

  const candidates: Array<{ key: string; priceUsd: number; scenarioPct: number }> =
    SCENARIO_MATRIX_PRESETS.map((pct) => ({
      key: `preset-${pct}`,
      priceUsd: anchorPrice * (1 + pct / 100),
      scenarioPct: pct,
    }));

  if (
    metrics.currentPriceUsd !== null &&
    Number.isFinite(metrics.currentPriceUsd) &&
    metrics.currentPriceUsd > 0 &&
    !candidates.some((c) => isSamePrice(c.priceUsd, metrics.currentPriceUsd!))
  ) {
    candidates.push({
      key: 'current',
      priceUsd: metrics.currentPriceUsd,
      scenarioPct: ((metrics.currentPriceUsd - anchorPrice) / anchorPrice) * 100,
    });
  }

  if (
    simulatedPriceUsd !== undefined &&
    simulatedPriceUsd !== null &&
    Number.isFinite(simulatedPriceUsd) &&
    simulatedPriceUsd > 0 &&
    !candidates.some((c) => isSamePrice(c.priceUsd, simulatedPriceUsd))
  ) {
    candidates.push({
      key: 'simulated',
      priceUsd: simulatedPriceUsd,
      scenarioPct: ((simulatedPriceUsd - anchorPrice) / anchorPrice) * 100,
    });
  }

  candidates.sort((a, b) => a.priceUsd - b.priceUsd);

  return candidates.map((entry) => {
    const sim = simulateHedgeFuturePrice({
      metrics,
      targetPriceUsd: entry.priceUsd,
      includeOpenPositions,
      customShortCoveragePct,
    });

    const isCurrent =
      metrics.currentPriceUsd !== null &&
      metrics.currentPriceUsd > 0 &&
      isSamePrice(entry.priceUsd, metrics.currentPriceUsd);

    const isSimulated =
      simulatedPriceUsd !== undefined &&
      simulatedPriceUsd !== null &&
      simulatedPriceUsd > 0 &&
      isSamePrice(entry.priceUsd, simulatedPriceUsd) &&
      !isCurrent;

    const hedgeUsdPct =
      baselineUsd !== null && baselineUsd > 0
        ? ((sim.projectedWithHedgeUsd - baselineUsd) / baselineUsd) * 100
        : null;
    const holdUsdPct =
      baselineUsd !== null && baselineUsd > 0
        ? ((sim.projectedHoldUsd - baselineUsd) / baselineUsd) * 100
        : null;
    const hedgeCoinPct =
      metrics.hold.coin > 0
        ? ((sim.projectedWithHedgeCoin - metrics.hold.coin) / metrics.hold.coin) * 100
        : null;

    return {
      key: entry.key,
      scenarioPct: entry.scenarioPct,
      priceUsd: entry.priceUsd,
      isCurrent,
      isSimulated,
      hedgeUsd: sim.projectedWithHedgeUsd,
      hedgeUsdPct,
      hedgeCoin: sim.projectedWithHedgeCoin,
      hedgeCoinPct,
      holdUsd: sim.projectedHoldUsd,
      holdUsdPct,
      holdCoin: sim.projectedHoldCoin,
      holdCoinPct: 0,
      hedgeEffectUsd: sim.projectedAlphaUsd,
      hedgeEffectCoin: sim.projectedAlphaCoin,
      isCoinDepleted: sim.isCoinDepleted,
    };
  });
}
