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
    openShortProtectedUsd: openPositionsNotice.shortGroup.notionalUsd,
    openLongNotionalUsd: openPositionsNotice.longGroup.notionalUsd,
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
}): FutureSimulationResult {
  const { metrics, targetPriceUsd, includeOpenPositions } = params;
  const applyOpen = includeOpenPositions && metrics.hasOpenPositions;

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

  const projectedWithHedgeCoin = applyOpen
    ? metrics.openFloatingSlopeCoin + metrics.openLockedUsdOffset / targetPriceUsd
    : metrics.realized.coin;

  const isCoinDepleted = applyOpen && projectedWithHedgeCoin <= 1e-12;
  const clampedCoin = isCoinDepleted ? 0 : projectedWithHedgeCoin;
  const projectedWithHedgeUsd = isCoinDepleted
    ? 0
    : applyOpen
      ? metrics.openFloatingSlopeCoin * targetPriceUsd + metrics.openLockedUsdOffset
      : clampedCoin * targetPriceUsd;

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

  const openPositionsTotalUnrealizedCoin = applyOpen
    ? projectedWithHedgeCoin - metrics.realized.coin
    : 0;
  const openPositionsTotalUnrealizedUsd = openPositionsTotalUnrealizedCoin * targetPriceUsd;

  const openPositionsStepDeltaCoin = applyOpen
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
    projectedHoldCoin: clampedCoin === 0 && applyOpen ? projectedHoldCoin : projectedHoldCoin,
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
  };
}
