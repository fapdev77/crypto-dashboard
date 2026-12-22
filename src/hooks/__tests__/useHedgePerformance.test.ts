import { describe, it, expect } from 'vitest';
import {
  areTxLogArraysEquivalent,
  floorToUtcHourMs,
} from '../useHedgePerformance';

describe('useHedgePerformance stability helpers', () => {
  it('floors timestamps within the same UTC hour to a single stable boundary', () => {
    const startOfHour = Date.parse('2026-12-22T14:00:00.000Z');
    const oneMsLater = Date.parse('2026-12-22T14:00:00.001Z');
    const endOfHour = Date.parse('2026-12-22T14:59:59.999Z');
    const nextHour = Date.parse('2026-12-22T15:00:00.000Z');

    expect(floorToUtcHourMs(startOfHour)).toBe(startOfHour);
    expect(floorToUtcHourMs(oneMsLater)).toBe(startOfHour);
    expect(floorToUtcHourMs(endOfHour)).toBe(startOfHour);
    expect(floorToUtcHourMs(nextHour)).toBe(nextHour);
  });

  it('treats cloned transaction log arrays with identical fingerprints as equivalent', () => {
    const prev = [
      { transactionTime: 1700000002000, id: 'tx-2', cashFlow: '10.5', pnl: '2.0', fee: '-0.1' },
      { transactionTime: 1700000001000, billId: 'tx-1', change: '-5.0', fillPnl: '0', fee: '-0.05' },
    ];
    const nextCloned = prev.map((entry) => ({ ...entry }));

    expect(areTxLogArraysEquivalent(prev, prev)).toBe(true);
    expect(areTxLogArraysEquivalent(prev, nextCloned)).toBe(true);
  });

  it('detects length and field mutations in transaction log arrays', () => {
    const prev = [
      { transactionTime: 1700000002000, id: 'tx-2', cashFlow: '10.5', pnl: '2.0', fee: '-0.1' },
    ];

    expect(areTxLogArraysEquivalent(prev, [])).toBe(false);
    expect(
      areTxLogArraysEquivalent(prev, [{ ...prev[0], cashFlow: '11.0' }])
    ).toBe(false);
    expect(
      areTxLogArraysEquivalent(prev, [{ ...prev[0], pnl: '3.0' }])
    ).toBe(false);
    expect(
      areTxLogArraysEquivalent(prev, [{ ...prev[0], fee: '-0.2' }])
    ).toBe(false);
    expect(
      areTxLogArraysEquivalent(prev, [{ ...prev[0], id: 'tx-99' }])
    ).toBe(false);
    expect(
      areTxLogArraysEquivalent(prev, [{ ...prev[0], transactionTime: 1700000003000 }])
    ).toBe(false);
  });
});
