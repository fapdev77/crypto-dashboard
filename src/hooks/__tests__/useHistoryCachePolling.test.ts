import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useHistoryCachePolling } from '../useHistoryCachePolling';
import { useApiKeysStore, ApiCredentials } from '../../store/apiKeysStore';
import { useSettingsStore } from '../../store/settingsStore';
import { useSyncCoordinatorStore } from '../../store/syncCoordinatorStore';

const positionFetchMock = vi.fn();
const orderFetchMock = vi.fn();

vi.mock('../../services/positions/PositionHistoryService', () => ({
  PositionHistoryService: class {
    fetchWithCache(key: ApiCredentials) {
      return positionFetchMock(key);
    }
  },
}));

vi.mock('../../services/orders/OrderHistoryService', () => ({
  OrderHistoryService: class {
    fetchWithCache(key: ApiCredentials) {
      return orderFetchMock(key);
    }
  },
}));

vi.mock('../../services/storageQuota', () => ({
  checkAndWarnStorageQuota: vi.fn().mockResolvedValue(undefined),
}));

describe('useHistoryCachePolling isolated key changes', () => {
  const bybitKey: ApiCredentials = {
    id: 'conn-bybit',
    exchange: 'bybit',
    apiKey: 'bybit-k',
    apiSecret: 'bybit-s',
    label: 'Bybit Main',
    isActive: true,
  };

  const bitgetKey: ApiCredentials = {
    id: 'conn-bitget',
    exchange: 'bitget',
    apiKey: 'bitget-k',
    apiSecret: 'bitget-s',
    passphrase: 'p',
    label: 'Bitget Main',
    isActive: true,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();

    positionFetchMock.mockImplementation(async (key: ApiCredentials) => {
      if (key.id === 'conn-bybit') throw new Error('Invalid API key');
      return [];
    });
    orderFetchMock.mockImplementation(async (key: ApiCredentials) => {
      if (key.id === 'conn-bybit') throw new Error('Invalid API key');
      return [];
    });

    useSettingsStore.setState({
      useMockData: false,
      historyCacheInterval: 5,
      lastSyncTime: 0,
    });
    useSyncCoordinatorStore.setState({
      positionsSyncError: null,
      ordersSyncError: null,
    });
    useApiKeysStore.setState({
      keys: [bybitKey, bitgetKey],
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('does not re-poll an errored Bybit key when disabling or enabling a Bitget key', async () => {
    renderHook(() => useHistoryCachePolling());

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    // Initial mount synced both keys once
    expect(positionFetchMock.mock.calls.map(([k]) => k.id)).toEqual(['conn-bybit', 'conn-bitget']);
    expect(orderFetchMock.mock.calls.map(([k]) => k.id)).toEqual(['conn-bybit', 'conn-bitget']);

    positionFetchMock.mockClear();
    orderFetchMock.mockClear();

    // Disable Bitget: should NOT trigger any immediate poll on Bybit
    await act(async () => {
      await useApiKeysStore.getState().toggleKey('conn-bitget');
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(positionFetchMock).not.toHaveBeenCalled();
    expect(orderFetchMock).not.toHaveBeenCalled();

    // Re-enable Bitget: should ONLY poll Bitget, NOT Bybit
    await act(async () => {
      await useApiKeysStore.getState().toggleKey('conn-bitget');
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(positionFetchMock.mock.calls.map(([k]) => k.id)).toEqual(['conn-bitget']);
    expect(orderFetchMock.mock.calls.map(([k]) => k.id)).toEqual(['conn-bitget']);
  });
});
