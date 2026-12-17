import { describe, it, expect } from 'vitest';
import type { BybitTransactionLogEntry, BitgetTransactionLogEntry, OkxTransactionLogEntry, UnifiedPosition } from '../../types';
import type {
  DailyUtcPriceCandle,
  HourlyUtcPriceCandle,
} from '../../services/pricing/historicalDailyPrice';
import { ONE_DAY_MS } from '../dateTimeHelper';
import {
  normalizeEntriesForHedgePerformance,
  computeHedgePerformance,
  getAvailableCoinMAssets,
  isCoinMOperationalEntry,
  type HedgePerformanceFilters,
} from '../hedgePerformanceEngine';

function makeDailyPrices(entries: Array<[string, number]>): Record<string, DailyUtcPriceCandle> {
  const out: Record<string, DailyUtcPriceCandle> = {};
  entries.forEach(([dateKey, close]) => {
    out[dateKey] = {
      dateKey,
      timestamp: Date.parse(`${dateKey}T00:00:00.000Z`),
      open: close,
      high: close,
      low: close,
      close,
      source: 'bybit',
      isConfirmed: true,
    };
  });
  return out;
}

function makeHourlyPrices(
  dayKey: string,
  entries: Array<[number, number, number?]>
): Record<string, HourlyUtcPriceCandle> {
  const out: Record<string, HourlyUtcPriceCandle> = {};
  entries.forEach(([hour, close, open]) => {
    const hh = String(hour).padStart(2, '0');
    const hourKey = `${dayKey}T${hh}:00Z`;
    out[hourKey] = {
      hourKey,
      dateTimeLabel: `${dayKey} ${hh}:00`,
      timestamp: Date.parse(hourKey),
      open: open ?? close,
      high: close,
      low: close,
      close,
      source: 'bybit',
      isConfirmed: true,
    };
  });
  return out;
}

function makeBybitInverseTx(overrides: Partial<BybitTransactionLogEntry>): BybitTransactionLogEntry {
  return {
    id: `tx-${Math.random()}`,
    connectionId: 'bybit-1',
    exchange: 'bybit',
    label: 'Bybit Main',
    rawId: 'raw-1',
    symbol: 'BTCUSD',
    category: 'inverse',
    side: 'Sell',
    transactionTime: Date.parse('2026-12-01T12:00:00Z'),
    type: 'TRADE',
    transSubType: 'Order',
    qty: '5000',
    size: '5000',
    currency: 'BTC',
    tradePrice: '10000',
    funding: '0',
    fee: '0',
    cashFlow: '0',
    change: '0',
    cashBalance: '1',
    feeRate: '0.0006',
    bonusChange: '0',
    tradeId: 't1',
    orderId: 'o1',
    orderLinkId: '',
    raw: {},
    ...overrides,
  };
}

