import React, { useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import Big from 'big.js';
import { usePnLBySymbol } from '../../hooks/usePnLBySymbol';
import { PositionHistoryPeriod } from '../../hooks/usePositionHistory';
import { Download, ArrowUpDown, ChevronDown, RefreshCw, BarChart2 } from 'lucide-react';
import { SymbolPnLRecord } from '../../types';
import { ExchangeIcon } from '../ui/ExchangeIcon';
import { CoinIcon } from '../ui/CoinIcon';
import { exportToCSV, exportToExcel, exportToPDF, ExportConfig } from '../../utils/exportUtils';
import { Pagination } from '../ui/Pagination';

import { formatValue, formatCrypto } from '../../utils/formatters';
import { useTokenUsdPrice } from '../../hooks/useTokenUsdPrice';
import { useFormatCurrency } from '../../hooks/useFormatCurrency';
import { usePrivacy } from '../../context/PrivacyContext';
import { StatusAndSyncBadge } from '../ui/StatusAndSyncBadge';
import { FilterBar } from '../ui/FilterBar';
import { HistoryLimitWarning } from '../ui/HistoryLimitWarning';
import { usePagination } from '../../hooks/usePagination';
import { DEFAULT_TIME_PERIOD_MS } from '../../utils/dateTimeHelper';

type SortField = 'exchange' | 'symbol' | 'instrument' | 'totalPnL' | 'longPnL' | 'shortPnL';
type SortDir = 'asc' | 'desc';

export function PnLBySymbol() {
  const { t } = useTranslation();
  const [period, setPeriod] = useState<PositionHistoryPeriod>(DEFAULT_TIME_PERIOD_MS);
  const [customStartDate, setCustomStartDate] = useState<string | undefined>(undefined);
  const [customEndDate, setCustomEndDate] = useState<string | undefined>(undefined);
  const [exchange, setExchange] = useState<string>('All');
  const [instrument, setInstrument] = useState<string>('All');
  const [searchTerm, setSearchTerm] = useState('');

  const [sortField, setSortField] = useState<SortField>('totalPnL');
  const [sortDir, setSortDir] = useState<SortDir>('desc');

  const { pnlData, isLoading, isSyncing, syncMessage, syncError, isRealPnLSyncing } = usePnLBySymbol(
    period,
    exchange,
    instrument,
    customStartDate,
    customEndDate
  );

  const instrumentsAvailable = useMemo(() => {
    if (exchange === 'bitget') return ['All', 'USDT-M', 'Coin-M', 'USDC-M'];
    if (exchange === 'bybit') return ['All', 'Linear', 'Inverse'];
    if (exchange === 'okx') return ['All', 'USDT-margined', 'Coin-margined', 'USDC-margined'];
    return ['All'];
  }, [exchange]);

  // Handle cross-exchange instrument reset
  React.useEffect(() => {
    if (instrument !== 'All' && !instrumentsAvailable.includes(instrument)) {
      setInstrument('All');
    }
  }, [exchange, instrument, instrumentsAvailable]);

  // Finding max absolut values for Intensity bar proportionality
  const { maxTotal, maxLong, maxShort } = useMemo(() => {
    let maxT = new Big(0);
    let maxL = new Big(0);
    let maxS = new Big(0);

    pnlData.forEach(pos => {
      if (pos.totalPnL.abs().gt(maxT)) maxT = pos.totalPnL.abs();
      if (pos.longPnL.abs().gt(maxL)) maxL = pos.longPnL.abs();
      if (pos.shortPnL.abs().gt(maxS)) maxS = pos.shortPnL.abs();
    });

    return { maxTotal: maxT, maxLong: maxL, maxShort: maxS };
  }, [pnlData]);

  const sortedData = useMemo(() => {
    let filtered = [...pnlData];

    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      filtered = filtered.filter(pos => pos.symbol.toLowerCase().includes(term) || pos.exchange.toLowerCase().includes(term));
    }

    filtered.sort((a, b) => {
      let cmp = 0;
      switch (sortField) {
        case 'exchange':
          cmp = a.exchange.localeCompare(b.exchange);
          break;
        case 'symbol':
          cmp = a.symbol.localeCompare(b.symbol);
          break;
        case 'instrument':
          cmp = a.instrument.localeCompare(b.instrument);
          break;
        case 'totalPnL':
          cmp = a.totalPnL.cmp(b.totalPnL);
          break;
        case 'longPnL':
          cmp = a.longPnL.cmp(b.longPnL);
          break;
        case 'shortPnL':
          cmp = a.shortPnL.cmp(b.shortPnL);
          break;
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return filtered;
  }, [pnlData, sortField, sortDir, searchTerm]);

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir(sortDir === 'asc' ? 'desc' : 'asc');
    } else {
      setSortField(field);
      setSortDir('desc');
    }
  };

  const [exportMenuOpen, setExportMenuOpen] = useState(false);

  const { page: currentPage, setPage: setCurrentPage, paginated: paginatedData, totalItems: sortedTotal } = usePagination(
    sortedData, 50, [pnlData, exchange, instrument, period, customStartDate, customEndDate, searchTerm]
  );

  const handleExport = (format: 'csv' | 'excel' | 'pdf') => {
    setExportMenuOpen(false);

    const headers = [
      t('analytics.pnlSymbol.table.symbol', 'Symbol'),
      t('analytics.pnlSymbol.table.instrument', 'Instrument'),
      t('analytics.pnlSymbol.table.exchange', 'Exchange'),
      t('analytics.pnlSymbol.table.totalPnl', 'Total Realized PnL'),
      t('analytics.pnlSymbol.table.longPnl', 'Long Realized PnL'),
      t('analytics.pnlSymbol.table.shortPnl', 'Short Realized PnL'),
    ];
    const rows = sortedData.map(r => [
      r.symbol,
      r.instrument,
      r.exchange,
      r.totalPnL.toString(),
      r.longPnL.toString(),
      r.shortPnL.toString()
    ]);

    const config: ExportConfig = {
      title: t('analytics.pnlSymbol.exportTitle', 'PnL By Symbol Report'),
      filename: `PnL_by_Symbol_${period}_${Date.now()}`,
      headers,
      rows
    };

    if (format === 'csv') exportToCSV(config);
    if (format === 'excel') exportToExcel(config);
    if (format === 'pdf') exportToPDF(config);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 py-2">
        <div className="space-y-1">
          <h2 className="text-xl font-bold tracking-tight flex items-center gap-2 text-fg">
            <BarChart2 className="w-5 h-5 text-accent" />
            {t('analytics.pnlSymbol.title', 'PnL by Symbol')}
          </h2>
          <StatusAndSyncBadge isSyncing={isSyncing} syncMessage={syncMessage} syncError={syncError} />
          <span className="text-xs text-fg-muted mt-1">{t('analytics.pnlSymbol.realizedBasisLine1', 'To represent the actual PnL, it is calculated based on the real time USD value of the trades, not on the positions value.')} <br/>
          {t('analytics.pnlSymbol.realizedBasisLine2', 'For Bybit, PnL is derived from the transaction-log cache (up to 2 years). PnL for other exchanges is computed from closed positions.')}</span>
          {isRealPnLSyncing && exchange === 'bybit' && (
            <div className="flex items-center gap-2 px-3 py-2 history-limit-banner border rounded-lg text-[11px] mt-2">
              <RefreshCw className="w-3 h-3 animate-spin shrink-0 history-limit-banner-icon" />
              <span>
                {t('analytics.pnlSymbol.realPnlSyncingBanner', 'Real PnL sync in progress. Values shown are from closed positions and may not reflect exact figures.')}
              </span>
            </div>
          )}
        </div>
        <div className="relative">
          <button
            onClick={() => setExportMenuOpen(!exportMenuOpen)}
            className="px-3 py-2 bg-elevated border border-line text-fg flex items-center gap-2 rounded-lg hover:bg-line/50 transition-colors text-sm focus:outline-none"
          >
            <Download className="w-4 h-4" />
            <span className="hidden sm:inline">{t('analytics.common.exportReport', 'Export Report')}</span> <ChevronDown className="w-3 h-3" />
          </button>
          {exportMenuOpen && (
            <div className="absolute top-11 right-0 w-32 bg-elevated border border-line rounded-lg shadow-xl z-50 overflow-hidden text-sm text-fg">
              <button onClick={() => handleExport('csv')} className="w-full text-left px-4 py-2 hover:bg-line/50 transition-colors">{t('analytics.common.exportCsv', 'Export CSV')}</button>
              <button onClick={() => handleExport('excel')} className="w-full text-left px-4 py-2 hover:bg-line/50 transition-colors">{t('analytics.common.exportExcel', 'Export Excel')}</button>
              <button onClick={() => handleExport('pdf')} className="w-full text-left px-4 py-2 hover:bg-line/50 transition-colors">{t('analytics.common.exportPdf', 'Export PDF')}</button>
            </div>
          )}
        </div>
      </div>

      <div className="px-0">
        <FilterBar
          exchange={{
            value: exchange,
            onChange: setExchange,
            labelAll: t('analytics.common.allExchanges', 'All Exchanges'),
          }}
          instrument={{
            value: instrument,
            onChange: setInstrument,
            options: instrumentsAvailable,
            disabled: exchange === 'All',
            labelAll: t('analytics.common.allInstruments', 'All Instruments'),
          }}
          period={{
            value: String(period),
            onChange: (val) => {
              setPeriod(val);
              if (val !== 'custom') {
                setCustomStartDate(undefined);
                setCustomEndDate(undefined);
              }
            },
            customStartDate,
            customEndDate,
            onCustomDateChange: (start, end) => {
              setCustomStartDate(start);
              setCustomEndDate(end);
              setPeriod('custom');
            },
          }}
          search={{
            value: searchTerm,
            onChange: setSearchTerm,
            placeholder: t('analytics.common.searchSymbol', 'Search symbol...'),
          }}
        />
      </div>

      <HistoryLimitWarning
        period={period}
        customStartDate={customStartDate}
        customEndDate={customEndDate}
        exchangeFilter={exchange}
      />

      <div className="flex-1 overflow-auto hide-scrollbar">
        {isLoading ? (
          <div className="flex flex-col items-center justify-center py-20 text-fg-muted">
            <RefreshCw className="w-8 h-8 animate-spin mb-4 text-fg-muted/70" />
            <div className="text-sm font-medium">{syncMessage || t('common.loading', 'Loading...')}</div>
          </div>
        ) : (
          <div className="space-y-4">
            {sortedTotal > 5 && (
              <Pagination
                id="pnl-symbol-pagination-top"
                currentPage={currentPage}
                totalItems={sortedTotal}
                itemsPerPage={50}
                onPageChange={setCurrentPage}
                refreshKey={`${period}-${customStartDate || ''}-${customEndDate || ''}-${exchange}`}
                refreshLabel={t('common.pagination.updating', 'Updating')}
                refreshDataReady={!isLoading}
              />
            )}
            <div className="bg-surface border border-line rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left min-w-[750px] whitespace-nowrap">
                  <thead className="text-xs text-fg-muted border-b border-line sticky top-0 bg-surface z-10">
                    <tr>
                      <th className="px-4 py-3 font-normal cursor-pointer hover:text-fg transition-colors" onClick={() => handleSort('exchange')}>
                        <div className="flex items-center gap-1">{t('analytics.pnlSymbol.table.exchange', 'Exchange')} <ArrowUpDown className="w-3 h-3" /></div>
                      </th>
                      <th className="px-4 py-3 font-normal cursor-pointer hover:text-fg transition-colors" onClick={() => handleSort('symbol')}>
                        <div className="flex items-center gap-1">{t('analytics.pnlSymbol.table.symbol', 'Symbol')} <ArrowUpDown className="w-3 h-3" /></div>
                      </th>
                      <th className="px-4 py-3 font-normal cursor-pointer hover:text-fg transition-colors" onClick={() => handleSort('instrument')}>
                        <div className="flex items-center gap-1">{t('analytics.pnlSymbol.table.instrument', 'Instrument')} <ArrowUpDown className="w-3 h-3" /></div>
                      </th>
                      <th className="px-4 py-3 font-normal text-right cursor-pointer hover:text-fg transition-colors" onClick={() => handleSort('totalPnL')}>
                        <div className="flex items-center justify-end gap-1">{t('analytics.pnlSymbol.table.totalPnl', 'Total PnL')} <ArrowUpDown className="w-3 h-3" /></div>
                      </th>
                      <th className="px-4 py-3 font-normal text-right cursor-pointer hover:text-fg transition-colors" onClick={() => handleSort('longPnL')}>
                        <div className="flex items-center justify-end gap-1">{t('analytics.pnlSymbol.table.longPnl', 'Long PnL')} <ArrowUpDown className="w-3 h-3" /></div>
                      </th>
                      <th className="px-4 py-3 font-normal text-right cursor-pointer hover:text-fg transition-colors" onClick={() => handleSort('shortPnL')}>
                        <div className="flex items-center justify-end gap-1">{t('analytics.pnlSymbol.table.shortPnl', 'Short PnL')} <ArrowUpDown className="w-3 h-3" /></div>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {paginatedData.map((row) => (
                      <tr key={`${row.exchange}-${row.symbol}-${row.instrument}`} className="border-b border-line/30 hover:bg-line/10 transition-colors">
                        <td className="px-4 py-4">
                          <div data-theme={row.exchange.toLowerCase()} className="flex items-center gap-2 font-medium">
                            <ExchangeIcon exchange={row.exchange} className="w-5 h-5 rounded-sm shrink-0" />
                            <span className="capitalize text-fg">{row.exchange}</span>
                          </div>
                        </td>
                        <td className="px-4 py-4 font-bold text-[15px] text-fg">
                          <div className="flex items-center gap-2">
                            <CoinIcon symbol={row.symbol} className="w-6 h-6 rounded-full shrink-0" />
                            <span>{row.symbol}</span>
                          </div>
                        </td>
                        <td className="px-4 py-4 text-fg-muted">{row.instrument}</td>
                        {/* TD REFINADO: Fonte pesada, fundo presente e linhas de grade verticais exclusivas */}
                        <td
                          className="px-4 py-4 text-right font-bold text-[15px]
                               bg-elevated/40 
                               border-x border-line/30 min-w-[150px]"
                        >
                          <PnLCell value={row.totalPnL} maxAbs={maxTotal} ccy={row.ccy} />
                        </td>
                        <td className="px-4 py-4 text-right min-w-[140px]">
                          <PnLCell value={row.longPnL} maxAbs={maxLong} ccy={row.ccy} />
                        </td>
                        <td className="px-4 py-4 text-right min-w-[140px]">
                          <PnLCell value={row.shortPnL} maxAbs={maxShort} ccy={row.ccy} />
                        </td>
                      </tr>
                    ))}
                    {paginatedData.length === 0 && (
                      <tr>
                        <td colSpan={6} className="px-4 py-10 text-center text-fg-muted">{t('analytics.pnlSymbol.noRecords', 'No data or nothing found for selected filters.')}</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          {sortedTotal > 0 && (
            <Pagination
              id="pnl-symbol-pagination-bottom"
              currentPage={currentPage}
              totalItems={sortedTotal}
              itemsPerPage={50}
              onPageChange={setCurrentPage}
              refreshKey={`${period}-${customStartDate || ''}-${customEndDate || ''}-${exchange}`}
              refreshLabel={t('common.pagination.updating', 'Updating')}
            />
          )}
        </div>
      )}
      </div>
    </div>
  );
}

function PnLCell({ value, maxAbs, ccy }: { value: Big, maxAbs: Big, ccy: string }) {
  const { t } = useTranslation();
  const { isPrivateMode } = usePrivacy();
  const formatCurrency = useFormatCurrency();

  const isPositive = value.gt(0);
  const isZero = value.eq(0);
  const colorTextClass = isZero ? 'text-fg-muted' : isPositive ? 'text-success' : 'text-danger';
  const colorBgClass = isPositive ? 'bg-success' : 'bg-danger';

  const valNum = Number(value);
  const maxNum = Number(maxAbs) === 0 ? 1 : Number(maxAbs);
  const percentage = (Math.abs(valNum) / maxNum) * 100;

  const isFiatCcy = ccy.includes('USD') || ccy === 'EUR' || ccy === 'BRL';
  const displayCcy = ccy || 'USDT';

  const tokenUsdPrice = useTokenUsdPrice(ccy);
  const usdValue = tokenUsdPrice ? valNum * tokenUsdPrice : null;

  return (
    <div className="flex flex-col items-end gap-1.5 w-full pl-4">
      <div className="flex flex-col items-end px-1">
        <span className={`${colorTextClass} font-mono tabular-nums text-sm leading-tight tracking-tight`}>
          {isPrivateMode ? '••••' : `${isPositive ? '+' : ''}${formatCurrency(valNum, 'crypto', isFiatCcy ? 2 : 8)}`} <span className="text-xs ml-0.5 text-fg-muted">{displayCcy}</span>
        </span>
        {!isFiatCcy && usdValue !== null && (
          <span
            className="text-xs text-fg-muted font-mono tabular-nums tracking-tight leading-none mt-0.5"
            title={isPrivateMode ? '' : t('analytics.pnlSymbol.ratePerUnit', '~${{price}} per {{currency}}', { price: formatValue(tokenUsdPrice || 0, 2), currency: displayCcy })}
          >
            ≈ {isPrivateMode ? '$••••' : `${isPositive ? '+' : ''}${formatCurrency(usdValue, 'usd')}`}
          </span>
        )}
      </div>
      <div className="w-full h-[3px] bg-line/50 rounded-full flex relative overflow-hidden">
        {/* Middle divider */}
        <div className="absolute left-1/2 top-0 bottom-0 w-[1px] bg-line z-10" />

        {/* Negative Side */}
        <div className="w-1/2 h-full flex justify-end">
          {!isPositive && !isZero && <div className={`${colorBgClass}`} style={{ width: `${percentage}%` }} />}
        </div>

        {/* Positive Side */}
        <div className="w-1/2 h-full flex justify-start">
          {isPositive && !isZero && <div className={`${colorBgClass}`} style={{ width: `${percentage}%` }} />}
        </div>
      </div>
    </div>
  );
}
