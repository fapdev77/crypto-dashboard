import React, { useMemo } from 'react';
import Big from 'big.js';
import { OkxTransactionLogEntry } from '../../../types';
import { useFormatCurrency } from '../../../hooks/useFormatCurrency';
import { useTokenUsdPrice } from '../../../hooks/useTokenUsdPrice';
import { AppTooltip } from '../../ui/Tooltip';
import { CoinIcon } from '../../ui/CoinIcon';
import { useApiKeysStore } from '../../../store/apiKeysStore';
import { usePrivacy } from '../../../context/PrivacyContext';
import { ChevronDown, ChevronUp, Hash, FileText, Percent, Gift, Layers, DollarSign } from 'lucide-react';
import { OKX_TX_TYPES, okxTypeColorMap } from './OkxTransactionFilters';
import { formatDateTime, formatValue } from '../../../utils/formatters';
import { getUniversalBadge, getOkxUniversalType } from '../../../utils/transactionTypeMapper';
import { useTranslation } from 'react-i18next';
import { extractBaseCoin } from '../../../utils/unifiers';
import { calculateOkxTradeDetails } from '../../../utils/okxUtils';
import { classifyTradeSide } from '../../../utils/tradeSide';

interface Props {
  entry: OkxTransactionLogEntry;
  isExpanded: boolean;
  onToggle: () => void;
}

