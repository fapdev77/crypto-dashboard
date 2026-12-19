import { describe, it, expect } from 'vitest';
import {
  classifyAlphaVerdictTier,
  computeHedgeExecutiveMetrics,
  computeOpenInverseLinearCoefficients,
  simulateHedgeFuturePrice,
} from '../hedgeExecutiveEngine';
import type {
  HedgePerformanceSummary,
  OpenInversePositionNoticeItem,
  OpenInversePositionsNotice,
} from '../hedgePerformanceEngine';

function createSummaryFixture(
  overrides: Partial<HedgePerformanceSummary> = {}
): HedgePerformanceSummary {
  return {
    coin: 'BTC',
    balanceScope: 'total',
    granularity: 'daily',
    startDateKey: '2026-12-01',
    endDateKey: '2026-12-07',
    durationDays: 7,
    initialPriceUsd: 50000,
    finalPriceUsd: 45000,
    assetPriceChangePct: -10,
    initialCoin: 1.0,
    finalWithTradeCoin: 1.05,
    finalHoldCoin: 1.0,
    netCashFlowCoin: 0,
    depositsCoin: 0,
    withdrawalsCoin: 0,
    initialUsd: 50000,
    finalWithTradeUsd: 47250,
    finalHoldUsd: 45000,
    withTradeUsdChange: -2750,
    withTradeUsdChangePct: -5.5,
    holdUsdChange: -5000,
    holdUsdChangePct: -10,
    alphaCoin: 0.05,
    alphaCoinPct: 5.0,
    alphaUsd: 2250,
    alphaUsdPct: 5.0,
    grossTradePnlCoin: 0.048,
    tradingFeeCoin: -0.002,
    netTradePnlCoin: 0.046,
    fundingFeeCoin: 0.004,
    otherCoinMCoin: 0,
    totalCoinMTrades: 3,
    totalCoinMNetCoin: 0.05,
    totalCoinMNetUsdAtFinalPrice: 2250,
    hasMissingPrices: false,
    missingPriceDates: [],
    ...overrides,
  };
}

function createEmptyOpenNotice(): OpenInversePositionsNotice {
  const emptyShort = {
    side: 'short' as const,
    count: 0,
    sizeCoin: 0,
    notionalUsd: 0,
    protectedUsd: 0,
    unrealizedPnlCoin: 0,
    unrealizedPnlUsd: 0,
    items: [],
  };
  return {
    count: 0,
    totalOpenSizeCoin: 0,
    totalNotionalUsd: 0,
    totalProtectedUsd: 0,
    totalUnrealizedPnlCoin: 0,
    totalUnrealizedPnlUsd: 0,
    shortGroup: emptyShort,
    longGroup: { ...emptyShort, side: 'long' },
    consolidated: {
      count: 0,
      netSide: 'neutral',
      netSizeCoin: 0,
      netNotionalUsd: 0,
      signedNetCoin: 0,
      signedNetUsd: 0,
      grossSizeCoin: 0,
      grossNotionalUsd: 0,
      protectedUsd: 0,
      unrealizedPnlCoin: 0,
      unrealizedPnlUsd: 0,
    },
    items: [],
  };
}

function makeOpenPositionItem(
  overrides: Partial<OpenInversePositionNoticeItem> = {}
): OpenInversePositionNoticeItem {
  return {
    id: 'pos-1',
    exchange: 'bybit',
    label: 'Bybit Main',
    symbol: 'BTCUSD',
    side: 'short',
    sizeCoin: 1.0,
    notionalUsd: 50000,
    protectedUsd: 50000,
    entryPrice: 50000,
    markPrice: 50000,
    unrealizedPnlCoin: 0,
    unrealizedPnlUsd: 0,
    leverage: 1,
    ...overrides,
  };
}

