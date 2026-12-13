import { useEffect, useRef, useCallback } from 'react';
import { ApiCredentials, useApiKeysStore } from '../store/apiKeysStore';
import { useSettingsStore } from '../store/settingsStore';
import { PositionHistoryService } from '../services/positions/PositionHistoryService';
import { OrderHistoryService } from '../services/orders/OrderHistoryService';
import { LogManager } from '../services/LogManager';
import { checkAndWarnStorageQuota } from '../services/storageQuota';
import { useSyncCoordinatorStore } from '../store/syncCoordinatorStore';

/** Module-level guard: shared across all hook instances */
const syncInProgressRef = { current: false };

/**
 * Background polling hook that periodically refreshes the history cache
 * (positions + orders) for all active API keys.
 *
 * Runs immediately on mount if the last sync is older than the configured interval,
 * then keeps repeating at the interval. On key changes, only newly activated keys
 * are synced immediately so disabling/enabling one key never retests other keys.
 */
export function useHistoryCachePolling() {
  const keys = useApiKeysStore(state => state.keys);
  const { useMockData, historyCacheInterval, bumpHistoryCacheVersion, setLastSyncTime } = useSettingsStore();
  const prevActiveIdsRef = useRef<Set<string> | null>(null);

  const pollKeys = useCallback(async (targetKeys: ApiCredentials[], isFullSync: boolean) => {
    if (targetKeys.length === 0) return;
    if (syncInProgressRef.current) {
      LogManager.warn('HistoryCachePolling', 'Sync skipped — previous sync still in progress');
      return;
    }
    syncInProgressRef.current = true;

    const startMs = performance.now();
    LogManager.info('HistoryCachePolling', 'Executing background update...');
    await checkAndWarnStorageQuota('BackgroundPolling');
    const positionService = new PositionHistoryService();
    const orderService = new OrderHistoryService();
    try {
      const positionResults = await Promise.allSettled(targetKeys.map(apiKey => positionService.fetchWithCache(apiKey)));
      const orderResults = await Promise.allSettled(targetKeys.map(apiKey => orderService.fetchWithCache(apiKey)));

      const posErrors = positionResults
        .filter((r): r is PromiseRejectedResult => r.status === 'rejected')
        .map(r => r.reason?.message || 'Sync failed');
      const orderErrors = orderResults
        .filter((r): r is PromiseRejectedResult => r.status === 'rejected')
        .map(r => r.reason?.message || 'Sync failed');

      if (posErrors.length > 0) {
        useSyncCoordinatorStore.getState().setPositionsSyncError(posErrors.join('; '));
      } else if (isFullSync) {
        useSyncCoordinatorStore.getState().setPositionsSyncError(null);
      }

      if (orderErrors.length > 0) {
        useSyncCoordinatorStore.getState().setOrdersSyncError(orderErrors.join('; '));
      } else if (isFullSync) {
        useSyncCoordinatorStore.getState().setOrdersSyncError(null);
      }

      bumpHistoryCacheVersion();
      if (isFullSync && posErrors.length === 0 && orderErrors.length === 0) {
        setLastSyncTime(Date.now());
      }
      const elapsed = ((performance.now() - startMs) / 1000).toFixed(1);
      LogManager.info('HistoryCachePolling', `Background update complete — ${elapsed}s`);
    } catch (err) {
      LogManager.error('HistoryCachePolling', 'Error during background update:', err);
    } finally {
      syncInProgressRef.current = false;
    }
  }, [bumpHistoryCacheVersion, setLastSyncTime]);

  // React to key changes without retesting existing/errored keys when another key is toggled
  useEffect(() => {
    if (useMockData) {
      prevActiveIdsRef.current = null;
      return;
    }

    const activeKeys = keys.filter(k => k.isActive);
    if (activeKeys.length === 0) {
      prevActiveIdsRef.current = new Set();
      return;
    }

    const prevIds = prevActiveIdsRef.current;
    prevActiveIdsRef.current = new Set(activeKeys.map(k => k.id));

    if (prevIds === null) {
      const intervalMs = historyCacheInterval * 60 * 1000;
      const lastSync = useSettingsStore.getState().lastSyncTime;
      const now = Date.now();
      if (now - lastSync >= intervalMs) {
        pollKeys(activeKeys, true);
      }
      return;
    }

    const newlyActivatedKeys = activeKeys.filter(k => !prevIds.has(k.id));
    if (newlyActivatedKeys.length > 0) {
      pollKeys(newlyActivatedKeys, newlyActivatedKeys.length === activeKeys.length);
    }
  }, [keys, useMockData, historyCacheInterval, pollKeys]);

  // Periodic background polling interval (decoupled from key toggles)
  useEffect(() => {
    if (useMockData) return;

    const intervalMs = historyCacheInterval * 60 * 1000;
    const intervalId = setInterval(() => {
      const activeKeys = useApiKeysStore.getState().keys.filter(k => k.isActive);
      if (activeKeys.length > 0) {
        pollKeys(activeKeys, true);
      }
    }, intervalMs);

    return () => clearInterval(intervalId);
  }, [useMockData, historyCacheInterval, pollKeys]);
}
