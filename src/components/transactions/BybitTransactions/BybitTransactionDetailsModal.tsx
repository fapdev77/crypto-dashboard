import React from 'react';
import Big from 'big.js';
import { X } from 'lucide-react';
import { TxStats } from '../../../hooks/useBybitTransactions';
import { BybitTransactionLogEntry } from '../../../types';
import { BybitTransactionNetChangeReport } from './BybitTransactionNetChangeReport';
import { TX_TYPES, typeColorMap } from './BybitTransactionFilters';
import { getBybitUniversalType, UNIVERSAL_BADGE_STYLE } from '../../../utils/transactionTypeMapper';
import { useTranslation } from 'react-i18next';
import { useFormatCurrency } from '../../../hooks/useFormatCurrency';
import { isUsdPeggedStablecoin } from '../../../utils/usdAggregation';
import { formatValue } from '../../../utils/formatters';

export type DetailsModalType = 'funding' | 'fees' | 'balance' | 'tx' | 'netchange' | null;

interface BybitTransactionDetailsModalProps {
  detailsModalType: DetailsModalType;
  setDetailsModalType: (type: DetailsModalType) => void;
  stats: TxStats;
  filteredEntries: BybitTransactionLogEntry[];
  tokenRates: Record<string, number>;
  maskVal: (val: string | number) => string;
  isPrivateMode: boolean;
}

