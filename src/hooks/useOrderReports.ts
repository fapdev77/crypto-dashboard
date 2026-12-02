import { useState, useCallback, useMemo, useEffect } from 'react';
import { useApiKeysStore } from '../store/apiKeysStore';
import { ExchangeAggregator } from '../services/adapters/ExchangeAggregator';
import { UnifiedOrder } from '../types';
import { useOrdersStore } from '../store/ordersStore';
import { getCachedOrders } from '../services/historyCache';
import { useSettingsStore } from '../store/settingsStore';
import { useSyncCoordinatorStore } from '../store/syncCoordinatorStore';
import { OrderHistoryService } from '../services/orders/OrderHistoryService';
import { LogManager } from '../services/LogManager';
import { resolvePeriodDateRange } from '../utils/dateTimeHelper';
import mockOrdersData from '../mock/orders.json';

/** Filter configuration for the Order Reports view. */
export interface OrderFilters {
  /** Exchange filter: 'All' | 'bybit' | 'bitget' | 'okx'. */
  exchange: string;
  /** Instrument type filter: 'All' | 'SPOT' | 'PERP' | 'FUTURES' etc. */
  instrument: string;
  /** Comma-separated list of symbol substrings to filter by. */
  symbols: string;
  /** Order type filter: 'All' | 'LIMIT' | 'MARKET' | 'TP' | 'SL' | 'CONDITIONAL'. */
  type: string;
  /** Side filter: 'All' | 'buy' | 'sell'. */
  side: string;
  /** Whether to show open or closed orders. */
  status: 'OPEN' | 'CLOSED';
  /** Time period in ms for closed orders (only orders newer than this), or 'mtd', 'ytd', 'custom'. */
  timePeriod: number | string;
  /** Optional custom date range boundaries (YYYY-MM-DD). */
  customStartDate?: string;
  customEndDate?: string;
  /** Account/connection filter: 'All' | connectionId. */
  accountId: string;
  /** Optional fine-grained status filter for closed orders ('All' | 'FILLED' | 'CANCELLED' etc). */
  historyStatus?: string;
  /** Which timestamp field to filter/sort CLOSED orders by: 'created' (default) or 'execution' (updatedTime || createdTime). */
  dateField?: 'created' | 'execution';
}

/**
 * Hook for fetching and filtering open/closed orders from all active API keys.
 *
 * - Open orders come from the in-memory ordersStore (live REST polling).
 * - Closed orders are fetched via IndexedDB cache + background REST sync (SWR pattern).
 * - Mock data is used when Simulation Mode is active.
 *
 * @param filters Current filter configuration.
 * @returns Object with fetchOrders callback, filtered orders array, loading/syncing/error states.
 */
function matchesOrderType(filterType: string, orderType: string): boolean {
  if (filterType.toLowerCase() === 'all') return true;
  const f = filterType.toUpperCase();
  const o = (orderType || '').toUpperCase();
  if (f === o) return true;
  if (f === 'TP') {
    return o.includes('TAKE_PROFIT') || o === 'TP';
  }
  if (f === 'SL') {
    return o.includes('STOP_LOSS') || o === 'SL';
  }
  if (f === 'CONDITIONAL') {
    return o === 'CONDITIONAL' || o.includes('STOP') || o.includes('PROFIT') || o === 'TRIGGER' || o === 'OCO' || o.includes('TRAILING');
  }
  return f === o;
}

