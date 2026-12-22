import { hybridFetch } from '../../utils/proxyFetch';
import { ONE_DAY_MS } from '../../utils/dateTimeHelper';
import { isUsdPeggedStablecoin } from '../../utils/usdAggregation';
import { getUsdPrice, type PriceExchange } from './usdPrice';
import { LogManager } from '../LogManager';

export type DailyPriceExchangeSource = PriceExchange | 'simulation';

export interface DailyUtcPriceCandle {
  dateKey: string; // 'YYYY-MM-DD' in UTC-0
  timestamp: number; // 00:00:00.000 UTC ms
  open: number;
  high: number;
  low: number;
  close: number;
  source: DailyPriceExchangeSource;
  isConfirmed: boolean;
}

export interface HourlyUtcPriceCandle {
  hourKey: string; // 'YYYY-MM-DDTHH:00Z' in UTC-0
  dateTimeLabel: string; // 'YYYY-MM-DD HH:00' in UTC-0
  timestamp: number; // HH:00:00.000 UTC ms
  open: number;
  high: number;
  low: number;
  close: number;
  source: DailyPriceExchangeSource;
  isConfirmed: boolean;
}

export interface FetchHistoricalDailyPricesParams {
  coin: string;
  startTimeMs: number;
  endTimeMs: number;
  preferredExchange?: string;
  isSimulation?: boolean;
  simulationAnchorPrices?: Record<string, number>;
  bypassLiveCache?: boolean;
  signal?: AbortSignal;
}

export interface HistoricalDailyPricesResult {
  coin: string;
  pricesByDate: Record<string, DailyUtcPriceCandle>;
  sourceUsed: DailyPriceExchangeSource | null;
  missingDateKeys: string[];
}

export interface FetchHistoricalHourlyPricesParams {
  coin: string;
  dayStartMidnightMs: number;
  endTimeMs: number;
  preferredExchange?: string;
  isSimulation?: boolean;
  simulationAnchorPricesByHour?: Record<string, number>;
  bypassLiveCache?: boolean;
  signal?: AbortSignal;
}

export interface HistoricalHourlyPricesResult {
  coin: string;
  pricesByHour: Record<string, HourlyUtcPriceCandle>;
  openingAnchorPriceUsd: number | null;
  sourceUsed: DailyPriceExchangeSource | null;
  missingHourKeys: string[];
}

export const ONE_HOUR_MS = 60 * 60 * 1000;
const TODAY_CACHE_TTL_MS = 60 * 1000;
const BITGET_MAX_RANGE_MS = 85 * ONE_DAY_MS;
const BITGET_HOURLY_MAX_RANGE_MS = 180 * ONE_HOUR_MS;
const MAX_PAGINATION_PAGES = 8;

const closedCandleCache = new Map<string, DailyUtcPriceCandle>();
const liveTodayCache = new Map<string, { candle: DailyUtcPriceCandle; fetchedAt: number }>();
const inflightVenueFetch = new Map<string, Promise<Map<string, DailyUtcPriceCandle>>>();

const closedHourlyCandleCache = new Map<string, HourlyUtcPriceCandle>();
const liveHourlyCache = new Map<string, { candle: HourlyUtcPriceCandle; fetchedAt: number }>();
const inflightVenueHourlyFetch = new Map<string, Promise<Map<string, HourlyUtcPriceCandle>>>();