export function BybitTransactionDetailsModal({
  detailsModalType,
  setDetailsModalType,
  stats,
  filteredEntries,
  tokenRates,
  maskVal,
  isPrivateMode,
}: BybitTransactionDetailsModalProps) {
  const { t } = useTranslation();
  const formatCurrency = useFormatCurrency();
  // USD-pegged stablecoins are already summarized in the stablecoin segment.
  const otherCurrencies = Object.entries(stats.perCurrency).filter(([ccy]) => !isUsdPeggedStablecoin(ccy));
  if (!detailsModalType) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className={`bg-elevated border border-line rounded-xl w-full shadow-2xl flex flex-col max-h-[85vh] transition-all duration-200 ${detailsModalType === 'netchange' ? 'max-w-4xl' : 'max-w-md'}`}>
        <div className="flex items-center justify-between p-4 border-b border-line">
          <h3 className="text-fg font-medium">
            {detailsModalType === 'funding' && t('transactions.details.fundingBreakdown', 'Funding Breakdown')}
            {detailsModalType === 'fees' && t('transactions.details.feesBreakdown', 'Fees Breakdown')}
            {detailsModalType === 'balance' && t('transactions.details.balanceBreakdown', 'Wallet Balance Breakdown')}
            {detailsModalType === 'netchange' && t('transactions.details.netChangeReport', 'Net Change Report')}
            {detailsModalType === 'tx' && t('transactions.details.txBreakdown', 'Total Transactions Breakdown')}
          </h3>
          <button 
            onClick={() => setDetailsModalType(null)}
            className="text-fg-muted hover:text-fg transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto custom-scrollbar flex flex-col gap-4">
          {detailsModalType === 'netchange' ? (
            <BybitTransactionNetChangeReport 
              filteredEntries={filteredEntries} 
              stats={stats} 
              tokenRates={tokenRates}
              isPrivateMode={isPrivateMode} 
            />
          ) : detailsModalType === 'tx' ? (
            <>
              {Object.entries(stats.typeBreakdown).length === 0 && (
                <div className="text-fg-muted text-sm text-center py-4">{t('transactions.common.noDataAvailable', 'No data available')}</div>
              )}
              {Object.entries(stats.typeBreakdown)
                .sort((a, b) => b[1] - a[1]) // Sort by count descending
                .map(([type, count]) => {
                  const uniType = getBybitUniversalType(type);
                  const badge = UNIVERSAL_BADGE_STYLE[uniType] || UNIVERSAL_BADGE_STYLE.OTHERS;
                  
                  return (
                    <div key={type} className="flex items-center justify-between bg-elevated p-3 rounded-lg border border-line/50">
                      <span className={`w-max px-2 py-0.5 text-[10px] rounded font-semibold border ${badge.textColor} ${badge.bgColor} ${badge.borderColor}`}>
                        {t(`transactions.badges.${uniType}`, badge.label)}
                      </span>
                      <span className="font-mono tabular-nums font-medium text-fg">
                        {formatValue(count, 0)}
                      </span>
                    </div>
                  );
                })}
            </>
          ) : (
            <>
              {/* Stablecoin segment */}
              {(() => {
                let val = '0';
                if (detailsModalType === 'funding') val = stats.stable.totalFunding;
                if (detailsModalType === 'fees') val = stats.stable.totalFees;
                if (detailsModalType === 'balance') val = stats.stable.finalBalance;
                
                const valBig = new Big(val);
                if (valBig.eq(0)) return null;

                const isPositive = valBig.gte(0);
                const colorClass = detailsModalType === 'fees' 
                  ? 'text-danger' 
                  : (isPositive ? 'text-success' : 'text-danger');
                  
                return (
                  <div className="flex items-center justify-between bg-elevated p-3 rounded-lg border border-line/50">
                    <span className="text-fg-muted text-sm">{t('transactions.details.stablecoins', 'Stablecoins (USDT, USDC, etc.)')}</span>
                    <span className={`font-mono tabular-nums font-medium ${colorClass}`}>
                      {isPrivateMode ? '****' : (detailsModalType === 'fees' ? (valBig.eq(0) ? formatValue(0, 2) : `${valBig.gte(0) ? '-' : '+'}${formatValue(valBig.abs().toNumber(), 4)}`) : (isPositive ? `+${formatValue(valBig.toNumber(), 4)}` : `-${formatValue(valBig.abs().toNumber(), 4)}`))}
                    </span>
                  </div>
                );
              })()}

              {/* Per-currency segment */}
              {otherCurrencies.length === 0 && new Big(stats.stable[detailsModalType === 'funding' ? 'totalFunding' : detailsModalType === 'fees' ? 'totalFees' : 'finalBalance']).eq(0) && (
                <div className="text-fg-muted text-sm text-center py-4">{t('transactions.common.noDataAvailable', 'No data available')}</div>
              )}
              
              {otherCurrencies.map(([cur, vals]) => {
                let val = '0';
                if (detailsModalType === 'funding') val = vals.totalFunding;
                if (detailsModalType === 'fees') val = vals.totalFees;
                if (detailsModalType === 'balance') val = vals.finalBalance;
                
                const valBig = new Big(val);
                if (valBig.eq(0)) return null;

                const isPositive = valBig.gte(0);
                const colorClass = detailsModalType === 'fees' 
                  ? 'text-danger' 
                  : (isPositive ? 'text-success' : 'text-danger');

                return (
                  <div key={cur} className="flex items-center justify-between bg-elevated p-3 rounded-lg border border-line/50">
                    <span className="text-fg-muted text-sm font-bold">{cur}</span>
                    <span className={`font-mono tabular-nums font-medium ${colorClass}`}>
                      {isPrivateMode ? '****' : (detailsModalType === 'fees' ? (valBig.eq(0) ? formatValue(0, 2) : `${valBig.gte(0) ? '-' : '+'}${formatValue(valBig.abs().toNumber(), 8)}`) : (isPositive ? `+${formatValue(valBig.toNumber(), 8)}` : `-${formatValue(valBig.abs().toNumber(), 8)}`))} {isPrivateMode ? '' : cur}
                    </span>
                  </div>
                );
              })}
            </>
          )}
        </div>
        
        <div className="p-4 border-t border-line flex items-center justify-between">
          <span className="text-fg-muted text-sm uppercase tracking-wider">
            {detailsModalType === 'tx' ? t('transactions.common.totalTransactions', 'Total Transactions') : t('transactions.details.totalEq', 'Total Equivalent')}
          </span>
          <span className="text-fg font-bold font-mono text-lg">
            {(() => {
              if (detailsModalType === 'tx') return formatValue(stats.totalCount, 0);

              let val = 0;
              if (detailsModalType === 'funding') val = Number(stats.aggregatedUsd.totalFunding || 0);
              if (detailsModalType === 'balance') val = Number(stats.aggregatedUsd.finalBalance || 0);
              if (detailsModalType === 'netchange') val = Number(stats.aggregatedUsd.totalChange || 0);

              if (detailsModalType === 'fees') {
                const fees = Number(stats.aggregatedUsd.totalFees || 0);
                if (fees === 0) return formatCurrency(0, 'fiat');
                return `${fees > 0 ? '-' : '+'}${formatCurrency(Math.abs(fees), 'fiat')}`;
              }

              return formatCurrency(val, 'fiat');
            })()}
          </span>
        </div>
      </div>
    </div>
  );
}
