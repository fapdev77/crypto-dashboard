import { useMemo, useState, useCallback } from 'react';
import { usePositionsStore } from '../store/positionsStore';
import { useOrdersStore } from '../store/ordersStore';
import { useBalancesStore } from '../store/balancesStore';
import { useApiKeysStore } from '../store/apiKeysStore';
import { useSettingsStore } from '../store/settingsStore';
import mockAccounts from '../mock/accounts.json';
import {
  buildProjectedTradeGroups,
  createSampleComplexScenario,
  OrderProjectionRole,
  ProjectedTradeGroup,
  SimulatedOrderInput,
  WhatIfOverride,
} from '../utils/tradeProjectionEngine';

export type ProjectionStatusFilter = 'ALL' | 'ACTIVE' | 'PENDING';

export function useTradeProjections() {
  const positionsMap = usePositionsStore(state => state.positions);
  const openOrdersMap = useOrdersStore(state => state.openOrders);
  const balancesMap = useBalancesStore(state => state.balances);
  const keys = useApiKeysStore(state => state.keys);
  const useMockData = useSettingsStore(state => state.useMockData);

  const [useSampleScenario, setUseSampleScenario] = useState(false);
  const [overridesByGroupId, setOverridesByGroupId] = useState<Record<string, WhatIfOverride>>({});
  const [exchangeFilter, setExchangeFilter] = useState<string>('All');
  const [statusFilter, setStatusFilter] = useState<ProjectionStatusFilter>('ALL');
  const [searchText, setSearchText] = useState<string>('');

  const activeKeyIds = useMemo(
    () => new Set(keys.filter(k => k.isActive).map(k => k.id)),
    [keys]
  );

  const accountLabels = useMemo(() => {
    const map: Record<string, string> = {};
    if (useMockData) {
      mockAccounts.forEach(a => {
        map[a.connectionId] = a.label;
      });
    } else {
      keys.forEach(k => {
        map[k.id] = k.label || k.exchange;
      });
    }
    return map;
  }, [keys, useMockData]);

  const rawData = useMemo(() => {
    if (useSampleScenario) {
      return createSampleComplexScenario();
    }

    const posList = Object.values(positionsMap);
    const ordList = Object.values(openOrdersMap);
    const balList = Object.values(balancesMap);

    const filterConn = (connectionId: string) =>
      useMockData
        ? connectionId.startsWith('mocked-data')
        : !connectionId.startsWith('mocked-data') && activeKeyIds.has(connectionId);

    return {
      positions: posList.filter(p => filterConn(p.connectionId) && Math.abs(p.size) > 0),
      orders: ordList.filter(o => filterConn(o.connectionId)),
      balances: balList.filter(b => filterConn(b.connectionId)),
    };
  }, [useSampleScenario, positionsMap, openOrdersMap, balancesMap, useMockData, activeKeyIds]);

  const allGroups: ProjectedTradeGroup[] = useMemo(() => {
    return buildProjectedTradeGroups({
      positions: rawData.positions,
      orders: rawData.orders,
      balances: rawData.balances,
      overridesByGroupId,
      accountLabels,
    });
  }, [rawData, overridesByGroupId, accountLabels]);

  const filteredGroups = useMemo(() => {
    return allGroups.filter(g => {
      if (statusFilter !== 'ALL' && g.kind !== statusFilter) return false;
      if (
        exchangeFilter.toLowerCase() !== 'all' &&
        g.exchange.toLowerCase() !== exchangeFilter.toLowerCase()
      ) {
        return false;
      }
      if (searchText.trim()) {
        const q = searchText.trim().toLowerCase();
        const matches =
          g.symbol.toLowerCase().includes(q) ||
          g.accountLabel.toLowerCase().includes(q) ||
          g.exchange.toLowerCase().includes(q) ||
          g.marginCcy.toLowerCase().includes(q);
        if (!matches) return false;
      }
      return true;
    });
  }, [allGroups, statusFilter, exchangeFilter, searchText]);

  const setGroupPriceOverrides = useCallback(
    (
      groupId: string,
      patch: { markPriceOverride?: number; tpOverride?: number; slOverride?: number }
    ) => {
      setOverridesByGroupId(prev => ({
        ...prev,
        [groupId]: {
          ...prev[groupId],
          ...patch,
        },
      }));
    },
    []
  );

  const toggleOrderEnabled = useCallback((groupId: string, orderId: string) => {
    setOverridesByGroupId(prev => {
      const current = prev[groupId] || {};
      const disabled = new Set(current.disabledOrderIds || []);
      if (disabled.has(orderId)) disabled.delete(orderId);
      else disabled.add(orderId);
      return {
        ...prev,
        [groupId]: {
          ...current,
          disabledOrderIds: Array.from(disabled),
        },
      };
    });
  }, []);

  const addSimulatedOrder = useCallback(
    (
      groupId: string,
      input: {
        role: OrderProjectionRole;
        price: number;
        amount: number;
        amountUnit: 'COIN' | 'USD';
        closeFraction?: number;
      }
    ) => {
      const newOrder: SimulatedOrderInput = {
        id: `sim-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        ...input,
      };
      setOverridesByGroupId(prev => {
        const current = prev[groupId] || {};
        return {
          ...prev,
          [groupId]: {
            ...current,
            simulatedOrders: [...(current.simulatedOrders || []), newOrder],
          },
        };
      });
    },
    []
  );

  const removeSimulatedOrder = useCallback((groupId: string, orderId: string) => {
    setOverridesByGroupId(prev => {
      const current = prev[groupId];
      if (!current) return prev;
      return {
        ...prev,
        [groupId]: {
          ...current,
          simulatedOrders: (current.simulatedOrders || []).filter(o => o.id !== orderId),
          disabledOrderIds: (current.disabledOrderIds || []).filter(id => id !== orderId),
        },
      };
    });
  }, []);

  const resetGroupOverrides = useCallback((groupId: string) => {
    setOverridesByGroupId(prev => {
      const next = { ...prev };
      delete next[groupId];
      return next;
    });
  }, []);

  const resetAllOverrides = useCallback(() => {
    setOverridesByGroupId({});
  }, []);

  const activeGroups = useMemo(
    () => filteredGroups.filter(g => g.kind === 'ACTIVE'),
    [filteredGroups]
  );
  const pendingGroups = useMemo(
    () => filteredGroups.filter(g => g.kind === 'PENDING'),
    [filteredGroups]
  );

  return {
    allGroups,
    filteredGroups,
    activeGroups,
    pendingGroups,
    overridesByGroupId,
    useSampleScenario,
    setUseSampleScenario,
    exchangeFilter,
    setExchangeFilter,
    statusFilter,
    setStatusFilter,
    searchText,
    setSearchText,
    setGroupPriceOverrides,
    toggleOrderEnabled,
    addSimulatedOrder,
    removeSimulatedOrder,
    resetGroupOverrides,
    resetAllOverrides,
  };
}