export function toUtcDateKey(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function utcDateKeyToMidnightMs(dateKey: string): number {
  return Date.parse(`${dateKey}T00:00:00.000Z`);
}

export function enumerateUtcDateKeys(startMs: number, endMs: number): string[] {
  const safeStart = Math.min(startMs, endMs);
  const safeEnd = Math.max(startMs, endMs);
  const sDate = new Date(safeStart);
  const eDate = new Date(safeEnd);
  const startMidnight = Date.UTC(sDate.getUTCFullYear(), sDate.getUTCMonth(), sDate.getUTCDate());
  const endMidnight = Date.UTC(eDate.getUTCFullYear(), eDate.getUTCMonth(), eDate.getUTCDate());

  const keys: string[] = [];
  for (let ts = startMidnight; ts <= endMidnight; ts += ONE_DAY_MS) {
    keys.push(toUtcDateKey(ts));
  }
  return keys;
}

export function toUtcHourKey(ms: number): string {
  const floored = Math.floor(ms / ONE_HOUR_MS) * ONE_HOUR_MS;
  return `${new Date(floored).toISOString().slice(0, 13)}:00Z`;
}

export function formatUtcHourDateTimeLabel(ms: number): string {
  const floored = Math.floor(ms / ONE_HOUR_MS) * ONE_HOUR_MS;
  const iso = new Date(floored).toISOString();
  return `${iso.slice(0, 10)} ${iso.slice(11, 13)}:00`;
}

export function utcHourKeyToMs(hourKey: string): number {
  return Date.parse(hourKey);
}

export function enumerateUtcHourKeys(startMs: number, endMs: number): string[] {
  const safeStart = Math.floor(Math.min(startMs, endMs) / ONE_HOUR_MS) * ONE_HOUR_MS;
  const safeEnd = Math.floor(Math.max(startMs, endMs) / ONE_HOUR_MS) * ONE_HOUR_MS;
  const keys: string[] = [];
  for (let ts = safeStart; ts <= safeEnd; ts += ONE_HOUR_MS) {
    keys.push(toUtcHourKey(ts));
  }
  return keys;
}

function getTodayUtcKey(): string {
  return toUtcDateKey(Date.now());
}

function buildCandle(
  tsMs: number,
  open: number,
  high: number,
  low: number,
  close: number,
  source: DailyPriceExchangeSource,
  confirmedOverride?: boolean
): DailyUtcPriceCandle | null {
  if (!Number.isFinite(tsMs) || !Number.isFinite(close) || close <= 0) return null;
  const dateKey = toUtcDateKey(tsMs);
  const timestamp = utcDateKeyToMidnightMs(dateKey);
  const todayKey = getTodayUtcKey();
  const isConfirmed = confirmedOverride !== undefined ? confirmedOverride : dateKey < todayKey;
  return {
    dateKey,
    timestamp,
    open: Number.isFinite(open) && open > 0 ? open : close,
    high: Number.isFinite(high) && high > 0 ? high : close,
    low: Number.isFinite(low) && low > 0 ? low : close,
    close,
    source,
    isConfirmed,
  };
}

function getCachedCandle(
  venue: PriceExchange,
  coin: string,
  dateKey: string,
  bypassLiveCache = false
): DailyUtcPriceCandle | null {
  const todayKey = getTodayUtcKey();
  const key = `${venue}:${coin}:${dateKey}`;
  if (dateKey < todayKey) {
    return closedCandleCache.get(key) ?? null;
  }
  if (bypassLiveCache) return null;
  const live = liveTodayCache.get(key);
  if (live && Date.now() - live.fetchedAt < TODAY_CACHE_TTL_MS) {
    return live.candle;
  }
  return null;
}

function storeCachedCandle(venue: PriceExchange, coin: string, candle: DailyUtcPriceCandle): void {
  const todayKey = getTodayUtcKey();
  const key = `${venue}:${coin}:${candle.dateKey}`;
  if (candle.isConfirmed && candle.dateKey < todayKey) {
    closedCandleCache.set(key, candle);
  } else if (candle.dateKey === todayKey) {
    liveTodayCache.set(key, { candle, fetchedAt: Date.now() });
  }
}

async function fetchBybitDailyCandles(
  coin: string,
  startMs: number,
  endMs: number,
  signal?: AbortSignal
): Promise<Map<string, DailyUtcPriceCandle>> {
  const result = new Map<string, DailyUtcPriceCandle>();
  const attempts: Array<{ category: 'inverse' | 'spot'; symbol: string }> = [
    { category: 'inverse', symbol: `${coin}USD` },
    { category: 'spot', symbol: `${coin}USDT` },
  ];

  for (const attempt of attempts) {
    let cursorEnd = endMs;
    let page = 0;

    while (page < MAX_PAGINATION_PAGES && cursorEnd >= startMs) {
      if (signal?.aborted) break;
      page++;
      const url = `https://api.bybit.com/v5/market/kline?category=${attempt.category}&symbol=${encodeURIComponent(attempt.symbol)}&interval=D&start=${startMs}&end=${cursorEnd}&limit=1000`;
      const res = await hybridFetch(url, 'GET', {}, { signal });
      const list: unknown[] = res?.retCode === 0 && Array.isArray(res?.result?.list) ? res.result.list : [];
      if (list.length === 0) break;

      let earliestInPage = Infinity;
      for (const row of list) {
        if (!Array.isArray(row) || row.length < 5) continue;
        const ts = Number(row[0]);
        const open = parseFloat(String(row[1]));
        const high = parseFloat(String(row[2]));
        const low = parseFloat(String(row[3]));
        const close = parseFloat(String(row[4]));
        if (Number.isFinite(ts) && ts < earliestInPage) earliestInPage = ts;

        const candle = buildCandle(ts, open, high, low, close, 'bybit');
        if (candle && !result.has(candle.dateKey)) {
          result.set(candle.dateKey, candle);
        }
      }

      if (list.length < 1000 || !Number.isFinite(earliestInPage) || earliestInPage <= startMs) {
        break;
      }
      cursorEnd = earliestInPage - 1;
    }

    if (result.size > 0) break;
  }

  return result;
}

async function fetchOkxDailyCandles(
  coin: string,
  startMs: number,
  endMs: number,
  signal?: AbortSignal
): Promise<Map<string, DailyUtcPriceCandle>> {
  const result = new Map<string, DailyUtcPriceCandle>();
  const instIds = [`${coin}-USD-SWAP`, `${coin}-USDT`];

  for (const instId of instIds) {
    let earliestTs = Infinity;

    // 1. Recent candles endpoint (includes active/today uncompleted UTC bar + recent 300 days)
    const recentUrl = `https://www.okx.com/api/v5/market/candles?instId=${encodeURIComponent(instId)}&bar=1Dutc&limit=300`;
    const recentRes = await hybridFetch(recentUrl, 'GET', {}, { signal });
    const recentRows: unknown[] = recentRes?.code === '0' && Array.isArray(recentRes?.data) ? recentRes.data : [];

    for (const row of recentRows) {
      if (!Array.isArray(row) || row.length < 5) continue;
      const ts = Number(row[0]);
      const open = parseFloat(String(row[1]));
      const high = parseFloat(String(row[2]));
      const low = parseFloat(String(row[3]));
      const close = parseFloat(String(row[4]));
      const confirm = row[8] !== undefined ? String(row[8]) === '1' : undefined;
      if (Number.isFinite(ts) && ts < earliestTs) earliestTs = ts;

      const candle = buildCandle(ts, open, high, low, close, 'okx', confirm);
      if (candle && candle.timestamp >= startMs - ONE_DAY_MS && candle.timestamp <= endMs + ONE_DAY_MS) {
        result.set(candle.dateKey, candle);
      }
    }

    // 2. Paginate older history-candles if needed
    let afterCursor = Number.isFinite(earliestTs) ? earliestTs : endMs + ONE_DAY_MS;
    let page = 0;
    while (page < MAX_PAGINATION_PAGES && afterCursor > startMs) {
      if (signal?.aborted) break;
      page++;
      const histUrl = `https://www.okx.com/api/v5/market/history-candles?instId=${encodeURIComponent(instId)}&bar=1Dutc&after=${afterCursor}&limit=300`;
      const histRes = await hybridFetch(histUrl, 'GET', {}, { signal });
      const histRows: unknown[] = histRes?.code === '0' && Array.isArray(histRes?.data) ? histRes.data : [];
      if (histRows.length === 0) break;

      let pageMinTs = Infinity;
      for (const row of histRows) {
        if (!Array.isArray(row) || row.length < 5) continue;
        const ts = Number(row[0]);
        const open = parseFloat(String(row[1]));
        const high = parseFloat(String(row[2]));
        const low = parseFloat(String(row[3]));
        const close = parseFloat(String(row[4]));
        const confirm = row[8] !== undefined ? String(row[8]) === '1' : true;
        if (Number.isFinite(ts) && ts < pageMinTs) pageMinTs = ts;

        const candle = buildCandle(ts, open, high, low, close, 'okx', confirm);
        if (candle && !result.has(candle.dateKey)) {
          result.set(candle.dateKey, candle);
        }
      }

      if (histRows.length < 300 || !Number.isFinite(pageMinTs) || pageMinTs >= afterCursor || pageMinTs <= startMs) {
        break;
      }
      afterCursor = pageMinTs;
    }

    if (result.size > 0) break;
  }

  return result;
}

async function fetchBitgetDailyCandles(
  coin: string,
  startMs: number,
  endMs: number,
  signal?: AbortSignal
): Promise<Map<string, DailyUtcPriceCandle>> {
  const result = new Map<string, DailyUtcPriceCandle>();
  const coinSymbol = `${coin}USD`;

  // 1. Recent COIN-FUTURES candles (up to 200 days including today's active bar)
  const recentUrl = `https://api.bitget.com/api/v2/mix/market/candles?symbol=${encodeURIComponent(coinSymbol)}&productType=COIN-FUTURES&granularity=1Dutc&limit=200`;
  const recentRes = await hybridFetch(recentUrl, 'GET', {}, { signal });
  const recentRows: unknown[] = recentRes?.code === '00000' && Array.isArray(recentRes?.data) ? recentRes.data : [];

  let earliestTs = Infinity;
  for (const row of recentRows) {
    if (!Array.isArray(row) || row.length < 5) continue;
    const ts = Number(row[0]);
    const open = parseFloat(String(row[1]));
    const high = parseFloat(String(row[2]));
    const low = parseFloat(String(row[3]));
    const close = parseFloat(String(row[4]));
    if (Number.isFinite(ts) && ts < earliestTs) earliestTs = ts;

    const candle = buildCandle(ts, open, high, low, close, 'bitget');
    if (candle) result.set(candle.dateKey, candle);
  }

  // 2. Chunk older ranges in <= 90-day windows via history-candles if needed
  if (recentRows.length > 0 && startMs < earliestTs) {
    let chunkEnd = Math.min(endMs, Number.isFinite(earliestTs) ? earliestTs - 1 : endMs);
    let page = 0;
    while (page < MAX_PAGINATION_PAGES && chunkEnd >= startMs) {
      if (signal?.aborted) break;
      page++;
      const chunkStart = Math.max(startMs, chunkEnd - BITGET_MAX_RANGE_MS);
      const histUrl = `https://api.bitget.com/api/v2/mix/market/history-candles?symbol=${encodeURIComponent(coinSymbol)}&productType=COIN-FUTURES&granularity=1Dutc&startTime=${chunkStart}&endTime=${chunkEnd}&limit=200`;
      const histRes = await hybridFetch(histUrl, 'GET', {}, { signal });
      const histRows: unknown[] = histRes?.code === '00000' && Array.isArray(histRes?.data) ? histRes.data : [];
      for (const row of histRows) {
        if (!Array.isArray(row) || row.length < 5) continue;
        const ts = Number(row[0]);
        const open = parseFloat(String(row[1]));
        const high = parseFloat(String(row[2]));
        const low = parseFloat(String(row[3]));
        const close = parseFloat(String(row[4]));
        const candle = buildCandle(ts, open, high, low, close, 'bitget', true);
        if (candle && !result.has(candle.dateKey)) {
          result.set(candle.dateKey, candle);
        }
      }
      chunkEnd = chunkStart - 1;
    }
  }

  return result;
}

async function fetchVenueDailyCandles(
  venue: PriceExchange,
  coin: string,
  startMs: number,
  endMs: number,
  signal?: AbortSignal
): Promise<Map<string, DailyUtcPriceCandle>> {
  const inflightKey = `${venue}:${coin}:${toUtcDateKey(startMs)}:${toUtcDateKey(endMs)}`;
  const existing = inflightVenueFetch.get(inflightKey);
  if (existing) return existing;

  const task = (async () => {
    try {
      const candles =
        venue === 'bybit'
          ? await fetchBybitDailyCandles(coin, startMs, endMs, signal)
          : venue === 'okx'
            ? await fetchOkxDailyCandles(coin, startMs, endMs, signal)
            : await fetchBitgetDailyCandles(coin, startMs, endMs, signal);

      candles.forEach((c) => storeCachedCandle(venue, coin, c));
      return candles;
    } catch (err) {
      if (!signal?.aborted) {
        LogManager.warn('HistoricalDailyPrice', `Failed to fetch ${venue} daily candles for ${coin}`, err);
      }
      return new Map<string, DailyUtcPriceCandle>();
    } finally {
      inflightVenueFetch.delete(inflightKey);
    }
  })();

  inflightVenueFetch.set(inflightKey, task);
  return task;
}

const SIMULATION_BASE_PRICES: Record<string, number> = {
  BTC: 68450,
  ETH: 3420,
  SOL: 182.5,
  XRP: 1.36,
  DOGE: 0.145,
  ADA: 0.42,
  AVAX: 31.6,
  DOT: 6.8,
  LINK: 18.4,
  LTC: 88.5,
  BCH: 360,
  NEAR: 4.8,
  SUI: 1.85,
  BNB: 590,
};

function generateSimulationDailyPrices(
  coin: string,
  dateKeys: string[],
  anchorPrices?: Record<string, number>
): Record<string, DailyUtcPriceCandle> {
  const basePrice = SIMULATION_BASE_PRICES[coin] || 100;
  const seed = coin.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const pricesByDate: Record<string, DailyUtcPriceCandle> = {};
  const todayKey = getTodayUtcKey();

  dateKeys.forEach((dateKey, idx) => {
    const midnightMs = utcDateKeyToMidnightMs(dateKey);
    const dayIndex = Math.floor(midnightMs / ONE_DAY_MS);
    const anchored = anchorPrices?.[dateKey];
    const wave =
      Math.sin((dayIndex + seed) * 0.42) * 0.022 +
      Math.cos((dayIndex + seed) * 0.17) * 0.015 +
      (idx - dateKeys.length / 2) * 0.0025;
    const close =
      anchored && Number.isFinite(anchored) && anchored > 0
        ? anchored
        : Number((basePrice * (1 + wave)).toFixed(basePrice < 1 ? 4 : 2));
    const open = Number((close * (1 - 0.004 * Math.sin(dayIndex))).toFixed(basePrice < 1 ? 4 : 2));
    const high = Number((Math.max(open, close) * 1.012).toFixed(basePrice < 1 ? 4 : 2));
    const low = Number((Math.min(open, close) * 0.988).toFixed(basePrice < 1 ? 4 : 2));

    pricesByDate[dateKey] = {
      dateKey,
      timestamp: midnightMs,
      open,
      high,
      low,
      close,
      source: 'simulation',
      isConfirmed: dateKey < todayKey,
    };
  });

  return pricesByDate;
}

function getVenueCascadeOrder(preferredExchange?: string): PriceExchange[] {
  const pref = (preferredExchange || '').toLowerCase().trim();
  if (pref === 'okx') return ['okx', 'bybit', 'bitget'];
  if (pref === 'bitget') return ['bitget', 'bybit', 'okx'];
  return ['bybit', 'okx', 'bitget'];
}

/**
 * Fetches real UTC-0 daily close prices for a single Coin-M asset across [startTimeMs, endTimeMs]
 * (plus 1 prior anchor day before startTimeMs for initial balance USD valuation).
 */
export async function fetchHistoricalDailyPrices(
  params: FetchHistoricalDailyPricesParams
): Promise<HistoricalDailyPricesResult> {
  const coin = (params.coin || '').toUpperCase().trim();
  if (!coin) {
    return { coin: '', pricesByDate: {}, sourceUsed: null, missingDateKeys: [] };
  }

  // Include 1 extra prior UTC day for pre-period anchor valuation
  const startDate = new Date(params.startTimeMs);
  const startMidnight = Date.UTC(
    startDate.getUTCFullYear(),
    startDate.getUTCMonth(),
    startDate.getUTCDate()
  );
  const anchorStartMs = startMidnight - ONE_DAY_MS;
  const endDate = new Date(params.endTimeMs);
  const endMidnight = Date.UTC(
    endDate.getUTCFullYear(),
    endDate.getUTCMonth(),
    endDate.getUTCDate()
  );

  const requestedKeys = enumerateUtcDateKeys(anchorStartMs, endMidnight);

  if (isUsdPeggedStablecoin(coin) || coin === 'USD') {
    const pricesByDate: Record<string, DailyUtcPriceCandle> = {};
    requestedKeys.forEach((dateKey) => {
      pricesByDate[dateKey] = {
        dateKey,
        timestamp: utcDateKeyToMidnightMs(dateKey),
        open: 1,
        high: 1,
        low: 1,
        close: 1,
        source: params.isSimulation ? 'simulation' : 'bybit',
        isConfirmed: dateKey < getTodayUtcKey(),
      };
    });
    return {
      coin,
      pricesByDate,
      sourceUsed: params.isSimulation ? 'simulation' : 'bybit',
      missingDateKeys: [],
    };
  }

  if (params.isSimulation) {
    const pricesByDate = generateSimulationDailyPrices(coin, requestedKeys, params.simulationAnchorPrices);
    return {
      coin,
      pricesByDate,
      sourceUsed: 'simulation',
      missingDateKeys: [],
    };
  }

  const venues = getVenueCascadeOrder(params.preferredExchange);
  const pricesByDate: Record<string, DailyUtcPriceCandle> = {};
  let sourceUsed: DailyPriceExchangeSource | null = null;

  for (const venue of venues) {
    if (params.signal?.aborted) break;

    const missingForThisLookup: string[] = [];
    for (const dateKey of requestedKeys) {
      if (pricesByDate[dateKey]) continue;
      const cached = getCachedCandle(venue, coin, dateKey, Boolean(params.bypassLiveCache));
      if (cached) {
        pricesByDate[dateKey] = cached;
        if (!sourceUsed) sourceUsed = cached.source;
      } else {
        missingForThisLookup.push(dateKey);
      }
    }

    if (missingForThisLookup.length === 0) break;

    const minMissingMs = utcDateKeyToMidnightMs(missingForThisLookup[0]);
    const maxMissingMs = utcDateKeyToMidnightMs(missingForThisLookup[missingForThisLookup.length - 1]) + ONE_DAY_MS - 1;
    const fetched = await fetchVenueDailyCandles(venue, coin, minMissingMs, maxMissingMs, params.signal);

    if (fetched.size > 0 && !sourceUsed) {
      sourceUsed = venue;
    }

    for (const dateKey of missingForThisLookup) {
      const hit = fetched.get(dateKey);
      if (hit && !pricesByDate[dateKey]) {
        pricesByDate[dateKey] = hit;
      }
    }

    const stillMissing = requestedKeys.filter((k) => !pricesByDate[k]);
    if (stillMissing.length === 0) break;
  }

  // Fill Today (incomplete UTC day) from live spot ticker if candle bar isn't emitted yet
  const todayKey = getTodayUtcKey();
  if (requestedKeys.includes(todayKey) && !pricesByDate[todayKey] && !params.signal?.aborted) {
    const livePrice = await getUsdPrice(coin, { exchange: venues[0], silent: true });
    if (livePrice !== null && livePrice > 0) {
      pricesByDate[todayKey] = {
        dateKey: todayKey,
        timestamp: utcDateKeyToMidnightMs(todayKey),
        open: livePrice,
        high: livePrice,
        low: livePrice,
        close: livePrice,
        source: venues[0],
        isConfirmed: false,
      };
      if (!sourceUsed) sourceUsed = venues[0];
    }
  }

  const missingDateKeys = requestedKeys.filter((k) => k !== toUtcDateKey(anchorStartMs) && !pricesByDate[k]);

  return {
    coin,
    pricesByDate,
    sourceUsed,
    missingDateKeys,
  };
}

export function clearHistoricalDailyPriceCache(): void {
  closedCandleCache.clear();
  liveTodayCache.clear();
  inflightVenueFetch.clear();
  closedHourlyCandleCache.clear();
  liveHourlyCache.clear();
  inflightVenueHourlyFetch.clear();
}

function getCurrentUtcHourKey(): string {
  return toUtcHourKey(Date.now());
}

function buildHourlyCandle(
  tsMs: number,
  open: number,
  high: number,
  low: number,
  close: number,
  source: DailyPriceExchangeSource,
  confirmedOverride?: boolean
): HourlyUtcPriceCandle | null {
  if (!Number.isFinite(tsMs) || !Number.isFinite(close) || close <= 0) return null;
  const timestamp = Math.floor(tsMs / ONE_HOUR_MS) * ONE_HOUR_MS;
  const hourKey = toUtcHourKey(timestamp);
  const currentHourKey = getCurrentUtcHourKey();
  const isConfirmed = confirmedOverride !== undefined ? confirmedOverride : hourKey < currentHourKey;
  return {
    hourKey,
    dateTimeLabel: formatUtcHourDateTimeLabel(timestamp),
    timestamp,
    open: Number.isFinite(open) && open > 0 ? open : close,
    high: Number.isFinite(high) && high > 0 ? high : close,
    low: Number.isFinite(low) && low > 0 ? low : close,
    close,
    source,
    isConfirmed,
  };
}

function getCachedHourlyCandle(
  venue: PriceExchange,
  coin: string,
  hourKey: string,
  bypassLiveCache = false
): HourlyUtcPriceCandle | null {
  const currentHourKey = getCurrentUtcHourKey();
  const key = `${venue}:${coin}:${hourKey}`;
  if (hourKey < currentHourKey) {
    const closed = closedHourlyCandleCache.get(key);
    if (closed) return closed;
  }
  if (bypassLiveCache) return null;
  const live = liveHourlyCache.get(key);
  if (live && Date.now() - live.fetchedAt < TODAY_CACHE_TTL_MS) {
    return live.candle;
  }
  return null;
}

function storeCachedHourlyCandle(venue: PriceExchange, coin: string, candle: HourlyUtcPriceCandle): void {
  const currentHourKey = getCurrentUtcHourKey();
  const key = `${venue}:${coin}:${candle.hourKey}`;
  if (candle.isConfirmed && candle.hourKey < currentHourKey) {
    closedHourlyCandleCache.set(key, candle);
    liveHourlyCache.delete(key);
  } else if (candle.hourKey <= currentHourKey) {
    liveHourlyCache.set(key, { candle, fetchedAt: Date.now() });
  }
}

async function fetchBybitHourlyCandles(
  coin: string,
  startMs: number,
  endMs: number,
  signal?: AbortSignal
): Promise<Map<string, HourlyUtcPriceCandle>> {
  const result = new Map<string, HourlyUtcPriceCandle>();
  const attempts: Array<{ category: 'inverse' | 'spot'; symbol: string }> = [
    { category: 'inverse', symbol: `${coin}USD` },
    { category: 'spot', symbol: `${coin}USDT` },
  ];

  for (const attempt of attempts) {
    let cursorEnd = endMs;
    let page = 0;

    while (page < MAX_PAGINATION_PAGES && cursorEnd >= startMs) {
      if (signal?.aborted) break;
      page++;
      const url = `https://api.bybit.com/v5/market/kline?category=${attempt.category}&symbol=${encodeURIComponent(attempt.symbol)}&interval=60&start=${startMs}&end=${cursorEnd}&limit=200`;
      const res = await hybridFetch(url, 'GET', {}, { signal });
      const list: unknown[] = res?.retCode === 0 && Array.isArray(res?.result?.list) ? res.result.list : [];
      if (list.length === 0) break;

      let earliestInPage = Infinity;
      for (const row of list) {
        if (!Array.isArray(row) || row.length < 5) continue;
        const ts = Number(row[0]);
        const open = parseFloat(String(row[1]));
        const high = parseFloat(String(row[2]));
        const low = parseFloat(String(row[3]));
        const close = parseFloat(String(row[4]));
        if (Number.isFinite(ts) && ts < earliestInPage) earliestInPage = ts;

        const candle = buildHourlyCandle(ts, open, high, low, close, 'bybit');
        if (candle && !result.has(candle.hourKey)) {
          result.set(candle.hourKey, candle);
        }
      }

      if (list.length < 200 || !Number.isFinite(earliestInPage) || earliestInPage <= startMs) {
        break;
      }
      cursorEnd = earliestInPage - 1;
    }

    if (result.size > 0) break;
  }

  return result;
}

async function fetchOkxHourlyCandles(
  coin: string,
  startMs: number,
  endMs: number,
  signal?: AbortSignal
): Promise<Map<string, HourlyUtcPriceCandle>> {
  const result = new Map<string, HourlyUtcPriceCandle>();
  const instIds = [`${coin}-USD-SWAP`, `${coin}-USDT`];

  for (const instId of instIds) {
    let earliestTs = Infinity;

    const recentUrl = `https://www.okx.com/api/v5/market/candles?instId=${encodeURIComponent(instId)}&bar=1H&limit=300`;
    const recentRes = await hybridFetch(recentUrl, 'GET', {}, { signal });
    const recentRows: unknown[] = recentRes?.code === '0' && Array.isArray(recentRes?.data) ? recentRes.data : [];

    for (const row of recentRows) {
      if (!Array.isArray(row) || row.length < 5) continue;
      const ts = Number(row[0]);
      const open = parseFloat(String(row[1]));
      const high = parseFloat(String(row[2]));
      const low = parseFloat(String(row[3]));
      const close = parseFloat(String(row[4]));
      const confirm = row[8] !== undefined ? String(row[8]) === '1' : undefined;
      if (Number.isFinite(ts) && ts < earliestTs) earliestTs = ts;

      const candle = buildHourlyCandle(ts, open, high, low, close, 'okx', confirm);
      if (candle && candle.timestamp >= startMs - ONE_HOUR_MS && candle.timestamp <= endMs + ONE_HOUR_MS) {
        result.set(candle.hourKey, candle);
      }
    }

    let afterCursor = Number.isFinite(earliestTs) ? earliestTs : endMs + ONE_HOUR_MS;
    let page = 0;
    while (page < MAX_PAGINATION_PAGES && afterCursor > startMs) {
      if (signal?.aborted) break;
      page++;
      const histUrl = `https://www.okx.com/api/v5/market/history-candles?instId=${encodeURIComponent(instId)}&bar=1H&after=${afterCursor}&limit=300`;
      const histRes = await hybridFetch(histUrl, 'GET', {}, { signal });
      const histRows: unknown[] = histRes?.code === '0' && Array.isArray(histRes?.data) ? histRes.data : [];
      if (histRows.length === 0) break;

      let pageMinTs = Infinity;
      for (const row of histRows) {
        if (!Array.isArray(row) || row.length < 5) continue;
        const ts = Number(row[0]);
        const open = parseFloat(String(row[1]));
        const high = parseFloat(String(row[2]));
        const low = parseFloat(String(row[3]));
        const close = parseFloat(String(row[4]));
        const confirm = row[8] !== undefined ? String(row[8]) === '1' : true;
        if (Number.isFinite(ts) && ts < pageMinTs) pageMinTs = ts;

        const candle = buildHourlyCandle(ts, open, high, low, close, 'okx', confirm);
        if (candle && !result.has(candle.hourKey)) {
          result.set(candle.hourKey, candle);
        }
      }

      if (histRows.length < 300 || !Number.isFinite(pageMinTs) || pageMinTs >= afterCursor || pageMinTs <= startMs) {
        break;
      }
      afterCursor = pageMinTs;
    }

    if (result.size > 0) break;
  }

  return result;
}

async function fetchBitgetHourlyCandles(
  coin: string,
  startMs: number,
  endMs: number,
  signal?: AbortSignal
): Promise<Map<string, HourlyUtcPriceCandle>> {
  const result = new Map<string, HourlyUtcPriceCandle>();
  const coinSymbol = `${coin}USD`;

  const recentUrl = `https://api.bitget.com/api/v2/mix/market/candles?symbol=${encodeURIComponent(coinSymbol)}&productType=COIN-FUTURES&granularity=1H&limit=200`;
  const recentRes = await hybridFetch(recentUrl, 'GET', {}, { signal });
  const recentRows: unknown[] = recentRes?.code === '00000' && Array.isArray(recentRes?.data) ? recentRes.data : [];

  let earliestTs = Infinity;
  for (const row of recentRows) {
    if (!Array.isArray(row) || row.length < 5) continue;
    const ts = Number(row[0]);
    const open = parseFloat(String(row[1]));
    const high = parseFloat(String(row[2]));
    const low = parseFloat(String(row[3]));
    const close = parseFloat(String(row[4]));
    if (Number.isFinite(ts) && ts < earliestTs) earliestTs = ts;

    const candle = buildHourlyCandle(ts, open, high, low, close, 'bitget');
    if (candle) result.set(candle.hourKey, candle);
  }

  if (recentRows.length > 0 && startMs < earliestTs) {
    let chunkEnd = Math.min(endMs, Number.isFinite(earliestTs) ? earliestTs - 1 : endMs);
    let page = 0;
    while (page < MAX_PAGINATION_PAGES && chunkEnd >= startMs) {
      if (signal?.aborted) break;
      page++;
      const chunkStart = Math.max(startMs, chunkEnd - BITGET_HOURLY_MAX_RANGE_MS);
      const histUrl = `https://api.bitget.com/api/v2/mix/market/history-candles?symbol=${encodeURIComponent(coinSymbol)}&productType=COIN-FUTURES&granularity=1H&startTime=${chunkStart}&endTime=${chunkEnd}&limit=200`;
      const histRes = await hybridFetch(histUrl, 'GET', {}, { signal });
      const histRows: unknown[] = histRes?.code === '00000' && Array.isArray(histRes?.data) ? histRes.data : [];
      for (const row of histRows) {
        if (!Array.isArray(row) || row.length < 5) continue;
        const ts = Number(row[0]);
        const open = parseFloat(String(row[1]));
        const high = parseFloat(String(row[2]));
        const low = parseFloat(String(row[3]));
        const close = parseFloat(String(row[4]));
        const candle = buildHourlyCandle(ts, open, high, low, close, 'bitget', true);
        if (candle && !result.has(candle.hourKey)) {
          result.set(candle.hourKey, candle);
        }
      }
      chunkEnd = chunkStart - 1;
    }
  }

  return result;
}

async function fetchVenueHourlyCandles(
  venue: PriceExchange,
  coin: string,
  startMs: number,
  endMs: number,
  signal?: AbortSignal
): Promise<Map<string, HourlyUtcPriceCandle>> {
  const inflightKey = `${venue}:${coin}:${toUtcHourKey(startMs)}:${toUtcHourKey(endMs)}`;
  const existing = inflightVenueHourlyFetch.get(inflightKey);
  if (existing) return existing;

  const task = (async () => {
    try {
      const candles =
        venue === 'bybit'
          ? await fetchBybitHourlyCandles(coin, startMs, endMs, signal)
          : venue === 'okx'
            ? await fetchOkxHourlyCandles(coin, startMs, endMs, signal)
            : await fetchBitgetHourlyCandles(coin, startMs, endMs, signal);

      candles.forEach((c) => storeCachedHourlyCandle(venue, coin, c));
      return candles;
    } catch (err) {
      if (!signal?.aborted) {
        LogManager.warn('HistoricalHourlyPrice', `Failed to fetch ${venue} hourly candles for ${coin}`, err);
      }
      return new Map<string, HourlyUtcPriceCandle>();
    } finally {
      inflightVenueHourlyFetch.delete(inflightKey);
    }
  })();

  inflightVenueHourlyFetch.set(inflightKey, task);
  return task;
}

function generateSimulationHourlyPrices(
  coin: string,
  hourKeys: string[],
  anchorPricesByHour?: Record<string, number>
): Record<string, HourlyUtcPriceCandle> {
  const basePrice = SIMULATION_BASE_PRICES[coin] || 100;
  const seed = coin.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const pricesByHour: Record<string, HourlyUtcPriceCandle> = {};
  const currentHourKey = getCurrentUtcHourKey();
  const precision = basePrice < 1 ? 4 : 2;

  // Use first available anchor or deterministic base for day open
  const firstAnchorVal = hourKeys.map((k) => anchorPricesByHour?.[k]).find((v) => v && v > 0);
  const dayAnchorBase = firstAnchorVal ?? basePrice;

  hourKeys.forEach((hourKey, idx) => {
    const hourTs = utcHourKeyToMs(hourKey);
    const hourIdx = Math.floor(hourTs / ONE_HOUR_MS);
    const anchored = anchorPricesByHour?.[hourKey];
    const wave =
      Math.sin((hourIdx + seed) * 0.48) * 0.006 +
      Math.cos((hourIdx + seed) * 0.21) * 0.004 +
      (idx - hourKeys.length / 2) * 0.0008;
    const close =
      anchored && Number.isFinite(anchored) && anchored > 0
        ? anchored
        : Number((dayAnchorBase * (1 + wave)).toFixed(precision));
    const open = Number((close * (1 - 0.0018 * Math.sin(hourIdx))).toFixed(precision));
    const high = Number((Math.max(open, close) * 1.003).toFixed(precision));
    const low = Number((Math.min(open, close) * 0.997).toFixed(precision));

    pricesByHour[hourKey] = {
      hourKey,
      dateTimeLabel: formatUtcHourDateTimeLabel(hourTs),
      timestamp: hourTs,
      open,
      high,
      low,
      close,
      source: 'simulation',
      isConfirmed: hourKey < currentHourKey,
    };
  });

  return pricesByHour;
}

/**
 * Fetches real 1H UTC candlesticks for a single UTC calendar day [dayStartMidnightMs, endTimeMs]
 * plus the immediately preceding hour (23:00Z of prior day) as the exact 00:00 UTC opening anchor.
 */
export async function fetchHistoricalHourlyPrices(
  params: FetchHistoricalHourlyPricesParams
): Promise<HistoricalHourlyPricesResult> {
  const coin = (params.coin || '').toUpperCase().trim();
  if (!coin) {
    return { coin: '', pricesByHour: {}, openingAnchorPriceUsd: null, sourceUsed: null, missingHourKeys: [] };
  }

  const dayStart = Math.floor(params.dayStartMidnightMs / ONE_HOUR_MS) * ONE_HOUR_MS;
  const anchorHourMs = dayStart - ONE_HOUR_MS;
  const anchorHourKey = toUtcHourKey(anchorHourMs);
  const clampedEndMs = Math.max(dayStart, Math.min(params.endTimeMs, dayStart + ONE_DAY_MS - 1));
  const requestedHourKeys = enumerateUtcHourKeys(dayStart, clampedEndMs);
  const allLookupKeys = [anchorHourKey, ...requestedHourKeys];

  if (isUsdPeggedStablecoin(coin) || coin === 'USD') {
    const pricesByHour: Record<string, HourlyUtcPriceCandle> = {};
    const currentHourKey = getCurrentUtcHourKey();
    requestedHourKeys.forEach((hourKey) => {
      const ts = utcHourKeyToMs(hourKey);
      pricesByHour[hourKey] = {
        hourKey,
        dateTimeLabel: formatUtcHourDateTimeLabel(ts),
        timestamp: ts,
        open: 1,
        high: 1,
        low: 1,
        close: 1,
        source: params.isSimulation ? 'simulation' : 'bybit',
        isConfirmed: hourKey < currentHourKey,
      };
    });
    return {
      coin,
      pricesByHour,
      openingAnchorPriceUsd: 1,
      sourceUsed: params.isSimulation ? 'simulation' : 'bybit',
      missingHourKeys: [],
    };
  }

  if (params.isSimulation) {
    const simAll = generateSimulationHourlyPrices(coin, allLookupKeys, params.simulationAnchorPricesByHour);
    const openingAnchorPriceUsd =
      simAll[anchorHourKey]?.close ?? simAll[requestedHourKeys[0]]?.open ?? null;
    const pricesByHour: Record<string, HourlyUtcPriceCandle> = {};
    requestedHourKeys.forEach((k) => {
      if (simAll[k]) pricesByHour[k] = simAll[k];
    });
    return {
      coin,
      pricesByHour,
      openingAnchorPriceUsd,
      sourceUsed: 'simulation',
      missingHourKeys: [],
    };
  }

  const venues = getVenueCascadeOrder(params.preferredExchange);
  const fetchedByKey: Record<string, HourlyUtcPriceCandle> = {};
  let sourceUsed: DailyPriceExchangeSource | null = null;

  for (const venue of venues) {
    if (params.signal?.aborted) break;

    const missingForThisLookup: string[] = [];
    for (const hourKey of allLookupKeys) {
      if (fetchedByKey[hourKey]) continue;
      const cached = getCachedHourlyCandle(venue, coin, hourKey, Boolean(params.bypassLiveCache));
      if (cached) {
        fetchedByKey[hourKey] = cached;
        if (!sourceUsed) sourceUsed = cached.source;
      } else {
        missingForThisLookup.push(hourKey);
      }
    }

    if (missingForThisLookup.length === 0) break;

    const minMissingMs = utcHourKeyToMs(missingForThisLookup[0]);
    const maxMissingMs = utcHourKeyToMs(missingForThisLookup[missingForThisLookup.length - 1]) + ONE_HOUR_MS - 1;
    const fetched = await fetchVenueHourlyCandles(venue, coin, minMissingMs, maxMissingMs, params.signal);

    if (fetched.size > 0 && !sourceUsed) {
      sourceUsed = venue;
    }

    for (const hourKey of missingForThisLookup) {
      const hit = fetched.get(hourKey);
      if (hit && !fetchedByKey[hourKey]) {
        fetchedByKey[hourKey] = hit;
      }
    }

    const stillMissing = allLookupKeys.filter((k) => !fetchedByKey[k]);
    if (stillMissing.length === 0) break;
    // Skip cascading to secondary exchanges when only the open current UTC hour is pending
    // (it will be filled below via the lightweight live spot ticker fallback).
    if (fetched.size > 0 && stillMissing.length === 1 && stillMissing[0] === getCurrentUtcHourKey()) {
      break;
    }
  }

  // Fill live current UTC hour from spot ticker if candle bar hasn't emitted yet
  const currentHourKey = getCurrentUtcHourKey();
  if (requestedHourKeys.includes(currentHourKey) && !fetchedByKey[currentHourKey] && !params.signal?.aborted) {
    const livePrice = await getUsdPrice(coin, { exchange: venues[0], silent: true });
    if (livePrice !== null && livePrice > 0) {
      const ts = utcHourKeyToMs(currentHourKey);
      const tickerCandle: HourlyUtcPriceCandle = {
        hourKey: currentHourKey,
        dateTimeLabel: formatUtcHourDateTimeLabel(ts),
        timestamp: ts,
        open: livePrice,
        high: livePrice,
        low: livePrice,
        close: livePrice,
        source: venues[0],
        isConfirmed: false,
      };
      fetchedByKey[currentHourKey] = tickerCandle;
      storeCachedHourlyCandle(venues[0], coin, tickerCandle);
      if (!sourceUsed) sourceUsed = venues[0];
    }
  }

  const firstHourCandle = requestedHourKeys.length > 0 ? fetchedByKey[requestedHourKeys[0]] : undefined;
  const anchorCandle = fetchedByKey[anchorHourKey];
  const openingAnchorPriceUsd =
    anchorCandle?.close && anchorCandle.close > 0
      ? anchorCandle.close
      : firstHourCandle?.open && firstHourCandle.open > 0
        ? firstHourCandle.open
        : firstHourCandle?.close && firstHourCandle.close > 0
          ? firstHourCandle.close
          : null;

  const pricesByHour: Record<string, HourlyUtcPriceCandle> = {};
  requestedHourKeys.forEach((k) => {
    if (fetchedByKey[k]) pricesByHour[k] = fetchedByKey[k];
  });

  const missingHourKeys = requestedHourKeys.filter((k) => !pricesByHour[k]);

  return {
    coin,
    pricesByHour,
    openingAnchorPriceUsd,
    sourceUsed,
    missingHourKeys,
  };
}
