import React, { useState } from 'react';
import '@testing-library/jest-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, fireEvent } from '@testing-library/react';
import { PrimaryResultSection } from '../PrimaryResultSection';
import {
  BalanceEvolutionSection,
  TradingEvolutionTooltip,
  FeesComparisonTooltip,
  CapitalTrajectoryTooltip,
} from '../BalanceEvolutionSection';
import { OperationsAndFeesSection } from '../OperationsAndFeesSection';
import { AdvancedPerformanceSection } from '../AdvancedPerformanceSection';
import { TemporalPerformanceSection } from '../TemporalPerformanceSection';
import { PriceMilestoneSection } from '../PriceMilestoneSection';
import { PortfolioPerformanceFilters } from '../PortfolioPerformanceFilters';
import { PortfolioPerformance } from '../PortfolioPerformance';
import {
  buildEvolutionTimelineConfig,
  formatDenominationValue,
  formatChartAxisTick,
} from '../../../../utils/portfolioPerformanceEngine';
import {
  PrimaryResultMetrics,
  OperationsResultMetrics,
  AdvancedPerformanceMetrics,
  defaultPerformanceFilters,
  PortfolioPerformanceFilters as FilterType,
} from '../../../../hooks/usePortfolioPerformance';
import { useSettingsStore } from '../../../../store/settingsStore';
import { useSyncCoordinatorStore } from '../../../../store/syncCoordinatorStore';
import { useApiKeysStore } from '../../../../store/apiKeysStore';
import { renderTransactionUi, setPrivacyMode } from '../../../transactions/__tests__/transactionTestFixtures';

// Mock Recharts ResponsiveContainer to avoid 0x0 container size issues in JSDOM
vi.mock('recharts', async () => {
  const original = await vi.importActual<any>('recharts');
  return {
    ...original,
    ResponsiveContainer: ({ children }: any) => <div data-testid="recharts-container">{children}</div>,
  };
});

