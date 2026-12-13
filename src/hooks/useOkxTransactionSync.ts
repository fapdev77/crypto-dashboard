import { useEffect, useMemo, useRef } from 'react';
import { ApiCredentials, useApiKeysStore } from '../store/apiKeysStore';
import { useSettingsStore } from '../store/settingsStore';
import { useSyncCoordinatorStore } from '../store/syncCoordinatorStore';
import { OkxTransactionService } from '../services/okx/OkxTransactionService';
import { getOkxTxLogCache, getOkxTxLogMeta } from '../services/historyCache';
import { LogManager } from '../services/LogManager';

/**
 * Global background sync hook for OKX transaction logs.
 * Mounted in WorkSpace.tsx alongside useHistoryCachePolling.
 */
export function useOkxTransactionSync() {
  const keys = useApiKeysStore(state => state.keys);
  const { useMockData, historyCacheInterval } = useSettingsStore();
  const {
    okxTxLastSyncTime,
    setIsOkxTxSyncing,
    setOkxTxProgress,
    setOkxTxLastSyncTime,
    setOkxTxLatestTransactionTime,
    setOkxTxOldestTransactionTime,
    setOkxTxTotalRecords,
    setCachedOkxTxLog,
  } = useSyncCoordinatorStore();

  const activeOkxIdsSignature = useMemo(
    () =>
      keys
        .filter(k => k.exchange === 'okx' && k.isActive)
        .map(k => k.id)
        .sort()
        .join(','),
    [keys]
  );
  const prevActiveOkxIdsRef = useRef<Set<string> | null>(null);

  useEffect(() => {
    if (useMockData) {
      prevActiveOkxIdsRef.current = null;
      return;
    }

    const okxKeys = useApiKeysStore.getState().keys.filter(k => k.exchange === 'okx' && k.isActive);
    if (okxKeys.length === 0) {
      prevActiveOkxIdsRef.current = new Set();
      return;
    }

    const prevIds = prevActiveOkxIdsRef.current;
    prevActiveOkxIdsRef.current = new Set(okxKeys.map(k => k.id));

    const service = new OkxTransactionService();

    const syncKeys = async (targetKeys: ApiCredentials[], respectInterval: boolean) => {
      if (targetKeys.length === 0) return;

      const now = Date.now();
      const intervalMs = (historyCacheInterval || 5) * 60 * 1000;
      if (respectInterval && now - okxTxLastSyncTime < intervalMs && okxTxLastSyncTime > 0) return;

      setIsOkxTxSyncing(true);
      setOkxTxProgress({ pct: 0, records: 0 });

      try {
        const startTime = Date.now();
        let totalNewRecords = 0;
        let isIncremental = false;

        const syncErrors: string[] = [];
        for (const key of targetKeys) {
          try {
            const meta = await getOkxTxLogMeta(key.id);
            if (meta && meta.latestTransactionTime > 0) {
              isIncremental = true;
              const newRecords = await service.syncIncremental(key, meta.latestTransactionTime);
              totalNewRecords += newRecords.length;
            } else {
              const preMeta = await getOkxTxLogMeta(key.id);
              const preCount = preMeta?.totalRecords || 0;
              await service.syncAll(key, (pct, records) => {
                setOkxTxProgress({ pct, records });
              });
              const postMeta = await getOkxTxLogMeta(key.id);
              totalNewRecords += (postMeta?.totalRecords || 0) - preCount;
            }
          } catch (err: any) {
            syncErrors.push(`${key.exchange} (${key.label}): ${err?.message || 'Sync failed'}`);
          }
        }
        const fetchEndTime = Date.now();

        const activeOkxKeys = useApiKeysStore.getState().keys.filter(k => k.exchange === 'okx' && k.isActive);
        const allEntries: any[] = [];
        for (const key of activeOkxKeys) {
          const cached = await getOkxTxLogCache(key.id);
          allEntries.push(...cached);
        }
        allEntries.sort((a, b) => b.transactionTime - a.transactionTime);
        setCachedOkxTxLog(allEntries as any);

        const writeEndTime = Date.now();
        const fetchElapsed = fetchEndTime - startTime;
        const writeElapsed = writeEndTime - fetchEndTime;
        const totalSec = (writeEndTime - startTime) / 1000;

        const allTimes = allEntries.map((e: any) => e.transactionTime);
        if (allTimes.length > 0) {
          setOkxTxLatestTransactionTime(Math.max(...allTimes));
          setOkxTxOldestTransactionTime(Math.min(...allTimes));
        }
        setOkxTxTotalRecords(allEntries.length);
        setOkxTxLastSyncTime(now);

        if (syncErrors.length > 0) {
          useSyncCoordinatorStore.getState().setOkxTxSyncError(syncErrors.join('; '));
        } else if (targetKeys.length === activeOkxKeys.length) {
          useSyncCoordinatorStore.getState().setOkxTxSyncError(null);
        }

        LogManager.system(
          'OkxTxSync',
          `=== SYNC COMPLETE === ` +
          `Mode: ${isIncremental ? 'Incremental' : 'Deep'} | ` +
          `Fetch: ${(fetchElapsed / 1000).toFixed(1)}s | ` +
          `Write: ${(writeElapsed / 1000).toFixed(1)}s | ` +
          `Total: ${totalSec.toFixed(1)}s | ` +
          `New: ${totalNewRecords} | ` +
          `Total Cached: ${allEntries.length} records`
        );
      } catch (err: any) {
        LogManager.error('OkxTxSync', 'Background sync failed:', err);
        useSyncCoordinatorStore.getState().setOkxTxSyncError(err?.message || 'Error syncing OKX transactions');
      } finally {
        setIsOkxTxSyncing(false);
      }
    };

    const reloadCacheOnly = async () => {
      const allEntries: any[] = [];
      for (const key of okxKeys) {
        const cached = await getOkxTxLogCache(key.id);
        allEntries.push(...cached);
      }
      allEntries.sort((a, b) => b.transactionTime - a.transactionTime);
      setCachedOkxTxLog(allEntries as any);
      setOkxTxTotalRecords(allEntries.length);
    };

    if (prevIds === null) {
      syncKeys(okxKeys, true);
    } else {
      const newlyActivated = okxKeys.filter(k => !prevIds.has(k.id));
      if (newlyActivated.length > 0) {
        syncKeys(newlyActivated, false);
      } else {
        reloadCacheOnly();
      }
    }

    const handleClearEvent = () => {
      const activeOkxKeys = useApiKeysStore.getState().keys.filter(k => k.exchange === 'okx' && k.isActive);
      syncKeys(activeOkxKeys, true);
    };
    window.addEventListener('transactions-cache-cleared', handleClearEvent);
    window.addEventListener('history-cache-cleared', handleClearEvent);

    const intervalMs = (historyCacheInterval || 5) * 60 * 1000;
    const interval = setInterval(async () => {
      const activeOkxKeys = useApiKeysStore.getState().keys.filter(k => k.exchange === 'okx' && k.isActive);
      if (activeOkxKeys.length === 0) return;

      setIsOkxTxSyncing(true);
      try {
        let totalNewRecords = 0;
        const syncErrors: string[] = [];
        for (const key of activeOkxKeys) {
          try {
            const meta = await getOkxTxLogMeta(key.id);
            if (meta && meta.latestTransactionTime > 0) {
              const newRecords = await service.syncIncremental(key, meta.latestTransactionTime);
              totalNewRecords += newRecords.length;
            }
          } catch (err: any) {
            syncErrors.push(`${key.exchange} (${key.label}): ${err?.message || 'Sync failed'}`);
          }
        }

        if (totalNewRecords > 0) {
          const allEntries: any[] = [];
          for (const key of activeOkxKeys) {
            const cached = await getOkxTxLogCache(key.id);
            allEntries.push(...cached);
          }
          allEntries.sort((a, b) => b.transactionTime - a.transactionTime);
          setCachedOkxTxLog(allEntries as any);
          setOkxTxTotalRecords(allEntries.length);
        }
        setOkxTxLastSyncTime(Date.now());

        if (syncErrors.length > 0) {
          useSyncCoordinatorStore.getState().setOkxTxSyncError(syncErrors.join('; '));
        } else {
          useSyncCoordinatorStore.getState().setOkxTxSyncError(null);
        }
      } catch (err: any) {
        LogManager.error('OkxTxSync', 'Periodic sync failed:', err);
        useSyncCoordinatorStore.getState().setOkxTxSyncError(err?.message || 'Error syncing OKX transactions');
      } finally {
        setIsOkxTxSyncing(false);
      }
    }, intervalMs);

    return () => {
      clearInterval(interval);
      window.removeEventListener('transactions-cache-cleared', handleClearEvent);
      window.removeEventListener('history-cache-cleared', handleClearEvent);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeOkxIdsSignature, useMockData, historyCacheInterval]);
}