describe('hedgePerformanceEngine', () => {
  const baseFilters: HedgePerformanceFilters = {
    exchange: 'All',
    accountId: 'All',
    coin: 'BTC',
    timePeriod: 'custom',
    customStartDate: '2026-12-01',
    customEndDate: '2026-12-07',
    balanceScope: 'total',
  };

  it('models the canonical 1 BTC @ $10,000 -> 0.5 BTC inverse short stopped at $11,000 scenario accurately', () => {
    const bybitEntries: BybitTransactionLogEntry[] = [
      makeBybitInverseTx({
        id: 'tx-open',
        transactionTime: Date.parse('2026-12-01T10:00:00Z'),
        type: 'TRADE',
        side: 'Sell',
        tradePrice: '10000',
        fee: '0.00025',
        cashFlow: '0',
        change: '-0.00025',
        cashBalance: '0.99975',
      }),
      makeBybitInverseTx({
        id: 'tx-fund',
        transactionTime: Date.parse('2026-12-03T08:00:00Z'),
        type: 'SETTLEMENT',
        side: 'None',
        tradePrice: '10400',
        funding: '0.0004',
        fee: '0',
        cashFlow: '0',
        change: '0.0004',
        cashBalance: '1.00015',
      }),
      makeBybitInverseTx({
        id: 'tx-stop',
        transactionTime: Date.parse('2026-12-07T16:00:00Z'),
        type: 'TRADE',
        side: 'Buy',
        tradePrice: '11000',
        fee: '0.00025',
        cashFlow: '-0.04545455',
        change: '-0.04570455',
        cashBalance: '0.95444545',
      }),
    ];

    const pricesByDate = makeDailyPrices([
      ['2026-11-30', 10000],
      ['2026-12-01', 10100],
      ['2026-12-02', 10250],
      ['2026-12-03', 10400],
      ['2026-12-04', 10600],
      ['2026-12-05', 10750],
      ['2026-12-06', 10900],
      ['2026-12-07', 11000],
    ]);

    const unified = normalizeEntriesForHedgePerformance({
      bybitEntries,
      bitgetEntries: [],
      okxEntries: [],
    });

    const result = computeHedgePerformance({
      unifiedEntries: unified,
      filters: baseFilters,
      pricesByDate,
      nowMs: Date.parse('2026-12-07T20:00:00Z'),
    });

    expect(result.summary.initialCoin).toBeCloseTo(1.0, 8);
    expect(result.summary.initialUsd).toBeCloseTo(10000, 2);
    expect(result.summary.finalHoldCoin).toBeCloseTo(1.0, 8);
    expect(result.summary.finalHoldUsd).toBeCloseTo(11000, 2);

    expect(result.summary.finalWithTradeCoin).toBeCloseTo(0.95444545, 8);
    expect(result.summary.finalWithTradeUsd).toBeCloseTo(0.95444545 * 11000, 2);
    expect(result.summary.finalWithTradeUsd!).toBeGreaterThan(result.summary.initialUsd!);
    expect(result.summary.withTradeUsdChange!).toBeGreaterThan(490);

    expect(result.summary.grossTradePnlCoin).toBeCloseTo(-0.04545455, 8);
    expect(result.summary.tradingFeeCoin).toBeCloseTo(-0.0005, 8);
    expect(result.summary.fundingFeeCoin).toBeCloseTo(0.0004, 8);
    expect(result.summary.alphaCoin).toBeCloseTo(-0.04555455, 8);
    expect(result.summary.alphaUsd).toBeCloseTo(-0.04555455 * 11000, 2);
    expect(result.dailyRows).toHaveLength(7);
  });

  it('adjusts Hold baseline symmetrically on external deposits & withdrawals so Alpha isolates Coin-M performance', () => {
    const bybitEntries: BybitTransactionLogEntry[] = [
      makeBybitInverseTx({
        id: 'tx-dep',
        transactionTime: Date.parse('2026-12-02T09:00:00Z'),
        type: 'DEPOSIT',
        category: '',
        symbol: '',
        side: 'None',
        change: '0.5',
        cashBalance: '1.5',
      }),
      makeBybitInverseTx({
        id: 'tx-win',
        transactionTime: Date.parse('2026-12-05T14:00:00Z'),
        type: 'TRADE',
        side: 'Buy',
        tradePrice: '9000',
        fee: '0.001',
        cashFlow: '0.055',
        change: '0.054',
        cashBalance: '1.554',
      }),
      makeBybitInverseTx({
        id: 'tx-wdr',
        transactionTime: Date.parse('2026-12-06T11:00:00Z'),
        type: 'WITHDRAW',
        category: '',
        symbol: '',
        side: 'None',
        change: '-0.25',
        cashBalance: '1.304',
      }),
    ];

    const pricesByDate = makeDailyPrices([
      ['2026-11-30', 10000],
      ['2026-12-01', 10000],
      ['2026-12-02', 9800],
      ['2026-12-03', 9500],
      ['2026-12-04', 9200],
      ['2026-12-05', 9000],
      ['2026-12-06', 9100],
      ['2026-12-07', 9000],
    ]);

    const unified = normalizeEntriesForHedgePerformance({
      bybitEntries,
      bitgetEntries: [],
      okxEntries: [],
    });

    const result = computeHedgePerformance({
      unifiedEntries: unified,
      filters: baseFilters,
      pricesByDate,
      nowMs: Date.parse('2026-12-07T20:00:00Z'),
    });

    expect(result.summary.initialCoin).toBeCloseTo(1.0, 8);
    expect(result.summary.depositsCoin).toBeCloseTo(0.5, 8);
    expect(result.summary.withdrawalsCoin).toBeCloseTo(0.25, 8);
    expect(result.summary.finalHoldCoin).toBeCloseTo(1.25, 8);
    expect(result.summary.finalWithTradeCoin).toBeCloseTo(1.304, 8);
    expect(result.summary.alphaCoin).toBeCloseTo(0.054, 8);
    expect(result.summary.alphaUsd).toBeCloseTo(0.054 * 9000, 2);
  });

  it('strictly excludes USDT linear and Spot trades while isolating Bitget COIN-FUTURES and OKX -USD-SWAP', () => {
    const bitgetEntries: BitgetTransactionLogEntry[] = [
      {
        id: 'bg-coinm',
        connectionId: 'bitget-1',
        exchange: 'bitget',
        label: 'Bitget 1',
        rawId: 'bg-1',
        symbol: 'BTCUSD',
        category: 'COIN-FUTURES',
        side: 'Sell',
        transactionTime: Date.parse('2026-12-02T10:00:00Z'),
        type: 'CLOSE_SHORT',
        currency: 'BTC',
        fee: '-0.0002',
        cashFlow: '0.01',
        change: '0.0098',
        cashBalance: '0.5098',
        raw: {},
      },
      {
        id: 'bg-usdt',
        connectionId: 'bitget-1',
        exchange: 'bitget',
        label: 'Bitget 1',
        rawId: 'bg-2',
        symbol: 'BTCUSDT',
        category: 'USDT-FUTURES',
        side: 'Buy',
        transactionTime: Date.parse('2026-12-02T11:00:00Z'),
        type: 'CLOSE_LONG',
        currency: 'USDT',
        fee: '-1.5',
        cashFlow: '120',
        change: '118.5',
        cashBalance: '5118.5',
        raw: {},
      },
    ];

    const okxEntries: OkxTransactionLogEntry[] = [
      {
        id: 'okx-inv',
        connectionId: 'okx-1',
        exchange: 'okx',
        label: 'OKX 1',
        rawId: 'okx-1',
        symbol: 'BTC-USD-SWAP',
        category: 'SWAP',
        side: 'None',
        transactionTime: Date.parse('2026-12-03T08:00:00Z'),
        type: 'Funding fee',
        typeCode: '8',
        currency: 'BTC',
        funding: '0.0003',
        fee: '0',
        cashFlow: '0.0003',
        change: '0.0003',
        cashBalance: '0.2003',
        raw: {},
      },
      {
        id: 'okx-spot',
        connectionId: 'okx-1',
        exchange: 'okx',
        label: 'OKX 1',
        rawId: 'okx-2',
        symbol: 'BTC-USDT',
        category: 'SPOT',
        side: 'Buy',
        transactionTime: Date.parse('2026-12-03T09:00:00Z'),
        type: 'Trade',
        typeCode: '2',
        currency: 'BTC',
        fee: '0',
        cashFlow: '0.1',
        change: '0.1',
        cashBalance: '0.3003',
        raw: {},
      },
    ];

    const unified = normalizeEntriesForHedgePerformance({
      bybitEntries: [],
      bitgetEntries,
      okxEntries,
    });

    expect(unified.some((e) => e.exchange === 'bitget' && e.currency === 'BTC' && isCoinMOperationalEntry(e))).toBe(true);
    expect(unified.some((e) => e.currency === 'USDT' && isCoinMOperationalEntry(e))).toBe(false);
    expect(unified.some((e) => e.exchange === 'okx' && e.symbol === 'BTC-USD-SWAP' && isCoinMOperationalEntry(e))).toBe(true);
    expect(unified.some((e) => e.exchange === 'okx' && e.symbol === 'BTC-USDT' && isCoinMOperationalEntry(e))).toBe(false);

    const coins = getAvailableCoinMAssets({ unifiedEntries: unified });
    expect(coins).toEqual(['BTC']);

    const pricesByDate = makeDailyPrices([
      ['2026-11-30', 60000],
      ['2026-12-01', 60000],
      ['2026-12-02', 61000],
      ['2026-12-03', 62000],
      ['2026-12-04', 62500],
      ['2026-12-05', 63000],
      ['2026-12-06', 63500],
      ['2026-12-07', 64000],
    ]);

    const totalScopeRes = computeHedgePerformance({
      unifiedEntries: unified,
      filters: { ...baseFilters, balanceScope: 'total' },
      pricesByDate,
    });
    const coinMScopeRes = computeHedgePerformance({
      unifiedEntries: unified,
      filters: { ...baseFilters, balanceScope: 'coin-m' },
      pricesByDate,
    });

    expect(totalScopeRes.summary.depositsCoin).toBeCloseTo(0.1, 8);
    expect(totalScopeRes.summary.alphaCoin).toBeCloseTo(0.0101, 8);
    expect(coinMScopeRes.summary.depositsCoin).toBeCloseTo(0, 8);
    expect(coinMScopeRes.summary.alphaCoin).toBeCloseTo(0.0101, 8);
  });

  it('surfaces open inverse positions in warning notice without polluting realized ledger curve', () => {
    const openPositions: UnifiedPosition[] = [
      {
        id: 'pos-1',
        connectionId: 'bybit-1',
        exchange: 'bybit',
        label: 'Bybit Main',
        symbol: 'BTCUSD',
        baseCoin: 'BTC',
        quoteCoin: 'USD',
        ccy: 'BTC',
        side: 'short',
        size: 5000,
        notionalUsd: 5000,
        entryPrice: 10000,
        markPrice: 11000,
        unrealizedPnl: -0.04545455,
        realizedPnl: 0,
        leverage: 1,
        instrumentType: 'INVERSE',
      },
    ];

    const pricesByDate = makeDailyPrices([
      ['2026-11-30', 10000],
      ['2026-12-01', 10200],
      ['2026-12-02', 10400],
      ['2026-12-03', 10600],
      ['2026-12-04', 10700],
      ['2026-12-05', 10800],
      ['2026-12-06', 10900],
      ['2026-12-07', 11000],
    ]);

    const result = computeHedgePerformance({
      unifiedEntries: [],
      filters: baseFilters,
      pricesByDate,
      balances: [{ connectionId: 'bybit-1', exchange: 'bybit', ccy: 'BTC', amount: 1, walletBalance: 1 }],
      positions: openPositions,
      nowMs: Date.parse('2026-12-07T18:00:00Z'),
    });

    expect(result.summary.initialCoin).toBeCloseTo(1.0, 8);
    expect(result.summary.finalWithTradeCoin).toBeCloseTo(1.0, 8);
    expect(result.summary.finalWithTradeUsd).toBeCloseTo(11000, 2);

    expect(result.openPositionsNotice.count).toBe(1);
    expect(result.openPositionsNotice.totalNotionalUsd).toBeCloseTo(5000, 2);
    expect(result.openPositionsNotice.totalUnrealizedPnlCoin).toBeCloseTo(-0.04545455, 8);
    expect(result.openPositionsNotice.totalUnrealizedPnlUsd).toBeCloseTo(-0.04545455 * 11000, 2);
    expect(result.openPositionsNotice.shortGroup.count).toBe(1);
    expect(result.openPositionsNotice.longGroup.count).toBe(0);
    expect(result.openPositionsNotice.consolidated.netSide).toBe('short');
    expect(result.openPositionsNotice.consolidated.netNotionalUsd).toBeCloseTo(5000, 2);
  });

  it('groups mixed Short and Long open positions and computes net vs gross consolidated exposure accurately', () => {
    const positions: UnifiedPosition[] = [
      {
        id: 'short-okx',
        connectionId: 'okx-1',
        exchange: 'okx',
        label: 'OKX Main',
        symbol: 'BTC-USD-SWAP',
        baseCoin: 'BTC',
        quoteCoin: 'USD',
        ccy: 'BTC',
        side: 'short',
        size: 0.06,
        notionalUsd: 3000,
        entryPrice: 48000,
        markPrice: 50000,
        unrealizedPnl: -0.0024,
        realizedPnl: 0,
        leverage: 2,
        instrumentType: 'INVERSE',
      },
      {
        id: 'short-bybit',
        connectionId: 'bybit-1',
        exchange: 'bybit',
        label: 'Bybit Main',
        symbol: 'BTCUSD',
        baseCoin: 'BTC',
        quoteCoin: 'USD',
        ccy: 'BTC',
        side: 'short',
        size: 1672,
        notionalUsd: 1672,
        entryPrice: 49000,
        markPrice: 50000,
        unrealizedPnl: -0.0006,
        realizedPnl: 0,
        leverage: 1,
        instrumentType: 'INVERSE',
      },
      {
        id: 'long-okx',
        connectionId: 'okx-1',
        exchange: 'okx',
        label: 'OKX Sub',
        symbol: 'BTC-USD-261226',
        baseCoin: 'BTC',
        quoteCoin: 'USD',
        ccy: 'BTC',
        side: 'long',
        size: 0.03,
        notionalUsd: 1500,
        entryPrice: 45000,
        markPrice: 50000,
        unrealizedPnl: 0.00493823,
        realizedPnl: 0,
        leverage: 3,
        instrumentType: 'INVERSE',
      },
    ];

    const result = computeHedgePerformance({
      unifiedEntries: [],
      filters: baseFilters,
      pricesByDate: makeDailyPrices([
        ['2026-11-30', 48000],
        ['2026-12-01', 49000],
        ['2026-12-07', 50000],
      ]),
      balances: [{ connectionId: 'okx-1', exchange: 'okx', ccy: 'BTC', amount: 0.5, walletBalance: 0.5 }],
      positions,
      nowMs: Date.parse('2026-12-07T18:00:00Z'),
    });

    const notice = result.openPositionsNotice;
    expect(notice.count).toBe(3);

    expect(notice.shortGroup.count).toBe(2);
    expect(notice.shortGroup.notionalUsd).toBeCloseTo(4672, 2);
    expect(notice.shortGroup.protectedUsd).toBeCloseTo(4672, 2);
    expect(notice.shortGroup.sizeCoin).toBeCloseTo(4672 / 50000, 8);
    expect(notice.shortGroup.unrealizedPnlCoin).toBeCloseTo(-0.003, 8);

    expect(notice.longGroup.count).toBe(1);
    expect(notice.longGroup.notionalUsd).toBeCloseTo(1500, 2);
    expect(notice.longGroup.protectedUsd).toBe(0);
    expect(notice.longGroup.sizeCoin).toBeCloseTo(1500 / 50000, 8);
    expect(notice.longGroup.unrealizedPnlCoin).toBeCloseTo(0.00493823, 8);

    expect(notice.consolidated.netSide).toBe('short');
    expect(notice.consolidated.netNotionalUsd).toBeCloseTo(3172, 2);
    expect(notice.consolidated.netSizeCoin).toBeCloseTo(3172 / 50000, 8);
    expect(notice.consolidated.grossNotionalUsd).toBeCloseTo(6172, 2);
    expect(notice.consolidated.grossSizeCoin).toBeCloseTo(6172 / 50000, 8);
    expect(notice.consolidated.protectedUsd).toBeCloseTo(4672, 2);
    expect(notice.consolidated.unrealizedPnlCoin).toBeCloseTo(0.00193823, 8);
  });

  it('switches automatically to hourly UTC granularity for single-day Today filter up to current UTC hour', () => {
    const bybitEntries: BybitTransactionLogEntry[] = [
      makeBybitInverseTx({
        id: 'tx-h1',
        transactionTime: Date.parse('2026-12-17T01:15:00Z'),
        type: 'TRADE',
        side: 'Sell',
        tradePrice: '45000',
        fee: '0.0002',
        cashFlow: '0',
        change: '-0.0002',
        cashBalance: '0.9998',
      }),
      makeBybitInverseTx({
        id: 'tx-h3-fund',
        transactionTime: Date.parse('2026-12-17T03:00:00Z'),
        type: 'SETTLEMENT',
        side: 'None',
        tradePrice: '45500',
        funding: '0.0005',
        fee: '0',
        cashFlow: '0',
        change: '0.0005',
        cashBalance: '1.0003',
      }),
    ];

    const pricesByHour = makeHourlyPrices('2026-12-17', [
      [0, 44200, 44000],
      [1, 44800],
      [2, 45100],
      [3, 45500],
      [4, 46000],
    ]);

    const unified = normalizeEntriesForHedgePerformance({
      bybitEntries,
      bitgetEntries: [],
      okxEntries: [],
    });

    const result = computeHedgePerformance({
      unifiedEntries: unified,
      filters: {
        ...baseFilters,
        timePeriod: ONE_DAY_MS,
        customStartDate: undefined,
        customEndDate: undefined,
      },
      pricesByDate: {},
      pricesByHour,
      openingAnchorPriceUsd: 44000,
      nowMs: Date.parse('2026-12-17T04:22:00Z'),
    });

    expect(result.summary.granularity).toBe('hourly');
    expect(result.summary.durationDays).toBe(1);
    expect(result.summary.durationHours).toBe(5); // 00:00 .. 04:00 UTC (no future hours)
    expect(result.dailyRows).toHaveLength(5);

    expect(result.dailyRows.map((r) => r.dateLabel)).toEqual(['00:00', '01:00', '02:00', '03:00', '04:00']);
    expect(result.dailyRows[0].dateKey).toBe('2026-12-17 00:00');
    expect(result.dailyRows[0].isTodayPartial).toBe(false);
    expect(result.dailyRows[4].dateKey).toBe('2026-12-17 04:00');
    expect(result.dailyRows[4].isTodayPartial).toBe(true);

    // Hour 01:00 captures the -0.0002 fee trade; Hour 03:00 captures +0.0005 funding
    expect(result.dailyRows[1].tradingFeeCoin).toBeCloseTo(-0.0002, 8);
    expect(result.dailyRows[1].withTradeCoin).toBeCloseTo(0.9998, 8);
    expect(result.dailyRows[3].fundingFeeCoin).toBeCloseTo(0.0005, 8);
    expect(result.dailyRows[3].withTradeCoin).toBeCloseTo(1.0003, 8);

    expect(result.summary.initialPriceUsd).toBe(44000);
    expect(result.summary.finalPriceUsd).toBe(46000);
    expect(result.summary.initialCoin).toBeCloseTo(1.0, 8);
    expect(result.summary.finalHoldCoin).toBeCloseTo(1.0, 8);
    expect(result.summary.finalWithTradeCoin).toBeCloseTo(1.0003, 8);
    expect(result.summary.alphaCoin).toBeCloseTo(0.0003, 8);
    expect(result.summary.alphaUsd).toBeCloseTo(0.0003 * 46000, 2);
  });

  it('produces 24 UTC hours for a past single-day custom range and leaves missing hourly prices unestimated', () => {
    const partialHours: Array<[number, number]> = [];
    for (let h = 0; h < 24; h++) {
      if (h === 12) continue; // missing hour 12:00
      partialHours.push([h, 50000 + h * 10]);
    }
    const pricesByHour = makeHourlyPrices('2026-12-10', partialHours);

    const result = computeHedgePerformance({
      unifiedEntries: [],
      filters: {
        ...baseFilters,
        timePeriod: 'custom',
        customStartDate: '2026-12-10',
        customEndDate: '2026-12-10',
      },
      pricesByDate: {},
      pricesByHour,
      openingAnchorPriceUsd: 49950,
      balances: [{ connectionId: 'bybit-1', exchange: 'bybit', ccy: 'BTC', amount: 0.5, walletBalance: 0.5 }],
      nowMs: Date.parse('2026-12-17T10:00:00Z'),
    });

    expect(result.summary.granularity).toBe('hourly');
    expect(result.summary.durationHours).toBe(24);
    expect(result.dailyRows).toHaveLength(24);
    expect(result.dailyRows.every((r) => r.isTodayPartial === false)).toBe(true);
    expect(result.dailyRows[12].dateKey).toBe('2026-12-10 12:00');
    expect(result.dailyRows[12].priceUsd).toBeNull();
    expect(result.dailyRows[12].withTradeUsd).toBeNull();
    expect(result.summary.hasMissingPrices).toBe(true);
    expect(result.summary.missingPriceDates).toEqual(['2026-12-10 12:00']);
  });
});

