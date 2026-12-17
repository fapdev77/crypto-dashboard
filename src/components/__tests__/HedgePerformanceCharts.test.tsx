import { describe, it, expect, beforeEach, vi } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import i18n from '../../i18n/config';
import { HedgePerformanceCharts } from '../HedgePro/HedgePerformance/HedgePerformanceCharts';
import type { HedgePerformanceDailyRow, HedgePerformanceSummary } from '../../utils/hedgePerformanceEngine';

// Mock ResponsiveContainer to avoid ResizeObserver zero-width warnings in jsdom
vi.mock('recharts', async () => {
  const actual = await vi.importActual<typeof import('recharts')>('recharts');
  return {
    ...actual,
    ResponsiveContainer: ({ children }: { children: React.ReactNode }) => (
      <div style={{ width: 800, height: 240 }}>{children}</div>
    ),
  };
});

const summaryFixture: HedgePerformanceSummary = {
  coin: 'BTC',
  balanceScope: 'total',
  granularity: 'daily',
  startDateKey: '2026-12-01',
  endDateKey: '2026-12-07',
  durationDays: 2,
  initialPriceUsd: 46850,
  finalPriceUsd: 45399.3,
  assetPriceChangePct: -3.1,
  initialCoin: 0.24749418,
  finalWithTradeCoin: 0.251,
  finalHoldCoin: 0.24749418,
  netCashFlowCoin: 0,
  depositsCoin: 0,
  withdrawalsCoin: 0,
  initialUsd: 11595.1,
  finalWithTradeUsd: 11395.22,
  finalHoldUsd: 11236.06,
  withTradeUsdChange: -199.88,
  withTradeUsdChangePct: -1.72,
  holdUsdChange: -359.04,
  holdUsdChangePct: -3.1,
  alphaCoin: 0.00350582,
  alphaCoinPct: 1.42,
  alphaUsd: 159.16,
  alphaUsdPct: 1.42,
  grossTradePnlCoin: 0.003,
  tradingFeeCoin: -0.0002,
  netTradePnlCoin: 0.0028,
  fundingFeeCoin: 0.00070582,
  otherCoinMCoin: 0,
  totalCoinMTrades: 2,
  totalCoinMNetCoin: 0.00350582,
  totalCoinMNetUsdAtFinalPrice: 159.16,
  hasMissingPrices: false,
  missingPriceDates: [],
};

const dailyRowsFixture: HedgePerformanceDailyRow[] = [
  {
    dateKey: '2026-12-01',
    timestamp: Date.parse('2026-12-01T00:00:00Z'),
    dateLabel: '12/01',
    isTodayPartial: false,
    priceUsd: 46850,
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
    holdCoin: 0.24749418,
    withTradeCoin: 0.24749418,
    holdUsd: 11595.1,
    withTradeUsd: 11595.1,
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
    dateKey: '2026-12-07',
    timestamp: Date.parse('2026-12-07T00:00:00Z'),
    dateLabel: '12/07',
    isTodayPartial: true,
    priceUsd: 45399.3,
    priceSource: 'bybit',
    priceConfirmed: false,
    externalNetFlowCoin: 0,
    depositsCoin: 0,
    withdrawalsCoin: 0,
    otherAccountAdjCoin: 0,
    grossTradePnlCoin: 0.003,
    tradingFeeCoin: -0.0002,
    netTradePnlCoin: 0.0028,
    fundingFeeCoin: 0.00070582,
    otherCoinMCoin: 0,
    dailyCoinMNetCoin: 0.00350582,
    tradesCount: 2,
    holdCoin: 0.24749418,
    withTradeCoin: 0.251,
    holdUsd: 11236.06,
    withTradeUsd: 11395.22,
    deltaCoin: 0.00350582,
    deltaUsd: 159.16,
    deltaPctVsHold: 1.42,
    cumGrossTradePnlCoin: 0.003,
    cumTradingFeeCoin: -0.0002,
    cumNetTradePnlCoin: 0.0028,
    cumFundingFeeCoin: 0.00070582,
    cumOtherCoinMCoin: 0,
  },
];

