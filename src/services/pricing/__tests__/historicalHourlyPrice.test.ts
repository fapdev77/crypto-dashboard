import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const mockHybridFetch = vi.fn();
const mockGetUsdPrice = vi.fn();

vi.mock('../../../utils/proxyFetch', () => ({
  hybridFetch: (...args: unknown[]) => mockHybridFetch(...args),
}));

vi.mock('../usdPrice', () => ({
  getUsdPrice: (...args: unknown[]) => mockGetUsdPrice(...args),
}));

import {
  ONE_HOUR_MS,
  clearHistoricalDailyPriceCache,
  enumerateUtcHourKeys,
  fetchHistoricalHourlyPrices,
  formatUtcHourDateTimeLabel,
  toUtcHourKey,
} from '../historicalDailyPrice';

describe('historicalDailyPrice (1H UTC hourly candles)', () => {
  beforeEach(() => {
    clearHistoricalDailyPriceCache();
    mockHybridFetch.mockReset();
    mockGetUsdPrice.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('formats and enumerates UTC hour keys strictly in UTC-0', () => {
    const startMs = Date.parse('2026-12-17T00:00:00Z');
    const endMs = Date.parse('2026-12-17T03:45:00Z');

    expect(toUtcHourKey(endMs)).toBe('2026-12-17T03:00Z');
    expect(formatUtcHourDateTimeLabel(endMs)).toBe('2026-12-17 03:00');
    expect(enumerateUtcHourKeys(startMs, endMs)).toEqual([
      '2026-12-17T00:00Z',
      '2026-12-17T01:00Z',
      '2026-12-17T02:00Z',
      '2026-12-17T03:00Z',
    ]);
  });

  it('generates continuous deterministic 1H simulation candles with opening anchor price', async () => {
    const dayStartMidnightMs = Date.parse('2026-12-17T00:00:00Z');
    const endTimeMs = dayStartMidnightMs + 5 * ONE_HOUR_MS + 1000;

    const result = await fetchHistoricalHourlyPrices({
      coin: 'BTC',
      dayStartMidnightMs,
      endTimeMs,
      isSimulation: true,
      simulationAnchorPricesByHour: {
        '2026-12-17T02:00Z': 45200,
      },
    });

    expect(result.sourceUsed).toBe('simulation');
    expect(result.missingHourKeys).toEqual([]);
    expect(Object.keys(result.pricesByHour)).toHaveLength(6);
    expect(result.pricesByHour['2026-12-17T02:00Z'].close).toBe(45200);
    expect(result.openingAnchorPriceUsd).not.toBeNull();
    expect(result.openingAnchorPriceUsd!).toBeGreaterThan(0);
  });

  it('caches unconfirmed past hourly candles for 60s and refetches after TTL expires', async () => {
    vi.useFakeTimers();
    const baseNow = Date.parse('2026-12-22T02:15:00Z');
    vi.setSystemTime(baseNow);

    const dayStartMidnightMs = Date.parse('2026-12-22T00:00:00Z');
    const prevHourMs = dayStartMidnightMs - ONE_HOUR_MS;
    const hour0Ms = dayStartMidnightMs;
    const hour1Ms = dayStartMidnightMs + ONE_HOUR_MS;

    const okxConfirmFlag = { value: '0' };
    mockHybridFetch.mockImplementation(async (url: string) => {
      if (url.includes('okx.com')) {
        return {
          code: '0',
          data: [
            [String(hour1Ms), '90100', '90200', '90000', '90150', '1', '1', '1', okxConfirmFlag.value],
            [String(hour0Ms), '90000', '90150', '89950', '90100', '1', '1', '1', '1'],
            [String(prevHourMs), '89900', '90050', '89850', '90000', '1', '1', '1', '1'],
          ],
        };
      }
      return { retCode: 0, result: { list: [] } };
    });

    const first = await fetchHistoricalHourlyPrices({
      coin: 'BTC',
      dayStartMidnightMs,
      endTimeMs: hour1Ms,
      preferredExchange: 'okx',
    });

    expect(first.sourceUsed).toBe('okx');
    expect(first.pricesByHour['2026-12-22T01:00Z'].isConfirmed).toBe(false);
    const callsAfterFirst = mockHybridFetch.mock.calls.length;

    // Immediate refetch within 60s TTL should hit cache without calling hybridFetch again
    vi.setSystemTime(baseNow + 30_000);
    const second = await fetchHistoricalHourlyPrices({
      coin: 'BTC',
      dayStartMidnightMs,
      endTimeMs: hour1Ms,
      preferredExchange: 'okx',
    });

    expect(second.pricesByHour['2026-12-22T01:00Z'].close).toBe(90150);
    expect(mockHybridFetch.mock.calls.length).toBe(callsAfterFirst);

    // After 60s TTL expires, unconfirmed past candle is refetched and promoted once confirmed
    okxConfirmFlag.value = '1';
    vi.setSystemTime(baseNow + 61_000);
    const third = await fetchHistoricalHourlyPrices({
      coin: 'BTC',
      dayStartMidnightMs,
      endTimeMs: hour1Ms,
      preferredExchange: 'okx',
    });

    expect(third.pricesByHour['2026-12-22T01:00Z'].isConfirmed).toBe(true);
    expect(mockHybridFetch.mock.calls.length).toBeGreaterThan(callsAfterFirst);
  });

  it('skips secondary exchange cascade when only the open current UTC hour is pending and caches ticker fallback', async () => {
    vi.useFakeTimers();
    const baseNow = Date.parse('2026-12-22T02:20:00Z');
    vi.setSystemTime(baseNow);

    const dayStartMidnightMs = Date.parse('2026-12-22T00:00:00Z');
    const prevHourMs = dayStartMidnightMs - ONE_HOUR_MS;
    const hour0Ms = dayStartMidnightMs;
    const hour1Ms = dayStartMidnightMs + ONE_HOUR_MS;
    const hour2Ms = dayStartMidnightMs + 2 * ONE_HOUR_MS;

    mockHybridFetch.mockImplementation(async (url: string) => {
      if (url.includes('api.bybit.com')) {
        return {
          retCode: 0,
          result: {
            list: [
              [String(hour1Ms), '91100', '91300', '91000', '91200'],
              [String(hour0Ms), '91000', '91200', '90900', '91100'],
              [String(prevHourMs), '90800', '91050', '90750', '91000'],
            ],
          },
        };
      }
      throw new Error(`Secondary exchange should not be called: ${url}`);
    });
    mockGetUsdPrice.mockResolvedValue(91450);

    const first = await fetchHistoricalHourlyPrices({
      coin: 'BTC',
      dayStartMidnightMs,
      endTimeMs: hour2Ms,
      preferredExchange: 'bybit',
    });

    expect(first.sourceUsed).toBe('bybit');
    expect(first.missingHourKeys).toEqual([]);
    expect(first.pricesByHour['2026-12-22T02:00Z'].close).toBe(91450);
    expect(first.pricesByHour['2026-12-22T02:00Z'].isConfirmed).toBe(false);
    expect(mockHybridFetch).toHaveBeenCalledTimes(1);
    expect(mockHybridFetch.mock.calls[0][0]).toContain('api.bybit.com');
    expect(mockGetUsdPrice).toHaveBeenCalledTimes(1);

    // Immediate refetch within 60s TTL serves the cached ticker candle without refetching
    vi.setSystemTime(baseNow + 20_000);
    const second = await fetchHistoricalHourlyPrices({
      coin: 'BTC',
      dayStartMidnightMs,
      endTimeMs: hour2Ms,
      preferredExchange: 'bybit',
    });

    expect(second.pricesByHour['2026-12-22T02:00Z'].close).toBe(91450);
    expect(mockHybridFetch).toHaveBeenCalledTimes(1);
    expect(mockGetUsdPrice).toHaveBeenCalledTimes(1);

    // Explicit manual refresh bypasses the 60s open-hour cache and picks up the latest price
    mockGetUsdPrice.mockResolvedValue(91600);
    const refreshed = await fetchHistoricalHourlyPrices({
      coin: 'BTC',
      dayStartMidnightMs,
      endTimeMs: hour2Ms,
      preferredExchange: 'bybit',
      bypassLiveCache: true,
    });

    expect(refreshed.pricesByHour['2026-12-22T02:00Z'].close).toBe(91600);
    expect(mockHybridFetch).toHaveBeenCalledTimes(2);
    expect(mockGetUsdPrice).toHaveBeenCalledTimes(2);
  });
});

