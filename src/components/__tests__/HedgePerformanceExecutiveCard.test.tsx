import { describe, it, expect, beforeEach, vi } from 'vitest';
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom';
import { TooltipProvider } from '@radix-ui/react-tooltip';
import i18n from '../../i18n/config';
import { HedgePerformanceExecutiveCard } from '../HedgePro/HedgePerformance/HedgePerformanceExecutiveCard';
import { OpenInversePositionsTable } from '../HedgePro/HedgePerformance/OpenInversePositionsTable';
import { computeHedgeExecutiveMetrics } from '../../utils/hedgeExecutiveEngine';

function renderCard(ui: React.ReactElement) {
  return render(<TooltipProvider>{ui}</TooltipProvider>);
}
import type {
  HedgePerformanceSummary,
  OpenInversePositionNoticeItem,
  OpenInversePositionsNotice,
} from '../../utils/hedgePerformanceEngine';

const summaryFixture: HedgePerformanceSummary = {
  coin: 'BTC',
  balanceScope: 'total',
  granularity: 'daily',
  startDateKey: '2026-12-01',
  endDateKey: '2026-12-07',
  durationDays: 7,
  initialPriceUsd: 50000,
  finalPriceUsd: 45000,
  assetPriceChangePct: -10,
  initialCoin: 1.0,
  finalWithTradeCoin: 1.04,
  finalHoldCoin: 1.0,
  netCashFlowCoin: 0.1,
  depositsCoin: 0.1,
  withdrawalsCoin: 0,
  initialUsd: 50000,
  finalWithTradeUsd: 46800,
  finalHoldUsd: 45000,
  withTradeUsdChange: -3200,
  withTradeUsdChangePct: -6.4,
  holdUsdChange: -5000,
  holdUsdChangePct: -10,
  alphaCoin: 0.04,
  alphaCoinPct: 4.0,
  alphaUsd: 1800,
  alphaUsdPct: 4.0,
  grossTradePnlCoin: 0.035,
  tradingFeeCoin: -0.001,
  netTradePnlCoin: 0.034,
  fundingFeeCoin: 0.006,
  otherCoinMCoin: 0,
  totalCoinMTrades: 4,
  totalCoinMNetCoin: 0.04,
  totalCoinMNetUsdAtFinalPrice: 1800,
  hasMissingPrices: false,
  missingPriceDates: [],
};

const shortItem: OpenInversePositionNoticeItem = {
  id: 'btc-short-1',
  exchange: 'bybit',
  label: 'Bybit Main',
  symbol: 'BTCUSD',
  side: 'short',
  sizeCoin: 0.5,
  notionalUsd: 22500,
  protectedUsd: 22500,
  entryPrice: 46875,
  markPrice: 45000,
  unrealizedPnlCoin: 0.02,
  unrealizedPnlUsd: 900,
  leverage: 1,
};

const openNoticeWithShort: OpenInversePositionsNotice = {
  count: 1,
  totalOpenSizeCoin: 0.5,
  totalNotionalUsd: 22500,
  totalProtectedUsd: 22500,
  totalUnrealizedPnlCoin: 0.02,
  totalUnrealizedPnlUsd: 900,
  shortGroup: {
    side: 'short',
    count: 1,
    sizeCoin: 0.5,
    notionalUsd: 22500,
    protectedUsd: 22500,
    unrealizedPnlCoin: 0.02,
    unrealizedPnlUsd: 900,
    items: [shortItem],
  },
  longGroup: {
    side: 'long',
    count: 0,
    sizeCoin: 0,
    notionalUsd: 0,
    protectedUsd: 0,
    unrealizedPnlCoin: 0,
    unrealizedPnlUsd: 0,
    items: [],
  },
  consolidated: {
    count: 1,
    netSide: 'short',
    netSizeCoin: 0.5,
    netNotionalUsd: 22500,
    signedNetCoin: 0.5,
    signedNetUsd: 22500,
    grossSizeCoin: 0.5,
    grossNotionalUsd: 22500,
    protectedUsd: 22500,
    unrealizedPnlCoin: 0.02,
    unrealizedPnlUsd: 900,
  },
  items: [shortItem],
};

