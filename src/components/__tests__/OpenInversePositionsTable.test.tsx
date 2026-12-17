import { describe, it, expect, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom';
import i18n from '../../i18n/config';
import { OpenInversePositionsTable } from '../HedgePro/HedgePerformance/OpenInversePositionsTable';
import { buildOpenInversePositionsNotice } from '../../utils/hedgePerformanceEngine';
import type { UnifiedPosition } from '../../types';

const samplePositions: UnifiedPosition[] = [
  {
    id: 'short-1',
    connectionId: 'okx-1',
    exchange: 'okx',
    label: 'OKX Main',
    symbol: 'BTC-USD-SWAP',
    baseCoin: 'BTC',
    quoteCoin: 'USD',
    ccy: 'BTC',
    side: 'short',
    size: 0.06,
    notionalUsd: 3000,
    entryPrice: 48000,
    markPrice: 50000,
    unrealizedPnl: -0.0024,
    realizedPnl: 0,
    leverage: 2,
    instrumentType: 'INVERSE',
  },
  {
    id: 'short-2',
    connectionId: 'bybit-1',
    exchange: 'bybit',
    label: 'Bybit Hedge',
    symbol: 'BTCUSD',
    baseCoin: 'BTC',
    quoteCoin: 'USD',
    ccy: 'BTC',
    side: 'short',
    size: 1672,
    notionalUsd: 1672,
    entryPrice: 49000,
    markPrice: 50000,
    unrealizedPnl: -0.0006,
    realizedPnl: 0,
    leverage: 1,
    instrumentType: 'INVERSE',
  },
  {
    id: 'long-1',
    connectionId: 'okx-2',
    exchange: 'okx',
    label: 'OKX Alpha',
    symbol: 'BTC-USD-261226',
    baseCoin: 'BTC',
    quoteCoin: 'USD',
    ccy: 'BTC',
    side: 'long',
    size: 0.03,
    notionalUsd: 1500,
    entryPrice: 45000,
    markPrice: 50000,
    unrealizedPnl: 0.00493823,
    realizedPnl: 0,
    leverage: 3,
    instrumentType: 'INVERSE',
  },
];

describe('OpenInversePositionsTable', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en-US');
  });

  it('renders Short, Long, and Consolidated rows collapsed by default and expands contracts on click', () => {
    const notice = buildOpenInversePositionsNotice({
      positions: samplePositions,
      coin: 'BTC',
      exchange: 'All',
      accountId: 'All',
    });

    render(<OpenInversePositionsTable notice={notice} coin="BTC" isPrivateMode={false} />);

    expect(screen.getByText('Open Coin-M Positions Detected for BTC (3)')).toBeInTheDocument();
    expect(screen.getByText('Short')).toBeInTheDocument();
    expect(screen.getByText('Long')).toBeInTheDocument();
    expect(screen.getByText('Consolidated')).toBeInTheDocument();
    expect(screen.getByText('· Net Short')).toBeInTheDocument();
    expect(screen.getByText(/Gross:/i)).toBeInTheDocument();

    // Individual contracts are collapsed initially
    expect(screen.queryByText('BTC-USD-SWAP')).not.toBeInTheDocument();
    expect(screen.queryByText('BTC-USD-261226')).not.toBeInTheDocument();

    // Expand Short group
    fireEvent.click(screen.getByRole('button', { name: /Short/i }));
    expect(screen.getByText('BTC-USD-SWAP')).toBeInTheDocument();
    expect(screen.getByText('BTCUSD')).toBeInTheDocument();
    expect(screen.queryByText('BTC-USD-261226')).not.toBeInTheDocument();

    // Expand remaining groups via header action
    fireEvent.click(screen.getByRole('button', { name: /Collapse contracts/i }));
    expect(screen.queryByText('BTC-USD-SWAP')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Expand contracts/i }));
    expect(screen.getByText('BTC-USD-SWAP')).toBeInTheDocument();
    expect(screen.getByText('BTC-USD-261226')).toBeInTheDocument();
  });

  it('masks all monetary and size values when Privacy Mode is enabled', () => {
    const notice = buildOpenInversePositionsNotice({
      positions: samplePositions,
      coin: 'BTC',
      exchange: 'All',
      accountId: 'All',
    });

    render(<OpenInversePositionsTable notice={notice} coin="BTC" isPrivateMode={true} />);

    expect(screen.queryByText(/\$4,672\.00/)).not.toBeInTheDocument();
    expect(screen.getAllByText('****').length).toBeGreaterThan(0);
  });
});