describe('classifyAlphaVerdictTier', () => {
  it('classifies all 5 alpha percentage tiers strictly at boundaries', () => {
    expect(classifyAlphaVerdictTier(2.0)).toBe('very-good');
    expect(classifyAlphaVerdictTier(5.5)).toBe('very-good');
    expect(classifyAlphaVerdictTier(1.99)).toBe('good');
    expect(classifyAlphaVerdictTier(0.25)).toBe('good');
    expect(classifyAlphaVerdictTier(0.24)).toBe('neutral');
    expect(classifyAlphaVerdictTier(0)).toBe('neutral');
    expect(classifyAlphaVerdictTier(-0.24)).toBe('neutral');
    expect(classifyAlphaVerdictTier(-0.25)).toBe('attention');
    expect(classifyAlphaVerdictTier(-1.99)).toBe('attention');
    expect(classifyAlphaVerdictTier(-2.0)).toBe('extreme-attention');
    expect(classifyAlphaVerdictTier(-6.4)).toBe('extreme-attention');
    expect(classifyAlphaVerdictTier(null)).toBe('neutral');
  });
});

describe('computeHedgeExecutiveMetrics & break-even calculations', () => {
  it('computes realized break-even price and 5-tier verdict when no open positions exist', () => {
    const summary = createSummaryFixture();
    const metrics = computeHedgeExecutiveMetrics({
      summary,
      openPositionsNotice: createEmptyOpenNotice(),
    });

    expect(metrics.hasOpenPositions).toBe(false);
    expect(metrics.primaryVerdictTier).toBe('very-good');
    expect(metrics.realized.coin).toBeCloseTo(1.05, 8);
    expect(metrics.realized.usd).toBeCloseTo(47250, 2);
    expect(metrics.withOpenPositions.coin).toBeCloseTo(1.05, 8);
    // Initial USD = 50,000; Hold coin = 1.0 => break-even Hold = 50,000
    expect(metrics.breakEvenHold.status).toBe('reachable');
    expect(metrics.breakEvenHold.priceUsd).toBeCloseTo(50000, 4);
    // Initial USD = 50,000; realized coin = 1.05 => break-even = 50000 / 1.05 = 47619.0476
    expect(metrics.breakEvenRealized.status).toBe('reachable');
    expect(metrics.breakEvenRealized.priceUsd).toBeCloseTo(50000 / 1.05, 4);
    expect(metrics.breakEvenRealized.isAlreadyReached).toBe(false);
    expect(metrics.breakEvenWithOpen.priceUsd).toBeCloseTo(50000 / 1.05, 4);
  });

  it('models exact 100%-hedged short USD lock as price-invariant', () => {
    const summary = createSummaryFixture({
      finalPriceUsd: 50000,
      finalWithTradeCoin: 1.0,
      finalWithTradeUsd: 50000,
      finalHoldCoin: 1.0,
      finalHoldUsd: 50000,
      alphaCoin: 0,
      alphaCoinPct: 0,
      alphaUsd: 0,
      alphaUsdPct: 0,
    });

    const item = makeOpenPositionItem();
    const openNotice: OpenInversePositionsNotice = {
      ...createEmptyOpenNotice(),
      count: 1,
      totalOpenSizeCoin: 1.0,
      totalNotionalUsd: 50000,
      totalProtectedUsd: 50000,
      shortGroup: {
        side: 'short',
        count: 1,
        sizeCoin: 1.0,
        notionalUsd: 50000,
        protectedUsd: 50000,
        unrealizedPnlCoin: 0,
        unrealizedPnlUsd: 0,
        items: [item],
      },
      consolidated: {
        count: 1,
        netSide: 'short',
        netSizeCoin: 1.0,
        netNotionalUsd: 50000,
        signedNetCoin: -1.0,
        signedNetUsd: -50000,
        grossSizeCoin: 1.0,
        grossNotionalUsd: 50000,
        protectedUsd: 50000,
        unrealizedPnlCoin: 0,
        unrealizedPnlUsd: 0,
      },
      items: [item],
    };

    const metrics = computeHedgeExecutiveMetrics({ summary, openPositionsNotice: openNotice });
    expect(metrics.breakEvenWithOpen.status).toBe('price-invariant');
    expect(metrics.breakEvenWithOpen.priceUsd).toBeNull();
    expect(metrics.breakEvenWithOpen.isAlreadyReached).toBe(true);

    // Simulating BTC dropping to 25,000 or rising to 100,000 preserves exact $50,000 USD equity
    const dropSim = simulateHedgeFuturePrice({
      metrics,
      targetPriceUsd: 25000,
      includeOpenPositions: true,
    });
    expect(dropSim.projectedWithHedgeUsd).toBeCloseTo(50000, 2);
    expect(dropSim.projectedWithHedgeCoin).toBeCloseTo(2.0, 6);
    expect(dropSim.projectedAlphaUsd).toBeCloseTo(25000, 2);
    expect(dropSim.projectedAlphaPct).toBeCloseTo(100, 2);

    const rallySim = simulateHedgeFuturePrice({
      metrics,
      targetPriceUsd: 100000,
      includeOpenPositions: true,
    });
    expect(rallySim.projectedWithHedgeUsd).toBeCloseTo(50000, 2);
    expect(rallySim.projectedWithHedgeCoin).toBeCloseTo(0.5, 6);
  });

  it('models partial short protection and handles net over-hedged inverse drop target', () => {
    const item = makeOpenPositionItem({
      id: 'pos-short',
      sizeCoin: 1.5,
      notionalUsd: 75000,
      protectedUsd: 75000,
    });
    const coeffs = computeOpenInverseLinearCoefficients(1.0, [item], 50000);
    // slope = 1.0 - 1.5 = -0.5 BTC; lockedUsd = +75,000 USD
    expect(coeffs.floatingSlopeCoin).toBeCloseTo(-0.5, 8);
    expect(coeffs.lockedUsdOffset).toBeCloseTo(75000, 2);

    const summary = createSummaryFixture({
      initialPriceUsd: 60000,
      finalPriceUsd: 50000,
      initialUsd: 60000,
      finalWithTradeCoin: 1.0,
      finalWithTradeUsd: 50000,
    });
    const openNotice: OpenInversePositionsNotice = {
      ...createEmptyOpenNotice(),
      count: 1,
      totalNotionalUsd: 75000,
      totalProtectedUsd: 75000,
      items: [item],
    };

    const metrics = computeHedgeExecutiveMetrics({ summary, openPositionsNotice: openNotice });
    // Target USD = 60,000 => -0.5 * P + 75,000 = 60,000 => P = 30,000
    expect(metrics.breakEvenWithOpen.status).toBe('reachable-inverse');
    expect(metrics.breakEvenWithOpen.priceUsd).toBeCloseTo(30000, 2);
  });

  it('flags coin margin depletion when leveraged losses exceed collateral in playground', () => {
    const summary = createSummaryFixture({
      finalPriceUsd: 50000,
      finalWithTradeCoin: 1.0,
      finalWithTradeUsd: 50000,
    });
    // 2x long at 50k: slope = 1 + 2 = 3, lockedUsd = -100,000 => equity hits 0 coin at 33,333.33
    const longItem = makeOpenPositionItem({
      id: 'pos-long',
      side: 'long',
      sizeCoin: 2.0,
      notionalUsd: 100000,
      protectedUsd: 0,
      leverage: 2,
    });
    const openNotice: OpenInversePositionsNotice = {
      ...createEmptyOpenNotice(),
      count: 1,
      items: [longItem],
    };

    const metrics = computeHedgeExecutiveMetrics({ summary, openPositionsNotice: openNotice });
    const sim = simulateHedgeFuturePrice({
      metrics,
      targetPriceUsd: 30000,
      includeOpenPositions: true,
    });

    expect(sim.isValid).toBe(true);
    expect(sim.isCoinDepleted).toBe(true);
    expect(sim.projectedWithHedgeCoin).toBe(0);
    expect(sim.projectedWithHedgeUsd).toBe(0);
  });

  it('handles missing initialUsd gracefully without producing NaN', () => {
    const summary = createSummaryFixture({
      initialPriceUsd: null,
      initialUsd: null,
      finalPriceUsd: null,
      finalWithTradeUsd: null,
      finalHoldUsd: null,
      alphaUsd: null,
      alphaUsdPct: null,
    });

    const metrics = computeHedgeExecutiveMetrics({
      summary,
      openPositionsNotice: createEmptyOpenNotice(),
    });

    expect(metrics.breakEvenRealized.status).toBe('unavailable');
    expect(metrics.breakEvenRealized.priceUsd).toBeNull();
    expect(metrics.realized.verdictTier).toBe('very-good');
  });
});
