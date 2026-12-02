import { useState, useEffect } from 'react';
import mockBillsData from '../mock/bills.json';
import { useApiKeysStore } from '../store/apiKeysStore';
import { UnifiedBillRecord } from '../types';
import { useSettingsStore } from '../store/settingsStore';
import { BillsHistoryService } from '../services/bills/BillsHistoryService';
import { LogManager } from '../services/LogManager';
import { resolveUtcPeriodDateRange } from '../utils/dateTimeHelper';
/**
 * Fetch deposit/withdrawal history (bills) for all active API keys.
 * Supports pre-defined periods (1w, 2w, 1m) or a custom date range.
 * Uses mock data when Simulation Mode is active.
 *
 * @param period       Pre-defined period or 'custom' for a custom range.
 * @param customStart  ISO date string for the start of a custom range.
 * @param customEnd    ISO date string for the end of a custom range.
 * @param triggerSearch  Toggle value; changed to re-trigger fetching for custom ranges.
 */
export function useBillsHistory(period: '1w' | '2w' | '1m' | 'custom', customStart: string, customEnd: string, triggerSearch: boolean) {
  const keys = useApiKeysStore(state => state.keys);
  const useMockData = useSettingsStore(state => state.useMockData);
  const [bills, setBills] = useState<UnifiedBillRecord[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    let isMounted = true;
    const fetchBills = async () => {
      const periodAlias =
        period === '1w' ? '7d' :
        period === '2w' ? '14d' :
        period === '1m' ? '30d' :
        'custom';
      const { startTime, endTime } = resolveUtcPeriodDateRange(periodAlias, customStart, customEnd);
      const start = startTime ?? undefined;
      const end = endTime ?? undefined;

      if (useMockData) {
        let sortedBills = [...mockBillsData].sort((a: any, b: any) => b.timestamp - a.timestamp) as UnifiedBillRecord[];
        if (start !== undefined && end !== undefined) {
          sortedBills = sortedBills.filter(b => b.timestamp >= start! && b.timestamp <= end!);
        }
        setBills(sortedBills);
        return;
      }

      const activeKeys = keys.filter(k => k.isActive);
      if (activeKeys.length === 0) {
        setBills([]);
        return;
      }
      setIsLoading(true);

      // LIVE API LOGIC
      const service = new BillsHistoryService();
      let allBills: UnifiedBillRecord[] = [];
      
      try {
        const promises = activeKeys.map(apiKey => {
          return service.fetchBills(apiKey, start, end);
        });
        const results = await Promise.all(promises);
        for (const result of results) {
          allBills = [...allBills, ...result];
        }
      } catch (err) {
        LogManager.error('BillsHistory', 'Failed to fetch bills:', err);
      }

      if (start !== undefined && end !== undefined) {
        allBills = allBills.filter(b => b.timestamp >= start! && b.timestamp <= end!);
      }
      allBills.sort((a, b) => b.timestamp - a.timestamp);

      if (isMounted) {
        setBills(allBills);
        setIsLoading(false);
      }
    };

    fetchBills();

    return () => {
      isMounted = false;
    };
  }, [keys, period, customStart, customEnd, triggerSearch, useMockData]);

  return { bills, setBills, isLoading };
}
