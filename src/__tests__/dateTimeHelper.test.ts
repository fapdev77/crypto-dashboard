import { describe, it, expect } from 'vitest';
import {
  getStartOfTodayInMs,
  getEndOfTodayInMs,
  getStartOfMonthMs,
  getStartOfYearMs,
  getStrictCalendarStartTime,
  parseDateStartOfDay,
  parseDateEndOfDay,
  resolvePeriodDateRange,
  getStartOfTodayUtcMs,
  getEndOfTodayUtcMs,
  getStartOfMonthUtcMs,
  getStartOfYearUtcMs,
  parseDateStartOfDayUtc,
  parseDateEndOfDayUtc,
  resolveUtcPeriodDateRange,
  TIME_PERIOD_OPTIONS,
  ONE_DAY_MS,
  DEFAULT_TIME_PERIOD_MS,
  estimateRequestedPeriodDays,
  formatIsoDateTime,
  formatWeekday,
  formatUtcPeriodSummary,
} from '../utils/dateTimeHelper';
import i18n from '../i18n/config';

describe('dateTimeHelper - Period & Calendar Date Functions', () => {
  // Use a fixed reference date: 2026-10-15 14:30:45.500
  const refDate = new Date(2026, 9, 15, 14, 30, 45, 500);

  it('calculates start of today (00:00:00.000) correctly', () => {
    const startMs = getStartOfTodayInMs(refDate);
    const d = new Date(startMs);
    expect(d.getFullYear()).toBe(2026);
    expect(d.getMonth()).toBe(9); // October
    expect(d.getDate()).toBe(15);
    expect(d.getHours()).toBe(0);
    expect(d.getMinutes()).toBe(0);
    expect(d.getSeconds()).toBe(0);
    expect(d.getMilliseconds()).toBe(0);
  });

  it('calculates end of today (23:59:59.999) correctly', () => {
    const endMs = getEndOfTodayInMs(refDate);
    const d = new Date(endMs);
    expect(d.getFullYear()).toBe(2026);
    expect(d.getMonth()).toBe(9);
    expect(d.getDate()).toBe(15);
    expect(d.getHours()).toBe(23);
    expect(d.getMinutes()).toBe(59);
    expect(d.getSeconds()).toBe(59);
    expect(d.getMilliseconds()).toBe(999);
  });

  it('calculates Month-to-Date (MTD) start correctly as 1st of month 00:00:00.000', () => {
    const mtdStartMs = getStartOfMonthMs(refDate);
    const d = new Date(mtdStartMs);
    expect(d.getFullYear()).toBe(2026);
    expect(d.getMonth()).toBe(9); // October
    expect(d.getDate()).toBe(1);
    expect(d.getHours()).toBe(0);
    expect(d.getMinutes()).toBe(0);
    expect(d.getSeconds()).toBe(0);
    expect(d.getMilliseconds()).toBe(0);
  });

  it('calculates Year-to-Date (YTD) start correctly as Jan 1st 00:00:00.000', () => {
    const ytdStartMs = getStartOfYearMs(refDate);
    const d = new Date(ytdStartMs);
    expect(d.getFullYear()).toBe(2026);
    expect(d.getMonth()).toBe(0); // January
    expect(d.getDate()).toBe(1);
    expect(d.getHours()).toBe(0);
    expect(d.getMinutes()).toBe(0);
    expect(d.getSeconds()).toBe(0);
    expect(d.getMilliseconds()).toBe(0);
  });

  it('calculates strict UTC-0 calendar start for N days (DST-immune)', () => {
    const ONE_DAY_MS = 24 * 60 * 60 * 1000;
    const utcRef = new Date(Date.UTC(2026, 9, 15, 14, 30, 45, 500));
    // 0 or negative returns undefined (All Time)
    expect(getStrictCalendarStartTime(0, utcRef)).toBeUndefined();
    expect(getStrictCalendarStartTime(-1, utcRef)).toBeUndefined();

    // 1 Day (Today): start of today UTC-0
    const start1d = getStrictCalendarStartTime(ONE_DAY_MS, utcRef);
    expect(start1d).toBe(getStartOfTodayUtcMs(utcRef));

    // 7 Days: start of 6 UTC days before today, covering 7 UTC calendar days total
    const start7d = getStrictCalendarStartTime(7 * ONE_DAY_MS, utcRef);
    expect(start7d).toBe(Date.UTC(2026, 9, 9, 0, 0, 0, 0));

    const d7 = new Date(start7d!);
    expect(d7.getUTCDate()).toBe(9); // Oct 15 - 6 = Oct 9
    expect(d7.getUTCHours()).toBe(0);

    // DST transition stability (US Fall Back Nov 1, 2026)
    const dstRef = new Date(Date.UTC(2026, 10, 2, 3, 0, 0, 0));
    expect(getStrictCalendarStartTime(7 * ONE_DAY_MS, dstRef)).toBe(Date.UTC(2026, 9, 27, 0, 0, 0, 0));
  });

  it('parses YYYY-MM-DD into start of day and end of day accurately', () => {
    const start = parseDateStartOfDay('2026-05-10');
    expect(start).not.toBeNull();
    const dStart = new Date(start!);
    expect(dStart.getFullYear()).toBe(2026);
    expect(dStart.getMonth()).toBe(4); // May
    expect(dStart.getDate()).toBe(10);
    expect(dStart.getHours()).toBe(0);
    expect(dStart.getMinutes()).toBe(0);

    const end = parseDateEndOfDay('2026-05-10');
    expect(end).not.toBeNull();
    const dEnd = new Date(end!);
    expect(dEnd.getFullYear()).toBe(2026);
    expect(dEnd.getMonth()).toBe(4);
    expect(dEnd.getDate()).toBe(10);
    expect(dEnd.getHours()).toBe(23);
    expect(dEnd.getMinutes()).toBe(59);
    expect(dEnd.getSeconds()).toBe(59);
    expect(dEnd.getMilliseconds()).toBe(999);

    // Invalid input returns null
    expect(parseDateStartOfDay('')).toBeNull();
    expect(parseDateStartOfDay(undefined)).toBeNull();
    expect(parseDateStartOfDay('not-a-date')).toBeNull();
  });

  describe('resolvePeriodDateRange (standardized UTC-0)', () => {
    const utcRef = new Date(Date.UTC(2026, 9, 15, 14, 30, 45, 500));

    it('returns nulls for All Time (0, "0", "all", undefined)', () => {
      expect(resolvePeriodDateRange(0, undefined, undefined, utcRef)).toEqual({ startTime: null, endTime: null });
      expect(resolvePeriodDateRange('0', undefined, undefined, utcRef)).toEqual({ startTime: null, endTime: null });
      expect(resolvePeriodDateRange('all', undefined, undefined, utcRef)).toEqual({ startTime: null, endTime: null });
      expect(resolvePeriodDateRange(undefined, undefined, undefined, utcRef)).toEqual({ startTime: null, endTime: null });
    });

    it('resolves MTD (Month-to-Date) in UTC-0', () => {
      const res = resolvePeriodDateRange('mtd', undefined, undefined, utcRef);
      expect(res.startTime).toBe(getStartOfMonthUtcMs(utcRef));
      expect(res.endTime).toBe(getEndOfTodayUtcMs(utcRef));
    });

    it('resolves YTD (Year-to-Date) in UTC-0', () => {
      const res = resolvePeriodDateRange('ytd', undefined, undefined, utcRef);
      expect(res.startTime).toBe(getStartOfYearUtcMs(utcRef));
      expect(res.endTime).toBe(getEndOfTodayUtcMs(utcRef));
    });

    it('resolves Custom Date Range with start and end dates in UTC-0', () => {
      const res = resolvePeriodDateRange('custom', '2026-10-01', '2026-10-10', utcRef);
      expect(res.startTime).toBe(parseDateStartOfDayUtc('2026-10-01'));
      expect(res.endTime).toBe(parseDateEndOfDayUtc('2026-10-10'));
      expect(res.startTime!).toBeLessThan(res.endTime!);
    });

    it('normalizes inverted Custom Date Range (start > end) in UTC-0', () => {
      const res = resolvePeriodDateRange('custom', '2026-10-20', '2026-10-05', utcRef);
      expect(res.startTime).toBe(parseDateStartOfDayUtc('2026-10-05'));
      expect(res.endTime).toBe(parseDateEndOfDayUtc('2026-10-20'));
      expect(res.startTime!).toBeLessThan(res.endTime!);
    });

    it('resolves standard numeric ms durations with strict UTC-0 calendar day start', () => {
      const ONE_DAY_MS = 24 * 60 * 60 * 1000;
      const res7d = resolvePeriodDateRange(7 * ONE_DAY_MS, undefined, undefined, utcRef);
      expect(res7d.startTime).toBe(getStrictCalendarStartTime(7 * ONE_DAY_MS, utcRef));
      expect(res7d.endTime).toBe(getEndOfTodayUtcMs(utcRef));
    });

    it('handles UTC rollover when local time in UTC-3 is 22:30 (01:30Z next day)', () => {
      // 2026-10-15 22:30:00 UTC-3 === 2026-10-16 01:30:00.000Z
      const lateEveningUtc3 = new Date('2026-10-15T22:30:00-03:00');
      const resToday = resolvePeriodDateRange(ONE_DAY_MS, undefined, undefined, lateEveningUtc3);
      expect(resToday.startTime).toBe(Date.UTC(2026, 9, 16, 0, 0, 0, 0));
      expect(resToday.endTime).toBe(Date.UTC(2026, 9, 16, 23, 59, 59, 999));
    });

    it('does not let lingering customStartDate/customEndDate hijack numeric presets like Today or 7 Days', () => {
      const ONE_DAY_MS = 24 * 60 * 60 * 1000;
      const resToday = resolvePeriodDateRange(ONE_DAY_MS, '2026-01-01', '2026-01-10', utcRef);
      expect(resToday.startTime).toBe(getStartOfTodayUtcMs(utcRef));
      expect(resToday.endTime).toBe(getEndOfTodayUtcMs(utcRef));

      const res7d = resolvePeriodDateRange(7 * ONE_DAY_MS, '2026-01-01', '2026-01-10', utcRef);
      expect(res7d.startTime).toBe(getStrictCalendarStartTime(7 * ONE_DAY_MS, utcRef));

      const resMtd = resolvePeriodDateRange('mtd', '2026-01-01', '2026-01-10', utcRef);
      expect(resMtd.startTime).toBe(getStartOfMonthUtcMs(utcRef));

      const resAll = resolvePeriodDateRange(0, '2026-01-01', '2026-01-10', utcRef);
      expect(resAll.startTime).toBeNull();
      expect(resAll.endTime).toBeNull();
    });
  });

  describe('resolveUtcPeriodDateRange & UTC Helpers', () => {
    const utcRef = new Date(Date.UTC(2026, 9, 15, 23, 45, 0, 0));

    it('calculates strict UTC boundaries for Today, MTD, YTD, and 7 Days', () => {
      expect(getStartOfTodayUtcMs(utcRef)).toBe(Date.UTC(2026, 9, 15, 0, 0, 0, 0));
      expect(getEndOfTodayUtcMs(utcRef)).toBe(Date.UTC(2026, 9, 15, 23, 59, 59, 999));
      expect(getStartOfMonthUtcMs(utcRef)).toBe(Date.UTC(2026, 9, 1, 0, 0, 0, 0));
      expect(getStartOfYearUtcMs(utcRef)).toBe(Date.UTC(2026, 0, 1, 0, 0, 0, 0));

      const ONE_DAY_MS = 24 * 60 * 60 * 1000;
      expect(resolveUtcPeriodDateRange(7 * ONE_DAY_MS, undefined, undefined, utcRef)).toEqual({
        startTime: Date.UTC(2026, 9, 9, 0, 0, 0, 0),
        endTime: Date.UTC(2026, 9, 15, 23, 59, 59, 999),
      });
    });

    it('parses custom YYYY-MM-DD in strict UTC and swaps inverted bounds', () => {
      expect(parseDateStartOfDayUtc('2026-05-10')).toBe(Date.UTC(2026, 4, 10, 0, 0, 0, 0));
      expect(parseDateEndOfDayUtc('2026-05-10')).toBe(Date.UTC(2026, 4, 10, 23, 59, 59, 999));

      expect(resolveUtcPeriodDateRange('custom', '2026-10-20', '2026-10-05', utcRef)).toEqual({
        startTime: Date.UTC(2026, 9, 5, 0, 0, 0, 0),
        endTime: Date.UTC(2026, 9, 20, 23, 59, 59, 999),
      });
    });
  });

  describe('TIME_PERIOD_OPTIONS structure and chronological ordering', () => {
    it('contains chronological presets ending with MTD, YTD, Custom, All Time', () => {
      const labels = TIME_PERIOD_OPTIONS.map(o => o.label);
      expect(labels).toEqual([
        'Today',
        '7 Days',
        '14 Days',
        '30 Days',
        '90 Days',
        '120 Days',
        '6 Months',
        '1 Year',
        'MTD',
        'YTD',
        'Custom Range...',
        'All Time',
      ]);
    });

    it('has custom range option marked with isCustom: true', () => {
      const customOpt = TIME_PERIOD_OPTIONS.find(o => o.value === 'custom');
      expect(customOpt).toBeDefined();
      expect(customOpt?.isCustom).toBe(true);
    });

    it('has MTD and YTD presets defined', () => {
      expect(TIME_PERIOD_OPTIONS.some(o => o.value === 'mtd')).toBe(true);
      expect(TIME_PERIOD_OPTIONS.some(o => o.value === 'ytd')).toBe(true);
    });

    it('exports DEFAULT_TIME_PERIOD_MS as 7 calendar days in milliseconds', () => {
      expect(ONE_DAY_MS).toBe(24 * 60 * 60 * 1000);
      expect(DEFAULT_TIME_PERIOD_MS).toBe(7 * ONE_DAY_MS);
    });
  });

  describe('legacy shorthand duration aliases', () => {
    it('resolves "today", "7d", "30d", "6m", and "1y" consistently in UTC-0', () => {
      const utcRef = new Date(Date.UTC(2026, 9, 15, 12, 0, 0, 0));
      expect(resolvePeriodDateRange('today', undefined, undefined, utcRef)).toEqual({
        startTime: getStartOfTodayUtcMs(utcRef),
        endTime: getEndOfTodayUtcMs(utcRef),
      });
      expect(resolvePeriodDateRange('7d', undefined, undefined, utcRef)).toEqual(
        resolvePeriodDateRange(7 * ONE_DAY_MS, undefined, undefined, utcRef)
      );
      expect(resolvePeriodDateRange('30d', undefined, undefined, utcRef)).toEqual(
        resolvePeriodDateRange(30 * ONE_DAY_MS, undefined, undefined, utcRef)
      );
      expect(resolvePeriodDateRange('6m', undefined, undefined, utcRef)).toEqual(
        resolvePeriodDateRange(180 * ONE_DAY_MS, undefined, undefined, utcRef)
      );
      expect(resolvePeriodDateRange('1y', undefined, undefined, utcRef)).toEqual(
        resolvePeriodDateRange(365 * ONE_DAY_MS, undefined, undefined, utcRef)
      );

      expect(resolveUtcPeriodDateRange('7d', undefined, undefined, utcRef)).toEqual(
        resolveUtcPeriodDateRange(7 * ONE_DAY_MS, undefined, undefined, utcRef)
      );
    });
  });

  describe('estimateRequestedPeriodDays', () => {
    const utcRef = new Date(Date.UTC(2026, 9, 15, 14, 30, 45, 500));

    it('returns Infinity for All Time ("0" or "all") and 0 for empty/null', () => {
      expect(estimateRequestedPeriodDays(0, undefined, undefined, utcRef)).toBe(Infinity);
      expect(estimateRequestedPeriodDays('0', undefined, undefined, utcRef)).toBe(Infinity);
      expect(estimateRequestedPeriodDays('all', undefined, undefined, utcRef)).toBe(Infinity);
      expect(estimateRequestedPeriodDays(undefined, undefined, undefined, utcRef)).toBe(0);
      expect(estimateRequestedPeriodDays('', undefined, undefined, utcRef)).toBe(0);
    });

    it('estimates numeric millisecond presets and duration aliases accurately', () => {
      expect(estimateRequestedPeriodDays(DEFAULT_TIME_PERIOD_MS, undefined, undefined, utcRef)).toBe(7);
      expect(estimateRequestedPeriodDays(120 * ONE_DAY_MS, undefined, undefined, utcRef)).toBe(120);
      expect(estimateRequestedPeriodDays('today', undefined, undefined, utcRef)).toBe(1);
      expect(estimateRequestedPeriodDays('90d', undefined, undefined, utcRef)).toBe(90);
      expect(estimateRequestedPeriodDays('6m', undefined, undefined, utcRef)).toBe(180);
      expect(estimateRequestedPeriodDays('1y', undefined, undefined, utcRef)).toBe(365);
    });

    it('estimates MTD and YTD lookback days against UTC refDate including late-evening rollover', () => {
      // utcRef is 2026-10-15
      expect(estimateRequestedPeriodDays('mtd', undefined, undefined, utcRef)).toBe(15);
      // YTD from 2026-01-01 to 2026-10-15 inclusive = 288 days
      expect(estimateRequestedPeriodDays('ytd', undefined, undefined, utcRef)).toBe(288);

      // 22:30 UTC-3 on Oct 15 is 01:30 UTC on Oct 16 -> MTD = 16 UTC days
      const lateEveningUtc3 = new Date('2026-10-15T22:30:00-03:00');
      expect(estimateRequestedPeriodDays('mtd', undefined, undefined, lateEveningUtc3)).toBe(16);
    });

    it('estimates custom date ranges including inverted, open-start, future, and >90d spans', () => {
      expect(estimateRequestedPeriodDays('custom', '2026-10-09', '2026-10-15', utcRef)).toBe(7);
      expect(estimateRequestedPeriodDays('custom', '2026-06-01', '2026-10-15', utcRef)).toBeGreaterThan(90);
      expect(estimateRequestedPeriodDays('custom', '2026-10-15', '2026-06-01', utcRef)).toBeGreaterThan(90);
      expect(estimateRequestedPeriodDays('custom', undefined, '2026-10-15', utcRef)).toBe(Infinity);
      expect(estimateRequestedPeriodDays('custom', undefined, undefined, utcRef)).toBe(0);
      expect(estimateRequestedPeriodDays('custom', '2026-12-01', '2026-12-10', utcRef)).toBe(1);
    });
  });

  describe('formatIsoDateTime (UTC) & formatWeekday', () => {
    it('formats ISO strings in explicit UTC mode across UTC-3 evening boundaries', () => {
      const lateEveningUtc3 = new Date('2026-10-15T22:30:00-03:00'); // 2026-10-16 01:30:00 UTC
      expect(formatIsoDateTime(lateEveningUtc3, false, true, 'UTC')).toBe('2026-10-16');
      expect(formatIsoDateTime(lateEveningUtc3, true, true, 'UTC')).toBe('2026-10-16 01:30:00');
    });

    it('formats localized weekday in UTC cleanly', () => {
      // 2026-10-15 is a Thursday
      const ts = Date.UTC(2026, 9, 15, 0, 0, 0);
      expect(formatWeekday(ts, 'short', 'UTC', 'en-US')).toBe('Thu');
      expect(formatWeekday(ts, 'narrow', 'UTC', 'en-US')).toBe('T');
    });
  });

  describe('formatUtcPeriodSummary', () => {
    const utcRef = new Date(Date.UTC(2026, 9, 15, 23, 30, 0, 0));

    it('formats Today (1 day) and 7 Days (7 days) with exact UTC calendar boundaries', () => {
      const tEn = i18n.getFixedT('en-US');

      const todaySummary = formatUtcPeriodSummary(ONE_DAY_MS, undefined, undefined, tEn, 'en-US', utcRef);
      expect(todaySummary).toEqual({
        kind: 'range',
        startDateStr: '10/15/2026',
        endDateStr: '10/15/2026',
        daysCount: 1,
        text: 'Period (UTC): 10/15/2026 to 10/15/2026 (1 day)',
      });

      const sevenDaySummary = formatUtcPeriodSummary(DEFAULT_TIME_PERIOD_MS, undefined, undefined, tEn, 'en-US', utcRef);
      expect(sevenDaySummary).toEqual({
        kind: 'range',
        startDateStr: '10/09/2026',
        endDateStr: '10/15/2026',
        daysCount: 7,
        text: 'Period (UTC): 10/09/2026 to 10/15/2026 (7 days)',
      });
    });

    it('formats MTD, YTD, and All Time properly in pt-BR', () => {
      const tPt = i18n.getFixedT('pt-BR');

      const mtdSummary = formatUtcPeriodSummary('mtd', undefined, undefined, tPt, 'pt-BR', utcRef);
      expect(mtdSummary.daysCount).toBe(15);
      expect(mtdSummary.startDateStr).toBe('01/10/2026');
      expect(mtdSummary.endDateStr).toBe('15/10/2026');

      const ytdSummary = formatUtcPeriodSummary('ytd', undefined, undefined, tPt, 'pt-BR', utcRef);
      expect(ytdSummary.daysCount).toBe(288);
      expect(ytdSummary.startDateStr).toBe('01/01/2026');
      expect(ytdSummary.endDateStr).toBe('15/10/2026');

      const allSummary = formatUtcPeriodSummary('0', undefined, undefined, tPt, 'pt-BR', utcRef);
      expect(allSummary.kind).toBe('all');
      expect(allSummary.daysCount).toBeNull();
    });

    it('handles closed, inverted, semi-open, and empty custom ranges safely', () => {
      const tEn = i18n.getFixedT('en-US');

      const closed = formatUtcPeriodSummary('custom', '2026-04-01', '2026-04-15', tEn, 'en-US', utcRef);
      expect(closed.kind).toBe('range');
      expect(closed.daysCount).toBe(15);
      expect(closed.text).toBe('Period (UTC): 04/01/2026 to 04/15/2026 (15 days)');

      const inverted = formatUtcPeriodSummary('custom', '2026-04-15', '2026-04-01', tEn, 'en-US', utcRef);
      expect(inverted.kind).toBe('range');
      expect(inverted.daysCount).toBe(15);
      expect(inverted.startDateStr).toBe('04/01/2026');
      expect(inverted.endDateStr).toBe('04/15/2026');

      const openEnd = formatUtcPeriodSummary('custom', '2026-04-01', '', tEn, 'en-US', utcRef);
      expect(openEnd.kind).toBe('from');
      expect(openEnd.text).toBe('Period (UTC): From 04/01/2026');

      const openStart = formatUtcPeriodSummary('custom', '', '2026-04-15', tEn, 'en-US', utcRef);
      expect(openStart.kind).toBe('until');
      expect(openStart.text).toBe('Period (UTC): Until 04/15/2026');

      const emptyCustom = formatUtcPeriodSummary('custom', undefined, undefined, tEn, 'en-US', utcRef);
      expect(emptyCustom.kind).toBe('unbounded');
    });
  });
});