describe('HedgePerformanceCharts', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en-US');
  });

  it('renders Initial Capital Benchmark, Asset UTC Price Trajectory, and both stacked USD & Coin Hedge Performance charts', () => {
    render(
      <HedgePerformanceCharts
        dailyRows={dailyRowsFixture}
        summary={summaryFixture}
        coin="BTC"
        isPrivateMode={false}
      />
    );

    expect(screen.getByText('Initial Capital vs. Period End')).toBeInTheDocument();
    expect(screen.getByText('0.24749418 BTC')).toBeInTheDocument();
    expect(screen.getByText('($11,595.10)')).toBeInTheDocument();

    expect(screen.getByText('BTC UTC Price Trajectory')).toBeInTheDocument();
    expect(screen.getByText('$46,850.00 → $45,399.30')).toBeInTheDocument();
    expect(screen.getByText('(-3.10%)')).toBeInTheDocument();

    expect(screen.getByText('Daily Hedge Performance — With Hedge vs. Hold (USD)')).toBeInTheDocument();
    expect(screen.getByText('Daily Hedge Performance — With Hedge vs. Hold (BTC)')).toBeInTheDocument();
    expect(screen.getByText('Coin-M Alpha Attribution vs. Hold (BTC)')).toBeInTheDocument();

    // Verify USD / Coin unit toggle is removed
    expect(screen.queryByRole('group', { name: /Chart valuation unit/i })).not.toBeInTheDocument();
  });

  it('masks initial capital values in Privacy Mode while keeping market UTC price visible', () => {
    render(
      <HedgePerformanceCharts
        dailyRows={dailyRowsFixture}
        summary={summaryFixture}
        coin="BTC"
        isPrivateMode={true}
      />
    );

    expect(screen.queryByText('0.24749418 BTC')).not.toBeInTheDocument();
    expect(screen.queryByText('($11,595.10)')).not.toBeInTheDocument();
    expect(screen.getAllByText('****').length).toBeGreaterThan(0);
    expect(screen.getByText('$46,850.00 → $45,399.30')).toBeInTheDocument();
  });

  it('switches the 4 time-series charts to hourly mode on 1-day UTC filter while keeping Initial Capital Benchmark unchanged', () => {
    const hourlySummary: HedgePerformanceSummary = {
      ...summaryFixture,
      granularity: 'hourly',
      startDateKey: '2026-12-07',
      endDateKey: '2026-12-07',
      durationDays: 1,
      durationHours: 2,
    };
    const hourlyRows: HedgePerformanceDailyRow[] = [
      {
        ...dailyRowsFixture[0],
        dateKey: '2026-12-07 00:00',
        timestamp: Date.parse('2026-12-07T00:00:00Z'),
        dateLabel: '00:00',
        isTodayPartial: false,
      },
      {
        ...dailyRowsFixture[1],
        dateKey: '2026-12-07 01:00',
        timestamp: Date.parse('2026-12-07T01:00:00Z'),
        dateLabel: '01:00',
        isTodayPartial: true,
      },
    ];

    render(
      <HedgePerformanceCharts
        dailyRows={hourlyRows}
        summary={hourlySummary}
        coin="BTC"
        isPrivateMode={false}
      />
    );

    // Initial Capital Benchmark stays unchanged (excluded from hourly mode)
    expect(screen.getByText('Initial Capital vs. Period End')).toBeInTheDocument();

    // All 4 line/area charts reflect hourly granularity
    expect(screen.getByText('BTC Hourly UTC Price Trajectory')).toBeInTheDocument();
    expect(screen.getByText('Hourly Hedge Performance — With Hedge vs. Hold (USD)')).toBeInTheDocument();
    expect(screen.getByText('Hourly Hedge Performance — With Hedge vs. Hold (BTC)')).toBeInTheDocument();
    expect(screen.getByText('Coin-M Alpha Attribution vs. Hold (BTC)')).toBeInTheDocument();
    expect(screen.getByText(/Hourly \(UTC\)/)).toBeInTheDocument();
  });

  it('toggles Initial Capital vs. Period End bars via color-matched legend checkboxes and shows empty prompt when all hidden', () => {
    render(
      <HedgePerformanceCharts
        dailyRows={dailyRowsFixture}
        summary={summaryFixture}
        coin="BTC"
        isPrivateMode={false}
      />
    );

    const benchmarkGroup = screen.getByRole('group', { name: 'Benchmark bars visibility' });
    const initialCb = within(benchmarkGroup).getByRole('checkbox', { name: 'Initial Capital' });
    const holdCb = within(benchmarkGroup).getByRole('checkbox', { name: 'Hold Only (Adj.)' });
    const withTradeCb = within(benchmarkGroup).getByRole('checkbox', { name: 'With Hedge / Trade' });

    expect(initialCb).toBeChecked();
    expect(holdCb).toBeChecked();
    expect(withTradeCb).toBeChecked();

    fireEvent.click(initialCb);
    expect(initialCb).not.toBeChecked();
    expect(screen.queryByText('Select at least one bar above to display.')).not.toBeInTheDocument();

    fireEvent.click(holdCb);
    fireEvent.click(withTradeCb);
    expect(holdCb).not.toBeChecked();
    expect(withTradeCb).not.toBeChecked();
    expect(screen.getByText('Select at least one bar above to display.')).toBeInTheDocument();

    // Re-enabling restores the chart
    fireEvent.click(withTradeCb);
    expect(withTradeCb).toBeChecked();
    expect(screen.queryByText('Select at least one bar above to display.')).not.toBeInTheDocument();
  });
});
