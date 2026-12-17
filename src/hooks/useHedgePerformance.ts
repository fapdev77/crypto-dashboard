import { useState, useEffect, useMemo, useRef } from 'react';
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
  fetchHistoricalDailyPrices,
  toUtcDateKey,
  type DailyPriceExchangeSource,
  type DailyUtcPriceCandle,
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

  const [pricesByDate, setPricesByDate] = useState<Record<string, DailyUtcPriceCandle>>({});
  const [priceSourceUsed, setPriceSourceUsed] = useState<DailyPriceExchangeSource | null>(null);
  const [isLoadingPrices, setIsLoadingPrices] = useState(false);

  // Sync live coordinator log updates immediately
  useEffect(() => {
    if (useMockData) return;
    if (cachedTxLog && cachedTxLog.length > 0) {
      setBybitEntries([...cachedTxLog].sort((a, b) => b.transactionTime - a.transactionTime));
    }
    if (cachedBitgetTxLog && cachedBitgetTxLog.length > 0) {
      setBitgetEntries([...cachedBitgetTxLog].sort((a, b) => b.transactionTime - a.transactionTime));
    }
    if (cachedOkxTxLog && cachedOkxTxLog.length > 0) {
      setOkxEntries([...cachedOkxTxLog].sort((a, b) => b.transactionTime - a.transactionTime));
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

        const mergedBybit = bybitRes.flat().sort((a, b) => b.transactionTime - a.transactionTime);
        const mergedBitget = bitgetRes.flat().sort((a, b) => b.transactionTime - a.transactionTime);
        const mergedOkx = okxRes.flat().sort((a, b) => b.transactionTime - a.transactionTime);

        if (mergedBybit.length > 0 || (cachedTxLog?.length ?? 0) === 0) setBybitEntries(mergedBybit);
        if (mergedBitget.length > 0 || (cachedBitgetTxLog?.length ?? 0) === 0) setBitgetEntries(mergedBitget);
        if (mergedOkx.length > 0 || (cachedOkxTxLog?.length ?? 0) === 0) setOkxEntries(mergedOkx);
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

  // Reference clock: in Simulation Mode, anchor relative presets (7D, 30D, etc.) to latest mock activity
  const effectiveNowMs = useMemo(() => {
    if (!useMockData) return Date.now();
    if (unifiedEntries.length === 0) return Date.now();
    return unifiedEntries[unifiedEntries.length - 1].transactionTime;
  }, [useMockData, unifiedEntries]);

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

  // Resolve exact historical daily window needed for fetching real exchange candles
  const priceFetchWindow = useMemo(() => {
    const coin = (filters.coin || 'BTC').toUpperCase().trim();
    const coinTx = unifiedEntries.filter((e) => (e.currency || '').toUpperCase().trim() === coin);

    const startTimeMs =
      utcRange.startTime ??
      (coinTx.length > 0
        ? coinTx[0].transactionTime
        : effectiveNowMs - 6 * ONE_DAY_MS);
    const endTimeMs =
      utcRange.endTime ??
      (coinTx.length > 0 ? Math.max(coinTx[coinTx.length - 1].transactionTime, effectiveNowMs) : effectiveNowMs);

    const anchorPrices: Record<string, number> = {};
    if (useMockData) {
      coinTx.forEach((e) => {
        if (e.tradePrice > 0) {
          anchorPrices[toUtcDateKey(e.transactionTime)] = e.tradePrice;
        }
      });
    }

    return {
      coin,
      startTimeMs: Math.min(startTimeMs, endTimeMs),
      endTimeMs: Math.max(startTimeMs, endTimeMs),
      anchorPrices,
    };
  }, [filters.coin, unifiedEntries, utcRange, effectiveNowMs, useMockData]);

  // Fetch real daily UTC candles for selected coin & period
  useEffect(() => {
    if (!priceFetchWindow.coin) return;
    const controller = new AbortController();
    let isMounted = true;

    setIsLoadingPrices(true);
    fetchHistoricalDailyPrices({
      coin: priceFetchWindow.coin,
      startTimeMs: priceFetchWindow.startTimeMs,
      endTimeMs: priceFetchWindow.endTimeMs,
      preferredExchange: filters.exchange,
      isSimulation: useMockData,
      simulationAnchorPrices: priceFetchWindow.anchorPrices,
      signal: controller.signal,
    })
      .then((res) => {
        if (!isMounted || controller.signal.aborted) return;
        setPricesByDate(res.pricesByDate);
        setPriceSourceUsed(res.sourceUsed);
      })
      .catch((err) => {
        if (!isMounted || controller.signal.aborted) return;
        console.warn('Historical daily prices fetch error:', err);
      })
      .finally(() => {
        if (isMounted && !controller.signal.aborted) {
          setIsLoadingPrices(false);
        }
      });

    return () => {
      isMounted = false;
      controller.abort();
    };
  }, [
    priceFetchWindow.coin,
    priceFetchWindow.startTimeMs,
    priceFetchWindow.endTimeMs,
    filters.exchange,
    useMockData,
  ]);

  const performanceResult = useMemo<HedgePerformanceResult>(
    () =>
      computeHedgePerformance({
        unifiedEntries,
        filters,
        pricesByDate,
        balances: activeBalances,
        positions: activePositions,
        dateRange: utcRange,
        nowMs: effectiveNowMs,
        locale: i18n.language,
      }),
    [
      unifiedEntries,
      filters,
      pricesByDate,
      activeBalances,
      activePositions,
      utcRange,
      effectiveNowMs,
      i18n.language,
    ]
  );

  const isSyncing = isBybitTxSyncing || isBitgetTxSyncing || isOkxTxSyncing;
  const syncError = bybitTxSyncError || bitgetTxSyncError || okxTxSyncError || null;

  return {
    performanceResult,
    availableCoins,
    effectiveNowMs,
    priceSourceUsed,
    isLoading: isLoadingLogs,
    isLoadingPrices,
    isSyncing,
    error: syncError,
  };
}
