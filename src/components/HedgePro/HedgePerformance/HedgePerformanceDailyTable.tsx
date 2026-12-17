import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowUpDown, Table as TableIcon } from 'lucide-react';
import type { HedgePerformanceDailyRow, HedgePerformanceSummary } from '../../../utils/hedgePerformanceEngine';
import { formatCoinAmount, formatUsdAmount } from './hedgePerformanceFormatters';

interface Props {
  dailyRows: HedgePerformanceDailyRow[];
  summary: HedgePerformanceSummary;
  isPrivateMode: boolean;
}

export const HedgePerformanceDailyTable = React.memo(function HedgePerformanceDailyTable({
  dailyRows,
  summary,
  isPrivateMode,
}: Props) {
  const { t } = useTranslation();
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc');
  const coin = summary.coin;
  const isHourly = summary.granularity === 'hourly';
  const hourCount = summary.durationHours ?? dailyRows.length;
  const mask = (val: string) => (isPrivateMode ? '****' : val);

  const sortedRows = useMemo(() => {
    if (sortOrder === 'asc') return dailyRows;
    return [...dailyRows].reverse();
  }, [dailyRows, sortOrder]);

  const toggleSort = () => setSortOrder((prev) => (prev === 'desc' ? 'asc' : 'desc'));

  const signedColor = (val: number) =>
    val > 1e-9 ? 'text-success' : val < -1e-9 ? 'text-danger' : 'text-fg-muted';

  const formatSignedCoinCell = (val: number) => {
    if (Math.abs(val) < 1e-9) return mask('0.00000000');
    return mask(formatCoinAmount(val, 8, true));
  };

  return (
    <div className="bg-surface border border-line rounded-xl overflow-hidden">
      {/* Table Header */}
      <div className="px-4 py-3 border-b border-line flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <TableIcon className="w-4 h-4 text-accent shrink-0" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-fg">
            {isHourly
              ? t('hedgePro.hedgePerformance.table.hourlyTitle', 'Hourly Realized Performance Ledger ({{coin}})', { coin })
              : t('hedgePro.hedgePerformance.table.title', 'Daily Realized Performance Ledger ({{coin}})', { coin })}
          </h3>
          <span className="text-xs text-fg-muted hidden sm:inline">
            {isHourly ? (
              <>
                · {hourCount}{' '}
                {t(
                  hourCount === 1
                    ? 'hedgePro.hedgePerformance.table.hourSingular'
                    : 'hedgePro.hedgePerformance.table.hourPlural',
                  hourCount === 1 ? 'hour' : 'hours'
                )}{' '}
                (UTC)
              </>
            ) : (
              <>
                · {summary.durationDays}{' '}
                {t(
                  summary.durationDays === 1
                    ? 'analytics.portfolio.primary.daySingular'
                    : 'analytics.portfolio.primary.dayPlural',
                  summary.durationDays === 1 ? 'day' : 'days'
                )}{' '}
                (UTC)
              </>
            )}
          </span>
        </div>

        <button
          type="button"
          onClick={toggleSort}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-fg-muted hover:text-fg bg-elevated border border-line rounded-lg transition-colors cursor-pointer"
        >
          <ArrowUpDown className="w-3.5 h-3.5" aria-hidden="true" />
          <span>
            {sortOrder === 'desc'
              ? t('hedgePro.hedgePerformance.table.newestFirst', 'Newest First')
              : t('hedgePro.hedgePerformance.table.oldestFirst', 'Oldest First')}
          </span>
        </button>
      </div>

      {/* Scrollable Data Grid */}
      <div className="overflow-x-auto">
        <table className="w-full text-xs text-left border-collapse">
          <thead>
            <tr className="bg-elevated/60 border-b border-line text-fg-muted font-medium">
              <th className="py-2.5 px-3 whitespace-nowrap">
                {isHourly
                  ? t('hedgePro.hedgePerformance.table.colHour', 'Date / Hour (UTC)')
                  : t('hedgePro.hedgePerformance.table.colDate', 'Date (UTC)')}
              </th>
              <th className="py-2.5 px-3 text-right whitespace-nowrap">
                {t('hedgePro.hedgePerformance.table.colPrice', 'Price (USD)')}
              </th>
              <th className="py-2.5 px-3 text-right whitespace-nowrap">
                {t('hedgePro.hedgePerformance.table.colExtFlow', 'Ext. Flow ({{coin}})', { coin })}
              </th>
              <th className="py-2.5 px-3 text-right whitespace-nowrap">
                {t('hedgePro.hedgePerformance.table.colHoldCoin', 'Hold ({{coin}})', { coin })}
              </th>
              <th className="py-2.5 px-3 text-right whitespace-nowrap">
                {t('hedgePro.hedgePerformance.table.colHoldUsd', 'Hold (USD)')}
              </th>
              <th className="py-2.5 px-3 text-right whitespace-nowrap">
                {t('hedgePro.hedgePerformance.table.colTradePnl', 'Trade PnL')}
              </th>
              <th className="py-2.5 px-3 text-right whitespace-nowrap">
                {t('hedgePro.hedgePerformance.table.colFunding', 'Funding')}
              </th>
              <th className="py-2.5 px-3 text-right whitespace-nowrap">
                {t('hedgePro.hedgePerformance.table.colFees', 'Fees')}
              </th>
              <th className="py-2.5 px-3 text-right whitespace-nowrap">
                {t('hedgePro.hedgePerformance.table.colRealCoin', 'With Trade ({{coin}})', { coin })}
              </th>
              <th className="py-2.5 px-3 text-right whitespace-nowrap">
                {t('hedgePro.hedgePerformance.table.colRealUsd', 'With Trade (USD)')}
              </th>
              <th className="py-2.5 px-3 text-right whitespace-nowrap">
                {t('hedgePro.hedgePerformance.table.colDeltaCoin', 'Alpha ({{coin}})', { coin })}
              </th>
              <th className="py-2.5 px-3 text-right whitespace-nowrap">
                {t('hedgePro.hedgePerformance.table.colDeltaUsd', 'Alpha (USD / %)')}
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-line/60 font-mono tabular-nums">
            {sortedRows.length === 0 ? (
              <tr>
                <td colSpan={12} className="py-8 px-4 text-center text-fg-muted font-sans">
                  {isHourly
                    ? t('hedgePro.hedgePerformance.table.hourlyEmpty', 'No hourly records for the selected period.')
                    : t('hedgePro.hedgePerformance.table.empty', 'No daily records for the selected period.')}
                </td>
              </tr>
            ) : (
              sortedRows.map((row) => (
                <tr key={row.dateKey} className="hover:bg-elevated/40 transition-colors">
                  <td className="py-2.5 px-3 whitespace-nowrap text-fg">
                    <span>{row.dateKey}</span>
                    {row.isTodayPartial && (
                      <span className="ml-1.5 text-[10px] font-sans font-medium text-warning">
                        ({t('hedgePro.hedgePerformance.table.liveTag', 'Live')})
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-right whitespace-nowrap text-fg">
                    {formatUsdAmount(row.priceUsd)}
                  </td>
                  <td className={`py-2.5 px-3 text-right whitespace-nowrap ${signedColor(row.externalNetFlowCoin)}`}>
                    {formatSignedCoinCell(row.externalNetFlowCoin)}
                  </td>
                  <td className="py-2.5 px-3 text-right whitespace-nowrap text-fg-muted">
                    {mask(formatCoinAmount(row.holdCoin, 8))}
                  </td>
                  <td className="py-2.5 px-3 text-right whitespace-nowrap text-fg-muted">
                    {mask(formatUsdAmount(row.holdUsd))}
                  </td>
                  <td className={`py-2.5 px-3 text-right whitespace-nowrap ${signedColor(row.netTradePnlCoin)}`}>
                    {formatSignedCoinCell(row.netTradePnlCoin)}
                  </td>
                  <td className={`py-2.5 px-3 text-right whitespace-nowrap ${signedColor(row.fundingFeeCoin)}`}>
                    {formatSignedCoinCell(row.fundingFeeCoin)}
                  </td>
                  <td className={`py-2.5 px-3 text-right whitespace-nowrap ${signedColor(row.tradingFeeCoin)}`}>
                    {formatSignedCoinCell(row.tradingFeeCoin)}
                  </td>
                  <td className="py-2.5 px-3 text-right whitespace-nowrap text-fg font-semibold">
                    {mask(formatCoinAmount(row.withTradeCoin, 8))}
                  </td>
                  <td className="py-2.5 px-3 text-right whitespace-nowrap text-fg font-semibold">
                    {mask(formatUsdAmount(row.withTradeUsd))}
                  </td>
                  <td className={`py-2.5 px-3 text-right whitespace-nowrap font-semibold ${signedColor(row.deltaCoin)}`}>
                    {formatSignedCoinCell(row.deltaCoin)}
                  </td>
                  <td className={`py-2.5 px-3 text-right whitespace-nowrap font-semibold ${signedColor(row.deltaCoin)}`}>
                    {mask(formatUsdAmount(row.deltaUsd, true))}
                    {row.deltaPctVsHold !== null && !isPrivateMode && (
                      <span className="text-[11px] font-normal ml-1 opacity-85">
                        ({row.deltaPctVsHold >= 0 ? '+' : ''}{row.deltaPctVsHold.toFixed(2)}%)
                      </span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>

          {sortedRows.length > 0 && (
            <tfoot>
              <tr className="bg-elevated/70 border-t border-line font-mono tabular-nums font-semibold text-fg">
                <td className="py-2.5 px-3 whitespace-nowrap font-sans">
                  {t('hedgePro.hedgePerformance.table.periodTotalLabel', 'Period Closing / Totals')}
                </td>
                <td className="py-2.5 px-3 text-right whitespace-nowrap">
                  {formatUsdAmount(summary.finalPriceUsd)}
                </td>
                <td className={`py-2.5 px-3 text-right whitespace-nowrap ${signedColor(summary.netCashFlowCoin)}`}>
                  {formatSignedCoinCell(summary.netCashFlowCoin)}
                </td>
                <td className="py-2.5 px-3 text-right whitespace-nowrap text-fg-muted">
                  {mask(formatCoinAmount(summary.finalHoldCoin, 8))}
                </td>
                <td className="py-2.5 px-3 text-right whitespace-nowrap text-fg-muted">
                  {mask(formatUsdAmount(summary.finalHoldUsd))}
                </td>
                <td className={`py-2.5 px-3 text-right whitespace-nowrap ${signedColor(summary.netTradePnlCoin)}`}>
                  {formatSignedCoinCell(summary.netTradePnlCoin)}
                </td>
                <td className={`py-2.5 px-3 text-right whitespace-nowrap ${signedColor(summary.fundingFeeCoin)}`}>
                  {formatSignedCoinCell(summary.fundingFeeCoin)}
                </td>
                <td className={`py-2.5 px-3 text-right whitespace-nowrap ${signedColor(summary.tradingFeeCoin)}`}>
                  {formatSignedCoinCell(summary.tradingFeeCoin)}
                </td>
                <td className="py-2.5 px-3 text-right whitespace-nowrap text-accent">
                  {mask(formatCoinAmount(summary.finalWithTradeCoin, 8))}
                </td>
                <td className="py-2.5 px-3 text-right whitespace-nowrap text-accent">
                  {mask(formatUsdAmount(summary.finalWithTradeUsd))}
                </td>
                <td className={`py-2.5 px-3 text-right whitespace-nowrap ${signedColor(summary.alphaCoin)}`}>
                  {formatSignedCoinCell(summary.alphaCoin)}
                </td>
                <td className={`py-2.5 px-3 text-right whitespace-nowrap ${signedColor(summary.alphaCoin)}`}>
                  {mask(formatUsdAmount(summary.alphaUsd, true))}
                  {summary.alphaUsdPct !== null && !isPrivateMode && (
                    <span className="text-[11px] font-normal ml-1 opacity-85">
                      ({summary.alphaUsdPct >= 0 ? '+' : ''}{summary.alphaUsdPct.toFixed(2)}%)
                    </span>
                  )}
                </td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
});
