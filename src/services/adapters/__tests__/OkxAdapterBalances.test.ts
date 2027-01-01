import { describe, it, expect, vi, beforeEach } from 'vitest';
import { OkxAdapter } from '../OkxAdapter';
import { ApiCredentials } from '../../../store/apiKeysStore';
import * as proxyModule from '../../../utils/proxyFetch';
import * as priceModule from '../../../hooks/useTokenUsdPrice';

vi.mock('../../../utils/proxyFetch', () => ({
  proxyFetch: vi.fn(),
}));

vi.mock('../../../hooks/useTokenUsdPrice', () => ({
  fetchTokenUsdPrice: vi.fn(async (ccy: string) => {
    if (ccy === 'DOT') return 10;
    return null;
  }),
}));

describe('OkxAdapter.getBalance', () => {
  const adapter = new OkxAdapter();
  const mockKey: ApiCredentials = {
    id: 'key-okx-1',
    label: 'Main OKX',
    exchange: 'okx',
    apiKey: 'test-api-key',
    apiSecret: 'test-secret',
    passphrase: 'test-passphrase',
    isActive: true,
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('correctly maps gross wallet balance (cashBal) and stores net equity (eq and eqUsd)', async () => {
    const mockProxyFetch = vi.mocked(proxyModule.proxyFetch);

    // Mock /api/v5/account/balance response
    mockProxyFetch.mockImplementation(async ({ targetUrl }: { targetUrl: string }) => {
      if (targetUrl.includes('/api/v5/account/balance')) {
        return {
          code: '0',
          msg: '',
          data: [
            {
              totalEq: '90000',
              adjEq: '95000',
              availEq: '80000',
              upl: '-5000',
              details: [
                {
                  ccy: 'BTC',
                  cashBal: '1.0', // 1 BTC gross cash balance
                  eq: '0.8',     // 0.8 BTC net equity after -0.2 BTC unrealized loss
                  eqUsd: '80000', // $80,000 net USD value
                  coinUsdPrice: '100000', // $100,000 price per BTC
                },
              ],
            },
          ],
        };
      }
      if (targetUrl.includes('/api/v5/asset/balances')) {
        return {
          code: '0',
          msg: '',
          data: [],
        };
      }
      return { code: '0', data: [] };
    });

    const balances = await adapter.getBalance(mockKey);
    expect(balances).toHaveLength(1);

    const btc = balances[0];
    expect(btc.ccy).toBe('BTC');
    // Gross balance should be cashBal = 1.0 BTC
    expect(btc.amount).toBe(1.0);
    // Gross USD value should be cashBal * coinPrice = 1.0 * 100,000 = $100,000
    expect(btc.usdValue).toBe(100000);
    expect(btc.walletBalance).toBe(1.0);

    // Raw should preserve official equity
    expect(btc.raw?.equity).toBe(0.8);
    expect(btc.raw?.usdValue).toBe(80000);
  });

  it('correctly maps funding balance without replacing coin amount with total account equity', async () => {
    const mockProxyFetch = vi.mocked(proxyModule.proxyFetch);

    // Mock exact scenario: Trading ($728.38) + Funding ($201.87) = Total ~$930.26
    mockProxyFetch.mockImplementation(async ({ targetUrl }: { targetUrl: string }) => {
      if (targetUrl.includes('/api/v5/account/balance')) {
        return {
          code: '0',
          msg: '',
          data: [
            {
              totalEq: '728.41',
              adjEq: '728.41',
              availEq: '728.41',
              upl: '0',
              details: [
                {
                  ccy: 'USDT',
                  cashBal: '686.105826',
                  eq: '686.105826',
                  eqUsd: '685.71',
                  coinUsdPrice: '0.9994',
                },
                {
                  ccy: 'BTC',
                  cashBal: '0.00051',
                  eq: '0.00051',
                  eqUsd: '42.70',
                  coinUsdPrice: '83725',
                },
              ],
            },
          ],
        };
      }
      if (targetUrl.includes('/api/v5/asset/balances')) {
        return {
          code: '0',
          msg: '',
          data: [
            {
              ccy: 'USDT',
              bal: '201.994174',
              availBal: '201.994174',
              frozenBal: '0',
            },
          ],
        };
      }
      return { code: '0', data: [] };
    });

    const balances = await adapter.getBalance(mockKey);
    // Should have 3 balances: Trading USDT, Trading BTC, Funding USDT
    expect(balances).toHaveLength(3);

    const fundingUsdt = balances.find(b => b.id.includes('FUNDING-USDT'));
    expect(fundingUsdt).toBeDefined();
    // Funding amount must be 201.994174, NOT total account equity (~930.30)
    expect(fundingUsdt!.amount).toBeCloseTo(201.994, 2);
    expect(fundingUsdt!.usdValue).toBeCloseTo(201.87, 1);
    expect(fundingUsdt!.raw?.equity).toBeCloseTo(201.994, 2);
    expect(fundingUsdt!.raw?.usdValue).toBeCloseTo(201.87, 1);
    expect(fundingUsdt!.totalEquity).toBeUndefined();

    const tradingUsdt = balances.find(b => b.id.includes('UNIFIED-USDT'));
    expect(tradingUsdt).toBeDefined();
    expect(tradingUsdt!.amount).toBeCloseTo(686.1058, 3);
    expect(tradingUsdt!.usdValue).toBeCloseTo(685.71, 1);

    const tradingBtc = balances.find(b => b.id.includes('UNIFIED-BTC'));
    expect(tradingBtc).toBeDefined();
    expect(tradingBtc!.amount).toBeCloseTo(0.00051, 5);
    expect(tradingBtc!.usdValue).toBeCloseTo(42.70, 1);

    // Sum of all balances should equal the true account valuation (~$930.28), NOT $1,658.19
    const totalUsd = balances.reduce((sum, b) => sum + (b.usdValue || 0), 0);
    expect(totalUsd).toBeCloseTo(930.28, 0);
  });

  it('merges Simple Earn Flexible and On-chain Earn per currency without double counting', async () => {
    const mockProxyFetch = vi.mocked(proxyModule.proxyFetch);
    const mockFetchPrice = vi.mocked(priceModule.fetchTokenUsdPrice);

    mockProxyFetch.mockImplementation(async ({ targetUrl }: { targetUrl: string }) => {
      if (targetUrl.includes('/api/v5/account/balance')) {
        return {
          code: '0',
          msg: '',
          data: [
            {
              totalEq: '500',
              adjEq: '500',
              availEq: '500',
              upl: '0',
              details: [
                {
                  ccy: 'USDT',
                  cashBal: '500',
                  eq: '500',
                  eqUsd: '500',
                  coinUsdPrice: '1',
                },
              ],
            },
          ],
        };
      }
      if (targetUrl.includes('/api/v5/asset/balances')) {
        return {
          code: '0',
          msg: '',
          data: [
            { ccy: 'USDT', bal: '100', availBal: '100', frozenBal: '0' },
          ],
        };
      }
      if (targetUrl.includes('/api/v5/finance/savings/balance')) {
        return {
          code: '0',
          msg: '',
          data: [
            {
              ccy: 'USDT',
              amt: '250',
              earnings: '1.25',
              rate: '0.05',
              loanAmt: '200',
              pendingAmt: '50',
            },
          ],
        };
      }
      if (targetUrl.includes('/api/v5/finance/staking-defi/orders-active')) {
        return {
          code: '0',
          msg: '',
          data: [
            {
              ordId: 'ord-1',
              ccy: 'USDT',
              state: '1',
              protocol: 'On-Chain Defi',
              apy: '0.08',
              investData: [{ ccy: 'USDT', amt: '150' }],
              earningData: [{ ccy: 'USDT', earningType: '0', earnings: '99' }],
              fastRedemptionData: [{ ccy: 'USDT', redeemingAmt: '25' }], // already covered by investData
            },
            {
              ordId: 'ord-2',
              ccy: 'DOT',
              state: '1',
              protocol: 'Polkadot',
              apy: '0.10',
              investData: [{ ccy: 'DOT', amt: '5' }],
              earningData: [{ ccy: 'DOT', earningType: '1', earnings: '0.2' }],
              fastRedemptionData: [],
            },
            {
              ordId: 'ord-3',
              ccy: 'ATOM',
              state: '2',
              protocol: 'Cosmos',
              apy: '0.12',
              investData: [],
              earningData: [],
              fastRedemptionData: [{ ccy: 'ATOM', redeemingAmt: '2' }], // uncovered fast redemption
            },
          ],
        };
      }
      return { code: '0', data: [] };
    });

    const balances = await adapter.getBalance(mockKey);
    const earnUsdt = balances.find(b => b.id === 'key-okx-1-EARN-USDT');
    const earnDot = balances.find(b => b.id === 'key-okx-1-EARN-DOT');
    const earnAtom = balances.find(b => b.id === 'key-okx-1-EARN-ATOM');

    expect(earnUsdt).toBeDefined();
    expect(earnUsdt!.amount).toBeCloseTo(400, 6); // 250 simple + 150 on-chain (no double-add of fastRedemption or estimated earnings)
    expect(earnUsdt!.usdValue).toBeCloseTo(400, 2);
    expect(earnUsdt!.availableMargin).toBeCloseTo(250, 6); // only flexible amount
    expect(earnUsdt!.totalEquity).toBeUndefined();
    expect(earnUsdt!.raw?.earnBreakdown.simpleEarn).toBeCloseTo(250, 6);
    expect(earnUsdt!.raw?.earnBreakdown.onChainEarn).toBeCloseTo(150, 6);
    expect(earnUsdt!.raw?.earnBreakdown.onChainEstimatedEarnings).toBeCloseTo(99, 6);
    expect(earnUsdt!.raw?.earnBreakdown.protocols).toEqual(['On-Chain Defi']);

    expect(earnDot).toBeDefined();
    expect(earnDot!.amount).toBeCloseTo(5, 6);
    expect(earnDot!.usdValue).toBeCloseTo(50, 2); // 5 * $10 from fetchTokenUsdPrice
    expect(earnDot!.availableMargin).toBe(0);
    expect(earnDot!.raw?.earnBreakdown.onChainCumulativeEarnings).toBeCloseTo(0.2, 6);
    expect(mockFetchPrice).toHaveBeenCalledWith('DOT');

    expect(earnAtom).toBeDefined();
    expect(earnAtom!.amount).toBeCloseTo(2, 6);
    expect(earnAtom!.usdValue).toBe(0); // unresolvable crypto never invents 1:1 USD rate

    // Total account equity in accountMetrics = 500 trading + 100 funding + 400 USDT earn + 50 DOT earn = 1050
    expect(earnUsdt!.raw?.accountMetrics.totalEquity).toBeCloseTo(1050, 2);
    const totalUsd = balances.reduce((sum, b) => sum + (b.usdValue || 0), 0);
    expect(totalUsd).toBeCloseTo(1050, 2);
  });

  it('skips Earn endpoints when includeEarn is false', async () => {
    const mockProxyFetch = vi.mocked(proxyModule.proxyFetch);
    mockProxyFetch.mockResolvedValue({
      code: '0',
      data: [{ totalEq: '100', adjEq: '100', availEq: '100', upl: '0', details: [{ ccy: 'USDT', cashBal: '100', eq: '100', eqUsd: '100', coinUsdPrice: '1' }] }],
    });

    const balances = await adapter.getBalance({ ...mockKey, includeEarn: false });
    const calledUrls = mockProxyFetch.mock.calls.map(([arg]) => (arg as { targetUrl: string }).targetUrl);

    expect(calledUrls.some(u => u.includes('/finance/savings/balance'))).toBe(false);
    expect(calledUrls.some(u => u.includes('/finance/staking-defi/orders-active'))).toBe(false);
    expect(balances.some(b => b.id.includes('-EARN-'))).toBe(false);
  });

  it('preserves Trading, Funding, and working Earn data when one Earn endpoint fails', async () => {
    const mockProxyFetch = vi.mocked(proxyModule.proxyFetch);
    mockProxyFetch.mockImplementation(async ({ targetUrl }: { targetUrl: string }) => {
      if (targetUrl.includes('/api/v5/account/balance')) {
        return {
          code: '0',
          data: [{ totalEq: '300', adjEq: '300', availEq: '300', upl: '0', details: [{ ccy: 'USDT', cashBal: '300', eq: '300', eqUsd: '300', coinUsdPrice: '1' }] }],
        };
      }
      if (targetUrl.includes('/api/v5/asset/balances')) {
        return { code: '0', data: [{ ccy: 'USDT', bal: '50', availBal: '50' }] };
      }
      if (targetUrl.includes('/api/v5/finance/savings/balance')) {
        throw new Error('Permission denied');
      }
      if (targetUrl.includes('/api/v5/finance/staking-defi/orders-active')) {
        return {
          code: '0',
          data: [{ ordId: 'ord-1', state: '1', investData: [{ ccy: 'USDT', amt: '75' }], earningData: [] }],
        };
      }
      return { code: '0', data: [] };
    });

    const balances = await adapter.getBalance(mockKey);
    const totalUsd = balances.reduce((sum, b) => sum + (b.usdValue || 0), 0);
    expect(totalUsd).toBeCloseTo(425, 2); // 300 trading + 50 funding + 75 on-chain earn
    expect(balances.find(b => b.id === 'key-okx-1-EARN-USDT')?.amount).toBeCloseTo(75, 6);
  });
});
