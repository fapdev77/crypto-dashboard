import { useEffect, useMemo, useRef } from 'react';
import { ApiCredentials, useApiKeysStore } from '../store/apiKeysStore';
import { useSettingsStore } from '../store/settingsStore';
import { useSyncCoordinatorStore } from '../store/syncCoordinatorStore';
import { BitgetTransactionService } from '../services/bitget/BitgetTransactionService';
import { getBitgetTxLogCache, getBitgetTxLogMeta } from '../services/historyCache';
import { LogManager } from '../services/LogManager';

/**
 * Global background sync hook for Bitget transaction logs.
 * Mounted in WorkSpace.tsx alongside useHistoryCachePolling.
 */
export function useBitgetTransactionSync() {
  const keys = useApiKeysStore(state => state.keys);
  const { useMockData, historyCacheInterval } = useSettingsStore();
  const {
    bitgetTxLastSyncTime,
    setIsBitgetTxSyncing,
    setBitgetTxProgress,
    setBitgetTxLastSyncTime,
    setBitgetTxLatestTransactionTime,
    setBitgetTxOldestTransactionTime,
    setBitgetTxTotalRecords,
    setCachedBitgetTxLog,
  } = useSyncCoordinatorStore();

  const activeBitgetIdsSignature = useMemo(
    () =>
      keys
        .filter(k => k.exchange === 'bitget' && k.isActive)
        .map(k => k.id)
        .sort()
        .join(','),
    [keys]
  );
  const prevActiveBitgetIdsRef = useRef<Set<string> | null>(null);

  useEffect(() => {
    if (useMockData) {
      prevActiveBitgetIdsRef.current = null;
      return;
    }

    const bitgetKeys = useApiKeysStore.getState().keys.filter(k => k.exchange === 'bitget' && k.isActive);
    if (bitgetKeys.length === 0) {
      prevActiveBitgetIdsRef.current = new Set();
      return;
    }

    const prevIds = prevActiveBitgetIdsRef.current;
    prevActiveBitgetIdsRef.current = new Set(bitgetKeys.map(k => k.id));

    const service = new BitgetTransactionService();

    const syncKeys = async (targetKeys: ApiCredentials[], respectInterval: boolean) => {
      if (targetKeys.length === 0) return;

      const now = Date.now();
      const intervalMs = (historyCacheInterval || 5) * 60 * 1000;
      if (respectInterval && now - bitgetTxLastSyncTime < intervalMs && bitgetTxLastSyncTime > 0) return;

      setIsBitgetTxSyncing(true);
      setBitgetTxProgress({ pct: 0, records: 0 });

      try {
        const startTime = Date.now();
        let totalNewRecords = 0;
        let isIncremental = false;

        const syncErrors: string[] = [];
        for (const key of targetKeys) {
          try {
            const meta = await getBitgetTxLogMeta(key.id);
            if (meta && meta.latestTransactionTime > 0) {
              isIncremental = true;
              const newRecords = await service.syncIncremental(key, meta.latestTransactionTime);
              totalNewRecords += newRecords.length;
            } else {
              const preMeta = await getBitgetTxLogMeta(key.id);
              const preCount = preMeta?.totalRecords || 0;
              await service.syncAll(key, (pct, records) => {
                setBitgetTxProgress({ pct, records });
              });
              const postMeta = await getBitgetTxLogMeta(key.id);
              totalNewRecords += (postMeta?.totalRecords || 0) - preCount;
            }
          } catch (err: any) {
            syncErrors.push(`${key.exchange} (${key.label}): ${err?.message || 'Sync failed'}`);
          }
        }
        const fetchEndTime = Date.now();

        const activeBitgetKeys = useApiKeysStore.getState().keys.filter(k => k.exchange === 'bitget' && k.isActive);
        const allEntries: any[] = [];
        for (const key of activeBitgetKeys) {
          const cached = await getBitgetTxLogCache(key.id);
          allEntries.push(...cached);
        }
        allEntries.sort((a, b) => b.transactionTime - a.transactionTime);
        setCachedBitgetTxLog(allEntries as any);

        const writeEndTime = Date.now();
        const fetchElapsed = fetchEndTime - startTime;
        const writeElapsed = writeEndTime - fetchEndTime;
        const totalSec = (writeEndTime - startTime) / 1000;

        const allTimes = allEntries.map((e: any) => e.transactionTime);
        if (allTimes.length > 0) {
          setBitgetTxLatestTransactionTime(Math.max(...allTimes));
          setBitgetTxOldestTransactionTime(Math.min(...allTimes));
        }
        setBitgetTxTotalRecords(allEntries.length);
        setBitgetTxLastSyncTime(now);

        if (syncErrors.length > 0) {
          useSyncCoordinatorStore.getState().setBitgetTxSyncError(syncErrors.join('; '));
        } else if (targetKeys.length === activeBitgetKeys.length) {
          useSyncCoordinatorStore.getState().setBitgetTxSyncError(null);
        }

        LogManager.system(
          'BitgetTxSync',
          `=== SYNC COMPLETE === ` +
          `Mode: ${isIncremental ? 'Incremental' : 'Deep'} | ` +
          `Fetch: ${(fetchElapsed / 1000).toFixed(1)}s | ` +
          `Write: ${(writeElapsed / 1000).toFixed(1)}s | ` +
          `Total: ${totalSec.toFixed(1)}s | ` +
          `New: ${totalNewRecords} | ` +
          `Total Cached: ${allEntries.length} records`
        );
      } catch (err: any) {
        LogManager.error('BitgetTxSync', 'Background sync failed:', err);
        useSyncCoordinatorStore.getState().setBitgetTxSyncError(err?.message || 'Error syncing Bitget transactions');
      } finally {
        setIsBitgetTxSyncing(false);
      }
    };

    const reloadCacheOnly = async () => {
      const allEntries: any[] = [];
      for (const key of bitgetKeys) {
        const cached = await getBitgetTxLogCache(key.id);
        allEntries.push(...cached);
      }
      allEntries.sort((a, b) => b.transactionTime - a.transactionTime);
      setCachedBitgetTxLog(allEntries as any);
      setBitgetTxTotalRecords(allEntries.length);
    };

    if (prevIds === null) {
      syncKeys(bitgetKeys, true);
    } else {
      const newlyActivated = bitgetKeys.filter(k => !prevIds.has(k.id));
      if (newlyActivated.length > 0) {
        syncKeys(newlyActivated, false);
      } else {
        reloadCacheOnly();
      }
    }

    const handleClearEvent = () => {
      const activeBitgetKeys = useApiKeysStore.getState().keys.filter(k => k.exchange === 'bitget' && k.isActive);
      syncKeys(activeBitgetKeys, true);
    };
    window.addEventListener('transactions-cache-cleared', handleClearEvent);
    window.addEventListener('history-cache-cleared', handleClearEvent);

    const intervalMs = (historyCacheInterval || 5) * 60 * 1000;
    const interval = setInterval(async () => {
      const activeBitgetKeys = useApiKeysStore.getState().keys.filter(k => k.exchange === 'bitget' && k.isActive);
      if (activeBitgetKeys.length === 0) return;

      setIsBitgetTxSyncing(true);
      try {
        let totalNewRecords = 0;
        const syncErrors: string[] = [];
        for (const key of activeBitgetKeys) {
          try {
            const meta = await getBitgetTxLogMeta(key.id);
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
          for (const key of activeBitgetKeys) {
            const cached = await getBitgetTxLogCache(key.id);
            allEntries.push(...cached);
          }
          allEntries.sort((a, b) => b.transactionTime - a.transactionTime);
          setCachedBitgetTxLog(allEntries as any);
          setBitgetTxTotalRecords(allEntries.length);
        }
        setBitgetTxLastSyncTime(Date.now());

        if (syncErrors.length > 0) {
          useSyncCoordinatorStore.getState().setBitgetTxSyncError(syncErrors.join('; '));
        } else {
          useSyncCoordinatorStore.getState().setBitgetTxSyncError(null);
        }
      } catch (err: any) {
        LogManager.error('BitgetTxSync', 'Periodic sync failed:', err);
        useSyncCoordinatorStore.getState().setBitgetTxSyncError(err?.message || 'Error syncing Bitget transactions');
      } finally {
        setIsBitgetTxSyncing(false);
      }
    }, intervalMs);

    return () => {
      clearInterval(interval);
      window.removeEventListener('transactions-cache-cleared', handleClearEvent);
      window.removeEventListener('history-cache-cleared', handleClearEvent);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeBitgetIdsSignature, useMockData, historyCacheInterval]);
}