describe('PortfolioPerformance Suite', () => {
  beforeEach(() => {
    localStorage.clear();
    setPrivacyMode(false);
    useSettingsStore.setState({ useMockData: false });
    useApiKeysStore.setState({ keys: [] });
    useSyncCoordinatorStore.setState({
      cachedTxLog: [],
      cachedBitgetTxLog: [],
      cachedOkxTxLog: [],
    });
  });

  const samplePrimaryMetrics: PrimaryResultMetrics = {
    percentageGain: 18.25,
    absoluteGain: '0.0450',
    absoluteGainUsd: '3082.50',
    initialBalance: '0.2465',
    finalBalance: '0.2915',
    dailyAverageRoi: 0.629,
    depositsInPeriod: '0.0000',
    withdrawalsInPeriod: '0.0000',
    durationDays: 29,
    earliestDate: '2024-01-01',
    latestDate: '2024-01-29',
  };

  const sampleOperationsMetrics: OperationsResultMetrics = {
    grossCashFlow: '0.0520',
    feesPaid: '-0.0035',
    netTradingPnl: '0.0485',
    fundingReceived: '0.0042',
    fundingPaid: '-0.0012',
    netFunding: '0.0030',
    fundingRatio: '3.50x',
    totalTrades: 120,
    buysCount: 65,
    sellsCount: 55,
    buysPct: 54,
    sellsPct: 46,
    tradesPerDay: 4.1,
    feeCostPct: 6.73,
    feeStatus: 'Excellent',
    feeInterpretation: 'Trading fees are well under control (< 10% of gross returns).',
    feeAction: 'Maintain current execution and tier settings.',
  };

  const sampleAdvancedMetrics: AdvancedPerformanceMetrics = {
    winRate: 75.86,
    positiveDaysCount: 22,
    totalDaysEvaluated: 29,
    profitFactor: 2.30,
    profitFactorRating: 'Excellent',
    totalGains: '0.0381',
    totalLosses: '0.0165',
    consistencyIndexCv: 42.5,
    consistencyRating: 'Highly Consistent',
  };

  const sampleDayOfWeek = {
    list: [
      { dayName: 'Monday', dayIndex: 1, trades: 20, tradingGain: 0.008, fundingGain: 0.001, totalGain: 0.009 },
      { dayName: 'Tuesday', dayIndex: 2, trades: 25, tradingGain: 0.012, fundingGain: 0.001, totalGain: 0.013 },
      { dayName: 'Wednesday', dayIndex: 3, trades: 18, tradingGain: 0.006, fundingGain: 0.001, totalGain: 0.007 },
      { dayName: 'Thursday', dayIndex: 4, trades: 15, tradingGain: 0.004, fundingGain: 0.001, totalGain: 0.005 },
      { dayName: 'Friday', dayIndex: 5, trades: 22, tradingGain: 0.009, fundingGain: 0.001, totalGain: 0.010 },
      { dayName: 'Saturday', dayIndex: 6, trades: 10, tradingGain: 0.002, fundingGain: 0.0005, totalGain: 0.0025 },
      { dayName: 'Sunday', dayIndex: 0, trades: 10, tradingGain: 0.001, fundingGain: 0.0005, totalGain: 0.0015 },
    ],
    bestDay: { name: 'Tuesday', gain: 0.013 },
    worstDay: { name: 'Sunday', gain: 0.0015 },
  };

  const sampleTimeOfDay = {
    list: [
      { periodLabel: '00h - 04h', trades: 15, tradingGain: 0.004, fundingGain: 0.001, totalGain: 0.005 },
      { periodLabel: '04h - 08h', trades: 12, tradingGain: 0.003, fundingGain: 0.0005, totalGain: 0.0035 },
      { periodLabel: '08h - 12h', trades: 28, tradingGain: 0.011, fundingGain: 0.0015, totalGain: 0.0125 },
      { periodLabel: '12h - 16h', trades: 35, tradingGain: 0.015, fundingGain: 0.002, totalGain: 0.017 },
      { periodLabel: '16h - 20h', trades: 20, tradingGain: 0.006, fundingGain: 0.0008, totalGain: 0.0068 },
      { periodLabel: '20h - 24h', trades: 10, tradingGain: 0.003, fundingGain: 0.0002, totalGain: 0.0032 },
    ],
    bestTime: { period: '12h - 16h', gain: 0.017 },
    worstTime: { period: '20h - 24h', gain: 0.0032 },
  };

  const sampleMilestones = [
    {
      milestonePrice: 65000,
      formattedMilestone: '$65,000',
      passages: 7,
      firstPassageEquity: 0.2500,
      lastPassageEquity: 0.2650,
      gainLoss: 0.0150,
      gainLossFormatted: '+0.0150',
      gainLossPct: 6.00,
    },
    {
      milestonePrice: 67500,
      formattedMilestone: '$67,500',
      passages: 4,
      firstPassageEquity: 0.2600,
      lastPassageEquity: 0.2720,
      gainLoss: 0.0120,
      gainLossFormatted: '+0.0120',
      gainLossPct: 4.62,
    },
  ];

  it('renders PrimaryResultSection with ROI and sub-cards', () => {
    renderTransactionUi(
      <PrimaryResultSection
        metrics={samplePrimaryMetrics}
        denomination="BTC"
        isPrivateMode={false}
      />
    );

    expect(screen.getByText('Primary Result')).toBeInTheDocument();
    expect(screen.getByText('+18.25%')).toBeInTheDocument();
    expect(screen.getByText('+0.0450 BTC')).toBeInTheDocument();
    expect(screen.getByText('0.2465')).toBeInTheDocument();
    expect(screen.getByText('0.2915')).toBeInTheDocument();
    expect(screen.getByText('per operating day')).toBeInTheDocument();
    expect(screen.queryByText(/Period \(UTC\):/)).not.toBeInTheDocument();
  });

  it('masks PrimaryResultSection values when isPrivateMode is true', () => {
    renderTransactionUi(
      <PrimaryResultSection
        metrics={samplePrimaryMetrics}
        denomination="BTC"
        isPrivateMode={true}
      />
    );

    expect(screen.getAllByText('****').length).toBeGreaterThanOrEqual(4);
  });

  it('renders OperationsAndFeesSection with trade breakdown, funding, other operational events, and fee diagnostics', () => {
    renderTransactionUi(
      <OperationsAndFeesSection
        operations={sampleOperationsMetrics}
        denomination="BTC"
        isPrivateMode={false}
      />
    );

    expect(screen.getByText('Operations Result & Fee Efficiency')).toBeInTheDocument();
    expect(screen.getByText('0.0520 BTC')).toBeInTheDocument();
    expect(screen.getByText('-0.0035 BTC')).toBeInTheDocument();
    expect(screen.getByText('3.50x')).toBeInTheDocument();
    expect(screen.getByText('Trade Breakdown')).toBeInTheDocument();
    expect(screen.getByText('Fee Analysis')).toBeInTheDocument();
    expect(screen.getByText('6.73%')).toBeInTheDocument();
    expect(screen.getByText('Excellent')).toBeInTheDocument();

    // Also renders Other Operational sub-breakdown when count > 0
    renderTransactionUi(
      <OperationsAndFeesSection
        operations={{
          ...sampleOperationsMetrics,
          feesPaid: '-0.50',
          otherOperational: {
            net: '-15.00',
            liquidationNet: '-20.00',
            deliveryNet: '0.00',
            interestNet: '0.00',
            rewardsNet: '5.00',
            otherFeesNet: '0.00',
            count: 2,
          },
        }}
        denomination="USD"
        isPrivateMode={false}
      />
    );

    expect(screen.getByText('Other Operational (2)')).toBeInTheDocument();
    expect(screen.getByText('+0.50 USD')).toBeInTheDocument();
    expect(screen.getByText('Liq: -20.00')).toBeInTheDocument();
    expect(screen.getByText('Rew: 5.00')).toBeInTheDocument();
  });

  it('renders AdvancedPerformanceSection with Win Rate, Profit Factor (including Marginal & High Dispersion), and Consistency CV', () => {
    renderTransactionUi(
      <AdvancedPerformanceSection
        metrics={sampleAdvancedMetrics}
        denomination="BTC"
        isPrivateMode={false}
      />
    );

    expect(screen.getByText('Advanced Performance Metrics')).toBeInTheDocument();
    expect(screen.getByText('75.9%')).toBeInTheDocument();
    expect(screen.getByText('22 positive')).toBeInTheDocument();
    expect(screen.getByText('2.30')).toBeInTheDocument();
    expect(screen.getByText('42.5%')).toBeInTheDocument();
    expect(screen.getByText('Highly Consistent')).toBeInTheDocument();

    renderTransactionUi(
      <AdvancedPerformanceSection
        metrics={{
          ...sampleAdvancedMetrics,
          profitFactor: 1.25,
          profitFactorRating: 'Marginal',
          consistencyIndexCv: 140.2,
          consistencyRating: 'High Dispersion',
        }}
        denomination="USD"
        isPrivateMode={false}
      />
    );

    expect(screen.getByText('Marginal')).toBeInTheDocument();
    expect(screen.getByText('High Dispersion')).toBeInTheDocument();
    expect(screen.getByText(/High return variance across days/)).toBeInTheDocument();
  });

  it('renders TemporalPerformanceSection with UTC labels and 8-decimal precision for crypto', () => {
    renderTransactionUi(
      <TemporalPerformanceSection
        dayOfWeek={sampleDayOfWeek}
        timeOfDay={sampleTimeOfDay}
        denomination="BTC"
        isPrivateMode={false}
      />
    );

    expect(screen.getByText('Temporal Performance Analysis')).toBeInTheDocument();
    expect(screen.getByText('Day of Week (UTC)')).toBeInTheDocument();
    expect(screen.getAllByText('+0.01300000 BTC').length).toBeGreaterThanOrEqual(1);

    // Toggle to Time of Day tab
    const timeTab = screen.getByRole('button', { name: /Time of Day/i });
    fireEvent.click(timeTab);

    expect(screen.getByText('Time Window (UTC)')).toBeInTheDocument();
    expect(screen.getAllByText('12h - 16h').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('20h - 24h').length).toBeGreaterThanOrEqual(1);
  });

  it('renders PriceMilestoneSection with reference asset selector, passages, and custom step inputs', () => {
    const handleStepChange = vi.fn();
    const handleAssetChange = vi.fn();

    renderTransactionUi(
      <PriceMilestoneSection
        milestones={sampleMilestones}
        denomination="BTC"
        milestoneStep={2500}
        onStepChange={handleStepChange}
        resolvedMilestoneAsset="BTC"
        availableMilestoneAssets={['BTC', 'ETH', 'SOL']}
        onAssetChange={handleAssetChange}
        isPrivateMode={false}
      />
    );

    expect(screen.getByText('Price Milestone & Range Passage Analysis')).toBeInTheDocument();
    expect(screen.getByText('$65,000')).toBeInTheDocument();
    expect(screen.getByText('7x')).toBeInTheDocument();
    expect(screen.getByText('$67,500')).toBeInTheDocument();
    expect(screen.getByText('4x')).toBeInTheDocument();

    const assetSelect = screen.getByLabelText('Reference Asset');
    fireEvent.change(assetSelect, { target: { value: 'ETH' } });
    expect(handleAssetChange).toHaveBeenCalledWith('ETH');

    // Click preset button
    const presetBtn = screen.getByRole('button', { name: '$5k' });
    fireEvent.click(presetBtn);
    expect(handleStepChange).toHaveBeenCalledWith(5000);
  });

  it('renders PortfolioPerformanceFilters and exposes valid mock account ids when useMockData is enabled', () => {
    useSettingsStore.setState({ useMockData: true });

    const TestFilterWrapper = () => {
      const [f, setF] = useState<FilterType>(defaultPerformanceFilters);
      return (
        <PortfolioPerformanceFilters
          filters={f}
          onFilterChange={setF}
          availableCurrencies={['BTC', 'ETH', 'SOL', 'USDT']}
        />
      );
    };

    renderTransactionUi(<TestFilterWrapper />);

    expect(screen.getByText('All Exchanges')).toBeInTheDocument();
    expect(screen.getByText('All Accounts')).toBeInTheDocument();
    expect(screen.getByText('7 Days')).toBeInTheDocument();
    expect(screen.getByText('BTC Native')).toBeInTheDocument();
    expect(screen.getByTestId('filterbar-period-summary')).toHaveTextContent(/Period \(UTC\): .* \(7 days\)/);
  });

  it('renders PortfolioPerformance view successfully with mock data', () => {
    useSettingsStore.setState({ useMockData: true });
    renderTransactionUi(<PortfolioPerformance />);

    expect(screen.getByText('Portfolio Performance')).toBeInTheDocument();
    expect(screen.getByText('Export Report')).toBeInTheDocument();
  });

  it('renders main PortfolioPerformance view with export button', () => {
    renderTransactionUi(<PortfolioPerformance />);

    expect(screen.getByText('Portfolio Performance')).toBeInTheDocument();
    expect(screen.getByText('Export Report')).toBeInTheDocument();
  });

  it('renders BalanceEvolutionSection with fee comparison toggle, capital trajectory chart, and empty-state fallback', () => {
    const dayStart = Date.UTC(2026, 11, 2, 0, 0, 0, 0);
    const dayEnd = Date.UTC(2026, 11, 2, 23, 59, 59, 999);
    const intradayMeta = buildEvolutionTimelineConfig(dayStart, dayEnd, true);

    const { rerender } = renderTransactionUi(
      <BalanceEvolutionSection
        evolutionSeries={[
          { timestamp: dayStart, dateStr: '00:00', tradingGain: 0, grossTradingGain: 0, tradingFee: 0, fundingGain: 0, totalGain: 0 },
          { timestamp: dayStart + 3600_000 * 6, dateStr: '06:00', tradingGain: 0.00015, grossTradingGain: 0.00018, tradingFee: -0.00003, fundingGain: 0.00004, totalGain: 0.00019 },
        ]}
        evolutionMeta={intradayMeta}
        dailySeries={[
          {
            dateKey: '2026-12-02',
            dateLabel: 'Dec 02',
            trades: 4,
            tradingGain: 0.00015,
            fundingGain: 0.00004,
            tradingFee: -0.00003,
            otherOpGain: 0,
            dailyTotal: 0.00019,
            cumulativeTotal: 0.00019,
            capitalBalance: 0.24669,
            drawdown: 0,
          },
        ]}
        initialBalance="0.24650000"
        finalBalance="0.24669000"
        denomination="BTC"
        isPrivateMode={false}
      />
    );

    expect(screen.getByText('Balance Evolution & Capital Trajectory')).toBeInTheDocument();
    expect(screen.getByText('Intraday Progression · 4h Ticks (UTC)')).toBeInTheDocument();
    expect(screen.getByText('0.24650000 BTC')).toBeInTheDocument();
    expect(screen.getByText('0.24669000 BTC')).toBeInTheDocument();
    const trajectoryHeading = screen.getByText('Total Capital Trajectory & Daily PnL (BTC)');
    const tradingHeading = screen.getByText('Trading Gains Evolution (BTC)');
    const feesHeading = screen.getByText('Funding vs. Trading Fees (BTC)');
    expect(trajectoryHeading).toBeInTheDocument();
    expect(tradingHeading).toBeInTheDocument();
    expect(feesHeading).toBeInTheDocument();
    expect(
      trajectoryHeading.compareDocumentPosition(tradingHeading) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(
      trajectoryHeading.compareDocumentPosition(feesHeading) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();

    // Interactive legend checkboxes toggle Funding Fee, Trading Fee, and Net Fees without button clutter
    expect(screen.queryByRole('button', { name: 'All' })).not.toBeInTheDocument();
    const fundingCheckbox = screen.getByRole('checkbox', { name: 'Funding Fee' });
    const tradingFeeCheckbox = screen.getByRole('checkbox', { name: 'Trading Fee' });
    const netFeesCheckbox = screen.getByRole('checkbox', { name: 'Net Fees' });
    expect(fundingCheckbox).toBeChecked();
    expect(tradingFeeCheckbox).toBeChecked();
    expect(netFeesCheckbox).toBeChecked();

    fireEvent.click(tradingFeeCheckbox);
    expect(tradingFeeCheckbox).not.toBeChecked();
    expect(fundingCheckbox).toBeChecked();
    expect(netFeesCheckbox).toBeChecked();

    // Unchecking all 3 shows empty selection hint while keeping checkboxes accessible
    fireEvent.click(fundingCheckbox);
    fireEvent.click(netFeesCheckbox);
    expect(screen.getByText('Select at least one fee series above to display.')).toBeInTheDocument();
    fireEvent.click(netFeesCheckbox);
    expect(screen.queryByText('Select at least one fee series above to display.')).not.toBeInTheDocument();

    const weekMeta = buildEvolutionTimelineConfig(Date.UTC(2026, 10, 26, 0, 0, 0), dayEnd, false);
    rerender(
      <BalanceEvolutionSection
        evolutionSeries={[
          { timestamp: Date.UTC(2026, 10, 26, 0, 0, 0), dateStr: 'Nov 26', tradingGain: 0, grossTradingGain: 0, tradingFee: 0, fundingGain: 0, totalGain: 0 },
          { timestamp: dayEnd, dateStr: 'Dec 02', tradingGain: 120, grossTradingGain: 130, tradingFee: -10, fundingGain: 15, totalGain: 135 },
        ]}
        evolutionMeta={weekMeta}
        dailySeries={[]}
        denomination="USD"
        isPrivateMode={false}
      />
    );
    expect(screen.getByText('Daily Progression (UTC)')).toBeInTheDocument();

    rerender(
      <BalanceEvolutionSection
        evolutionSeries={[]}
        evolutionMeta={intradayMeta}
        dailySeries={[]}
        denomination="BTC"
        isPrivateMode={false}
      />
    );
    expect(screen.getAllByText('No operational activity recorded in this UTC timeframe.')).toHaveLength(3);
  });

  it('renders dedicated isolated tooltips without scientific notation for Trading Gains, Fees Comparison, and Capital Trajectory', () => {
    expect(formatDenominationValue(-7e-8, 'BTC', { showPlus: true })).toBe('-0.00000007');
    expect(formatDenominationValue(-4.4e-7, 'BTC', { showPlus: true })).toBe('-0.00000044');
    expect(formatDenominationValue(-5.1e-7, 'BTC', { showPlus: true })).toBe('-0.00000051');
    expect(formatDenominationValue(-1e-12, 'BTC', { showPlus: true })).toBe('0.00000000');
    expect(formatDenominationValue(0.00015, 'BTC', { showPlus: true })).toBe('+0.00015000');
    expect(formatChartAxisTick(-6e-8, 'BTC', false)).toBe('-0.00000006');
    expect(formatChartAxisTick(-1e-12, 'BTC', false)).toBe('0');
    expect(formatChartAxisTick(15000, 'USD', false)).toBe('15.0k');

    const ts = Date.UTC(2026, 11, 14, 1, 49, 0);
    const point = {
      timestamp: ts,
      dateStr: '01:49',
      tradingGain: -7e-8,
      grossTradingGain: -5e-8,
      tradingFee: -2e-8,
      fundingGain: -4.4e-7,
      otherOpGain: 0,
      totalGain: -5.1e-7,
    };

    // 1. Trading Gains Tooltip: shows Gross, Fee, Net only (no Funding Fee)
    const { rerender } = renderTransactionUi(
      <TradingEvolutionTooltip
        active={true}
        payload={[{ payload: point }]}
        denomination="BTC"
        isPrivateMode={false}
        locale="en-US"
        t={(_k, def) => def}
      />
    );
    expect(screen.getByText('-0.00000005 BTC')).toBeInTheDocument();
    expect(screen.getByText('-0.00000002 BTC')).toBeInTheDocument();
    expect(screen.getByText('-0.00000007 BTC')).toBeInTheDocument();
    expect(screen.queryByText(/Funding Fee/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/e-/i)).not.toBeInTheDocument();

    // 2. Fees Comparison Tooltip (all checked vs Funding only vs Net Fees only vs multi-subset)
    rerender(
      <FeesComparisonTooltip
        active={true}
        payload={[{ payload: point }]}
        denomination="BTC"
        isPrivateMode={false}
        locale="en-US"
        visibility={{ funding: true, tradingFee: true, netFees: true }}
        t={(_k, def) => def}
      />
    );
    expect(screen.getByText('Funding Fee:')).toBeInTheDocument();
    expect(screen.getByText('Trading Fee:')).toBeInTheDocument();
    expect(screen.getByText('Net Fees Impact:')).toBeInTheDocument();
    expect(screen.getByText('-0.00000044 BTC')).toBeInTheDocument();
    expect(screen.getByText('-0.00000002 BTC')).toBeInTheDocument();
    expect(screen.getByText('-0.00000046 BTC')).toBeInTheDocument();

    rerender(
      <FeesComparisonTooltip
        active={true}
        payload={[{ payload: point }]}
        denomination="BTC"
        isPrivateMode={false}
        locale="en-US"
        visibility={{ funding: true, tradingFee: false, netFees: false }}
        t={(_k, def) => def}
      />
    );
    expect(screen.getByText('Funding Fee:')).toBeInTheDocument();
    expect(screen.queryByText('Trading Fee:')).not.toBeInTheDocument();
    expect(screen.queryByText('Net Fees Impact:')).not.toBeInTheDocument();

    rerender(
      <FeesComparisonTooltip
        active={true}
        payload={[{ payload: point }]}
        denomination="BTC"
        isPrivateMode={false}
        locale="en-US"
        visibility={{ funding: false, tradingFee: false, netFees: true }}
        t={(_k, def) => def}
      />
    );
    expect(screen.getByText('Net Fees Impact:')).toBeInTheDocument();
    expect(screen.getByText('-0.00000046 BTC')).toBeInTheDocument();
    expect(screen.queryByText('Funding Fee:')).not.toBeInTheDocument();
    expect(screen.queryByText('Trading Fee:')).not.toBeInTheDocument();

    // 3. Capital Trajectory Tooltip
    rerender(
      <CapitalTrajectoryTooltip
        active={true}
        payload={[
          {
            payload: {
              dateKey: '2026-12-14',
              dateLabel: 'Dec 14',
              trades: 3,
              tradingGain: -7e-8,
              fundingGain: -4.4e-7,
              tradingFee: -2e-8,
              otherOpGain: 0,
              netTransfer: 0.01,
              dailyTotal: -5.1e-7,
              cumulativeTotal: -5.1e-7,
              capitalBalance: 0.24999949,
              drawdown: -5.1e-7,
            },
          },
        ]}
        denomination="BTC"
        isPrivateMode={false}
        t={(_k, def) => def}
      />
    );
    expect(screen.getByText('3 Trades')).toBeInTheDocument();
    expect(screen.getByText('Total Capital:')).toBeInTheDocument();
    expect(screen.getByText('0.24999949 BTC')).toBeInTheDocument();
    expect(screen.getByText('+0.01000000 BTC')).toBeInTheDocument();
    expect(screen.getAllByText('-0.00000051 BTC')).toHaveLength(3);
  });
});

