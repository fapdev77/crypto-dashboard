import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ConsolidatedTxFilters } from '../../../hooks/useConsolidatedTransactions';
import { useApiKeysStore } from '../../../store/apiKeysStore';
import { useSettingsStore } from '../../../store/settingsStore';
import { FilterBar } from '../../ui/FilterBar';
import { UNIVERSAL_TX_FILTER_OPTIONS } from '../../../utils/transactionTypeMapper';
import { CoinIcon } from '../../ui/CoinIcon';
import { getLocalizedTimePeriodOptions } from '../../../utils/dateTimeHelper';
import mockAccounts from '../../../mock/accounts.json';

export const TX_TYPES = UNIVERSAL_TX_FILTER_OPTIONS.map(opt => ({
  value: opt.value,
  label: opt.label,
  tooltip: opt.description,
}));

const CATEGORIES = [
  { value: 'All', label: 'All Categories', tooltip: 'Show all categories across all exchanges.' },
  { value: 'spot', label: 'Spot', tooltip: 'Spot market cash trading.' },
  { value: 'linear', label: 'Linear', tooltip: 'USDT / USDC perpetual & linear futures contracts.' },
  { value: 'inverse', label: 'Inverse', tooltip: 'Coin-margined inverse perpetual & futures contracts.' },
  { value: 'option', label: 'Options', tooltip: 'European & American style option contracts.' },
  { value: 'margin', label: 'Margin', tooltip: 'Isolated & cross-margin leveraged orders.' },
];

interface Props {
  filters: ConsolidatedTxFilters;
  setFilters: React.Dispatch<React.SetStateAction<ConsolidatedTxFilters>>;
  availableCurrencies: string[];
}

export function ConsolidatedTransactionFilters({ filters, setFilters, availableCurrencies }: Props) {
  const { t } = useTranslation();
  const { keys } = useApiKeysStore();

  const localizedCategories = useMemo(() => [
    { value: 'All', label: t('transactions.filters.allCategories', 'All Categories'), tooltip: t('transactions.filterTooltips.allCategoriesConsolidated', 'Show all categories across all exchanges.') },
    { value: 'spot', label: t('transactions.categories.spot', 'Spot'), tooltip: t('transactions.filterTooltips.spotConsolidated', 'Spot market cash trading.') },
    { value: 'linear', label: t('transactions.categories.linear', 'Linear'), tooltip: t('transactions.filterTooltips.linearConsolidated', 'USDT / USDC perpetual & linear futures contracts.') },
    { value: 'inverse', label: t('transactions.categories.inverse', 'Inverse'), tooltip: t('transactions.filterTooltips.inverse', 'Coin-margined inverse perpetual & futures contracts.') },
    { value: 'option', label: t('transactions.categories.option', 'Options'), tooltip: t('transactions.filterTooltips.optionConsolidated', 'European & American style option contracts.') },
    { value: 'margin', label: t('transactions.categories.margin', 'Margin'), tooltip: t('transactions.filterTooltips.marginConsolidated', 'Isolated & cross-margin leveraged orders.') },
  ], [t]);

  const localizedTxTypes = useMemo(() => UNIVERSAL_TX_FILTER_OPTIONS.map(opt => ({
    value: opt.value,
    label: t(`transactions.types.${opt.value}`, opt.label),
    tooltip: t(`transactions.typeDescriptions.${opt.value}`, opt.description),
  })), [t]);
  const useMockData = useSettingsStore(state => state.useMockData);

  // Available exchanges for filter
  const exchangeOptions = useMemo(() => {
    if (useMockData) return ['bybit', 'bitget', 'okx'];
    const exchs = new Set<string>();
    keys.filter(k => k.isActive).forEach(k => exchs.add(k.exchange.toLowerCase()));
    return Array.from(exchs);
  }, [keys, useMockData]);

  // Account options filtered by selected exchange if one is chosen
  const accountOptions = useMemo(() => {
    if (useMockData) {
      return mockAccounts
        .map((a) => ({
          id: a.connectionId,
          label: a.label,
          exchange: a.exchange.toLowerCase(),
          accountType: (a as { accountType?: string }).accountType,
        }))
        .filter(a => filters.exchange.toLowerCase() === 'all' || a.exchange === filters.exchange.toLowerCase());
    }

    return keys
      .filter(k => k.isActive && (filters.exchange.toLowerCase() === 'all' || k.exchange.toLowerCase() === filters.exchange.toLowerCase()))
      .map(k => ({
        id: k.id,
        label: k.label || k.exchange,
        exchange: k.exchange.toLowerCase(),
        accountType: k.accountType,
      }));
  }, [keys, useMockData, filters.exchange]);

  // Format currencies with CoinIcon
  const currencyOptions = useMemo(() => {
    return availableCurrencies.map(c => ({
      value: c,
      label: c,
      icon: <CoinIcon symbol={c} size={16} />,
    }));
  }, [availableCurrencies]);

  return (
    <FilterBar
      search={{
        value: filters.search,
        onChange: (val) => setFilters(p => ({ ...p, search: val })),
        placeholder: t('transactions.filters.searchPlaceholder', 'Search symbol or asset...'),
      }}
      exchange={{
        value: filters.exchange,
        onChange: (val) => setFilters(p => ({ ...p, exchange: val, accountId: 'All' })),
        options: exchangeOptions,
        labelAll: t('transactions.filters.allExchanges', 'All Exchanges'),
        tooltip: t('transactions.filterTooltips.exchange', 'Filter transactions by exchange venue'),
      }}
      account={{
        value: filters.accountId,
        onChange: (val) => setFilters(p => ({ ...p, accountId: val })),
        options: accountOptions,
        labelAll: t('transactions.filters.allAccounts', 'All Accounts'),
        tooltip: t('transactions.filterTooltips.account', 'Filter transactions by connected API key account'),
      }}
      instrument={{
        value: filters.category,
        onChange: (val) => setFilters(p => ({ ...p, category: val })),
        options: localizedCategories,
        labelAll: t('transactions.filters.allCategories', 'All Categories'),
        tooltip: t('transactions.filterTooltips.category', 'Filter by instrument contract market'),
      }}
      type={{
        value: filters.type,
        onChange: (val) => setFilters(p => ({ ...p, type: val })),
        options: localizedTxTypes,
        labelAll: t('transactions.filters.allTypes', 'All Types'),
        tooltip: t('transactions.filterTooltips.type', 'Filter by universal transaction activity type'),
      }}
      side={{
        value: filters.currency,
        onChange: (val) => setFilters(p => ({ ...p, currency: val })),
        options: currencyOptions,
        labelAll: t('transactions.filters.allCurrencies', 'All Currencies'),
        tooltip: t('transactions.filterTooltips.currency', 'Filter by currency asset'),
      }}
      period={{
        value: String(filters.timePeriod),
        onChange: (val) => setFilters(p => ({
          ...p,
          timePeriod: val,
          customStartDate: val === 'custom' ? p.customStartDate : undefined,
          customEndDate: val === 'custom' ? p.customEndDate : undefined,
        })),
        options: getLocalizedTimePeriodOptions(t).map(tp => ({ value: tp.value, label: tp.label, tooltip: tp.tooltip, isCustom: tp.isCustom })),
        customStartDate: filters.customStartDate,
        customEndDate: filters.customEndDate,
        onCustomDateChange: (start, end) => setFilters(p => ({
          ...p,
          timePeriod: 'custom',
          customStartDate: start,
          customEndDate: end,
        })),
        tooltip: t('common.filters.periodTooltip', 'Filter by time period'),
      }}
    />
  );
}
