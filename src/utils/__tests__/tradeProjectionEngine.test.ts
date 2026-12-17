import { describe, expect, it } from 'vitest';
import {
  buildProjectedTradeGroups,
  computeSlicePnl,
  createSampleComplexScenario,
} from '../tradeProjectionEngine';
import { UnifiedOrder, UnifiedPosition } from '../../types';
import { BalanceItem } from '../../store/balancesStore';

describe('tradeProjectionEngine', () => {
  it('computes exact Inverse short PnL in margin coin and USD at exit price', () => {
    // Short $15,000 USD at $15,000 entry (= 1 BTC), TP at $5,000 -> +2.0 BTC (+$10,000 at $5,000)
    const tp = computeSlicePnl({
      isInverse: true,
      side: 'short',
      entryPrice: 15000,
      exitPrice: 5000,
      coinQty: 1,
      notionalUsd: 15000,
    });
    expect(tp.pnlMarginCcy).toBeCloseTo(2.0, 6);
    expect(tp.pnlUsdAtExit).toBeCloseTo(10000, 2);

    // SL at $21,000 -> 15000 * (1/21000 - 1/15000) = -0.285714 BTC (-$6,000 at $21,000)
    const sl = computeSlicePnl({
      isInverse: true,
      side: 'short',
      entryPrice: 15000,
      exitPrice: 21000,
      coinQty: 1,
      notionalUsd: 15000,
    });
    expect(sl.pnlMarginCcy).toBeCloseTo(-0.285714, 5);
    expect(sl.pnlUsdAtExit).toBeCloseTo(-6000, 2);
  });

  it('projects pending 10-order BTC inverse short ladder with TP and SL against margin wallet balance', () => {
    const orders: UnifiedOrder[] = [];
    for (let i = 0; i < 10; i++) {
      const price = 10000 + i * 1000;
      orders.push({
        id: `ord-${i}`,
        exchangeOrderId: `ext-${i}`,
        connectionId: 'conn-1',
        exchange: 'bybit',
        label: 'Main Bybit',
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
        reduceOnly: false,
        createdTime: 1000 + i,
        updatedTime: 1000 + i,
      });
    }

    orders.push(
      {
        id: 'ord-tp',
        exchangeOrderId: 'ext-tp',
        connectionId: 'conn-1',
        exchange: 'bybit',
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
        executionScope: 'FULL_POSITION',
        closeFraction: 1,
        reduceOnly: true,
        createdTime: 2000,
        updatedTime: 2000,
      },
      {
        id: 'ord-sl',
        exchangeOrderId: 'ext-sl',
        connectionId: 'conn-1',
        exchange: 'bybit',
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
        executionScope: 'FULL_POSITION',
        closeFraction: 1,
        reduceOnly: true,
        createdTime: 2001,
        updatedTime: 2001,
      }
    );

    const balances: BalanceItem[] = [
      {
        id: 'conn-1-BTC',
        connectionId: 'conn-1',
        exchange: 'bybit',
        label: 'Main Bybit',
        ccy: 'BTC',
        amount: 1.0,
        usdValue: 14500,
      },
    ];

    const groups = buildProjectedTradeGroups({
      positions: [],
      orders,
      balances,
    });

    expect(groups).toHaveLength(1);
    const btc = groups[0];
    expect(btc.kind).toBe('PENDING');
    expect(btc.isInverse).toBe(true);
    expect(btc.marginCcy).toBe('BTC');
    expect(btc.projectedNotionalUsd).toBe(15000);
    expect(btc.projectedAvgEntry).toBeGreaterThan(13500);
    expect(btc.projectedAvgEntry).toBeLessThan(15000);
    expect(btc.tpOutcome.available).toBe(true);
    expect(btc.tpOutcome.targetPrice).toBe(5000);
    expect(btc.tpOutcome.finalBalanceMarginCcy).toBeGreaterThan(1.0);
    expect(btc.slOutcome.available).toBe(true);
    expect(btc.slOutcome.targetPrice).toBe(21000);
    expect(btc.slOutcome.pnlMarginCcy).toBeLessThan(0);
    expect(btc.slOutcome.finalBalanceMarginCcy).toBeLessThan(1.0);
  });

  it('tracks intermediate partial TP, stop-open scale-in, and What-If overrides on active linear positions', () => {
    const pos: UnifiedPosition = {
      id: 'pos-eth',
      connectionId: 'conn-okx',
      exchange: 'okx',
      label: 'OKX Main',
      symbol: 'ETH-USDT-SWAP',
      baseCoin: 'ETH',
      quoteCoin: 'USDT',
      ccy: 'USDT',
      side: 'long',
      size: 2,
      notionalUsd: 6000,
      entryPrice: 3000,
      markPrice: 3200,
      unrealizedPnl: 400,
      realizedPnl: 0,
      leverage: 10,
      tp: 4000,
      sl: 2800,
      instrumentType: 'PERP',
    };

    const orders: UnifiedOrder[] = [
      {
        id: 'stop-open-1',
        exchangeOrderId: 'so-1',
        connectionId: 'conn-okx',
        exchange: 'okx',
        symbol: 'ETH-USDT-SWAP',
        category: 'PERP',
        side: 'buy',
        positionSide: 'long',
        type: 'CONDITIONAL',
        status: 'UNTRIGGERED',
        price: 3400,
        triggerPrice: 3400,
        avgPrice: 0,
        qty: 2,
        filledQty: 0,
        reduceOnly: false,
        createdTime: 100,
        updatedTime: 100,
      },
      {
        id: 'partial-tp-1',
        exchangeOrderId: 'ptp-1',
        connectionId: 'conn-okx',
        exchange: 'okx',
        symbol: 'ETH-USDT-SWAP',
        category: 'PERP',
        side: 'sell',
        positionSide: 'long',
        type: 'TP',
        status: 'UNTRIGGERED',
        price: 3600,
        triggerPrice: 3600,
        avgPrice: 0,
        qty: 2,
        filledQty: 0,
        executionScope: 'PARTIAL',
        closeFraction: 0.5,
        reduceOnly: true,
        createdTime: 101,
        updatedTime: 101,
      },
    ];

    const balances: BalanceItem[] = [
      {
        id: 'conn-okx-USDT',
        connectionId: 'conn-okx',
        exchange: 'okx',
        label: 'OKX Main',
        ccy: 'USDT',
        amount: 5000,
        usdValue: 5000,
      },
    ];

    const groups = buildProjectedTradeGroups({
      positions: [pos],
      orders,
      balances,
    });

    expect(groups).toHaveLength(1);
    const eth = groups[0];
    expect(eth.kind).toBe('ACTIVE');
    // 2 ETH @ 3000 + 2 ETH @ 3400 = 4 ETH @ 3200 avg
    expect(eth.projectedCoinQty).toBeCloseTo(4, 6);
    expect(eth.projectedAvgEntry).toBeCloseTo(3200, 2);
    // Upside path: 3400 (stop-open -> 4 ETH @ 3200) -> 3600 (partial TP 50% -> closes 2 ETH for +800) -> 4000 (full TP -> closes 2 ETH for +1600)
    expect(eth.upsidePath.length).toBe(3);
    expect(eth.tpOutcome.pnlMarginCcy).toBeCloseTo(2400, 2);
    expect(eth.tpOutcome.finalBalanceMarginCcy).toBeCloseTo(7400, 2);
    // Downside path: 2800 (SL on 2 ETH @ 3000 -> -400)
    expect(eth.slOutcome.pnlMarginCcy).toBeCloseTo(-400, 2);
    expect(eth.slOutcome.finalBalanceMarginCcy).toBeCloseTo(4600, 2);
  });

  it('builds valid sample complex scenario with both active and pending trades', () => {
    const sample = createSampleComplexScenario();
    const groups = buildProjectedTradeGroups({
      positions: sample.positions,
      orders: sample.orders,
      balances: sample.balances,
    });
    expect(groups.some(g => g.kind === 'ACTIVE')).toBe(true);
    expect(groups.some(g => g.kind === 'PENDING')).toBe(true);
  });
});
