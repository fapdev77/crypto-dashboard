import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { FilterBar } from '../../ui/FilterBar';
import { CoinIcon } from '../../ui/CoinIcon';
import { AppTooltip } from '../../ui/Tooltip';
import { useApiKeysStore } from '../../../store/apiKeysStore';
import { useSettingsStore } from '../../../store/settingsStore';
import { getLocalizedTimePeriodOptions } from '../../../utils/dateTimeHelper';
import type { HedgePerformanceFilters as FilterConfig, HedgeBalanceScope } from '../../../utils/hedgePerformanceEngine';
import mockAccounts from '../../../mock/accounts.json';

interface Props {
  filters: FilterConfig;
  onFilterChange: React.Dispatch<React.SetStateAction<FilterConfig>>;
  availableCoins: string[];
  onUserCoinChange?: (coin: string) => void;
}

export function HedgePerformanceFilters({
  filters,
  onFilterChange,
  availableCoins,
  onUserCoinChange,
}: Props) {
  const { t } = useTranslation();
  const { keys } = useApiKeysStore();
  const useMockData = useSettingsStore((state) => state.useMockData);

  const exchangeOptions = useMemo(() => {
    if (useMockData) return ['bybit', 'bitget', 'okx'];
    const exchs = new Set<string>();
    keys
      .filter((k) => k.isActive)
      .forEach((k) => exchs.add(k.exchange.toLowerCase()));
    return Array.from(exchs);
  }, [keys, useMockData]);

  const accountOptions = useMemo(() => {
    if (useMockData) {
      return mockAccounts
        .map((a) => ({
          id: a.connectionId,
          label: a.label,
          exchange: a.exchange.toLowerCase(),
        }))
        .filter((a) => filters.exchange.toLowerCase() === 'all' || a.exchange === filters.exchange.toLowerCase());
    }

    return keys
      .filter(
        (k) =>
          k.isActive &&
          (filters.exchange.toLowerCase() === 'all' || k.exchange.toLowerCase() === filters.exchange.toLowerCase())
      )
      .map((k) => ({
        id: k.id,
        label: k.label || k.exchange,
        exchange: k.exchange.toLowerCase(),
        accountType: k.accountType,
      }));
  }, [keys, useMockData, filters.exchange]);

  const coinOptions = useMemo(() => {
    const coins = availableCoins.length > 0 ? availableCoins : ['BTC'];
    return coins.map((c) => ({
      value: c,
      label: c,
      icon: <CoinIcon symbol={c} size={16} />,
      tooltip: t('hedgePro.hedgePerformance.filters.coinTooltip', 'Analyze {{coin}} Coin-M / Inverse balance and USD performance', { coin: c }),
    }));
  }, [availableCoins, t]);

  const scopeToggle = (
    <div
      role="group"
      aria-label={t('hedgePro.hedgePerformance.filters.balanceScopeAria', 'Balance scope')}
      className="inline-flex items-center p-0.5 bg-elevated border border-line rounded-lg w-full sm:w-auto"
    >
      {(
        [
          {
            value: 'total' as HedgeBalanceScope,
            label: t('hedgePro.hedgePerformance.filters.scopeTotal', 'Total Account'),
            tooltip: t(
              'hedgePro.hedgePerformance.filters.scopeTotalTooltip',
              'Track full coin balance in the selected account(s) while isolating Coin-M / Inverse trades, funding, and fees'
            ),
          },
          {
            value: 'coin-m' as HedgeBalanceScope,
            label: t('hedgePro.hedgePerformance.filters.scopeCoinM', 'Coin-M Wallet'),
            tooltip: t(
              'hedgePro.hedgePerformance.filters.scopeCoinMTooltip',
              'Track only Coin-M / Inverse derivatives activity and Coin-M wallet transfers'
            ),
          },
        ] as const
      ).map((item) => {
        const isActive = filters.balanceScope === item.value;
        return (
          <AppTooltip key={item.value} description={item.tooltip} side="top">
            <button
              type="button"
              onClick={() => onFilterChange((p) => ({ ...p, balanceScope: item.value }))}
              className={`flex-1 sm:flex-initial px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isActive
                  ? 'bg-accent text-white shadow-xs'
                  : 'text-fg-muted hover:text-fg'
              }`}
            >
              {item.label}
            </button>
          </AppTooltip>
        );
      })}
    </div>
  );

  return (
    <div className="flex flex-col gap-3">
      <FilterBar
        prepend={scopeToggle}
        exchange={{
          value: filters.exchange,
          onChange: (val) => onFilterChange((p) => ({ ...p, exchange: val, accountId: 'All' })),
          options: exchangeOptions,
          labelAll: t('analytics.common.allExchanges', 'All Exchanges'),
          tooltip: t('hedgePro.hedgePerformance.filters.exchangeTooltip', 'Filter Coin-M history by exchange venue'),
        }}
        account={{
          value: filters.accountId,
          onChange: (val) => onFilterChange((p) => ({ ...p, accountId: val })),
          options: accountOptions,
          labelAll: t('analytics.common.allAccounts', 'All Accounts'),
          tooltip: t('hedgePro.hedgePerformance.filters.accountTooltip', 'Filter by specific trading account'),
        }}
        side={{
          value: filters.coin,
          onChange: (val) => {
            const nextCoin = val === 'All' ? availableCoins[0] || 'BTC' : val;
            onUserCoinChange?.(nextCoin);
            onFilterChange((p) => ({ ...p, coin: nextCoin }));
          },
          options: coinOptions,
          labelAll: filters.coin || 'BTC',
          tooltip: t('hedgePro.hedgePerformance.filters.selectCoinTooltip', 'Select the Coin-M asset to compare (Trade vs. Hold)'),
        }}
        period={{
          value: String(filters.timePeriod),
          onChange: (val) =>
            onFilterChange((p) => ({
              ...p,
              timePeriod: val,
              customStartDate: val === 'custom' ? p.customStartDate : undefined,
              customEndDate: val === 'custom' ? p.customEndDate : undefined,
            })),
          options: getLocalizedTimePeriodOptions(t).map((tp) => ({
            value: tp.value,
            label: tp.label,
            tooltip: tp.tooltip,
            isCustom: tp.isCustom,
          })),
          customStartDate: filters.customStartDate,
          customEndDate: filters.customEndDate,
          onCustomDateChange: (start, end) =>
            onFilterChange((p) => ({
              ...p,
              timePeriod: 'custom',
              customStartDate: start,
              customEndDate: end,
            })),
          tooltip: t('hedgePro.hedgePerformance.filters.periodTooltip', 'Evaluation UTC period for daily price and balance comparison'),
        }}
      />
    </div>
  );
}
