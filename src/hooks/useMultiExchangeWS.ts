/**
 * Core connection management hook.
 *
 * Manages REST polling connections for all active API keys by:
 * - Bootstrapping initial data (balances, positions, open orders) via REST
 * - Polling for updates on a configurable interval (default 5s)
 * - Handling connection lifecycle (connect, disconnect, retry on error)
 * - Coordinating data across stores (connection, balances, positions, orders)
 *
 * Mock data injection is handled by the separate useMockDataInjector hook.
 */
import { useEffect, useRef } from 'react';
import toast from 'react-hot-toast';
import i18n from '../i18n/config';
import { useApiKeysStore, ApiCredentials } from '../store/apiKeysStore';
import { useConnectionStore } from '../store/connectionStore';
import { useBalancesStore } from '../store/balancesStore';
import { usePositionsStore } from '../store/positionsStore';
import { clearConnectionData } from '../store/crossStoreCleanup';
import { useSettingsStore } from '../store/settingsStore';
import { useOrdersStore } from '../store/ordersStore';
import { ExchangeAggregator } from '../services/adapters/ExchangeAggregator';
import { LogManager } from '../services/LogManager';
import { useMockDataInjector } from './useMockDataInjector';
import { isAuthError } from '../utils/retryHelper';

/** Initial delay before retrying a failed bootload due to transient issues (ms). */
export const BOOTLOAD_INITIAL_DELAY_MS = 5000;
/** Maximum backoff delay for bootload retries (ms). */
export const BOOTLOAD_MAX_DELAY_MS = 60000;
/** Maximum consecutive retry attempts before halting automatic retries. */
export const BOOTLOAD_MAX_RETRIES = 5;

/**
 * Fetch live balances, positions, and open orders for a single connection
 * and push them into the respective Zustand stores.
 */
async function syncRestData(config: ApiCredentials): Promise<void> {
  try {
    const adapter = ExchangeAggregator.getAdapter(config);
    const balancePromise = adapter.getBalance ? adapter.getBalance(config) : Promise.resolve([]);
    const positionsPromise = adapter.getOpenPositions ? adapter.getOpenPositions(config) : Promise.resolve([]);
    const openOrdersPromise = adapter.getOpenOrders ? adapter.getOpenOrders(config) : Promise.resolve([]);
    const [balanceResult, positionsResult, ordersResult] = await Promise.allSettled([
      balancePromise,
      positionsPromise,
      openOrdersPromise,
    ]);

    if (balanceResult.status === 'fulfilled') {
      useBalancesStore.getState().updateBalances(config.id, balanceResult.value as any);
    } else {
      LogManager.warn('Connection.REST', `[${config.label}] Failed to fetch balances for ${config.exchange}:`, balanceResult.reason);
    }

    if (positionsResult.status === 'fulfilled') {
      usePositionsStore.getState().updatePositions(config.id, positionsResult.value);
    } else {
      LogManager.warn('Connection.REST', `[${config.label}] Failed to fetch open positions for ${config.exchange}:`, positionsResult.reason);
    }

    if (ordersResult.status === 'fulfilled') {
      useOrdersStore.getState().updateOpenOrders(config.id, ordersResult.value);
    } else {
      LogManager.warn('Connection.REST', `[${config.label}] Failed to fetch open orders for ${config.exchange}:`, ordersResult.reason);
    }
  } catch (err) {
    LogManager.error('Connection.REST', `[${config.label}] ${config.exchange} REST polling failed:`, err);
  }
}

/**
 * Tear down a connection: clear poll timer, remove orders, balances, positions & connection state.
 */
function disconnect(
  id: string,
  intervals: Record<string, NodeJS.Timeout | null>,
  setStatus: ReturnType<typeof useConnectionStore.getState>['setConnectionStatus'],
  setError: ReturnType<typeof useConnectionStore.getState>['setConnectionError'],
  retryAttempts?: Record<string, number>,
): void {
  const pollTimer = intervals[id + '-poll'];
  if (pollTimer) {
    clearTimeout(pollTimer);
    delete intervals[id + '-poll'];
  }
  if (retryAttempts) {
    delete retryAttempts[id];
  }
  clearConnectionData(id);
  useOrdersStore.getState().clearConnectionOrders(id);
  setStatus(id, 'disconnected', null);
  setError(id, null);
}

/**
 * Build a signature of connection-affecting credential fields so unrelated updates
 * (such as toggling another key or renaming a label) do not tear down or retest
 * existing connections.
 */
function getConnectionSignature(config: ApiCredentials): string {
  return JSON.stringify([
    config.exchange,
    config.accountType ?? '',
    config.environment ?? '',
    config.bybitRegion ?? '',
    config.apiKey,
    config.apiSecret,
    config.passphrase ?? '',
    config.includeFunding ?? true,
    config.includeEarn ?? true,
  ]);
}

/**
 * Start a polling loop for a single connection.
 * Each cycle fetches fresh data then schedules the next tick.
 */
