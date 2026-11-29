import React from 'react';
import Big from 'big.js';
import { BybitTransactionLogEntry } from '../../../types';
import { useFormatCurrency } from '../../../hooks/useFormatCurrency';
import { useTokenUsdPrice } from '../../../hooks/useTokenUsdPrice';
import { AppTooltip } from '../../ui/Tooltip';
import { CoinIcon } from '../../ui/CoinIcon';
import { useApiKeysStore } from '../../../store/apiKeysStore';
import { usePrivacy } from '../../../context/PrivacyContext';
import { ChevronDown, ChevronUp, Hash, FileText, Percent, Gift } from 'lucide-react';
import { TX_TYPES, typeColorMap } from './BybitTransactionFilters';
import { formatDateTime } from '../../../utils/formatters';
import { getUniversalBadge } from '../../../utils/transactionTypeMapper';
import { useTranslation } from 'react-i18next';

interface Props {
  entry: BybitTransactionLogEntry;
  isExpanded: boolean;
  onToggle: () => void;
}

export function BybitTransactionRow({ entry, isExpanded, onToggle }: Props) {
  const { t } = useTranslation();
  const formatCurrency = useFormatCurrency();
  const usdPrice = useTokenUsdPrice(entry.currency);
  const { keys } = useApiKeysStore();
  const { isPrivateMode } = usePrivacy();
  const connectionLabel = keys.find(k => k.id === entry.connectionId)?.label || entry.label;

  // Inverse detection: category='inverse' or non-USD currency (BTC, ETH, SOL)
  const isInverse = entry.category === 'inverse' || (entry.currency !== 'USDT' && entry.currency !== 'USDC' && entry.currency !== '');

  const { dateStr, timeStr } = formatDateTime(entry.transactionTime);

  const isBuy = entry.side === 'Buy';
  const sideColor = isBuy ? 'text-success' : entry.side === 'Sell' ? 'text-danger' : 'text-fg-muted';

  const fundingNum = new Big(entry.funding || '0');
  const feeNum = new Big(entry.fee || '0');
  const cashFlowNum = new Big(entry.cashFlow || '0');
  const changeNum = new Big(entry.change || '0');
  const balanceNum = new Big(entry.cashBalance || '0');

  const qtyNum = new Big(entry.qty || '0');
  const sizeNum = new Big(entry.size || '0');
  const priceNum = new Big(entry.tradePrice || '0');

  // ─── Formatting helpers ───
  // Inverse: qty/size are in USD → format as 'usd'
  // Linear: qty/size are in coin → format as 'crypto'
  const fmtQty = () => {
    if (isPrivateMode) return '****';
    if (isInverse) return formatCurrency(qtyNum.toNumber(), 'usd');
    return formatCurrency(qtyNum.toNumber(), 'crypto', 8) + (entry.currency ? ` ${entry.currency}` : '');
  };

  const fmtSize = () => {
    if (isPrivateMode) return '****';
    if (isInverse) return formatCurrency(sizeNum.toNumber(), 'usd');
    return formatCurrency(sizeNum.toNumber(), 'crypto', 8) + (entry.currency ? ` ${entry.currency}` : '');
  };

  // Price is always in USD
  const fmtPrice = () => {
    if (priceNum.eq(0)) return '-';
    return formatCurrency(priceNum.toNumber(), 'usd');
  };

  // Inverse: funding/fee/cashFlow/change/balance are in coin → format as crypto
  // Linear: funding/fee/cashFlow/change/balance are in USD → format as 'usd'
  const fmtFinancial = (val: Big) => {
    if (isPrivateMode) return '****';
    if (isInverse) return formatCurrency(val.toNumber(), 'crypto', 8) + (entry.currency ? ` ${entry.currency}` : '');
    return formatCurrency(val.toNumber(), 'usd');
  };

  // USD approximation for inverse contract coin-denominated values
  const fmtUsdApprox = (val: Big) => {
    if (isPrivateMode || !usdPrice || val.eq(0)) return null;
    const usdVal = val.mul(usdPrice);
    return `≈ ${formatCurrency(usdVal.toNumber(), 'usd')}`;
  };

  const badge = getUniversalBadge('bybit', entry);

  return (
    <div
      className="bg-surface border border-line rounded-xl flex flex-col cursor-pointer transition-colors hover:border-line-strong"
      onClick={onToggle}
    >
      <div className="p-4 grid grid-cols-2 lg:grid-cols-8 gap-4 items-start">
        {/* Col 1: Time */}
        <div className="flex flex-col gap-1 col-span-2 lg:col-span-1">
          <AppTooltip description={t('transactions.table.timeTooltip', 'Transaction timestamp (UTC)')}>
            <span className="text-[10px] text-fg-muted uppercase font-semibold tracking-wider border-b border-dashed border-fg-muted/30 w-max cursor-help">
              {t('transactions.table.time', 'Time')}
            </span>
          </AppTooltip>
          <span className="text-fg text-sm font-sans">{dateStr}</span>
          <span className="text-[10px] text-fg-muted font-mono tabular-nums">{timeStr}</span>
        </div>

        {/* Col 2: Currency (ccy) + Contract (symbol) */}
        <div className="flex flex-col gap-1 lg:border-l border-line lg:pl-3 col-span-1">
          <AppTooltip description={t('transactions.table.currencySymbolTooltip', { currency: entry.currency, defaultValue: `Currency (${entry.currency}) and contract symbol` })}>
            <span className="text-[10px] text-fg-muted uppercase font-semibold tracking-wider border-b border-dashed border-fg-muted/30 w-max cursor-help">
              {t('transactions.table.currencyAndSymbol', 'Currency & Symbol')}
            </span>
          </AppTooltip>
          <div className="flex items-center gap-2">
            <CoinIcon symbol={entry.symbol || entry.currency} size={20} className="w-5 h-5 shrink-0" />
            <div className="flex flex-col">
              <span className="text-fg text-xs font-semibold">{entry.currency}</span>
              {entry.symbol && <span className="text-[10px] text-fg/80 truncate max-w-[80px]">{entry.symbol}</span>}
            </div>
          </div>
          <span className="w-max px-1.5 py-0.5 text-[9px] rounded font-semibold border text-fg bg-fg/10 border-fg/20">
            {entry.label}
          </span>
        </div>

        {/* Col 3: Type (type) */}
        <div className="flex flex-col gap-1 lg:border-l border-line lg:pl-3 col-span-1">
          <AppTooltip description={t('transactions.table.typeCategoryTooltip', 'Transaction type and product category')}>
            <span className="text-[10px] text-fg-muted uppercase font-semibold tracking-wider border-b border-dashed border-fg-muted/30 w-max cursor-help">
              {t('transactions.table.typeAndCategory', 'Type & Category')}
            </span>
          </AppTooltip>
          <span className={`w-max px-2 py-0.5 text-[9px] rounded font-semibold border ${badge.textColor} ${badge.bgColor} ${badge.borderColor}`}>
            {t(`transactions.badges.${badge.universalType}`, badge.label)}
          </span>
          {entry.category && (
            <span className="text-[9px] text-fg/80 uppercase tracking-wider">{entry.category}</span>
          )}
        </div>

        {/* Col 4: Direction (side) + Quantity (qty) */}
        <div className="flex flex-col gap-1 lg:border-l border-line lg:pl-3 col-span-1">
          <AppTooltip description={t('transactions.table.sideQtyTooltip', { unit: isInverse ? 'USD' : (entry.currency || 'coin'), defaultValue: `Trade direction and quantity ${isInverse ? '(in USD)' : `(in ${entry.currency || 'coin'})`}` })}>
            <span className="text-[10px] text-fg-muted uppercase font-semibold tracking-wider border-b border-dashed border-fg-muted/30 w-max cursor-help">
              {t('transactions.table.sideAndQty', 'Side & Qty')}
            </span>
          </AppTooltip>
          <span className={`text-xs font-mono ${sideColor}`}>
            {entry.side === 'None' || !entry.side
              ? '-'
              : entry.side === 'Buy'
                ? t('orders.buy', 'Buy')
                : entry.side === 'Sell'
                  ? t('orders.sell', 'Sell')
                  : entry.side}
          </span>
          <span className="text-[10px] font-mono tabular-nums text-fg/80">{fmtQty()}</span>
        </div>

        {/* Col 5: Filled Price (tradePrice) + Position (size) */}
        <div className="flex flex-col gap-1 lg:border-l border-line lg:pl-3 col-span-1">
          <AppTooltip description={t('transactions.table.filledPriceSizeTooltip', { unit: isInverse ? 'USD' : (entry.currency || 'coin'), defaultValue: `Trade execution price and remaining position size ${isInverse ? '(in USD)' : `(in ${entry.currency || 'coin'})`}` })}>
            <span className="text-[10px] text-fg-muted uppercase font-semibold tracking-wider border-b border-dashed border-fg-muted/30 w-max cursor-help">
              {t('transactions.table.filledPriceAndSize', 'Filled Price & Size')}
            </span>
          </AppTooltip>
          <span className="text-xs text-fg font-mono tabular-nums">{fmtPrice()}</span>
          <span className="text-[10px] font-mono tabular-nums text-fg/80">{fmtSize()}</span>
        </div>

        {/* Col 6: Funding + Fee */}
        <div className="flex flex-col gap-1 lg:border-l border-line lg:pl-3 col-span-1">
          <AppTooltip description={t('transactions.table.fundingFeeTooltip', { currency: isInverse ? entry.currency : 'USD', defaultValue: `Funding fee and trading fee. Values in ${isInverse ? entry.currency : 'USD'}.` })}>
            <span className="text-[10px] text-fg-muted uppercase font-semibold tracking-wider border-b border-dashed border-fg-muted/30 w-max cursor-help">
              {t('transactions.table.fundingAndTradeFee', 'Funding & Trade Fee')}
            </span>
          </AppTooltip>
          <span className={`text-xs font-mono tabular-nums ${fundingNum.gte(0) ? 'text-success' : 'text-danger'}`}>
            {fmtFinancial(fundingNum)}
          </span>
          {isInverse && fmtUsdApprox(fundingNum) && (
            <span className="text-[8px] font-mono tabular-nums text-fg/80">{fmtUsdApprox(fundingNum)}</span>
          )}
          <span className={`text-[10px] font-mono tabular-nums ${feeNum.gte(0) ? 'text-danger' : 'text-success'}`}>
            {fmtFinancial(feeNum)}
          </span>
          {isInverse && fmtUsdApprox(feeNum) && (
            <span className="text-[8px] font-mono tabular-nums text-fg/80">{fmtUsdApprox(feeNum)}</span>
          )}
        </div>

        {/* Col 7: Cash Flow + Change */}
        <div className="flex flex-col gap-1 lg:border-l border-line lg:pl-3 col-span-1">
          <AppTooltip description={t('transactions.table.cashFlowChangeTooltip', { currency: isInverse ? entry.currency : 'USD', defaultValue: `Cash flow and Net change (cashFlow + funding - fee). Values in ${isInverse ? entry.currency : 'USD'}.` })}>
            <span className="text-[10px] text-fg-muted uppercase font-semibold tracking-wider border-b border-dashed border-fg-muted/30 w-max cursor-help">
              {t('transactions.table.cashFlowAndChange', 'Cash Flow & Change')}
            </span>
          </AppTooltip>
          <span className={`text-xs font-mono tabular-nums ${cashFlowNum.gte(0) ? 'text-success' : 'text-danger'}`}>
            {fmtFinancial(cashFlowNum)}
          </span>
          {isInverse && fmtUsdApprox(cashFlowNum) && (
            <span className="text-[8px] font-mono tabular-nums text-fg/80">{fmtUsdApprox(cashFlowNum)}</span>
          )}
          <span className={`text-[10px] font-mono tabular-nums ${changeNum.gte(0) ? 'text-success' : 'text-danger'}`}>
            {fmtFinancial(changeNum)}
          </span>
          {isInverse && fmtUsdApprox(changeNum) && (
            <span className="text-[8px] font-mono tabular-nums text-fg/80">{fmtUsdApprox(changeNum)}</span>
          )}
        </div>

        {/* Col 8: Wallet Balance + Expand */}
        <div className="flex flex-col gap-1 lg:border-l border-line lg:pl-3 col-span-1">
          <div className="flex items-center justify-between w-full">
            <AppTooltip description={t('transactions.table.walletBalanceTooltip', { currency: isInverse ? entry.currency : 'USD', defaultValue: `Wallet balance after this transaction (cashBalance). Value in ${isInverse ? entry.currency : 'USD'}.` })}>
              <span className="text-[10px] text-fg-muted uppercase font-semibold tracking-wider border-b border-dashed border-fg-muted/30 w-max cursor-help">
                {t('transactions.table.walletBalanceCol', 'Wallet Balance')}
              </span>
            </AppTooltip>
            {isExpanded ? (
              <ChevronUp className="w-4 h-4 text-fg-muted shrink-0" />
            ) : (
              <ChevronDown className="w-4 h-4 text-fg-muted shrink-0" />
            )}
          </div>
          <span className="text-sm font-mono tabular-nums text-fg font-semibold">
            {fmtFinancial(balanceNum)}
          </span>
          {isInverse && fmtUsdApprox(balanceNum) && (
            <span className="text-[9px] font-mono tabular-nums text-fg/80">{fmtUsdApprox(balanceNum)}</span>
          )}
          <span className="text-[9px] text-fg-muted font-mono">{entry.currency}</span>
        </div>
      </div>

      {/* Expanded Details */}
      {isExpanded && (
        <div
          className="px-4 pb-4 pt-1 bg-elevated/70 border-t border-line"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-y-5 gap-x-4 text-sm mt-4">
            <div className="flex flex-col gap-1">
              <div className="flex items-center gap-1">
                <Hash className="w-3 h-3 text-fg-muted" />
                <span className="text-fg-muted text-xs border-b border-dashed border-fg-muted/50 w-max">{t('transactions.details.tradeId', 'Trade ID')}</span>
              </div>
              <span className="text-fg font-mono text-xs truncate max-w-[180px]" title={entry.tradeId}>
                {entry.tradeId || '--'}
              </span>
            </div>

            <div className="flex flex-col gap-1">
              <div className="flex items-center gap-1">
                <FileText className="w-3 h-3 text-fg-muted" />
                <span className="text-fg-muted text-xs border-b border-dashed border-fg-muted/50 w-max">{t('transactions.details.orderId', 'Order ID')}</span>
              </div>
              <span className="text-fg font-mono text-xs truncate max-w-[180px]" title={entry.orderId}>
                {entry.orderId || '--'}
              </span>
            </div>

            <div className="flex flex-col gap-1">
              <div className="flex items-center gap-1">
                <Percent className="w-3 h-3 text-fg-muted" />
                <span className="text-fg-muted text-xs border-b border-dashed border-fg-muted/50 w-max">{t('transactions.details.feeRate', 'Fee Rate')}</span>
              </div>
              <span className="text-fg font-mono text-xs">{entry.feeRate || '--'}</span>
            </div>

            <div className="flex flex-col gap-1">
              <div className="flex items-center gap-1">
                <Gift className="w-3 h-3 text-fg-muted" />
                <span className="text-fg-muted text-xs border-b border-dashed border-fg-muted/50 w-max">{t('transactions.details.bonusChange', 'Bonus Change')}</span>
              </div>
              <span className="text-fg font-mono text-xs">{entry.bonusChange || '0'}</span>
            </div>

            <div className="flex flex-col gap-1">
              <span className="text-fg-muted text-xs border-b border-dashed border-fg-muted/50 w-max">{t('transactions.details.orderLinkId', 'Order Link ID')}</span>
              <span className="text-fg font-mono text-xs truncate max-w-[180px]" title={entry.orderLinkId}>
                {entry.orderLinkId || '--'}
              </span>
            </div>

            <div className="flex flex-col gap-1">
              <span className="text-fg-muted text-xs border-b border-dashed border-fg-muted/50 w-max">{t('transactions.details.account', 'Account')}</span>
              <span className="text-fg font-mono text-xs">{connectionLabel}</span>
            </div>

            <div className="flex flex-col gap-1">
              <AppTooltip description={t('transactions.details.subTypeTooltip', 'Transaction sub-type (e.g. movePosition)')}>
                <span className="text-fg-muted text-xs border-b border-dashed border-fg-muted/50 w-max cursor-help">{t('transactions.details.subType', 'Sub Type')}</span>
              </AppTooltip>
              <span className="text-fg font-mono text-xs">{entry.transSubType || '--'}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
