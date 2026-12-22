import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import mockBybitTxData from '../mock/bybit-transactions.json';
import mockBitgetTxData from '../mock/bitget-transactions.json';
import mockOkxTxData from '../mock/okx-transactions.json';
import mockBalancesData from '../mock/balances.json';
import mockPositionsData from '../mock/positions.json';
import type {
  BybitTransactionLogEntry,
  BitgetTransactionLogEntry,
  OkxTransactionLogEntry,
  UnifiedPosition,
} from '../types';
import { useApiKeysStore } from '../store/apiKeysStore';
import { useSettingsStore } from '../store/settingsStore';
import { useSyncCoordinatorStore } from '../store/syncCoordinatorStore';
import { useBalancesStore } from '../store/balancesStore';
import { usePositionsStore } from '../store/positionsStore';
import {
  getBybitTxLogCache,
  getBitgetTxLogCache,
  getOkxTxLogCache,
} from '../services/historyCache';
import {
  ONE_HOUR_MS,
  fetchHistoricalDailyPrices,
  fetchHistoricalHourlyPrices,
  toUtcDateKey,
  toUtcHourKey,
  type DailyPriceExchangeSource,
  type DailyUtcPriceCandle,
  type HourlyUtcPriceCandle,
} from '../services/pricing/historicalDailyPrice';
import { resolveUtcPeriodDateRange, ONE_DAY_MS } from '../utils/dateTimeHelper';
import {
  normalizeEntriesForHedgePerformance,
  getAvailableCoinMAssets,
  computeHedgePerformance,
  defaultHedgePerformanceFilters,
  type HedgePerformanceFilters,
  type HedgePerformanceResult,
  type HedgeBalanceSnapshotInput,
} from '../utils/hedgePerformanceEngine';

export {
  defaultHedgePerformanceFilters,
  type HedgePerformanceFilters,
  type HedgePerformanceResult,
};

interface PriceSnapshotState {
  key: string;
  coin: string;
  granularity: '1h' | '1d';
  mode: 'mock' | 'live';
  pricesByDate: Record<string, DailyUtcPriceCandle>;
  pricesByHour: Record<string, HourlyUtcPriceCandle>;
  openingAnchorPriceUsd: number | null;
  sourceUsed: DailyPriceExchangeSource | null;
}

const MAX_PRICE_SNAPSHOT_CACHE = 24;

export function floorToUtcHourMs(ms: number): number {
  return Math.floor(ms / ONE_HOUR_MS) * ONE_HOUR_MS;
}

function getTxEntryFingerprint(entry: unknown): string {
  if (!entry || typeof entry !== 'object') return '';
  const rec = entry as Record<string, unknown>;
  return [
    rec.transactionTime ?? '',
    rec.id ?? rec.billId ?? rec.orderId ?? rec.tradeId ?? rec.clOrdId ?? '',
    rec.cashFlow ?? rec.change ?? rec.balChg ?? '',
    rec.pnl ?? rec.fillPnl ?? '',
    rec.fee ?? '',
  ].join(':');
}

export function areTxLogArraysEquivalent<T>(prev: T[], next: T[]): boolean {
  if (prev === next) return true;
  if (prev.length !== next.length) return false;
  for (let i = 0; i < prev.length; i++) {
    if (prev[i] === next[i]) continue;
    if (getTxEntryFingerprint(prev[i]) !== getTxEntryFingerprint(next[i])) {
      return false;
    }
  }
  return true;
}

function sortByTxTimeDesc<T extends { transactionTime: number }>(entries: T[]): T[] {
  return [...entries].sort((a, b) => b.transactionTime - a.transactionTime);
}