function startRestPolling(
  config: ApiCredentials,
  intervals: Record<string, NodeJS.Timeout | null>,
  isCancelled?: () => boolean,
): void {
  const { id } = config;

  const poll = async () => {
    if (intervals[id + '-poll'] === null || isCancelled?.()) return; // disconnected while waiting

    const isMockEnabled = useSettingsStore.getState().useMockData;
    const currentConfig = useApiKeysStore.getState().keys.find((k) => k.id === id);
    if (isMockEnabled || !currentConfig?.isActive) return;

    await syncRestData(config);

    const intervalMs = useSettingsStore.getState().pollingInterval * 1000;
    if (intervals[id + '-poll'] !== null && !isCancelled?.()) {
      intervals[id + '-poll'] = setTimeout(poll, intervalMs);
    }
  };

  const intervalMs = useSettingsStore.getState().pollingInterval * 1000;
  intervals[id + '-poll'] = setTimeout(poll, intervalMs);
}

/**
 * Bootload a single connection: set status, fetch data, show toast, start polling.
 * On transient failure, schedule an exponential backoff retry up to BOOTLOAD_MAX_RETRIES.
 * On authentication or credential failure, abort immediately to prevent hammering and IP bans.
 */
export async function bootload(
  config: ApiCredentials,
  intervals: Record<string, NodeJS.Timeout | null>,
  retryAttempts: Record<string, number>,
  setStatus: ReturnType<typeof useConnectionStore.getState>['setConnectionStatus'],
  setError: ReturnType<typeof useConnectionStore.getState>['setConnectionError'],
  isCancelled?: () => boolean,
): Promise<void> {
  const { id, label, exchange } = config;

  if (isCancelled?.()) return;

  try {
    LogManager.info('Connection.REST', `[${label}] Bootloading initial balances, positions and open orders...`);
    await ExchangeAggregator.bootloadConnection(config);
    if (isCancelled?.()) return;
    await syncRestData(config);
    if (isCancelled?.()) return;
    LogManager.info('Connection.REST', `[${label}] REST Bootload completed.`);

    // Reset attempt counter on success
    delete retryAttempts[id];

    setStatus(id, 'connected', null);
    toast.success(i18n.t('toasts.connectionSuccess', '{{exchange}} - {{label}} connected!', { exchange: exchange.toUpperCase(), label }), { id: `success-${id}` });

    // Clear the dummy timeout and start real polling
    const existing = intervals[id + '-poll'];
    if (existing) clearTimeout(existing);
    startRestPolling(config, intervals, isCancelled);
  } catch (error: any) {
    if (isCancelled?.()) return;

    LogManager.error('Connection.REST', `[${label}] REST Bootload failed:`, error);

    // Unrecoverable authentication or permission error: abort automatic retries immediately
    if (isAuthError(error)) {
      LogManager.error(
        'Connection.REST',
        `[${label}] Authentication failure for ${exchange.toUpperCase()}: ${error.message}. Automatic retries aborted to prevent IP ban.`
      );
      const errMsg = `Authentication Error: ${error.message}`;
      setStatus(id, 'error', errMsg);
      setError(id, errMsg);
      toast.error(
        i18n.t('toasts.authFailed', '{{exchange}} ({{label}}) authentication failed: Check your API key and permissions.', { exchange: exchange.toUpperCase(), label }),
        { id: `rest-err-${id}`, duration: 8000 }
      );
      delete intervals[id + '-poll'];
      delete retryAttempts[id];
      return;
    }

    const currentAttempt = (retryAttempts[id] || 0) + 1;
    retryAttempts[id] = currentAttempt;

    // Check if max retry threshold reached
    if (currentAttempt > BOOTLOAD_MAX_RETRIES) {
      LogManager.warn(
        'Connection.REST',
        `[${label}] Max bootload retries (${BOOTLOAD_MAX_RETRIES}) reached for ${exchange.toUpperCase()}. Halting automatic retries.`
      );
      const errMsg = `Connection failed after ${BOOTLOAD_MAX_RETRIES} attempts: ${error.message}`;
      setStatus(id, 'error', errMsg);
      setError(id, errMsg);
      toast.error(
        i18n.t('toasts.connectionFailedRepeatedly', '{{exchange}} connection failed repeatedly. Automatic retries paused.', { exchange: exchange.toUpperCase() }),
        { id: `rest-err-${id}`, duration: 6000 }
      );
      delete intervals[id + '-poll'];
      return;
    }

    setStatus(
      id,
      'error',
      `REST Bootload Error: ${error.message} (Retrying ${currentAttempt}/${BOOTLOAD_MAX_RETRIES})`
    );
    setError(id, `REST Bootload Error: ${error.message}`);
    toast.error(i18n.t('toasts.initialSyncFailed', '{{exchange}} initial sync failed: {{message}}', { exchange: exchange.toUpperCase(), message: error.message }), { id: `rest-err-${id}` });

    // Exponential backoff: base * 2^(attempt - 1) + jitter, capped at BOOTLOAD_MAX_DELAY_MS
    const exponential = BOOTLOAD_INITIAL_DELAY_MS * Math.pow(2, currentAttempt - 1);
    const cappedDelay = Math.min(exponential, BOOTLOAD_MAX_DELAY_MS);
    const jitter = Math.floor(Math.random() * 800);
    const delayMs = cappedDelay + jitter;

    // Schedule retry if key remains active and simulation is off
    const currentConfig = useApiKeysStore.getState().keys.find((k) => k.id === id);
    if (currentConfig?.isActive && !useSettingsStore.getState().useMockData && !isCancelled?.()) {
      LogManager.info(
        'Connection.REST',
        `[${label}] Transient failure (attempt ${currentAttempt}/${BOOTLOAD_MAX_RETRIES}). Retrying in ${(delayMs / 1000).toFixed(1)}s...`
      );
      intervals[id + '-poll'] = setTimeout(() => {
        if (isCancelled?.()) return;
        bootload(config, intervals, retryAttempts, setStatus, setError, isCancelled);
      }, delayMs);
    }
  }
}

