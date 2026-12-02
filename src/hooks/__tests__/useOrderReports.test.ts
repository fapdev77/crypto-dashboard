import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useOrderReports, OrderFilters } from '../useOrderReports';
import { useSyncCoordinatorStore } from '../../store/syncCoordinatorStore';
import { useSettingsStore } from '../../store/settingsStore';
import { useApiKeysStore } from '../../store/apiKeysStore';

describe('useOrderReports ordersSyncError integration', () => {
  const defaultFilters: OrderFilters = {
    exchange: 'All',
    instrument: 'All',
    symbols: '',
    type: 'All',
    side: 'All',
    status: 'CLOSED',
    timePeriod: 7 * 24 * 60 * 60 * 1000,
    accountId: 'All',
  };

  beforeEach(() => {
    useSyncCoordinatorStore.getState().setOrdersSyncError(null);
    useSyncCoordinatorStore.getState().setCachedClosedOrders([]);
    useSettingsStore.setState({ useMockData: false });
    useApiKeysStore.setState({
      keys: [
        {
          id: 'conn-1',
          exchange: 'bybit',
          apiKey: 'test-key',
          apiSecret: 'test-secret',
          label: 'Bybit 1',
          isActive: true,
        },
      ],
    });
  });

  it('initializes with ordersSyncError null when no error is present in syncCoordinatorStore', () => {
    const { result } = renderHook(() => useOrderReports(defaultFilters));

    expect(result.current.ordersSyncError).toBeNull();
    expect(result.current.error).toBeNull();
  });

  it('exposes ordersSyncError when syncCoordinatorStore already has an error set', () => {
    useSyncCoordinatorStore.getState().setOrdersSyncError('Bybit order history rate limited');

    const { result } = renderHook(() => useOrderReports(defaultFilters));

    expect(result.current.ordersSyncError).toBe('Bybit order history rate limited');
    expect(result.current.error).toBe('Bybit order history rate limited');
  });

  it('dynamically updates ordersSyncError and error when syncCoordinatorStore changes', () => {
    const { result } = renderHook(() => useOrderReports(defaultFilters));

    expect(result.current.ordersSyncError).toBeNull();

    act(() => {
      useSyncCoordinatorStore.getState().setOrdersSyncError('Network timeout during order sync');
    });

    expect(result.current.ordersSyncError).toBe('Network timeout during order sync');
    expect(result.current.error).toBe('Network timeout during order sync');

    act(() => {
      useSyncCoordinatorStore.getState().setOrdersSyncError(null);
    });

    expect(result.current.ordersSyncError).toBeNull();
    expect(result.current.error).toBeNull();
  });

  it('aggregates per-key failures when fetchOrders is called', async () => {
    useApiKeysStore.setState({
      keys: [
        {
          id: 'conn-1',
          exchange: 'bybit',
          apiKey: 'key-1',
          apiSecret: 'sec-1',
          label: 'Bybit 1',
          isActive: true,
        },
        {
          id: 'conn-2',
          exchange: 'bitget',
          apiKey: 'key-2',
          apiSecret: 'sec-2',
          label: 'Bitget 1',
          isActive: true,
        },
      ],
    });

    const { OrderHistoryService } = await import('../../services/orders/OrderHistoryService');
    const spy = vi.spyOn(OrderHistoryService.prototype, 'fetchWithCache').mockImplementation(async (key) => {
      if (key.id === 'conn-1') {
        throw new Error('Bybit order fetch 429');
      }
      return [];
    });

    const { result } = renderHook(() => useOrderReports(defaultFilters));

    await act(async () => {
      await result.current.fetchOrders(true);
    });

    expect(useSyncCoordinatorStore.getState().ordersSyncError).toContain('Bybit order fetch 429');
    expect(result.current.ordersSyncError).toContain('Bybit order fetch 429');
    spy.mockRestore();
  });

  it('does not advance lastSyncTime when an order fetch failure occurs', async () => {
    useSettingsStore.setState({ lastSyncTime: 4000 });

    useApiKeysStore.setState({
      keys: [
        {
          id: 'conn-1',
          exchange: 'bybit',
          apiKey: 'key-1',
          apiSecret: 'sec-1',
          label: 'Bybit 1',
          isActive: true,
        },
      ],
    });

    const { OrderHistoryService } = await import('../../services/orders/OrderHistoryService');
    const spy = vi.spyOn(OrderHistoryService.prototype, 'fetchWithCache').mockRejectedValue(new Error('Rate limit'));

    const { result } = renderHook(() => useOrderReports(defaultFilters));

    await act(async () => {
      await result.current.fetchOrders(true);
    });

    expect(result.current.error).toContain('Rate limit');
    expect(useSettingsStore.getState().lastSyncTime).toBe(4000);
    spy.mockRestore();
  });

  it('advances lastSyncTime when all order fetches succeed', async () => {
    useSettingsStore.setState({ lastSyncTime: 4000 });

    useApiKeysStore.setState({
      keys: [
        {
          id: 'conn-1',
          exchange: 'bybit',
          apiKey: 'key-1',
          apiSecret: 'sec-1',
          label: 'Bybit 1',
          isActive: true,
        },
      ],
    });

    const { OrderHistoryService } = await import('../../services/orders/OrderHistoryService');
    const spy = vi.spyOn(OrderHistoryService.prototype, 'fetchWithCache').mockResolvedValue([]);

    const { result } = renderHook(() => useOrderReports(defaultFilters));

    await act(async () => {
      await result.current.fetchOrders(true);
    });

    expect(result.current.error).toBeNull();
    expect(useSettingsStore.getState().lastSyncTime).toBeGreaterThan(4000);
    spy.mockRestore();
  });

  it('filters and sorts CLOSED orders by execution time (updatedTime || createdTime) when dateField is "execution"', () => {
    const oldCreatedExecutedToday = {
      id: 'ord-exec-today',
      exchangeOrderId: 'ex-1',
      connectionId: 'conn-1',
      exchange: 'bybit',
      symbol: 'BTCUSDT',
      category: 'PERP',
      type: 'LIMIT',
      side: 'buy',
      price: 60000,
      avgPrice: 60000,
      qty: 1,
      filledQty: 1,
      value: 60000,
      fees: -10,
      feeCurrency: 'USDT',
      status: 'FILLED',
      // Created 15 days ago, filled today
      createdTime: Date.now() - 15 * 24 * 60 * 60 * 1000,
      updatedTime: Date.now() - 60_000,
    };
    const createdTodayExecutedEarlier = {
      id: 'ord-created-today',
      exchangeOrderId: 'ex-2',
      connectionId: 'conn-1',
      exchange: 'bybit',
      symbol: 'ETHUSDT',
      category: 'PERP',
      type: 'MARKET',
      side: 'sell',
      price: 3000,
      avgPrice: 3000,
      qty: 1,
      filledQty: 1,
      value: 3000,
      fees: -2,
      feeCurrency: 'USDT',
      status: 'FILLED',
      createdTime: Date.now() - 2 * 60 * 60 * 1000,
      updatedTime: Date.now() - 2 * 60 * 60 * 1000,
    };

    useSyncCoordinatorStore.getState().setCachedClosedOrders([
      createdTodayExecutedEarlier as any,
      oldCreatedExecutedToday as any,
    ]);

    // Default ('created') excludes the order created 15 days ago
    const { result: createdResult } = renderHook(() =>
      useOrderReports({ ...defaultFilters, timePeriod: 7 * 24 * 60 * 60 * 1000 })
    );
    expect(createdResult.current.orders.map(o => o.id)).toEqual(['ord-created-today']);

    // dateField: 'execution' includes it and sorts it first because updatedTime is more recent
    const { result: execResult } = renderHook(() =>
      useOrderReports({ ...defaultFilters, timePeriod: 7 * 24 * 60 * 60 * 1000, dateField: 'execution' })
    );
    expect(execResult.current.orders.map(o => o.id)).toEqual([
      'ord-exec-today',
      'ord-created-today',
    ]);
  });
});
