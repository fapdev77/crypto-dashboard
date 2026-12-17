import { describe, it, expect, beforeEach } from 'vitest';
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
});