export function useOrderReports(filters: OrderFilters) {
  const { keys } = useApiKeysStore();
  const cachedOpenOrders = useOrdersStore(state => state.openOrders);
  const { useMockData, historyCacheVersion, historyCacheInterval, lastSyncTime, setLastSyncTime } = useSettingsStore();

  const activeKeys = useMemo(() => keys.filter(k => k.isActive), [keys]);

  const syncStore = useSyncCoordinatorStore();
  const ordersSyncError = useSyncCoordinatorStore(state => state.ordersSyncError);

  // Local state used only for CLOSED (history) orders
  const [closedRawOrders, setClosedRawOrders] = useState<UnifiedOrder[]>(syncStore.cachedClosedOrders);
  const [loading, setLoading] = useState(() => {
    if (useMockData || keys.filter(k => k.isActive).length === 0) return false;
    return syncStore.cachedClosedOrders.length === 0;
  });
  const [isSyncing, setIsSyncing] = useState(false);
  const [error, setError] = useState<string | null>(ordersSyncError);

  // Keep error state synchronized with syncCoordinatorStore
  useEffect(() => {
    setError(ordersSyncError);
  }, [ordersSyncError]);

  // Turn off loading if active keys count goes to 0
  useEffect(() => {
    if (!useMockData && keys.filter(k => k.isActive).length === 0) {
      setLoading(false);
    }
  }, [keys, useMockData]);

  // Use a useEffect to handle useMockData changing purely so we update immediately
  useEffect(() => {
    if (useMockData && filters.status === 'CLOSED') {
       const mockClosed = mockOrdersData.filter((o: any) => !['NEW', 'PARTIALLY_FILLED'].includes(o.status));
       setClosedRawOrders(mockClosed as UnifiedOrder[]);
    }
  }, [useMockData, filters.status]);

  // fetchOrders is only meaningful for CLOSED orders now.
  const fetchOrders = useCallback(async (silent: boolean = false, force: boolean = false) => {
    if (filters.status === 'OPEN') return;
    if (useMockData) {
       // Mock data is handled by the useEffect above
       return;
    }

    const activeKeys = keys.filter(k => k.isActive);
    if (activeKeys.length === 0) {
      setClosedRawOrders([]);
      useSyncCoordinatorStore.getState().setCachedClosedOrders([]);
      if (!silent) setLoading(false);
      return;
    }

    // Only trigger loading state on non-silent runs if we don't have any cached orders yet
    if (!silent) {
      if (useSyncCoordinatorStore.getState().cachedClosedOrders.length === 0) {
        setLoading(true);
      }
      setError(null);
    }

    const now = Date.now();
    let isMounted = true; // In a real setup we might want an abort controller

    try {
      // Step 1: SWR Instant Load from IndexedDB
      let cachedTotal: UnifiedOrder[] = [];
      const cachePromises = activeKeys.map(apiKey => getCachedOrders(apiKey.id));
      const cacheResults = await Promise.all(cachePromises);
      for (const res of cacheResults) {
        cachedTotal = [...cachedTotal, ...res];
      }

      cachedTotal.sort((a, b) => b.createdTime - a.createdTime);
      
      if (cachedTotal.length > 0) {
        setClosedRawOrders(cachedTotal);
        useSyncCoordinatorStore.getState().setCachedClosedOrders(cachedTotal);
        if (!silent) setLoading(false); // Instant render
      }

      // Smart Check: Should we skip network fetch?
      const intervalMs = (historyCacheInterval || 5) * 60 * 1000;
      const timeSinceLastSync = now - lastSyncTime;
      const hasRecentSync = timeSinceLastSync < intervalMs;

      if (
        !force &&
        cachedTotal.length > 0 &&
        hasRecentSync &&
        lastSyncTime > 0
      ) {
        // Already loaded from cache and synced recently. Skip network request!
        return;
      }

      // Step 2: Background Sync (Incremental)
      setIsSyncing(true);
      
      const orderService = new OrderHistoryService();
      const fetchPromises = activeKeys.map(apiKey => orderService.fetchWithCache(apiKey));
      const results = await Promise.allSettled(fetchPromises);

      // Collect per-key failures
      const failures = results
        .filter((r): r is PromiseRejectedResult => r.status === 'rejected')
        .map(r => r.reason?.message || 'Sync failed');

      // Reload fully merged set from cache
      let updatedTotal: UnifiedOrder[] = [];
      const newCachePromises = activeKeys.map(apiKey => getCachedOrders(apiKey.id));
      const newCacheResults = await Promise.all(newCachePromises);
      for (const res of newCacheResults) {
        updatedTotal = [...updatedTotal, ...res];
      }
      updatedTotal.sort((a, b) => b.createdTime - a.createdTime);
      
      if (updatedTotal.length > 0) {
        setClosedRawOrders(updatedTotal);
        useSyncCoordinatorStore.getState().setCachedClosedOrders(updatedTotal);
      } else if (cachedTotal.length === 0) {
        setClosedRawOrders([]);
        useSyncCoordinatorStore.getState().setCachedClosedOrders([]);
      }

      // Set or clear sync error based on actual results
      if (failures.length > 0) {
        const errorMessage = failures.join('; ');
        useSyncCoordinatorStore.getState().setOrdersSyncError(errorMessage);
        if (!silent) setError(errorMessage);
      } else {
        useSyncCoordinatorStore.getState().setOrdersSyncError(null);
        setError(null);
        setLastSyncTime(Date.now());
      }

    } catch (err: any) {
      const errMsg = err?.message || 'Failed to fetch order history';
      LogManager.error('OrderReports', 'Failed to fetch order history:', err);
      if (!silent) setError(errMsg);
      useSyncCoordinatorStore.getState().setOrdersSyncError(errMsg);
    } finally {
      if (!silent) setLoading(false);
      setIsSyncing(false);
    }
  }, [keys, filters.status, useMockData, historyCacheVersion, historyCacheInterval, lastSyncTime, setLastSyncTime]);

  const orders = useMemo(() => {
    const { startTime, endTime } = resolvePeriodDateRange(
      filters.timePeriod,
      filters.customStartDate,
      filters.customEndDate
    );
    const getEffectiveOrderTime = (order: UnifiedOrder): number =>
      filters.dateField === 'execution'
        ? (order.updatedTime || order.createdTime)
        : order.createdTime;

    if (useMockData) {
      // Source: global in-memory cache for open orders, local state for closed
      const rawOrders: UnifiedOrder[] = filters.status === 'OPEN'
        ? Object.values(cachedOpenOrders)
        : closedRawOrders;

      const symbolsList = filters.symbols.split(',').map(s => s.trim().toUpperCase()).filter(s => s);

      const filtered = rawOrders.filter(order => {
        if (filters.exchange.toLowerCase() !== 'all' && order.exchange.toLowerCase() !== filters.exchange.toLowerCase()) return false;
        if (filters.status === 'CLOSED') {
          const orderTime = getEffectiveOrderTime(order);
          if (startTime !== null && orderTime < startTime) return false;
          if (endTime !== null && orderTime > endTime) return false;
        }
        if (symbolsList.length > 0 && !symbolsList.some(sym => order.symbol.toUpperCase().includes(sym))) return false;
        if (!matchesOrderType(filters.type, order.type)) return false;
        if (filters.side.toLowerCase() !== 'all' && order.side.toLowerCase() !== filters.side.toLowerCase()) return false;
        if (filters.instrument.toLowerCase() !== 'all' && (order.category || '').toUpperCase() !== filters.instrument.toUpperCase()) return false;
        if (filters.accountId.toLowerCase() !== 'all' && order.connectionId !== filters.accountId) return false;
        if (filters.status === 'CLOSED' && filters.historyStatus && filters.historyStatus.toLowerCase() !== 'all' && order.status.toLowerCase() !== filters.historyStatus.toLowerCase()) return false;
        return true;
      });

      return [...filtered].sort((a, b) => getEffectiveOrderTime(b) - getEffectiveOrderTime(a));
    }

    const activeKeyIds = new Set(keys.filter(k => k.isActive).map(k => k.id));
    if (activeKeyIds.size === 0) {
      return [];
    }

    // Source: global in-memory cache for open orders, local state for closed
    const rawOrders: UnifiedOrder[] = filters.status === 'OPEN'
      ? Object.values(cachedOpenOrders)
      : closedRawOrders;

    const symbolsList = filters.symbols.split(',').map(s => s.trim().toUpperCase()).filter(s => s);

    const filtered = rawOrders.filter(order => {
      // Rule: Do not display orders for inactive/deactivated API keys
      if (!activeKeyIds.has(order.connectionId)) return false;

      if (filters.exchange.toLowerCase() !== 'all' && order.exchange.toLowerCase() !== filters.exchange.toLowerCase()) return false;
      if (filters.status === 'CLOSED') {
        const orderTime = getEffectiveOrderTime(order);
        if (startTime !== null && orderTime < startTime) return false;
        if (endTime !== null && orderTime > endTime) return false;
      }
      if (symbolsList.length > 0 && !symbolsList.some(sym => order.symbol.toUpperCase().includes(sym))) return false;
      if (!matchesOrderType(filters.type, order.type)) return false;
      if (filters.side.toLowerCase() !== 'all' && order.side.toLowerCase() !== filters.side.toLowerCase()) return false;
      if (filters.instrument.toLowerCase() !== 'all' && (order.category || '').toUpperCase() !== filters.instrument.toUpperCase()) return false;
      if (filters.accountId.toLowerCase() !== 'all' && order.connectionId !== filters.accountId) return false;
      if (filters.status === 'CLOSED' && filters.historyStatus && filters.historyStatus.toLowerCase() !== 'all' && order.status.toLowerCase() !== filters.historyStatus.toLowerCase()) return false;
      return true;
    });

    return [...filtered].sort((a, b) => getEffectiveOrderTime(b) - getEffectiveOrderTime(a));
  }, [cachedOpenOrders, closedRawOrders, filters, keys, useMockData]);

  const effectiveError = ordersSyncError || error;

  return {
    fetchOrders,
    orders,
    loading: filters.status === 'OPEN' ? false : loading,
    isSyncing,
    error: effectiveError,
    ordersSyncError: effectiveError,
  };
}