export function OkxTransactionRow({ entry, isExpanded, onToggle }: Props) {
  const { t } = useTranslation();
  const formatCurrency = useFormatCurrency();
  const baseCoin = extractBaseCoin('okx', entry.symbol) || entry.currency;
  const usdPrice = useTokenUsdPrice(entry.currency);
  const baseUsdPrice = useTokenUsdPrice(baseCoin);
  const { keys } = useApiKeysStore();
  const { isPrivateMode } = usePrivacy();
  const connectionLabel = keys.find(k => k.id === entry.connectionId)?.label || entry.label;

  const isInverse = (entry.currency !== 'USDT' && entry.currency !== 'USDC' && entry.currency !== 'USD' && entry.currency !== '');
  const isTrade = getOkxUniversalType(entry) === 'TRADE';

  const { dateStr, timeStr } = formatDateTime(entry.transactionTime);

  // "Close Long" is a sale and "Close Short" a purchase, so colour follows the cash flow.
  const sideDirection = classifyTradeSide(entry.side);
  const sideColor =
    sideDirection === 'buy'
      ? 'text-success'
      : sideDirection === 'sell'
        ? 'text-danger'
        : 'text-fg-muted';

  const getOkxSideLabel = () => {
    const s = (entry.side || '').toLowerCase().trim();
    if (!s || s === 'none') return '-';
    if (s === 'buy') return t('orders.buy', 'Buy');
    if (s === 'sell') return t('orders.sell', 'Sell');
    if (s === 'open long' || s === 'open_long') return t('orders.openLong', 'Open Long');
    if (s === 'close long' || s === 'close_long') return t('orders.closeLong', 'Close Long');
    if (s === 'open short' || s === 'open_short') return t('orders.openShort', 'Open Short');
    if (s === 'close short' || s === 'close_short') return t('orders.closeShort', 'Close Short');
    return entry.side;
  };

  const fundingNum = new Big(entry.funding || '0');
  const feeNum = new Big(entry.fee || '0');
  const cashFlowNum = new Big(entry.cashFlow || entry.change || '0');
  const changeNum = new Big(entry.change || entry.amount || '0');
  const balanceNum = new Big(entry.cashBalance || entry.balance || '0');

  const priceNum = new Big(entry.tradePrice || '0');

  // Trade details calculation (handling OKX contracts -> coin size -> USD total value)
  const tradeDetails = useMemo(() => {
    return calculateOkxTradeDetails({
      symbol: entry.symbol,
      category: entry.category,
      sz: entry.contracts || (entry.raw as any)?.sz || entry.qty,
      tradePrice: entry.tradePrice,
      currency: entry.currency,
      raw: entry.raw,
    });
  }, [entry]);

  const qtyNum = new Big(isTrade && tradeDetails.cryptoQty > 0 ? tradeDetails.cryptoQty : (entry.qty || entry.amount || '0'));
  const sizeNum = new Big(isTrade && tradeDetails.cryptoQty > 0 ? tradeDetails.cryptoQty : (entry.size || '0'));

  // ─── Formatting helpers ───
  const fmtQty = () => {
    if (isPrivateMode) return '****';
    if (isTrade) {
      if (tradeDetails.cryptoQty > 0) {
        return `${formatCurrency(tradeDetails.cryptoQty, 'crypto', 8)} ${tradeDetails.baseCoin || baseCoin || 'BTC'}`;
      }
      if (qtyNum.eq(0)) return '-';
      return formatCurrency(qtyNum.toNumber(), 'crypto', 8) + (baseCoin ? ` ${baseCoin}` : (entry.currency ? ` ${entry.currency}` : ''));
    }
    if (qtyNum.eq(0)) return '-';
    if (isInverse) return formatCurrency(qtyNum.toNumber(), 'usd');
    return formatCurrency(qtyNum.toNumber(), 'crypto', 8) + (entry.currency ? ` ${entry.currency}` : '');
  };

  const fmtSize = () => {
    if (isPrivateMode) return '****';
    if (isTrade) {
      if (tradeDetails.cryptoQty > 0) {
        return `${formatCurrency(tradeDetails.cryptoQty, 'crypto', 8)} ${tradeDetails.baseCoin || baseCoin || 'BTC'}`;
      }
      if (sizeNum.eq(0)) return '-';
      return formatCurrency(sizeNum.toNumber(), 'crypto', 8) + (baseCoin ? ` ${baseCoin}` : (entry.currency ? ` ${entry.currency}` : ''));
    }
    if (sizeNum.eq(0)) return '-';
    if (isInverse) return formatCurrency(sizeNum.toNumber(), 'usd');
    return formatCurrency(sizeNum.toNumber(), 'crypto', 8) + (entry.currency ? ` ${entry.currency}` : '');
  };

  const fmtPrice = () => {
    if (priceNum.eq(0)) return '-';
    return formatCurrency(priceNum.toNumber(), 'usd');
  };

  const fmtFinancial = (val: Big) => {
    if (isPrivateMode) return '****';
    if (isInverse) return formatCurrency(val.toNumber(), 'crypto', 8) + (entry.currency ? ` ${entry.currency}` : '');
    return formatCurrency(val.toNumber(), 'usd');
  };

  const fmtUsdApprox = (val: Big) => {
    if (isPrivateMode || !usdPrice || val.eq(0)) return null;
    const usdVal = val.mul(usdPrice);
    return `≈ ${formatCurrency(usdVal.toNumber(), 'usd')}`;
  };

  // USD / USDT approximation for Trade Quantity
  const fmtQtyUsdApprox = () => {
    if (isPrivateMode) return null;
    if (isTrade) {
      if (tradeDetails.totalValueUsd > 0) {
        return `≈ ${formatCurrency(tradeDetails.totalValueUsd, 'usd')}`;
      }
      if (qtyNum.gt(0) && priceNum.gt(0)) {
        const usdVal = qtyNum.mul(priceNum);
        return `≈ ${formatCurrency(usdVal.toNumber(), 'usd')}`;
      }
      if (qtyNum.gt(0) && baseUsdPrice && baseUsdPrice > 0) {
        const usdVal = qtyNum.mul(baseUsdPrice);
        return `≈ ${formatCurrency(usdVal.toNumber(), 'usd')}`;
      }
      return null;
    }
    if (isInverse && qtyNum.gt(0)) {
      return fmtUsdApprox(qtyNum);
    }
    return null;
  };

  // USD / USDT approximation for Position Size
  const fmtSizeUsdApprox = () => {
    if (isPrivateMode) return null;
    if (isTrade) {
      if (tradeDetails.totalValueUsd > 0) {
        return `≈ ${formatCurrency(tradeDetails.totalValueUsd, 'usd')}`;
      }
      if (sizeNum.gt(0) && priceNum.gt(0)) {
        const usdVal = sizeNum.mul(priceNum);
        return `≈ ${formatCurrency(usdVal.toNumber(), 'usd')}`;
      }
      if (sizeNum.gt(0) && baseUsdPrice && baseUsdPrice > 0) {
        const usdVal = sizeNum.mul(baseUsdPrice);
        return `≈ ${formatCurrency(usdVal.toNumber(), 'usd')}`;
      }
      return null;
    }
    if (isInverse && sizeNum.gt(0)) {
      return fmtUsdApprox(sizeNum);
    }
    return null;
  };

  const badge = getUniversalBadge('okx', entry);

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
          <AppTooltip description={t('transactions.table.currencySymbolPairTooltip', { currency: entry.currency || 'USDT', defaultValue: `Currency (${entry.currency || 'USDT'}) and trading pair` })}>
            <span className="text-[10px] text-fg-muted uppercase font-semibold tracking-wider border-b border-dashed border-fg-muted/30 w-max cursor-help">
              {t('transactions.table.currencyAndSymbol', 'Currency & Symbol')}
            </span>
          </AppTooltip>
          <div className="flex items-center gap-2">
            <CoinIcon symbol={entry.symbol || entry.currency || 'USDT'} size={20} className="w-5 h-5 shrink-0" />
            <div className="flex flex-col">
              <span className="text-fg text-xs font-semibold">{entry.currency || '-'}</span>
              {entry.symbol && <span className="text-[10px] text-fg/80 truncate max-w-[80px]">{entry.symbol}</span>}
            </div>
          </div>
          <span className="w-max px-1.5 py-0.5 text-[9px] rounded font-semibold border text-fg bg-fg/10 border-fg/20">
            {connectionLabel}
          </span>
        </div>

        {/* Col 3: Type & Category */}
        <div className="flex flex-col gap-1 lg:border-l border-line lg:pl-3 col-span-1">
          <AppTooltip description={t('transactions.table.okxBillCategoryTooltip', 'Bill type and market category')}>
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
          <AppTooltip description={
            isTrade
              ? t('transactions.table.okxSideQtyTooltipTrade', { unit: tradeDetails.baseCoin || baseCoin || entry.currency || 'coin', defaultValue: `Trade direction and quantity in crypto (${tradeDetails.baseCoin || baseCoin || entry.currency || 'coin'}). Estimated total trade value in USDT/USD` })
              : t('transactions.table.okxSideQtyTooltip', { unit: tradeDetails.baseCoin || baseCoin || entry.currency || 'coin', defaultValue: `Trade direction and quantity in crypto (${tradeDetails.baseCoin || baseCoin || entry.currency || 'coin'})` })
          }>
            <span className="text-[10px] text-fg-muted uppercase font-semibold tracking-wider border-b border-dashed border-fg-muted/30 w-max cursor-help">
              {t('transactions.table.sideAndQty', 'Side & Qty')}
            </span>
          </AppTooltip>
          <span className={`text-xs font-mono uppercase ${sideColor}`}>
            {getOkxSideLabel()}
          </span>
          <span className="text-[10px] font-mono tabular-nums text-fg/80">{fmtQty()}</span>
          {fmtQtyUsdApprox() && (
            <span className="text-[8px] font-mono tabular-nums text-fg/80">{fmtQtyUsdApprox()}</span>
          )}
        </div>

        {/* Col 5: Filled Price (tradePrice) + Position (size) */}
        <div className="flex flex-col gap-1 lg:border-l border-line lg:pl-3 col-span-1">
          <AppTooltip description={
            isTrade
              ? t('transactions.table.okxFilledPriceSizeTooltipTrade', { unit: tradeDetails.baseCoin || baseCoin || entry.currency || 'coin', defaultValue: `Trade execution price and crypto size (${tradeDetails.baseCoin || baseCoin || entry.currency || 'coin'}). Estimated total position value in USDT/USD` })
              : t('transactions.table.okxFilledPriceSizeTooltip', { unit: tradeDetails.baseCoin || baseCoin || entry.currency || 'coin', defaultValue: `Trade execution price and crypto size (${tradeDetails.baseCoin || baseCoin || entry.currency || 'coin'})` })
          }>
            <span className="text-[10px] text-fg-muted uppercase font-semibold tracking-wider border-b border-dashed border-fg-muted/30 w-max cursor-help">
              {t('transactions.table.filledPriceAndSize', 'Filled Price & Size')}
            </span>
          </AppTooltip>
          <span className="text-xs text-fg font-mono tabular-nums">{fmtPrice()}</span>
          <span className="text-[10px] font-mono tabular-nums text-fg/80">{fmtSize()}</span>
          {fmtSizeUsdApprox() && (
            <span className="text-[8px] font-mono tabular-nums text-fg/80">{fmtSizeUsdApprox()}</span>
          )}
        </div>

        {/* Col 6: Funding + Fee */}
        <div className="flex flex-col gap-1 lg:border-l border-line lg:pl-3 col-span-1">
          <AppTooltip description={
            isInverse && usdPrice
              ? t('transactions.table.fundingFeeRateTooltipInverse', { currency: entry.currency, usdPrice: formatCurrency(usdPrice, 'usd'), defaultValue: `Funding settlement and trading fee. Values in ${entry.currency}. 1 ${entry.currency} ≈ ${formatCurrency(usdPrice, 'usd')}.` })
              : t('transactions.table.fundingFeeRateTooltip', { currency: isInverse ? entry.currency : 'USD', defaultValue: `Funding settlement and trading fee. Values in ${isInverse ? entry.currency : 'USD'}.` })
          }>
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
          <span className={`text-[10px] font-mono tabular-nums ${feeNum.lt(0) ? 'text-danger' : feeNum.gt(0) ? 'text-success' : 'text-fg-muted'}`}>
            {feeNum.gt(0) ? `+${fmtFinancial(feeNum)}` : fmtFinancial(feeNum)}
          </span>
          {isInverse && fmtUsdApprox(feeNum) && (
            <span className="text-[8px] font-mono tabular-nums text-fg/80">{fmtUsdApprox(feeNum)}</span>
          )}
        </div>

        {/* Col 7: Cash Flow + Change */}
        <div className="flex flex-col gap-1 lg:border-l border-line lg:pl-3 col-span-1">
          <AppTooltip description={
            isInverse && usdPrice
              ? t('transactions.table.cashFlowChangeApproxTooltipInverse', { currency: entry.currency, usdPrice: formatCurrency(usdPrice, 'usd'), defaultValue: `Cash flow and Net change. Values in ${entry.currency}. USD approx: multiply by ${formatCurrency(usdPrice, 'usd')}.` })
              : t('transactions.table.cashFlowChangeApproxTooltip', { currency: isInverse ? entry.currency : 'USD', defaultValue: `Cash flow and Net change. Values in ${isInverse ? entry.currency : 'USD'}.` })
          }>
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
            <AppTooltip description={
              isInverse && usdPrice
                ? t('transactions.table.okxWalletBalanceTooltipInverse', { currency: entry.currency, usdPrice: formatCurrency(usdPrice, 'usd'), defaultValue: `Wallet balance after this bill. Value in ${entry.currency}. USD approx: multiply by ${formatCurrency(usdPrice, 'usd')}.` })
                : t('transactions.table.okxWalletBalanceTooltip', { currency: isInverse ? entry.currency : 'USD', defaultValue: `Wallet balance after this bill. Value in ${isInverse ? entry.currency : 'USD'}.` })
            }>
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
          <span className="text-[9px] text-fg-muted font-mono">{entry.currency || 'USDT'}</span>
        </div>
      </div>

      {/* Expanded Details */}
      {isExpanded && (
        <div
          className="px-4 pb-4 pt-1 bg-elevated/70 border-t border-line"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-y-5 gap-x-4 text-sm mt-4">
            {/* Derivative / Contract specifics if trade */}
            {isTrade && tradeDetails.isDerivative && (
              <>
                <div className="flex flex-col gap-1">
                  <div className="flex items-center gap-1">
                    <Layers className="w-3 h-3 text-fg-muted" />
                    <span className="text-fg-muted text-xs border-b border-dashed border-fg-muted/50 w-max">{t('transactions.details.numContractsSz', 'Number of contracts (sz)')}</span>
                  </div>
                  <span className="text-fg font-mono tabular-nums text-xs">
                    {isPrivateMode ? '****' : t('transactions.details.contractsCountValue', { count: tradeDetails.contracts, defaultValue: `${formatValue(Number(tradeDetails.contracts), 0)} contracts` })}
                  </span>
                </div>

                <div className="flex flex-col gap-1">
                  <div className="flex items-center gap-1">
                    <Layers className="w-3 h-3 text-fg-muted" />
                    <span className="text-fg-muted text-xs border-b border-dashed border-fg-muted/50 w-max">{t('transactions.details.contractValueCtVal', 'Contract Value (ctVal)')}</span>
                  </div>
                  <span className="text-fg font-mono tabular-nums text-xs">
                    {isPrivateMode ? '****' : `${tradeDetails.ctVal} ${tradeDetails.ctType === 'inverse' ? 'USD' : (tradeDetails.baseCoin || 'BTC')}`}
                  </span>
                </div>

                <div className="flex flex-col gap-1">
                  <div className="flex items-center gap-1">
                    <CoinIcon symbol={tradeDetails.baseCoin || 'BTC'} size={14} className="w-3.5 h-3.5 shrink-0" />
                    <span className="text-fg-muted text-xs border-b border-dashed border-fg-muted/50 w-max">{t('transactions.details.totalCryptoAmount', 'Total Crypto Amount')}</span>
                  </div>
                  <span className="text-fg font-mono tabular-nums text-xs font-semibold text-success">
                    {isPrivateMode ? '****' : `${formatCurrency(tradeDetails.cryptoQty, 'crypto', 8)} ${tradeDetails.baseCoin || 'BTC'}`}
                  </span>
                </div>

                <div className="flex flex-col gap-1">
                  <div className="flex items-center gap-1">
                    <DollarSign className="w-3 h-3 text-fg-muted" />
                    <span className="text-fg-muted text-xs border-b border-dashed border-fg-muted/50 w-max">{t('transactions.details.totalTradeValueUsd', 'Total Trade Value (USD/USDT)')}</span>
                  </div>
                  <span className="text-fg font-mono tabular-nums text-xs font-semibold text-accent">
                    {isPrivateMode ? '****' : `≈ ${formatCurrency(tradeDetails.totalValueUsd, 'usd')}`}
                  </span>
                </div>
              </>
            )}

            <div className="flex flex-col gap-1">
              <div className="flex items-center gap-1">
                <Hash className="w-3 h-3 text-fg-muted" />
                <span className="text-fg-muted text-xs border-b border-dashed border-fg-muted/50 w-max">{t('transactions.details.billRawId', 'Bill ID / Raw ID')}</span>
              </div>
              <span className="text-fg font-mono text-xs truncate max-w-[180px]" title={entry.billId || entry.rawId}>
                {entry.billId || entry.rawId || '--'}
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
                <span className="text-fg-muted text-xs border-b border-dashed border-fg-muted/50 w-max">{t('transactions.details.feeCurrencyRate', 'Fee Currency / Rate')}</span>
              </div>
              <span className="text-fg font-mono text-xs">{entry.feeCurrency || entry.feeRate || '--'}</span>
            </div>

            <div className="flex flex-col gap-1">
              <div className="flex items-center gap-1">
                <Gift className="w-3 h-3 text-fg-muted" />
                <span className="text-fg-muted text-xs border-b border-dashed border-fg-muted/50 w-max">{t('transactions.details.realizedPnlExtra', 'Realized PnL / Extra')}</span>
              </div>
              <span className="text-fg font-mono tabular-nums text-xs">{entry.pnl || entry.extra || '--'}</span>
            </div>

            <div className="flex flex-col gap-1">
              <span className="text-fg-muted text-xs border-b border-dashed border-fg-muted/50 w-max">{t('transactions.details.tradeId', 'Trade ID')}</span>
              <span className="text-fg font-mono text-xs truncate max-w-[180px]" title={entry.tradeId}>
                {entry.tradeId || '--'}
              </span>
            </div>

            <div className="flex flex-col gap-1">
              <span className="text-fg-muted text-xs border-b border-dashed border-fg-muted/50 w-max">{t('transactions.details.account', 'Account')}</span>
              <span className="text-fg font-mono text-xs">{connectionLabel}</span>
            </div>

            <div className="flex flex-col gap-1">
              <AppTooltip description={t('transactions.details.okxSubTypeTooltip', 'Bill sub-type description')}>
                <span className="text-fg-muted text-xs border-b border-dashed border-fg-muted/50 w-max cursor-help">{t('transactions.details.subType', 'Sub Type')}</span>
              </AppTooltip>
              <span className="text-fg font-mono text-xs">{entry.transSubType || entry.subType || '--'}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

