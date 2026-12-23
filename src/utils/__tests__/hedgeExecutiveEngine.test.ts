import { describe, it, expect } from 'vitest';
import {
  buildHedgeScenarioMatrix,
  classifyAlphaVerdictTier,
  computeActualShortCoverage,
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
        signedNetCoin: 1.0,
        signedNetUsd: 50000,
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
    expect(metrics.isLongOnly).toBe(true);
    expect(metrics.isNetLong).toBe(true);
    expect(metrics.netShortProtectedUsd).toBe(0);
    expect(metrics.actualRawShortCoveragePct).toBe(0);
    expect(metrics.theoreticalDepletionPriceUsd).toBeCloseTo(100000 / 3, 2);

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

  it('computes dual-side Hedge Mode net vs gross protection and flags over-hedged Short', () => {
    const shortLeg = makeOpenPositionItem({
      id: 'short-30k',
      side: 'short',
      sizeCoin: 0.6,
      notionalUsd: 30000,
      protectedUsd: 29500, // deliberately differs from mark notional to verify protectedUsd is used
      entryPrice: 49166.67,
      markPrice: 50000,
    });
    const longLeg = makeOpenPositionItem({
      id: 'long-20k',
      side: 'long',
      sizeCoin: 0.4,
      notionalUsd: 20000,
      protectedUsd: 0,
      entryPrice: 50000,
      markPrice: 50000,
    });
    const summary = createSummaryFixture({
      finalPriceUsd: 50000,
      finalWithTradeCoin: 1.0,
      finalWithTradeUsd: 50000,
    });

    const dualNetShortNotice: OpenInversePositionsNotice = {
      ...createEmptyOpenNotice(),
      count: 2,
      shortGroup: {
        side: 'short',
        count: 1,
        sizeCoin: 0.6,
        notionalUsd: 30000,
        protectedUsd: 29500,
        unrealizedPnlCoin: 0,
        unrealizedPnlUsd: 0,
        items: [shortLeg],
      },
      longGroup: {
        side: 'long',
        count: 1,
        sizeCoin: 0.4,
        notionalUsd: 20000,
        protectedUsd: 0,
        unrealizedPnlCoin: 0,
        unrealizedPnlUsd: 0,
        items: [longLeg],
      },
      items: [shortLeg, longLeg],
    };

    const dualMetrics = computeHedgeExecutiveMetrics({
      summary,
      openPositionsNotice: dualNetShortNotice,
    });
    expect(dualMetrics.isHedgeModeDualSide).toBe(true);
    expect(dualMetrics.isNetShort).toBe(true);
    expect(dualMetrics.isLongOnly).toBe(false);
    expect(dualMetrics.grossShortProtectedUsd).toBe(29500);
    expect(dualMetrics.openShortProtectedUsd).toBe(29500);
    expect(dualMetrics.netShortProtectedUsd).toBeCloseTo(10000, 2);
    expect(dualMetrics.theoreticalDepletionPriceUsd).toBeNull();

    // Flip sizes: Short $20k + Long $30k => Net Long $10k
    const short20k = { ...shortLeg, sizeCoin: 0.4, notionalUsd: 20000, protectedUsd: 20000 };
    const long30k = { ...longLeg, sizeCoin: 0.6, notionalUsd: 30000 };
    const dualNetLongMetrics = computeHedgeExecutiveMetrics({
      summary,
      openPositionsNotice: {
        ...dualNetShortNotice,
        shortGroup: { ...dualNetShortNotice.shortGroup, sizeCoin: 0.4, notionalUsd: 20000, protectedUsd: 20000, items: [short20k] },
        longGroup: { ...dualNetShortNotice.longGroup, sizeCoin: 0.6, notionalUsd: 30000, items: [long30k] },
        items: [short20k, long30k],
      },
    });
    expect(dualNetLongMetrics.isHedgeModeDualSide).toBe(true);
    expect(dualNetLongMetrics.isNetLong).toBe(true);
    expect(dualNetLongMetrics.netShortProtectedUsd).toBe(0);
    expect(dualNetLongMetrics.netLongExposureUsd).toBeCloseTo(10000, 2);
    // slope = 1.0 - 0.4 + 0.6 = 1.2 BTC; lockedUsd = -10,000 => depletion = 10,000 / 1.2 = 8,333.33
    expect(dualNetLongMetrics.theoreticalDepletionPriceUsd).toBeCloseTo(10000 / 1.2, 2);

    // Over-hedged Short: 1.5 BTC Short ($75k) on 1.0 BTC ($50k) => 150%
    const overShort = makeOpenPositionItem({
      id: 'short-75k',
      side: 'short',
      sizeCoin: 1.5,
      notionalUsd: 75000,
      protectedUsd: 75000,
    });
    const overMetrics = computeHedgeExecutiveMetrics({
      summary,
      openPositionsNotice: {
        ...createEmptyOpenNotice(),
        count: 1,
        shortGroup: {
          side: 'short',
          count: 1,
          sizeCoin: 1.5,
          notionalUsd: 75000,
          protectedUsd: 75000,
          unrealizedPnlCoin: 0,
          unrealizedPnlUsd: 0,
          items: [overShort],
        },
        items: [overShort],
      },
    });
    expect(overMetrics.isOverHedgedShort).toBe(true);
    expect(overMetrics.actualRawShortCoveragePct).toBeCloseTo(150, 2);
    expect(overMetrics.theoreticalDepletionPriceUsd).toBeNull();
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

describe('custom short coverage (0%-100%) & scenario matrix', () => {
  it('reproduces exact inverse scenario matrix values for 20% protected short coverage', () => {
    const summary = createSummaryFixture({
      initialPriceUsd: 50000,
      finalPriceUsd: 50000,
      assetPriceChangePct: 0,
      initialCoin: 1.0,
      finalWithTradeCoin: 1.0,
      finalHoldCoin: 1.0,
      initialUsd: 50000,
      finalWithTradeUsd: 50000,
      finalHoldUsd: 50000,
      alphaCoin: 0,
      alphaCoinPct: 0,
      alphaUsd: 0,
      alphaUsdPct: 0,
    });

    const metrics = computeHedgeExecutiveMetrics({
      summary,
      openPositionsNotice: createEmptyOpenNotice(),
    });

    const rows = buildHedgeScenarioMatrix({
      metrics,
      includeOpenPositions: false,
      customShortCoveragePct: 20,
      simulatedPriceUsd: 50000,
    });

    expect(rows).toHaveLength(7);
    const down30 = rows.find((r) => r.scenarioPct === -30)!;
    expect(down30.priceUsd).toBeCloseTo(35000, 2);
    expect(down30.hedgeUsd).toBeCloseTo(38000, 2);
    expect(down30.hedgeUsdPct).toBeCloseTo(-24, 2);
    expect(down30.hedgeCoin).toBeCloseTo(38000 / 35000, 6);
    expect(down30.holdUsd).toBeCloseTo(35000, 2);
    expect(down30.holdUsdPct).toBeCloseTo(-30, 2);
    expect(down30.hedgeEffectUsd).toBeCloseTo(3000, 2);

    const flat = rows.find((r) => r.scenarioPct === 0)!;
    expect(flat.isCurrent).toBe(true);
    expect(flat.hedgeUsd).toBeCloseTo(50000, 2);
    expect(flat.hedgeEffectUsd).toBeCloseTo(0, 2);

    const up20 = rows.find((r) => r.scenarioPct === 20)!;
    expect(up20.priceUsd).toBeCloseTo(60000, 2);
    expect(up20.hedgeUsd).toBeCloseTo(58000, 2);
    expect(up20.hedgeUsdPct).toBeCloseTo(16, 2);
    expect(up20.hedgeCoin).toBeCloseTo(58000 / 60000, 6);
    expect(up20.hedgeEffectUsd).toBeCloseTo(-2000, 2);
  });

  it('locks exact USD equity at 100% custom short and matches Hold at 0% custom short', () => {
    const summary = createSummaryFixture({
      initialPriceUsd: 50000,
      finalPriceUsd: 50000,
      initialCoin: 1.0,
      finalWithTradeCoin: 1.0,
      finalHoldCoin: 1.0,
      initialUsd: 50000,
      finalWithTradeUsd: 50000,
      finalHoldUsd: 50000,
      alphaCoin: 0,
      alphaCoinPct: 0,
      alphaUsd: 0,
      alphaUsdPct: 0,
    });
    const metrics = computeHedgeExecutiveMetrics({
      summary,
      openPositionsNotice: createEmptyOpenNotice(),
    });

    const fullHedgeDrop = simulateHedgeFuturePrice({
      metrics,
      targetPriceUsd: 25000,
      includeOpenPositions: false,
      customShortCoveragePct: 100,
    });
    expect(fullHedgeDrop.projectedWithHedgeUsd).toBeCloseTo(50000, 2);
    expect(fullHedgeDrop.projectedWithHedgeCoin).toBeCloseTo(2.0, 6);
    expect(fullHedgeDrop.appliedShortCoveragePct).toBe(100);

    const unhedgedDrop = simulateHedgeFuturePrice({
      metrics,
      targetPriceUsd: 25000,
      includeOpenPositions: false,
      customShortCoveragePct: 0,
    });
    expect(unhedgedDrop.projectedWithHedgeUsd).toBeCloseTo(25000, 2);
    expect(unhedgedDrop.projectedWithHedgeCoin).toBeCloseTo(1.0, 6);
    expect(unhedgedDrop.projectedAlphaUsd).toBeCloseTo(0, 2);
  });

  it('computes actual short coverage percentage and inserts current/simulated rows when off-preset', () => {
    const item = makeOpenPositionItem({
      sizeCoin: 0.5,
      notionalUsd: 25000,
      protectedUsd: 25000,
    });
    const openNotice: OpenInversePositionsNotice = {
      ...createEmptyOpenNotice(),
      count: 1,
      totalNotionalUsd: 25000,
      totalProtectedUsd: 25000,
      items: [item],
    };
    const summary = createSummaryFixture({
      initialPriceUsd: 50000,
      finalPriceUsd: 52500, // +5% (not on 10% preset grid)
      finalWithTradeCoin: 1.0,
      finalWithTradeUsd: 52500,
    });

    const metrics = computeHedgeExecutiveMetrics({ summary, openPositionsNotice: openNotice });
    const coverage = computeActualShortCoverage(metrics, true);
    // 25,000 / 52,500 = 47.62% -> rounds to 48%
    expect(coverage.pct).toBe(48);
    expect(coverage.protectedUsd).toBeCloseTo(25000, 2);

    const rows = buildHedgeScenarioMatrix({
      metrics,
      includeOpenPositions: true,
      simulatedPriceUsd: 57500, // +15% (not on preset grid)
    });
    expect(rows).toHaveLength(9);
    expect(rows.some((r) => r.isCurrent && Math.abs(r.priceUsd - 52500) < 0.01)).toBe(true);
    expect(rows.some((r) => r.isSimulated && Math.abs(r.priceUsd - 57500) < 0.01)).toBe(true);
  });
});
