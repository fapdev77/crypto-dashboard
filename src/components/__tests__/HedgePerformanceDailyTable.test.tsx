import { describe, it, expect, beforeEach } from 'vitest';
import React from 'react';
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import i18n from '../../i18n/config';
import { HedgePerformanceDailyTable } from '../HedgePro/HedgePerformance/HedgePerformanceDailyTable';
import type { HedgePerformanceDailyRow, HedgePerformanceSummary } from '../../utils/hedgePerformanceEngine';

const hourlySummaryFixture: HedgePerformanceSummary = {
  coin: 'BTC',
  balanceScope: 'total',
  granularity: 'hourly',
  startDateKey: '2026-12-17',
  endDateKey: '2026-12-17',
  durationDays: 1,
  durationHours: 2,
  initialPriceUsd: 44000,
  finalPriceUsd: 44500,
  assetPriceChangePct: 1.14,
  initialCoin: 0.25,
  finalWithTradeCoin: 0.2505,
  finalHoldCoin: 0.25,
  netCashFlowCoin: 0,
  depositsCoin: 0,
  withdrawalsCoin: 0,
  initialUsd: 11000,
  finalWithTradeUsd: 11147.25,
  finalHoldUsd: 11125,
  withTradeUsdChange: 147.25,
  withTradeUsdChangePct: 1.34,
  holdUsdChange: 125,
  holdUsdChangePct: 1.14,
  alphaCoin: 0.0005,
  alphaCoinPct: 0.2,
  alphaUsd: 22.25,
  alphaUsdPct: 0.2,
  grossTradePnlCoin: 0.0006,
  tradingFeeCoin: -0.0001,
  netTradePnlCoin: 0.0005,
  fundingFeeCoin: 0,
  otherCoinMCoin: 0,
  totalCoinMTrades: 1,
  totalCoinMNetCoin: 0.0005,
  totalCoinMNetUsdAtFinalPrice: 22.25,
  hasMissingPrices: false,
  missingPriceDates: [],
};

const hourlyRowsFixture: HedgePerformanceDailyRow[] = [
  {
    dateKey: '2026-12-17 00:00',
    timestamp: Date.parse('2026-12-17T00:00:00Z'),
    dateLabel: '00:00',
    isTodayPartial: false,
    priceUsd: 44200,
    priceSource: 'bybit',
    priceConfirmed: true,
    externalNetFlowCoin: 0,
    depositsCoin: 0,
    withdrawalsCoin: 0,
    otherAccountAdjCoin: 0,
    grossTradePnlCoin: 0,
    tradingFeeCoin: 0,
    netTradePnlCoin: 0,
    fundingFeeCoin: 0,
    otherCoinMCoin: 0,
    dailyCoinMNetCoin: 0,
    tradesCount: 0,
    holdCoin: 0.25,
    withTradeCoin: 0.25,
    holdUsd: 11050,
    withTradeUsd: 11050,
    deltaCoin: 0,
    deltaUsd: 0,
    deltaPctVsHold: 0,
    cumGrossTradePnlCoin: 0,
    cumTradingFeeCoin: 0,
    cumNetTradePnlCoin: 0,
    cumFundingFeeCoin: 0,
    cumOtherCoinMCoin: 0,
  },
  {
    dateKey: '2026-12-17 01:00',
    timestamp: Date.parse('2026-12-17T01:00:00Z'),
    dateLabel: '01:00',
    isTodayPartial: true,
    priceUsd: 44500,
    priceSource: 'bybit',
    priceConfirmed: false,
    externalNetFlowCoin: 0,
    depositsCoin: 0,
    withdrawalsCoin: 0,
    otherAccountAdjCoin: 0,
    grossTradePnlCoin: 0.0006,
    tradingFeeCoin: -0.0001,
    netTradePnlCoin: 0.0005,
    fundingFeeCoin: 0,
    otherCoinMCoin: 0,
    dailyCoinMNetCoin: 0.0005,
    tradesCount: 1,
    holdCoin: 0.25,
    withTradeCoin: 0.2505,
    holdUsd: 11125,
    withTradeUsd: 11147.25,
    deltaCoin: 0.0005,
    deltaUsd: 22.25,
    deltaPctVsHold: 0.2,
    cumGrossTradePnlCoin: 0.0006,
    cumTradingFeeCoin: -0.0001,
    cumNetTradePnlCoin: 0.0005,
    cumFundingFeeCoin: 0,
    cumOtherCoinMCoin: 0,
  },
];

describe('HedgePerformanceDailyTable', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en-US');
  });

  it('renders hourly ledger title, hour count, Date / Hour (UTC) column, and hour rows when granularity is hourly', () => {
    render(
      <HedgePerformanceDailyTable
        dailyRows={hourlyRowsFixture}
        summary={hourlySummaryFixture}
        isPrivateMode={false}
      />
    );

    expect(screen.getByText('Hourly Realized Performance Ledger (BTC)')).toBeInTheDocument();
    expect(screen.getByText(/2 hours \(UTC\)/)).toBeInTheDocument();
    expect(screen.getByText('Date / Hour (UTC)')).toBeInTheDocument();
    expect(screen.getByText('2026-12-17 00:00')).toBeInTheDocument();
    expect(screen.getByText('2026-12-17 01:00')).toBeInTheDocument();
    expect(screen.getByText('(Live)')).toBeInTheDocument();
  });

  it('renders daily ledger title and Date (UTC) column when granularity is daily', () => {
    render(
      <HedgePerformanceDailyTable
        dailyRows={hourlyRowsFixture}
        summary={{ ...hourlySummaryFixture, granularity: 'daily', durationDays: 2, durationHours: undefined }}
        isPrivateMode={false}
      />
    );

    expect(screen.getByText('Daily Realized Performance Ledger (BTC)')).toBeInTheDocument();
    expect(screen.getByText('Date (UTC)')).toBeInTheDocument();
  });
});
