import { useEffect, useMemo, useRef } from 'react';
import { ApiCredentials, useApiKeysStore } from '../store/apiKeysStore';
import { useSettingsStore } from '../store/settingsStore';
import { useSyncCoordinatorStore } from '../store/syncCoordinatorStore';
import { BybitTransactionService } from '../services/bybit/BybitTransactionService';
import { getBybitTxLogCache, getBybitTxLogMeta } from '../services/historyCache';
import { LogManager } from '../services/LogManager';

/**
 * Global background sync hook for Bybit transaction logs.
 * Mounted in WorkSpace.tsx alongside useHistoryCachePolling.
 *
 * Progressive sync behavior:
 * 1. On mount: starts deep sync if no prior sync exists
 * 2. Subsequent: incremental sync on the historyCacheInterval
 * 3. Reports progress via syncCoordinatorStore (isBybitTxSyncing, bybitTxProgress)
 */
export function useBybitTransactionSync() {
  const keys = useApiKeysStore(state => state.keys);
  const { useMockData, historyCacheInterval } = useSettingsStore();
  const {
    bybitTxLastSyncTime,
    setIsBybitTxSyncing,
    setBybitTxProgress,
    setBybitTxLastSyncTime,
    setBybitTxLatestTransactionTime,
    setBybitTxOldestTransactionTime,
    setBybitTxTotalRecords,
    setCachedTxLog,
    setBybitTxSyncError,
  } = useSyncCoordinatorStore();

  const activeBybitIdsSignature = useMemo(
    () =>
      keys
        .filter(k => k.exchange === 'bybit' && k.isActive)
        .map(k => k.id)
        .sort()
        .join(','),
    [keys]
  );
  const prevActiveBybitIdsRef = useRef<Set<string> | null>(null);

  useEffect(() => {
    if (useMockData) {
      prevActiveBybitIdsRef.current = null;
      return;
    }

    const bybitKeys = useApiKeysStore.getState().keys.filter(k => k.exchange === 'bybit' && k.isActive);
    if (bybitKeys.length === 0) {
      prevActiveBybitIdsRef.current = new Set();
      return;
    }

    const prevIds = prevActiveBybitIdsRef.current;
    prevActiveBybitIdsRef.current = new Set(bybitKeys.map(k => k.id));

    const service = new BybitTransactionService();

    const syncKeys = async (targetKeys: ApiCredentials[], respectInterval: boolean) => {
      if (targetKeys.length === 0) return;

      const now = Date.now();
      const intervalMs = (historyCacheInterval || 5) * 60 * 1000;
      if (respectInterval && now - bybitTxLastSyncTime < intervalMs && bybitTxLastSyncTime > 0) return;

      setIsBybitTxSyncing(true);
      setBybitTxProgress({ pct: 0, records: 0 });

      try {
        const startTime = Date.now();
        let totalNewRecords = 0;
        let isIncremental = false;

        const syncErrors: string[] = [];
        for (const key of targetKeys) {
          try {
            const meta = await getBybitTxLogMeta(key.id);
            if (meta && meta.latestTransactionTime > 0) {
              isIncremental = true;
              const newRecords = await service.syncIncremental(key, meta.latestTransactionTime);
              totalNewRecords += newRecords.length;
            } else {
              const preMeta = await getBybitTxLogMeta(key.id);
              const preCount = preMeta?.totalRecords || 0;
              await service.syncAll(key, (pct, records) => {
                setBybitTxProgress({ pct, records });
              });
              const postMeta = await getBybitTxLogMeta(key.id);
              totalNewRecords += (postMeta?.totalRecords || 0) - preCount;
            }
          } catch (err: any) {
            syncErrors.push(`${key.exchange} (${key.label}): ${err?.message || 'Sync failed'}`);
          }
        }
        const fetchEndTime = Date.now();

        // Reload full cache after sync for all active Bybit keys
        const activeBybitKeys = useApiKeysStore.getState().keys.filter(k => k.exchange === 'bybit' && k.isActive);
        const allEntries: any[] = [];
        for (const key of activeBybitKeys) {
          const cached = await getBybitTxLogCache(key.id);
          allEntries.push(...cached);
        }
        allEntries.sort((a, b) => b.transactionTime - a.transactionTime);
        setCachedTxLog(allEntries as any);

        const writeEndTime = Date.now();
        const fetchElapsed = fetchEndTime - startTime;
        const writeElapsed = writeEndTime - fetchEndTime;
        const totalSec = (writeEndTime - startTime) / 1000;

        const allTimes = allEntries.map((e: any) => e.transactionTime);
        if (allTimes.length > 0) {
          setBybitTxLatestTransactionTime(Math.max(...allTimes));
          setBybitTxOldestTransactionTime(Math.min(...allTimes));
        }
        setBybitTxTotalRecords(allEntries.length);
        setBybitTxLastSyncTime(now);

        if (syncErrors.length > 0) {
          setBybitTxSyncError(syncErrors.join('; '));
        } else if (targetKeys.length === activeBybitKeys.length) {
          setBybitTxSyncError(null);
        }

        LogManager.system(
          'BybitTxSync',
          `=== SYNC COMPLETE === ` +
          `Mode: ${isIncremental ? 'Incremental' : 'Deep'} | ` +
          `Fetch: ${(fetchElapsed / 1000).toFixed(1)}s | ` +
          `Write: ${(writeElapsed / 1000).toFixed(1)}s | ` +
          `Total: ${totalSec.toFixed(1)}s | ` +
          `${totalNewRecords} new records | ${allEntries.length} total records`
        );
      } catch (err: any) {
        LogManager.error('BybitTransactionSync', 'Deep sync error:', err);
        setBybitTxSyncError(err?.message || 'Error syncing Bybit transactions');
      } finally {
        setIsBybitTxSyncing(false);
        setBybitTxProgress(null);
      }
    };

    const reloadCacheOnly = async () => {
      const allEntries: any[] = [];
      for (const key of bybitKeys) {
        const cached = await getBybitTxLogCache(key.id);
        allEntries.push(...cached);
      }
      allEntries.sort((a, b) => b.transactionTime - a.transactionTime);
      setCachedTxLog(allEntries as any);
      setBybitTxTotalRecords(allEntries.length);
    };

    if (prevIds === null) {
      syncKeys(bybitKeys, true);
    } else {
      const newlyActivated = bybitKeys.filter(k => !prevIds.has(k.id));
      if (newlyActivated.length > 0) {
        syncKeys(newlyActivated, false);
      } else {
        reloadCacheOnly();
      }
    }

    const handleClearEvent = () => {
      const activeBybitKeys = useApiKeysStore.getState().keys.filter(k => k.exchange === 'bybit' && k.isActive);
      syncKeys(activeBybitKeys, true);
    };
    window.addEventListener('transactions-cache-cleared', handleClearEvent);
    window.addEventListener('history-cache-cleared', handleClearEvent);

    // Periodic incremental sync
    const intervalMs = (historyCacheInterval || 5) * 60 * 1000;
    const intervalId = setInterval(async () => {
      const store = useSyncCoordinatorStore.getState();
      if (store.isBybitTxSyncing) return;

      const activeBybitKeys = useApiKeysStore.getState().keys.filter(k => k.exchange === 'bybit' && k.isActive);
      if (activeBybitKeys.length === 0) return;

      setIsBybitTxSyncing(true);
      try {
        const startTime = Date.now();
        let totalNewRecords = 0;

        const syncErrors: string[] = [];
        for (const key of activeBybitKeys) {
          try {
            const meta = await getBybitTxLogMeta(key.id);
            if (meta && meta.latestTransactionTime > 0) {
              const newRecords = await service.syncIncremental(key, meta.latestTransactionTime);
              totalNewRecords += newRecords.length;
            }
          } catch (err: any) {
            syncErrors.push(`${key.exchange} (${key.label}): ${err?.message || 'Sync failed'}`);
          }
        }
        const fetchEndTime = Date.now();

        const allEntries: any[] = [];
        for (const key of activeBybitKeys) {
          const cached = await getBybitTxLogCache(key.id);
          allEntries.push(...cached);
        }
        allEntries.sort((a, b) => b.transactionTime - a.transactionTime);
        setCachedTxLog(allEntries as any);
        setBybitTxTotalRecords(allEntries.length);
        setBybitTxLastSyncTime(Date.now());

        if (syncErrors.length > 0) {
          setBybitTxSyncError(syncErrors.join('; '));
        } else {
          setBybitTxSyncError(null);
        }

        const writeEndTime = Date.now();
        const fetchElapsed = fetchEndTime - startTime;
        const writeElapsed = writeEndTime - fetchEndTime;
        const totalSec = (writeEndTime - startTime) / 1000;

        LogManager.system(
          'BybitTxSync',
          `=== SYNC COMPLETE === ` +
          `Mode: Incremental (Interval) | ` +
          `Fetch: ${(fetchElapsed / 1000).toFixed(1)}s | ` +
          `Write: ${(writeElapsed / 1000).toFixed(1)}s | ` +
          `Total: ${totalSec.toFixed(1)}s | ` +
          `${totalNewRecords} new records | ${allEntries.length} total records`
        );
      } catch (err: any) {
        LogManager.error('BybitTransactionSync', 'Incremental sync error:', err);
        setBybitTxSyncError(err?.message || 'Error syncing Bybit transactions');
      } finally {
        setIsBybitTxSyncing(false);
        setBybitTxProgress(null);
      }
    }, intervalMs);

    return () => {
      clearInterval(intervalId);
      window.removeEventListener('transactions-cache-cleared', handleClearEvent);
      window.removeEventListener('history-cache-cleared', handleClearEvent);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeBybitIdsSignature, useMockData, historyCacheInterval]);
}