export function useHedgePerformance(filters: HedgePerformanceFilters = defaultHedgePerformanceFilters) {
  const { i18n } = useTranslation();
  const keys = useApiKeysStore((state) => state.keys);
  const useMockData = useSettingsStore((state) => state.useMockData);
  const historyCacheVersion = useSettingsStore((state) => state.historyCacheVersion);

  const balancesMap = useBalancesStore((state) => state.balances);
  const positionsMap = usePositionsStore((state) => state.positions);

  const bybitTxLastSyncTime = useSyncCoordinatorStore((state) => state.bybitTxLastSyncTime);
  const bitgetTxLastSyncTime = useSyncCoordinatorStore((state) => state.bitgetTxLastSyncTime);
  const okxTxLastSyncTime = useSyncCoordinatorStore((state) => state.okxTxLastSyncTime);
  const cachedTxLog = useSyncCoordinatorStore((state) => state.cachedTxLog);
  const cachedBitgetTxLog = useSyncCoordinatorStore((state) => state.cachedBitgetTxLog);
  const cachedOkxTxLog = useSyncCoordinatorStore((state) => state.cachedOkxTxLog);
  const isBybitTxSyncing = useSyncCoordinatorStore((state) => state.isBybitTxSyncing);
  const isBitgetTxSyncing = useSyncCoordinatorStore((state) => state.isBitgetTxSyncing);
  const isOkxTxSyncing = useSyncCoordinatorStore((state) => state.isOkxTxSyncing);
  const bybitTxSyncError = useSyncCoordinatorStore((state) => state.bybitTxSyncError);
  const bitgetTxSyncError = useSyncCoordinatorStore((state) => state.bitgetTxSyncError);
  const okxTxSyncError = useSyncCoordinatorStore((state) => state.okxTxSyncError);

  const hasLoadedOnceRef = useRef(false);

  const [bybitEntries, setBybitEntries] = useState<BybitTransactionLogEntry[]>(() => {
    if (useMockData) {
      return [...mockBybitTxData].sort(
        (a: { transactionTime: number }, b: { transactionTime: number }) => b.transactionTime - a.transactionTime
      ) as unknown as BybitTransactionLogEntry[];
    }
    return (cachedTxLog as BybitTransactionLogEntry[]) || [];
  });
  const [bitgetEntries, setBitgetEntries] = useState<BitgetTransactionLogEntry[]>(() => {
    if (useMockData) {
      return [...mockBitgetTxData].sort(
        (a: { transactionTime: number }, b: { transactionTime: number }) => b.transactionTime - a.transactionTime
      ) as unknown as BitgetTransactionLogEntry[];
    }
    return (cachedBitgetTxLog as BitgetTransactionLogEntry[]) || [];
  });
  const [okxEntries, setOkxEntries] = useState<OkxTransactionLogEntry[]>(() => {
    if (useMockData) {
      return [...mockOkxTxData].sort(
        (a: { transactionTime: number }, b: { transactionTime: number }) => b.transactionTime - a.transactionTime
      ) as unknown as OkxTransactionLogEntry[];
    }
    return (cachedOkxTxLog as OkxTransactionLogEntry[]) || [];
  });

  const [isLoadingLogs, setIsLoadingLogs] = useState(() => {
    if (useMockData) return false;
    const activeKeys = keys.filter((k) => k.isActive);
    if (activeKeys.length === 0) return false;
    const hasCached =
      (cachedTxLog?.length ?? 0) > 0 ||
      (cachedBitgetTxLog?.length ?? 0) > 0 ||
      (cachedOkxTxLog?.length ?? 0) > 0;
    return !hasCached;
  });

  const [priceState, setPriceState] = useState<PriceSnapshotState>({
    key: '',
    coin: '',
    granularity: '1d',
    mode: useMockData ? 'mock' : 'live',
    pricesByDate: {},
    pricesByHour: {},
    openingAnchorPriceUsd: null,
    sourceUsed: null,
  });
  const [isLoadingPrices, setIsLoadingPrices] = useState(false);
  const [priceRefreshCount, setPriceRefreshCount] = useState(0);
  const bypassNextLiveCacheRef = useRef(false);
  const priceSnapshotCacheRef = useRef<Map<string, PriceSnapshotState>>(new Map());

  // Track the current UTC hour bucket in live mode so background syncs never churn effectiveNowMs
  const [liveHourBucketMs, setLiveHourBucketMs] = useState<number>(() => floorToUtcHourMs(Date.now()));
  useEffect(() => {
    if (useMockData) return;
    const intervalId = window.setInterval(() => {
      const nextBucket = floorToUtcHourMs(Date.now());
      setLiveHourBucketMs((prev) => (prev === nextBucket ? prev : nextBucket));
    }, 60 * 1000);
    return () => window.clearInterval(intervalId);
  }, [useMockData]);

  // Sync live coordinator log updates only when content actually changes
  useEffect(() => {
    if (useMockData) return;
    if (cachedTxLog && cachedTxLog.length > 0) {
      const sorted = sortByTxTimeDesc(cachedTxLog);
      setBybitEntries((prev) => (areTxLogArraysEquivalent(prev, sorted) ? prev : sorted));
    }
    if (cachedBitgetTxLog && cachedBitgetTxLog.length > 0) {
      const sorted = sortByTxTimeDesc(cachedBitgetTxLog);
      setBitgetEntries((prev) => (areTxLogArraysEquivalent(prev, sorted) ? prev : sorted));
    }
    if (cachedOkxTxLog && cachedOkxTxLog.length > 0) {
      const sorted = sortByTxTimeDesc(cachedOkxTxLog);
      setOkxEntries((prev) => (areTxLogArraysEquivalent(prev, sorted) ? prev : sorted));
    }
  }, [useMockData, cachedTxLog, cachedBitgetTxLog, cachedOkxTxLog]);

  // Load entries from IndexedDB cache or mock datasets
  useEffect(() => {
    let isMounted = true;

    const loadData = async () => {
      if (!hasLoadedOnceRef.current) {
        const hasExisting = bybitEntries.length > 0 || bitgetEntries.length > 0 || okxEntries.length > 0;
        if (!hasExisting && !useMockData && keys.filter((k) => k.isActive).length > 0) {
          setIsLoadingLogs(true);
        }
      }

      if (useMockData) {
        if (isMounted) {
          setBybitEntries(
            [...mockBybitTxData].sort(
              (a: { transactionTime: number }, b: { transactionTime: number }) => b.transactionTime - a.transactionTime
            ) as unknown as BybitTransactionLogEntry[]
          );
          setBitgetEntries(
            [...mockBitgetTxData].sort(
              (a: { transactionTime: number }, b: { transactionTime: number }) => b.transactionTime - a.transactionTime
            ) as unknown as BitgetTransactionLogEntry[]
          );
          setOkxEntries(
            [...mockOkxTxData].sort(
              (a: { transactionTime: number }, b: { transactionTime: number }) => b.transactionTime - a.transactionTime
            ) as unknown as OkxTransactionLogEntry[]
          );
          hasLoadedOnceRef.current = true;
          setIsLoadingLogs(false);
        }
        return;
      }

      const activeKeys = keys.filter((k) => k.isActive);
      if (activeKeys.length === 0) {
        if (isMounted) {
          setBybitEntries([]);
          setBitgetEntries([]);
          setOkxEntries([]);
          hasLoadedOnceRef.current = true;
          setIsLoadingLogs(false);
        }
        return;
      }

      const bybitKeys = activeKeys.filter((k) => k.exchange.toLowerCase() === 'bybit');
      const bitgetKeys = activeKeys.filter((k) => k.exchange.toLowerCase() === 'bitget');
      const okxKeys = activeKeys.filter((k) => k.exchange.toLowerCase() === 'okx');

      try {
        const [bybitRes, bitgetRes, okxRes] = await Promise.all([
          Promise.all(bybitKeys.map((k) => getBybitTxLogCache(k.id))),
          Promise.all(bitgetKeys.map((k) => getBitgetTxLogCache(k.id))),
          Promise.all(okxKeys.map((k) => getOkxTxLogCache(k.id))),
        ]);

        if (!isMounted) return;

        const mergedBybit = sortByTxTimeDesc(bybitRes.flat());
        const mergedBitget = sortByTxTimeDesc(bitgetRes.flat());
        const mergedOkx = sortByTxTimeDesc(okxRes.flat());

        if (mergedBybit.length > 0 || (cachedTxLog?.length ?? 0) === 0) {
          setBybitEntries((prev) => (areTxLogArraysEquivalent(prev, mergedBybit) ? prev : mergedBybit));
        }
        if (mergedBitget.length > 0 || (cachedBitgetTxLog?.length ?? 0) === 0) {
          setBitgetEntries((prev) => (areTxLogArraysEquivalent(prev, mergedBitget) ? prev : mergedBitget));
        }
        if (mergedOkx.length > 0 || (cachedOkxTxLog?.length ?? 0) === 0) {
          setOkxEntries((prev) => (areTxLogArraysEquivalent(prev, mergedOkx) ? prev : mergedOkx));
        }
      } catch (err) {
        console.error('Error loading hedge performance transaction logs:', err);
      } finally {
        if (isMounted) {
          hasLoadedOnceRef.current = true;
          setIsLoadingLogs(false);
        }
      }
    };

    loadData();
  }, [keys, useMockData, historyCacheVersion, bybitTxLastSyncTime, bitgetTxLastSyncTime, okxTxLastSyncTime]);

  const activeKeyIds = useMemo(() => new Set(keys.filter((k) => k.isActive).map((k) => k.id)), [keys]);

  const activeBalances = useMemo<HedgeBalanceSnapshotInput[]>(() => {
    const rawList = useMockData
      ? (mockBalancesData as HedgeBalanceSnapshotInput[])
      : Object.values(balancesMap);

    return rawList.filter((b) =>
      useMockData
        ? b.connectionId.startsWith('mocked-data')
        : !b.connectionId.startsWith('mocked-data') && activeKeyIds.has(b.connectionId)
    );
  }, [balancesMap, useMockData, activeKeyIds]);

  const activePositions = useMemo<UnifiedPosition[]>(() => {
    const rawList = useMockData
      ? (mockPositionsData as unknown as UnifiedPosition[])
      : Object.values(positionsMap);

    return rawList.filter((p) =>
      useMockData
        ? p.connectionId.startsWith('mocked-data')
        : !p.connectionId.startsWith('mocked-data') && activeKeyIds.has(p.connectionId)
    );
  }, [positionsMap, useMockData, activeKeyIds]);

  const unifiedEntries = useMemo(
    () => normalizeEntriesForHedgePerformance({ bybitEntries, bitgetEntries, okxEntries }),
    [bybitEntries, bitgetEntries, okxEntries]
  );

  const availableCoins = useMemo(
    () =>
      getAvailableCoinMAssets({
        unifiedEntries,
        balances: activeBalances,
        positions: activePositions,
        exchange: filters.exchange,
        accountId: filters.accountId,
      }),
    [unifiedEntries, activeBalances, activePositions, filters.exchange, filters.accountId]
  );

  // Reference clock: in live mode use the stable UTC hour bucket (no ms churn on background syncs);
  // in Simulation Mode anchor relative presets (7D, 30D, etc.) to latest mock activity.
  const effectiveNowMs = useMemo(() => {
    if (!useMockData) return liveHourBucketMs;
    if (unifiedEntries.length === 0) return liveHourBucketMs;
    return unifiedEntries[unifiedEntries.length - 1].transactionTime;
  }, [useMockData, unifiedEntries, liveHourBucketMs]);

  const utcRange = useMemo(
    () =>
      resolveUtcPeriodDateRange(
        filters.timePeriod,
        filters.customStartDate,
        filters.customEndDate,
        new Date(effectiveNowMs)
      ),
    [filters.timePeriod, filters.customStartDate, filters.customEndDate, effectiveNowMs]
  );

  // Resolve exact historical daily or hourly window needed for fetching real exchange candles
  const priceFetchWindow = useMemo(() => {
    const coin = (filters.coin || 'BTC').toUpperCase().trim();
    const coinTx = unifiedEntries.filter((e) => (e.currency || '').toUpperCase().trim() === coin);

    const rawStartTimeMs =
      utcRange.startTime ??
      (coinTx.length > 0
        ? coinTx[0].transactionTime
        : effectiveNowMs - 6 * ONE_DAY_MS);
    const rawEndTimeMs =
      utcRange.endTime ??
      (coinTx.length > 0 ? Math.max(coinTx[coinTx.length - 1].transactionTime, effectiveNowMs) : effectiveNowMs);

    const startTimeMs = Math.min(rawStartTimeMs, rawEndTimeMs);
    const endTimeMs = Math.max(rawStartTimeMs, rawEndTimeMs);

    const sDate = new Date(startTimeMs);
    const eDate = new Date(endTimeMs);
    const startMidnightMs = Date.UTC(sDate.getUTCFullYear(), sDate.getUTCMonth(), sDate.getUTCDate());
    const endMidnightMs = Date.UTC(eDate.getUTCFullYear(), eDate.getUTCMonth(), eDate.getUTCDate());
    const isSingleUtcDay = startMidnightMs === endMidnightMs;
    const todayUtcKey = toUtcDateKey(effectiveNowMs);
    const singleDayKey = toUtcDateKey(startMidnightMs);
    const rawHourlyEndTimeMs =
      singleDayKey === todayUtcKey
        ? Math.min(endTimeMs, Math.max(startMidnightMs, effectiveNowMs))
        : singleDayKey < todayUtcKey
          ? startMidnightMs + ONE_DAY_MS - 1
          : startMidnightMs;
    const hourlyEndTimeMs = floorToUtcHourMs(rawHourlyEndTimeMs);

    const anchorPrices: Record<string, number> = {};
    const anchorPricesByHour: Record<string, number> = {};
    if (useMockData) {
      coinTx.forEach((e) => {
        if (e.tradePrice > 0) {
          anchorPrices[toUtcDateKey(e.transactionTime)] = e.tradePrice;
          anchorPricesByHour[toUtcHourKey(e.transactionTime)] = e.tradePrice;
        }
      });
    }

    return {
      coin,
      startTimeMs,
      endTimeMs,
      startMidnightMs,
      hourlyEndTimeMs,
      isSingleUtcDay,
      anchorPrices,
      anchorPricesByHour,
    };
  }, [filters.coin, unifiedEntries, utcRange, effectiveNowMs, useMockData]);

  const currentGranularity: '1h' | '1d' = priceFetchWindow.isSingleUtcDay ? '1h' : '1d';
  const currentMode: 'mock' | 'live' = useMockData ? 'mock' : 'live';

  const currentPriceKey = useMemo(
    () =>
      [
        priceFetchWindow.coin,
        currentGranularity,
        priceFetchWindow.startTimeMs,
        priceFetchWindow.endTimeMs,
        priceFetchWindow.startMidnightMs,
        priceFetchWindow.hourlyEndTimeMs,
        filters.exchange,
        currentMode,
      ].join('|'),
    [
      priceFetchWindow.coin,
      currentGranularity,
      priceFetchWindow.startTimeMs,
      priceFetchWindow.endTimeMs,
      priceFetchWindow.startMidnightMs,
      priceFetchWindow.hourlyEndTimeMs,
      filters.exchange,
      currentMode,
    ]
  );

  // Fetch real daily (or 1H UTC when single-day filter) candles for selected coin & period
  useEffect(() => {
    if (!priceFetchWindow.coin) return;
    const controller = new AbortController();
    let isMounted = true;

    const commitSnapshot = (snapshot: PriceSnapshotState) => {
      const cache = priceSnapshotCacheRef.current;
      cache.delete(snapshot.key);
      cache.set(snapshot.key, snapshot);
      if (cache.size > MAX_PRICE_SNAPSHOT_CACHE) {
        const oldestKey = cache.keys().next().value;
        if (oldestKey) cache.delete(oldestKey);
      }
      setPriceState(snapshot);
    };

    // Hydrate cached snapshot immediately for zero-flash period toggling
    const cachedSnapshot = priceSnapshotCacheRef.current.get(currentPriceKey);
    if (cachedSnapshot) {
      setPriceState((prev) => (prev.key === cachedSnapshot.key ? prev : cachedSnapshot));
    }

    const bypassLiveCache = bypassNextLiveCacheRef.current;
    bypassNextLiveCacheRef.current = false;

    setIsLoadingPrices(true);

    if (priceFetchWindow.isSingleUtcDay) {
      fetchHistoricalHourlyPrices({
        coin: priceFetchWindow.coin,
        dayStartMidnightMs: priceFetchWindow.startMidnightMs,
        endTimeMs: priceFetchWindow.hourlyEndTimeMs,
        preferredExchange: filters.exchange,
        isSimulation: useMockData,
        simulationAnchorPricesByHour: priceFetchWindow.anchorPricesByHour,
        bypassLiveCache,
        signal: controller.signal,
      })
        .then((res) => {
          if (!isMounted || controller.signal.aborted) return;
          commitSnapshot({
            key: currentPriceKey,
            coin: priceFetchWindow.coin,
            granularity: '1h',
            mode: currentMode,
            pricesByDate: {},
            pricesByHour: res.pricesByHour,
            openingAnchorPriceUsd: res.openingAnchorPriceUsd,
            sourceUsed: res.sourceUsed,
          });
        })
        .catch((err) => {
          if (!isMounted || controller.signal.aborted) return;
          console.warn('Historical hourly prices fetch error:', err);
          if (!cachedSnapshot) {
            setPriceState({
              key: currentPriceKey,
              coin: priceFetchWindow.coin,
              granularity: '1h',
              mode: currentMode,
              pricesByDate: {},
              pricesByHour: {},
              openingAnchorPriceUsd: null,
              sourceUsed: null,
            });
          }
        })
        .finally(() => {
          if (isMounted && !controller.signal.aborted) {
            setIsLoadingPrices(false);
          }
        });
    } else {
      fetchHistoricalDailyPrices({
        coin: priceFetchWindow.coin,
        startTimeMs: priceFetchWindow.startTimeMs,
        endTimeMs: priceFetchWindow.endTimeMs,
        preferredExchange: filters.exchange,
        isSimulation: useMockData,
        simulationAnchorPrices: priceFetchWindow.anchorPrices,
        bypassLiveCache,
        signal: controller.signal,
      })
        .then((res) => {
          if (!isMounted || controller.signal.aborted) return;
          commitSnapshot({
            key: currentPriceKey,
            coin: priceFetchWindow.coin,
            granularity: '1d',
            mode: currentMode,
            pricesByDate: res.pricesByDate,
            pricesByHour: {},
            openingAnchorPriceUsd: null,
            sourceUsed: res.sourceUsed,
          });
        })
        .catch((err) => {
          if (!isMounted || controller.signal.aborted) return;
          console.warn('Historical daily prices fetch error:', err);
          if (!cachedSnapshot) {
            setPriceState({
              key: currentPriceKey,
              coin: priceFetchWindow.coin,
              granularity: '1d',
              mode: currentMode,
              pricesByDate: {},
              pricesByHour: {},
              openingAnchorPriceUsd: null,
              sourceUsed: null,
            });
          }
        })
        .finally(() => {
          if (isMounted && !controller.signal.aborted) {
            setIsLoadingPrices(false);
          }
        });
    }

    return () => {
      isMounted = false;
      controller.abort();
    };
  }, [
    currentPriceKey,
    currentMode,
    priceFetchWindow.coin,
    priceFetchWindow.isSingleUtcDay,
    priceFetchWindow.startTimeMs,
    priceFetchWindow.endTimeMs,
    priceFetchWindow.startMidnightMs,
    priceFetchWindow.hourlyEndTimeMs,
    filters.exchange,
    useMockData,
    priceRefreshCount,
  ]);

  const cachedForCurrentKey = priceSnapshotCacheRef.current.get(currentPriceKey);
  const displaySnapshot =
    priceState.key === currentPriceKey
      ? priceState
      : cachedForCurrentKey ??
        (priceState.coin === priceFetchWindow.coin &&
        priceState.granularity === currentGranularity &&
        priceState.mode === currentMode
          ? priceState
          : null);

  const effectivePricesByDate = displaySnapshot?.pricesByDate ?? {};
  const effectivePricesByHour = displaySnapshot?.pricesByHour ?? {};
  const effectiveOpeningAnchorPriceUsd = displaySnapshot?.openingAnchorPriceUsd ?? null;
  const effectivePriceSourceUsed = displaySnapshot?.sourceUsed ?? null;

  const isPriceDataStale = Boolean(priceFetchWindow.coin) && priceState.key !== currentPriceKey;
  const effectiveIsLoadingPrices = isLoadingPrices || (isPriceDataStale && !cachedForCurrentKey);
  // Reserve full skeleton loader strictly for initial load or coin/mode/granularity changes with no cached snapshot
  const isLoadingPriceSkeleton = Boolean(priceFetchWindow.coin) && !displaySnapshot && effectiveIsLoadingPrices;

  const performanceResult = useMemo<HedgePerformanceResult>(
    () =>
      computeHedgePerformance({
        unifiedEntries,
        filters,
        pricesByDate: effectivePricesByDate,
        pricesByHour: effectivePricesByHour,
        openingAnchorPriceUsd: effectiveOpeningAnchorPriceUsd,
        balances: activeBalances,
        positions: activePositions,
        dateRange: utcRange,
        nowMs: effectiveNowMs,
        locale: i18n.language,
      }),
    [
      unifiedEntries,
      filters,
      effectivePricesByDate,
      effectivePricesByHour,
      effectiveOpeningAnchorPriceUsd,
      activeBalances,
      activePositions,
      utcRange,
      effectiveNowMs,
      i18n.language,
    ]
  );

  const refreshCurrentPrice = useCallback(() => {
    if (useMockData || !priceFetchWindow.coin) return;
    bypassNextLiveCacheRef.current = true;
    setPriceRefreshCount((c) => c + 1);
  }, [useMockData, priceFetchWindow.coin]);

  const isSyncing = isBybitTxSyncing || isBitgetTxSyncing || isOkxTxSyncing;
  const syncError = bybitTxSyncError || bitgetTxSyncError || okxTxSyncError || null;

  return {
    performanceResult,
    availableCoins,
    effectiveNowMs,
    priceSourceUsed: effectivePriceSourceUsed,
    refreshCurrentPrice,
    isLoading: isLoadingLogs,
    isLoadingPrices: effectiveIsLoadingPrices,
    isLoadingPriceSkeleton,
    isSyncing,
    error: syncError,
  };
}