/**
 * Main hook — orchestrates REST polling for all active API keys.
 * Delegates mock-data injection to useMockDataInjector.
 */
export function useMultiExchangeWS() {
  const keys = useApiKeysStore((state) => state.keys);
  const useMockData = useSettingsStore((state) => state.useMockData);
  const setConnectionStatus = useConnectionStore((state) => state.setConnectionStatus);
  const setConnectionError = useConnectionStore((state) => state.setConnectionError);

  const intervalsRef = useRef<Record<string, NodeJS.Timeout | null>>({});
  const retryAttemptsRef = useRef<Record<string, number>>({});
  const managedKeysRef = useRef<Map<string, { signature: string; token: number }>>(new Map());
  const tokenCounterRef = useRef(0);

  // Inject mock data when Simulation Mode is active
  useMockDataInjector();

  // Real connection lifecycle
  useEffect(() => {
    const intervals = intervalsRef.current;
    const retryAttempts = retryAttemptsRef.current;
    const managedKeys = managedKeysRef.current;

    // Skip if mock data is active — useMockDataInjector handles this
    if (useMockData) {
      const idsToTearDown = new Set<string>([
        ...managedKeys.keys(),
        ...Object.keys(intervals).map((k) => k.replace('-poll', '')),
      ]);
      idsToTearDown.forEach((id) => {
        managedKeys.delete(id);
        disconnect(id, intervals, setConnectionStatus, setConnectionError, retryAttempts);
      });
      return;
    }

    const activeKeys = keys.filter((k) => k.isActive);
    const activeMap = new Map(activeKeys.map((k) => [k.id, k]));
    const activeIds = new Set(activeMap.keys());

    // Disconnect keys that are no longer active or whose connection config changed
    const idsToDisconnect = new Set<string>();
    managedKeys.forEach((entry, id) => {
      const activeConfig = activeMap.get(id);
      if (!activeConfig || getConnectionSignature(activeConfig) !== entry.signature) {
        idsToDisconnect.add(id);
      }
    });
    Object.keys(intervals).forEach((key) => {
      const realId = key.replace('-poll', '');
      if (!activeIds.has(realId)) {
        idsToDisconnect.add(realId);
      }
    });

    idsToDisconnect.forEach((id) => {
      managedKeys.delete(id);
      disconnect(id, intervals, setConnectionStatus, setConnectionError, retryAttempts);
    });

    // Connect only newly activated or reconfigured keys; leave existing/errored keys untouched
    activeKeys.forEach((config) => {
      const signature = getConnectionSignature(config);
      if (!managedKeys.has(config.id)) {
        const token = ++tokenCounterRef.current;
        managedKeys.set(config.id, { signature, token });
        const isCancelled = () =>
          managedKeysRef.current.get(config.id)?.token !== token ||
          useSettingsStore.getState().useMockData;
        bootload(config, intervals, retryAttempts, setConnectionStatus, setConnectionError, isCancelled);
      }
    });

    // Clean up orphaned data in stores (e.g. from previously removed keys)
    const existingBalanceConnIds = new Set(
      Object.values(useBalancesStore.getState().balances).map((b) => b.connectionId),
    );
    const existingPositionConnIds = new Set(
      Object.values(usePositionsStore.getState().positions).map((p) => p.connectionId),
    );
    const allExisting = new Set([...existingBalanceConnIds, ...existingPositionConnIds]);
    allExisting.forEach((cid) => {
      if (cid.startsWith('mocked-data') || activeIds.has(cid)) return;
      clearConnectionData(cid);
      useOrdersStore.getState().clearConnectionOrders(cid);
    });
  }, [keys, useMockData, setConnectionStatus, setConnectionError]);

  // Cleanup on unmount
  useEffect(() => {
    const intervals = intervalsRef.current;
    const retryAttempts = retryAttemptsRef.current;
    const managedKeys = managedKeysRef.current;
    return () => {
      const allIds = new Set<string>([
        ...managedKeys.keys(),
        ...Object.keys(intervals).map((k) => k.replace('-poll', '')),
      ]);
      allIds.forEach((realId) => {
        managedKeys.delete(realId);
        disconnect(realId, intervals, setConnectionStatus, setConnectionError, retryAttempts);
      });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