describe('HedgePerformanceExecutiveCard', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en-US');
  });

  it('renders Modelo 1E layout with 3 scenario cards, Target Price 3-column card, Proportional Comparison bars, and 5-tier alpha verdict', () => {
    renderCard(
      <HedgePerformanceExecutiveCard
        summary={summaryFixture}
        openPositionsNotice={openNoticeWithShort}
        isPrivateMode={false}
      />
    );

    expect(screen.getByText('Executive Hedge Summary')).toBeInTheDocument();
    expect(screen.getByText(/2026-12-01 → 2026-12-07/)).toBeInTheDocument();
    expect(screen.getAllByText('Hold Only').length).toBeGreaterThanOrEqual(3);
    expect(screen.getAllByText('With Hedge (realized only)').length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText('With Hedge (incl. open positions)').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('Target Price to Recover Initial USD')).toBeInTheDocument();
    expect(
      screen.getByText('Proportional Comparison: Realized vs. Open vs. Hold')
    ).toBeInTheDocument();

    // USD Change & Asset Change percentages prominently rendered
    expect(screen.getAllByText('-10.00%').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('-6.40%').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('-4.60%').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('+4.00%').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('+6.00%').length).toBeGreaterThanOrEqual(1);

    // Final USD values rendered in cards
    expect(screen.getAllByText('$45,000.00').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('$46,800.00').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('$47,700.00').length).toBeGreaterThanOrEqual(1);

    // Primary verdict shows Very Good + Total impact (+$2,700.00) + Realized impact (+$1,800.00)
    const primaryVerdict = screen.getByTestId('executive-primary-verdict');
    expect(primaryVerdict).toHaveTextContent('Very Good');
    expect(primaryVerdict).toHaveTextContent('+$2,700.00');
    expect(primaryVerdict).toHaveTextContent('+$1,800.00');

    // External flows shown because depositsCoin = 0.1
    expect(screen.getByText(/External Flows \(Adj\.\)/)).toBeInTheDocument();

    // Realized Break-Even = 50000 / 1.04 = $48,076.92
    expect(screen.getByText('$48,076.92')).toBeInTheDocument();
  });

  it('renders the Future Price Simulator always visible with slider, presets, open toggle, and interactive scenario matrix', () => {
    renderCard(
      <HedgePerformanceExecutiveCard
        summary={summaryFixture}
        openPositionsNotice={openNoticeWithShort}
        isPrivateMode={false}
      />
    );

    // No toggle button in header; simulator is always visible by default
    expect(screen.queryByRole('button', { name: /Future Price Simulator/i })).not.toBeInTheDocument();
    expect(screen.getByText('Simulated Price')).toBeInTheDocument();
    expect(
      screen.getByText(
        (_, el) => el?.tagName === 'SPAN' && el.textContent === 'vs. Current Price ($45,000.00)'
      )
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        (_, el) => el?.tagName === 'SPAN' && el.textContent === 'vs. Period Open ($50,000.00)'
      )
    ).toBeInTheDocument();
    expect(screen.getByTestId('hedge-scenario-matrix')).toBeInTheDocument();

    // Click +20% preset -> 45000 * 1.2 = 54000
    fireEvent.click(screen.getByRole('button', { name: '+20%' }));
    const input = screen.getByLabelText(/Target Future BTC Price/i) as HTMLInputElement;
    expect(input.value).toBe('54000');

    // Projected Hold USD = 1.0 * 54000 = $54,000.00
    expect(screen.getAllByText('$54,000.00').length).toBeGreaterThanOrEqual(1);

    // Uncheck "Include open Coin-M positions" -> projected With Hedge = 1.04 * 54000 = $56,160.00
    const checkbox = screen.getByRole('checkbox');
    expect(checkbox).toBeChecked();
    fireEvent.click(checkbox);
    expect(screen.getAllByText('$56,160.00').length).toBeGreaterThanOrEqual(1);

    // Drag short coverage slider to 100% (locks equity at current spot price $45,000 * 1.04 = $46,800.00)
    const slider = screen.getByRole('slider', { name: /Short Protection Coverage/i });
    fireEvent.change(slider, { target: { value: '100' } });
    expect(slider).toHaveValue('100');
    expect(screen.getAllByText('$46,800.00').length).toBeGreaterThanOrEqual(2);
    expect(
      screen.getByText(/Simulating 100% short protection locked at current spot price/i)
    ).toBeInTheDocument();

    // Clicking a scenario matrix row updates the target price input (e.g. -30% -> $35,000)
    fireEvent.click(screen.getAllByText('-30.00%')[0]);
    expect(input.value).toBe('35000');
  });

  it('masks balances and USD equity in Privacy Mode while keeping market prices and percentages visible', () => {
    renderCard(
      <HedgePerformanceExecutiveCard
        summary={summaryFixture}
        openPositionsNotice={openNoticeWithShort}
        isPrivateMode={true}
      />
    );

    // Balances & USD equity hidden
    expect(screen.queryByText('$46,800.00')).not.toBeInTheDocument();
    expect(screen.queryByText('$47,700.00')).not.toBeInTheDocument();
    expect(screen.getAllByText('****').length).toBeGreaterThanOrEqual(8);

    // Market prices & percentages remain visible
    expect(screen.getByText('$48,076.92')).toBeInTheDocument();
    expect(
      screen.getByText(
        (_, el) => el?.tagName === 'SPAN' && el.textContent === 'vs. Current Price ($45,000.00)'
      )
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        (_, el) => el?.tagName === 'SPAN' && el.textContent === 'vs. Period Open ($50,000.00)'
      )
    ).toBeInTheDocument();
    expect(screen.getAllByText('-10.00%').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByTestId('executive-primary-verdict')).toHaveTextContent('+6.00%');
  });

  it('renders localized Portuguese labels in pt-BR', async () => {
    await i18n.changeLanguage('pt-BR');
    renderCard(
      <HedgePerformanceExecutiveCard
        summary={summaryFixture}
        openPositionsNotice={openNoticeWithShort}
        isPrivateMode={false}
      />
    );

    expect(screen.getByText('Resumo Executivo do Hedge')).toBeInTheDocument();
    expect(screen.getAllByText('Hold Only').length).toBeGreaterThanOrEqual(3);
    expect(screen.getAllByText('Com Hedge (somente realizado)').length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText('Com Hedge (incl. posições abertas)').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('Preço-Alvo para Recuperar o USD Inicial')).toBeInTheDocument();
    expect(
      screen.getByText('Comparativo Proporcional: Realizado vs. Aberto vs. Hold')
    ).toBeInTheDocument();
    expect(screen.getByTestId('executive-primary-verdict')).toHaveTextContent('Muito Bem');
  });

  it('shows geometry-matched skeleton loader and hides stale values while loading', () => {
    renderCard(
      <HedgePerformanceExecutiveCard
        summary={summaryFixture}
        openPositionsNotice={openNoticeWithShort}
        isPrivateMode={false}
        isLoading={true}
      />
    );

    const loadingRegion = screen.getByTestId('executive-summary-loading');
    expect(loadingRegion).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByText('Fetching daily UTC prices...')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Future Price Simulator/i })).not.toBeInTheDocument();

    // No stale USD/percentage figures should leak while loading
    expect(screen.queryByText('$50,000.00')).not.toBeInTheDocument();
    expect(screen.queryByText('$46,800.00')).not.toBeInTheDocument();
    expect(screen.queryByTestId('executive-primary-verdict')).not.toBeInTheDocument();
  });

  it('calls onRefreshCurrentPrice and resets input when clicking Current, and disables button while refreshing', () => {
    const onRefresh = vi.fn();
    const { rerender } = renderCard(
      <HedgePerformanceExecutiveCard
        summary={summaryFixture}
        openPositionsNotice={openNoticeWithShort}
        isPrivateMode={false}
        onRefreshCurrentPrice={onRefresh}
        isRefreshingPrice={false}
      />
    );

    const input = screen.getByLabelText(/Target Future BTC Price/i) as HTMLInputElement;
    fireEvent.change(input, { target: { value: '60000' } });
    expect(input.value).toBe('60000');

    const currentBtn = screen.getByRole('button', { name: 'Current' });
    fireEvent.click(currentBtn);
    expect(input.value).toBe('45000');
    expect(onRefresh).toHaveBeenCalledTimes(1);

    rerender(
      <TooltipProvider>
        <HedgePerformanceExecutiveCard
          summary={summaryFixture}
          openPositionsNotice={openNoticeWithShort}
          isPrivateMode={false}
          onRefreshCurrentPrice={onRefresh}
          isRefreshingPrice={true}
        />
      </TooltipProvider>
    );

    const refreshingBtn = screen.getByRole('button', { name: 'Current' });
    expect(refreshingBtn).toBeDisabled();
    expect(refreshingBtn).toHaveAttribute('aria-busy', 'true');
  });

  it('surfaces Long-Only posture, depletion threshold, and Custom Short % override note (visible in Privacy Mode)', () => {
    const longItem: OpenInversePositionNoticeItem = {
      id: 'btc-long-1',
      exchange: 'bybit',
      label: 'Bybit Main',
      symbol: 'BTCUSD',
      side: 'long',
      sizeCoin: 1.0,
      notionalUsd: 45000,
      protectedUsd: 0,
      entryPrice: 45000,
      markPrice: 45000,
      unrealizedPnlCoin: 0,
      unrealizedPnlUsd: 0,
      leverage: 2,
    };
    const longNotice: OpenInversePositionsNotice = {
      count: 1,
      totalOpenSizeCoin: 1.0,
      totalNotionalUsd: 45000,
      totalProtectedUsd: 0,
      totalUnrealizedPnlCoin: 0,
      totalUnrealizedPnlUsd: 0,
      shortGroup: {
        side: 'short',
        count: 0,
        sizeCoin: 0,
        notionalUsd: 0,
        protectedUsd: 0,
        unrealizedPnlCoin: 0,
        unrealizedPnlUsd: 0,
        items: [],
      },
      longGroup: {
        side: 'long',
        count: 1,
        sizeCoin: 1.0,
        notionalUsd: 45000,
        protectedUsd: 0,
        unrealizedPnlCoin: 0,
        unrealizedPnlUsd: 0,
        items: [longItem],
      },
      consolidated: {
        count: 1,
        netSide: 'long',
        netSizeCoin: 1.0,
        netNotionalUsd: 45000,
        signedNetCoin: -1.0,
        signedNetUsd: -45000,
        grossSizeCoin: 1.0,
        grossNotionalUsd: 45000,
        protectedUsd: 0,
        unrealizedPnlCoin: 0,
        unrealizedPnlUsd: 0,
      },
      items: [longItem],
    };

    // slope = 1.04 + 1.0 = 2.04 BTC; lockedUsd = -45,000 => depletion = $22,058.82
    renderCard(
      <HedgePerformanceExecutiveCard
        summary={summaryFixture}
        openPositionsNotice={longNotice}
        isPrivateMode={true}
      />
    );

    expect(screen.getByText(/1 open position\(s\) · Long Only/)).toBeInTheDocument();
    expect(screen.getByText(/Actual: 0% · Long Only \(Directional\)/)).toBeInTheDocument();
    expect(screen.getByText(/Est\. depletion: \$22,058\.82/)).toBeInTheDocument();
    expect(screen.getByText(/projected collateral reaches zero around \$22,058\.82/)).toBeInTheDocument();

    // Switching to Custom Short % reveals the override explanation
    fireEvent.click(screen.getByRole('button', { name: 'Custom Short %' }));
    expect(
      screen.getByText(/Custom Short % replaces your actual open Long \/ Hedge Mode \/ Over-hedge positions/)
    ).toBeInTheDocument();
  });

  it('aligns Consolidated Short Protection to net exposure with Gross Short subline in Hedge Mode', () => {
    const shortLeg: OpenInversePositionNoticeItem = {
      ...shortItem,
      id: 'short-30k',
      sizeCoin: 0.6,
      notionalUsd: 30000,
      protectedUsd: 30000,
      unrealizedPnlCoin: 0,
      unrealizedPnlUsd: 0,
    };
    const longLeg: OpenInversePositionNoticeItem = {
      ...shortItem,
      id: 'long-20k',
      side: 'long',
      sizeCoin: 0.4,
      notionalUsd: 20000,
      protectedUsd: 0,
      unrealizedPnlCoin: 0,
      unrealizedPnlUsd: 0,
    };
    const dualNotice: OpenInversePositionsNotice = {
      count: 2,
      totalOpenSizeCoin: 1.0,
      totalNotionalUsd: 50000,
      totalProtectedUsd: 30000,
      totalUnrealizedPnlCoin: 0,
      totalUnrealizedPnlUsd: 0,
      shortGroup: {
        side: 'short',
        count: 1,
        sizeCoin: 0.6,
        notionalUsd: 30000,
        protectedUsd: 30000,
        unrealizedPnlCoin: 0,
        unrealizedPnlUsd: 0,
        items: [shortLeg],
      },
      longGroup: {
        side: 'long',
        count: 1,
        sizeCoin: 0.4,
        notionalUsd: 20000,
        protectedUsd: 0,
        unrealizedPnlCoin: 0,
        unrealizedPnlUsd: 0,
        items: [longLeg],
      },
      consolidated: {
        count: 2,
        netSide: 'short',
        netSizeCoin: 0.2,
        netNotionalUsd: 10000,
        signedNetCoin: 0.2,
        signedNetUsd: 10000,
        grossSizeCoin: 1.0,
        grossNotionalUsd: 50000,
        protectedUsd: 30000,
        unrealizedPnlCoin: 0,
        unrealizedPnlUsd: 0,
      },
      items: [shortLeg, longLeg],
    };

    const metrics = computeHedgeExecutiveMetrics({
      summary: summaryFixture,
      openPositionsNotice: dualNotice,
    });

    renderCard(
      <OpenInversePositionsTable
        notice={dualNotice}
        coin="BTC"
        isPrivateMode={false}
        executiveMetrics={metrics}
      />
    );

    expect(screen.getByText(/Hedge Mode active/)).toBeInTheDocument();
    expect(screen.getByText(/Gross Short: \$30,000\.00/)).toBeInTheDocument();
    expect(screen.getAllByText('$10,000.00').length).toBeGreaterThanOrEqual(1);
  });
});
