import fs from 'fs';
import path from 'path';

/**
 * Realistic Mock Data Generator for Crypto Portfolio Manager
 * Covers all implemented features, schemas, filters, and analytical engines:
 *  - Accounts (accounts.json): 9 accounts across Bybit, Bitget, OKX with accountType (uta/classic), environment, bybitRegion
 *  - Balances (balances.json): wallet-origin tagged IDs (UNIFIED, FUNDING, SPOT, EARN, USDT-FUTURES, COIN-FUTURES, USDC-FUTURES),
 *    OKX dual-wallet tagging, accurate coin-unit raw.equity & USD raw.usdValue, synced unrealizedPnl from open positions
 *  - Open Positions (positions.json): Hedge Pro showcase positions (100% BTC hedge, 50% ETH hedge, overexposed SOL long,
 *    50% BTC OKX hedge) + PERP, INVERSE, SPOT, FUTURES, and OPTION instruments with tpMode/slMode and account metadata
 *  - Closed Positions History (history.json): 350+ trades spanning today, 7d, 14d, 30d, 90d, 180d, 365d with ~62% win rate,
 *    PERP/INVERSE/FUTURES/OPTION, exchange-accurate symbol formats & raw metadata (productType/category/instType)
 *  - Orders (orders.json): ALL statuses (NEW, PARTIALLY_FILLED, FILLED, CANCELLED, UNTRIGGERED, TRIGGERED, REJECTED),
 *    ALL types (LIMIT, MARKET, TP, SL, CONDITIONAL, TRAILING_STOP, OCO), ALL categories (PERP, INVERSE, SPOT, FUTURES, OPTION),
 *    executionScope, closeFraction, tpTriggerPrice/slTriggerPrice/tpOrderPrice/slOrderPrice, isPositionTpsl, parentOrderId,
 *    feeCurrency, exchange-accurate fee signs (Bybit positive cost, Bitget/OKX negative cost), inverse value semantics,
 *    and linked open orders for Trade Projections Models 1-4 (including a standalone PENDING group)
 *  - Bills History (bills.json): deposit, withdrawal, funding, fee, transfer spanning 0..90d
 *  - Funding Fees (funding.json): decimal rates (matching FundingDashboard/KpiRankingList x100 formatting),
 *    negative & positive rates across USDT-M, COIN-M, USDC-M on all 3 exchanges with matching open-position symbols
 *  - Exchange Transactions (bybit/bitget/okx-transactions.json): ALL 9 universal types (TRADE, FUNDING_FEE, TRANSFER_IN,
 *    TRANSFER_OUT, LIQUIDATION, INTEREST, REWARDS, DELIVERY, OTHERS), ALL categories per exchange, spanning 0..365d
 *    with high density in recent 0..30d and realistic Coin-M tradePrice anchors for Hedge Performance
 */

const exchanges = ['bybit', 'bitget', 'okx'];
const ACCOUNTS_PER_EXCHANGE = 3;

// Base market price references
const PRICE_MAP = {
  BTC: 68450.0,
  ETH: 3420.0,
  SOL: 182.5,
  LINK: 18.4,
  AVAX: 32.8,
  DOGE: 0.158,
  XRP: 0.625,
  USDT: 1.0,
  USDC: 1.0,
};

// Standard symbol definitions (Bybit/Bitget style; converted via formatSymbolForExchange for OKX)
const SYMBOL_CONFIGS = [
  { symbol: 'BTCUSDT', okxSymbol: 'BTC-USDT-SWAP', baseCoin: 'BTC', quoteCoin: 'USDT', ccy: 'USDT', instType: 'PERP', perpType: 'USDT-M', price: 68450.0 },
  { symbol: 'ETHUSDT', okxSymbol: 'ETH-USDT-SWAP', baseCoin: 'ETH', quoteCoin: 'USDT', ccy: 'USDT', instType: 'PERP', perpType: 'USDT-M', price: 3420.0 },
  { symbol: 'SOLUSDT', okxSymbol: 'SOL-USDT-SWAP', baseCoin: 'SOL', quoteCoin: 'USDT', ccy: 'USDT', instType: 'PERP', perpType: 'USDT-M', price: 182.5 },
  { symbol: 'LINKUSDT', okxSymbol: 'LINK-USDT-SWAP', baseCoin: 'LINK', quoteCoin: 'USDT', ccy: 'USDT', instType: 'PERP', perpType: 'USDT-M', price: 18.4 },
  { symbol: 'AVAXUSDT', okxSymbol: 'AVAX-USDT-SWAP', baseCoin: 'AVAX', quoteCoin: 'USDT', ccy: 'USDT', instType: 'PERP', perpType: 'USDT-M', price: 32.8 },
  { symbol: 'DOGEUSDT', okxSymbol: 'DOGE-USDT-SWAP', baseCoin: 'DOGE', quoteCoin: 'USDT', ccy: 'USDT', instType: 'PERP', perpType: 'USDT-M', price: 0.158 },
  { symbol: 'XRPUSDT', okxSymbol: 'XRP-USDT-SWAP', baseCoin: 'XRP', quoteCoin: 'USDT', ccy: 'USDT', instType: 'PERP', perpType: 'USDT-M', price: 0.625 },
  { symbol: 'BTCUSD', okxSymbol: 'BTC-USD-SWAP', baseCoin: 'BTC', quoteCoin: 'USD', ccy: 'BTC', instType: 'INVERSE', perpType: 'COIN-M', price: 68450.0 },
  { symbol: 'ETHUSD', okxSymbol: 'ETH-USD-SWAP', baseCoin: 'ETH', quoteCoin: 'USD', ccy: 'ETH', instType: 'INVERSE', perpType: 'COIN-M', price: 3420.0 },
  { symbol: 'SOLUSD', okxSymbol: 'SOL-USD-SWAP', baseCoin: 'SOL', quoteCoin: 'USD', ccy: 'SOL', instType: 'INVERSE', perpType: 'COIN-M', price: 182.5 },
  { symbol: 'LINKUSD', okxSymbol: 'LINK-USD-SWAP', baseCoin: 'LINK', quoteCoin: 'USD', ccy: 'LINK', instType: 'INVERSE', perpType: 'COIN-M', price: 18.4 },
  { symbol: 'BTCUSDC', okxSymbol: 'BTC-USDC-SWAP', baseCoin: 'BTC', quoteCoin: 'USDC', ccy: 'USDC', instType: 'PERP', perpType: 'USDC-M', price: 68450.0 },
  { symbol: 'ETHUSDC', okxSymbol: 'ETH-USDC-SWAP', baseCoin: 'ETH', quoteCoin: 'USDC', ccy: 'USDC', instType: 'PERP', perpType: 'USDC-M', price: 3420.0 },
  { symbol: 'SOLUSDC', okxSymbol: 'SOL-USDC-SWAP', baseCoin: 'SOL', quoteCoin: 'USDC', ccy: 'USDC', instType: 'PERP', perpType: 'USDC-M', price: 182.5 },
];

const EXTRA_INSTRUMENT_CONFIGS = [
  { symbol: 'BTCUSDT_270326', okxSymbol: 'BTC-USDT-270326', baseCoin: 'BTC', quoteCoin: 'USDT', ccy: 'USDT', instType: 'FUTURES', perpType: 'USDT-M', price: 69150.0 },
  { symbol: 'ETHUSD_270326', okxSymbol: 'ETH-USD-270326', baseCoin: 'ETH', quoteCoin: 'USD', ccy: 'ETH', instType: 'FUTURES', perpType: 'COIN-M', price: 3465.0 },
  { symbol: 'BTCUSDT_C75000', okxSymbol: 'BTC-USD-270326-75000-C', baseCoin: 'BTC', quoteCoin: 'USD', ccy: 'BTC', instType: 'OPTION', perpType: 'OPTION', price: 2150.0 },
  { symbol: 'ETHUSDT_P3000', okxSymbol: 'ETH-USD-270326-3000-P', baseCoin: 'ETH', quoteCoin: 'USD', ccy: 'ETH', instType: 'OPTION', perpType: 'OPTION', price: 145.0 },
  { symbol: 'BTCUSDT', okxSymbol: 'BTC-USDT', baseCoin: 'BTC', quoteCoin: 'USDT', ccy: 'USDT', instType: 'SPOT', perpType: 'SPOT', price: 68450.0 },
  { symbol: 'SOLUSDT', okxSymbol: 'SOL-USDT', baseCoin: 'SOL', quoteCoin: 'USDT', ccy: 'USDT', instType: 'SPOT', perpType: 'SPOT', price: 182.5 },
];

const ALL_CONFIGS = [...SYMBOL_CONFIGS, ...EXTRA_INSTRUMENT_CONFIGS];

const formatSymbolForExchange = (exchange, conf) => (
  exchange === 'okx' ? (conf.okxSymbol || conf.symbol) : conf.symbol
);

const randomItem = (arr) => arr[Math.floor(Math.random() * arr.length)];
const randomNum = (min, max) => min + Math.random() * (max - min);
const randomInt = (min, max) => Math.floor(randomNum(min, max));
const round = (num, decimals = 4) => {
  const factor = Math.pow(10, decimals);
  return Math.round(num * factor) / factor;
};

// Weighted random selection from buckets with { weight }
const pickWeighted = (buckets) => {
  const total = buckets.reduce((s, b) => s + b.weight, 0);
  let r = Math.random() * total;
  for (const b of buckets) {
    r -= b.weight;
    if (r <= 0) return b;
  }
  return buckets[0];
};

// Canonical exchange raw fee convention (src/utils/feeSign.ts):
// Bybit returns positive costs; Bitget & OKX return negative costs.
const signedFeeForExchange = (exchange, absCost) => (
  exchange === 'bybit' ? absCost : -absCost
);

function generate() {
  const now = Date.now();
  const DAY = 24 * 60 * 60 * 1000;

  const accounts = [];
  const balances = [];
  const positions = [];
  const history = [];
  const orders = [];
  const fundingSummaries = [];
  const bybitTransactions = [];
  const bitgetTransactions = [];
  const okxTransactions = [];
  const bills = [];

  let posIdCounter = 1;
  let histIdCounter = 1;
  let orderIdCounter = 1;
  let billIdCounter = 1;
  let txIdCounter = 1;

  // Build 9 accounts across 3 exchanges with rich metadata
  const accountMeta = {
    'mocked-data-bybit-1': { accountType: 'uta', environment: 'mainnet', bybitRegion: 'global' },
    'mocked-data-bybit-2': { accountType: 'uta', environment: 'mainnet', bybitRegion: 'brazil' },
    'mocked-data-bybit-3': { accountType: 'uta', environment: 'testnet', bybitRegion: 'brazil_int' },
    'mocked-data-bitget-1': { accountType: 'uta', environment: 'mainnet' },
    'mocked-data-bitget-2': { accountType: 'classic', environment: 'mainnet' },
    'mocked-data-bitget-3': { accountType: 'uta', environment: 'mainnet' },
    'mocked-data-okx-1': { accountType: 'uta', environment: 'mainnet' },
    'mocked-data-okx-2': { accountType: 'uta', environment: 'mainnet' },
    'mocked-data-okx-3': { accountType: 'classic', environment: 'mainnet' },
  };

  exchanges.forEach(exchange => {
    for (let i = 1; i <= ACCOUNTS_PER_EXCHANGE; i++) {
      const connectionId = `mocked-data-${exchange}-${i}`;
      const label = `Mock ${exchange.toUpperCase()} ${i}`;
      const meta = accountMeta[connectionId] || {};
      accounts.push({
        connectionId,
        exchange,
        label,
        ...meta,
      });
    }
  });

  const getAcc = (connectionId) => accounts.find(a => a.connectionId === connectionId);
  const accMetaFields = (acc) => ({
    accountType: acc.accountType,
    ...(acc.environment ? { environment: acc.environment } : {}),
    ...(acc.bybitRegion ? { bybitRegion: acc.bybitRegion } : {}),
  });

  // 1. GENERATE OPEN POSITIONS (before balances so wallet unrealizedPnl & raw.equity stay consistent)
  // Showcase positions for Hedge Pro:
  // Bybit 1: 100% BTC hedge (1.0 BTC balance @ 68,450 => Short $68,450 on BTCUSD)
  const bybit1 = getAcc('mocked-data-bybit-1');
  positions.push({
    id: `pos-${posIdCounter++}`,
    connectionId: bybit1.connectionId,
    exchange: 'bybit',
    label: bybit1.label,
    ...accMetaFields(bybit1),
    symbol: 'BTCUSD',
    baseCoin: 'BTC',
    quoteCoin: 'USD',
    ccy: 'BTC',
    side: 'short',
    size: 68450,
    notionalUsd: 68450,
    entryPrice: 68000,
    markPrice: 68450,
    unrealizedPnl: round(68450 * (1 / 68450 - 1 / 68000), 6),
    realizedPnl: 0.0012,
    closedPnl: 0.001,
    leverage: 10,
    marginMode: 'cross',
    positionMode: 'hedge',
    margin: round(68450 / (68450 * 10), 4),
    maintenanceMargin: round(68450 * 0.005 / 68450, 6),
    marginRatio: 0.5,
    liquidationPrice: 74800,
    breakEvenPrice: 67950,
    roe: -0.66,
    tp: 62000,
    sl: 73000,
    tpMode: 'partial',
    slMode: 'full',
    instrumentType: 'INVERSE',
    accumulatedFunding: '0.00045',
    accumulatedTradingFee: '-0.00015',
    raw: { mockData: true, instType: 'inverse', category: 'inverse' },
  });

  // Bybit 1: Additional PERP position (ETHUSDT long)
  positions.push({
    id: `pos-${posIdCounter++}`,
    connectionId: bybit1.connectionId,
    exchange: 'bybit',
    label: bybit1.label,
    ...accMetaFields(bybit1),
    symbol: 'ETHUSDT',
    baseCoin: 'ETH',
    quoteCoin: 'USDT',
    ccy: 'USDT',
    side: 'long',
    size: 5.0,
    notionalUsd: round(5.0 * 3420.0, 2),
    entryPrice: 3350.0,
    markPrice: 3420.0,
    unrealizedPnl: round((3420.0 - 3350.0) * 5.0, 2),
    realizedPnl: 12.5,
    closedPnl: 10.0,
    leverage: 10,
    marginMode: 'cross',
    positionMode: 'one_way',
    margin: round((3420.0 * 5.0) / 10, 2),
    maintenanceMargin: round(3420.0 * 5.0 * 0.01, 2),
    marginRatio: 1.0,
    liquidationPrice: 3045.0,
    breakEvenPrice: 3352.0,
    roe: round((350.0 / 1710.0) * 100, 2),
    tp: 3650.0,
    sl: 3200.0,
    tpMode: 'partial',
    slMode: 'full',
    instrumentType: 'PERP',
    accumulatedFunding: '2.40',
    accumulatedTradingFee: '-1.85',
    raw: { mockData: true, instType: 'linear', category: 'linear' },
  });

  // Bitget 1 (UTA): 50% ETH hedge (4.0 ETH balance => Short 2.0 ETH @ 3,420 => $6,840 protected)
  const bitget1 = getAcc('mocked-data-bitget-1');
  positions.push({
    id: `pos-${posIdCounter++}`,
    connectionId: bitget1.connectionId,
    exchange: 'bitget',
    label: bitget1.label,
    ...accMetaFields(bitget1),
    symbol: 'ETHUSD',
    baseCoin: 'ETH',
    quoteCoin: 'USD',
    ccy: 'ETH',
    side: 'short',
    size: 2.0,
    notionalUsd: round(2.0 * 3420.0, 2),
    entryPrice: 3400.0,
    markPrice: 3420.0,
    unrealizedPnl: round(2.0 * (3400.0 - 3420.0) / 3420.0, 6),
    realizedPnl: 0.005,
    closedPnl: 0.004,
    leverage: 5,
    marginMode: 'cross',
    positionMode: 'hedge',
    margin: round(2.0 / 5, 4),
    maintenanceMargin: 0.02,
    marginRatio: 1.0,
    liquidationPrice: 4080.0,
    breakEvenPrice: 3395.0,
    roe: -1.47,
    tp: 3100.0,
    sl: 3700.0,
    tpMode: 'full',
    slMode: 'full',
    instrumentType: 'INVERSE',
    accumulatedFunding: '0.0012',
    accumulatedTradingFee: '-0.0008',
    raw: { mockData: true, instType: 'COIN-FUTURES', productType: 'COIN-FUTURES' },
  });

  // Bitget 1: Additional SOL PERP
  positions.push({
    id: `pos-${posIdCounter++}`,
    connectionId: bitget1.connectionId,
    exchange: 'bitget',
    label: bitget1.label,
    ...accMetaFields(bitget1),
    symbol: 'SOLUSDT',
    baseCoin: 'SOL',
    quoteCoin: 'USDT',
    ccy: 'USDT',
    side: 'long',
    size: 40.0,
    notionalUsd: round(40.0 * 182.5, 2),
    entryPrice: 176.0,
    markPrice: 182.5,
    unrealizedPnl: round((182.5 - 176.0) * 40.0, 2),
    realizedPnl: 8.0,
    closedPnl: 6.5,
    leverage: 10,
    marginMode: 'isolated',
    positionMode: 'one_way',
    margin: round((182.5 * 40.0) / 10, 2),
    maintenanceMargin: round(182.5 * 40.0 * 0.015, 2),
    marginRatio: 1.5,
    liquidationPrice: 160.0,
    breakEvenPrice: 176.2,
    roe: round((260.0 / 730.0) * 100, 2),
    tp: 205.0,
    sl: 168.0,
    tpMode: 'partial',
    slMode: 'partial',
    instrumentType: 'PERP',
    accumulatedFunding: '1.20',
    accumulatedTradingFee: '-0.95',
    raw: { mockData: true, instType: 'USDT-FUTURES', productType: 'USDT-FUTURES' },
  });

  // OKX 1: Unhedged / Leveraged SOL Long (40 SOL balance => Long $7,300 on SOL-USD-SWAP => Overexposed!)
  const okx1 = getAcc('mocked-data-okx-1');
  positions.push({
    id: `pos-${posIdCounter++}`,
    connectionId: okx1.connectionId,
    exchange: 'okx',
    label: okx1.label,
    ...accMetaFields(okx1),
    symbol: 'SOL-USD-SWAP',
    baseCoin: 'SOL',
    quoteCoin: 'USD',
    ccy: 'SOL',
    side: 'long',
    size: 7300,
    notionalUsd: 7300,
    entryPrice: 178.0,
    markPrice: 182.5,
    unrealizedPnl: round(7300 * (1 / 178.0 - 1 / 182.5), 6),
    realizedPnl: 0.15,
    closedPnl: 0.12,
    leverage: 5,
    marginMode: 'cross',
    positionMode: 'hedge',
    margin: round(7300 / (182.5 * 5), 4),
    maintenanceMargin: 0.4,
    marginRatio: 1.2,
    liquidationPrice: 145.0,
    breakEvenPrice: 178.3,
    roe: 6.32,
    tp: 215.0,
    sl: 165.0,
    tpMode: 'partial',
    slMode: 'full',
    instrumentType: 'INVERSE',
    accumulatedFunding: '0.045',
    accumulatedTradingFee: '-0.025',
    raw: { mockData: true, instType: 'SWAP' },
  });

  // OKX 1: 50% BTC Hedge (0.5 BTC balance @ 68,450 => Short $17,112 on BTC-USD-SWAP)
  positions.push({
    id: `pos-${posIdCounter++}`,
    connectionId: okx1.connectionId,
    exchange: 'okx',
    label: okx1.label,
    ...accMetaFields(okx1),
    symbol: 'BTC-USD-SWAP',
    baseCoin: 'BTC',
    quoteCoin: 'USD',
    ccy: 'BTC',
    side: 'short',
    size: 17112,
    notionalUsd: 17112,
    entryPrice: 68800,
    markPrice: 68450,
    unrealizedPnl: round(17112 * (1 / 68450 - 1 / 68800), 6),
    realizedPnl: 0.002,
    closedPnl: 0.0018,
    leverage: 10,
    marginMode: 'cross',
    positionMode: 'hedge',
    margin: round(17112 / (68450 * 10), 4),
    maintenanceMargin: 0.0015,
    marginRatio: 0.6,
    liquidationPrice: 75200,
    breakEvenPrice: 68750,
    roe: 2.54,
    tp: 63000,
    sl: 72000,
    tpMode: 'full',
    slMode: 'full',
    instrumentType: 'INVERSE',
    accumulatedFunding: '0.0002',
    accumulatedTradingFee: '-0.0001',
    raw: { mockData: true, instType: 'SWAP' },
  });

  // Showcase FUTURES (expiring delivery) & OPTION positions across secondary accounts
  const bybit2 = getAcc('mocked-data-bybit-2');
  positions.push({
    id: `pos-${posIdCounter++}`,
    connectionId: bybit2.connectionId,
    exchange: 'bybit',
    label: bybit2.label,
    ...accMetaFields(bybit2),
    symbol: 'BTCUSDT_270326',
    baseCoin: 'BTC',
    quoteCoin: 'USDT',
    ccy: 'USDT',
    side: 'long',
    size: 0.25,
    notionalUsd: round(0.25 * 69150, 2),
    entryPrice: 68600,
    markPrice: 69150,
    unrealizedPnl: round((69150 - 68600) * 0.25, 2),
    realizedPnl: 0,
    closedPnl: 0,
    leverage: 5,
    marginMode: 'isolated',
    positionMode: 'one_way',
    margin: round((0.25 * 69150) / 5, 2),
    maintenanceMargin: round(0.25 * 69150 * 0.01, 2),
    marginRatio: 0.8,
    liquidationPrice: 55400,
    breakEvenPrice: 68650,
    roe: round(((69150 - 68600) * 0.25) / ((0.25 * 69150) / 5) * 100, 2),
    tp: 76000,
    sl: 64500,
    tpMode: 'full',
    slMode: 'full',
    instrumentType: 'FUTURES',
    accumulatedFunding: '0',
    accumulatedTradingFee: '-4.25',
    raw: { mockData: true, instType: 'linear', category: 'linear' },
  });

  const okx2 = getAcc('mocked-data-okx-2');
  positions.push({
    id: `pos-${posIdCounter++}`,
    connectionId: okx2.connectionId,
    exchange: 'okx',
    label: okx2.label,
    ...accMetaFields(okx2),
    symbol: 'BTC-USD-270326-75000-C',
    baseCoin: 'BTC',
    quoteCoin: 'USD',
    ccy: 'BTC',
    side: 'long',
    size: 2,
    notionalUsd: round(2 * 2150, 2),
    entryPrice: 1850,
    markPrice: 2150,
    unrealizedPnl: round(((2150 - 1850) * 2) / 68450, 6),
    realizedPnl: 0,
    closedPnl: 0,
    leverage: 1,
    marginMode: 'isolated',
    positionMode: 'net',
    margin: round((2 * 1850) / 68450, 6),
    maintenanceMargin: 0,
    marginRatio: 0,
    liquidationPrice: 0,
    breakEvenPrice: 76850,
    roe: 16.22,
    tp: 4500,
    sl: 900,
    tpMode: 'partial',
    slMode: 'full',
    instrumentType: 'OPTION',
    accumulatedFunding: '0',
    accumulatedTradingFee: '-0.0004',
    raw: { mockData: true, instType: 'OPTION' },
  });

  // Additional realistic open positions across all accounts
  const openPositionsPool = [
    { symbol: 'BTCUSDT', side: 'long', sizeRange: [0.2, 1.2], lev: 20 },
    { symbol: 'BTCUSDT', side: 'short', sizeRange: [0.1, 0.7], lev: 15 },
    { symbol: 'ETHUSDT', side: 'long', sizeRange: [3.0, 12.0], lev: 10 },
    { symbol: 'ETHUSDT', side: 'short', sizeRange: [2.0, 8.0], lev: 10 },
    { symbol: 'SOLUSDT', side: 'long', sizeRange: [25.0, 100.0], lev: 10 },
    { symbol: 'SOLUSDT', side: 'short', sizeRange: [15.0, 70.0], lev: 10 },
    { symbol: 'LINKUSDT', side: 'long', sizeRange: [150.0, 700.0], lev: 5 },
    { symbol: 'AVAXUSDT', side: 'long', sizeRange: [80.0, 350.0], lev: 5 },
    { symbol: 'DOGEUSDT', side: 'long', sizeRange: [10000, 45000], lev: 10 },
    { symbol: 'XRPUSDT', side: 'short', sizeRange: [2000, 9000], lev: 10 },
    { symbol: 'BTCUSD', side: 'short', sizeRange: [10000, 35000], lev: 10 },
    { symbol: 'ETHUSD', side: 'short', sizeRange: [5000, 18000], lev: 10 },
    { symbol: 'LINKUSD', side: 'short', sizeRange: [2000, 7500], lev: 5 },
    { symbol: 'BTCUSDC', side: 'long', sizeRange: [0.1, 0.4], lev: 10 },
    { symbol: 'ETHUSDC', side: 'long', sizeRange: [1.0, 4.5], lev: 10 },
  ];

  accounts.forEach(acc => {
    const numPositions = randomInt(4, 7);
    const usedSymbols = new Set(positions.filter(p => p.connectionId === acc.connectionId).map(p => p.symbol));

    for (let j = 0; j < numPositions; j++) {
      const template = randomItem(openPositionsPool);
      const conf = SYMBOL_CONFIGS.find(s => s.symbol === template.symbol) || SYMBOL_CONFIGS[0];
      const symbol = formatSymbolForExchange(acc.exchange, conf);
      if (usedSymbols.has(symbol)) continue;
      usedSymbols.add(symbol);

      const basePrice = conf.price;
      const entryPrice = round(basePrice * randomNum(0.97, 1.03), conf.price < 1 ? 4 : 2);
      const markPrice = basePrice;
      const side = template.side;
      const leverage = template.lev;

      const rawSize = randomNum(template.sizeRange[0], template.sizeRange[1]);
      let size = conf.price < 1 ? Math.round(rawSize) : round(rawSize, conf.price > 1000 ? 3 : 2);
      let notionalUsd = 0;
      let unrealizedPnl = 0;
      let margin = 0;

      if (conf.instType === 'INVERSE') {
        if (acc.exchange === 'bitget') {
          const coinSize = round(rawSize / basePrice, 4);
          size = coinSize;
          notionalUsd = round(coinSize * markPrice, 2);
          margin = round(coinSize / leverage, 4);
          unrealizedPnl = side === 'long'
            ? round(coinSize * (markPrice - entryPrice) / markPrice, 6)
            : round(coinSize * (entryPrice - markPrice) / markPrice, 6);
        } else {
          notionalUsd = Math.round(rawSize);
          size = notionalUsd;
          margin = round(notionalUsd / (markPrice * leverage), 6);
          unrealizedPnl = side === 'long'
            ? round(notionalUsd * (1 / entryPrice - 1 / markPrice), 6)
            : round(notionalUsd * (1 / markPrice - 1 / entryPrice), 6);
        }
      } else {
        notionalUsd = round(size * markPrice, 2);
        margin = round(notionalUsd / leverage, 2);
        unrealizedPnl = side === 'long'
          ? round((markPrice - entryPrice) * size, 2)
          : round((entryPrice - markPrice) * size, 2);
      }

      const pnlUsd = conf.instType === 'INVERSE' ? unrealizedPnl * markPrice : unrealizedPnl;
      const marginUsd = conf.instType === 'INVERSE' ? margin * markPrice : margin;
      const roe = marginUsd > 0 ? round((pnlUsd / marginUsd) * 100, 2) : 0;

      const liqMultiplier = side === 'long' ? (1 - 0.9 / leverage) : (1 + 0.9 / leverage);
      const liquidationPrice = round(entryPrice * liqMultiplier, conf.price < 1 ? 4 : 2);
      const breakEvenPrice = round(entryPrice * (side === 'long' ? 1.0006 : 0.9994), conf.price < 1 ? 4 : 2);

      let rawMeta;
      if (acc.exchange === 'bitget') {
        const productType = conf.instType === 'INVERSE'
          ? 'COIN-FUTURES'
          : (conf.perpType === 'USDC-M' ? 'USDC-FUTURES' : 'USDT-FUTURES');
        rawMeta = { mockData: true, instType: productType, productType, marginCoin: conf.ccy };
      } else if (acc.exchange === 'okx') {
        rawMeta = { mockData: true, instType: 'SWAP', mgnMode: 'cross' };
      } else {
        const cat = conf.instType === 'INVERSE' ? 'inverse' : 'linear';
        rawMeta = { mockData: true, instType: cat, category: cat };
      }

      positions.push({
        id: `pos-${posIdCounter++}`,
        connectionId: acc.connectionId,
        exchange: acc.exchange,
        label: acc.label,
        ...accMetaFields(acc),
        symbol,
        baseCoin: conf.baseCoin,
        quoteCoin: conf.quoteCoin,
        ccy: conf.ccy,
        side,
        size,
        notionalUsd,
        entryPrice,
        markPrice,
        unrealizedPnl,
        realizedPnl: round(randomNum(-10, 40), 2),
        closedPnl: round(randomNum(-12, 38), 2),
        leverage,
        marginMode: randomItem(['cross', 'isolated']),
        positionMode: randomItem(['hedge', 'one_way']),
        margin,
        maintenanceMargin: round(margin * 0.1, 4),
        marginRatio: round(randomNum(0.5, 3.5), 2),
        liquidationPrice,
        breakEvenPrice,
        roe,
        tp: side === 'long' ? round(entryPrice * 1.15, conf.price < 1 ? 4 : 2) : round(entryPrice * 0.85, conf.price < 1 ? 4 : 2),
        sl: side === 'long' ? round(entryPrice * 0.92, conf.price < 1 ? 4 : 2) : round(entryPrice * 1.08, conf.price < 1 ? 4 : 2),
        tpMode: randomItem(['full', 'partial']),
        slMode: randomItem(['full', 'partial']),
        instrumentType: conf.instType,
        accumulatedFunding: round(randomNum(-2, 5), 4).toString(),
        accumulatedTradingFee: round(randomNum(-3, -0.2), 4).toString(),
        raw: rawMeta,
      });
    }
  });

  // 2. GENERATE BALANCES with wallet-origin tagged IDs (incl. OKX dual-wallet UNIFIED + FUNDING)
  // Exact total allocations per account preserve Hedge Pro showcase scenarios.
  const walletAllocations = {
    'mocked-data-bybit-1': [
      { origin: 'UNIFIED', ccy: 'USDT', amount: 20000 },
      { origin: 'FUNDING', ccy: 'USDT', amount: 5000 },
      { origin: 'EARN', ccy: 'USDC', amount: 5000 },
      { origin: 'UNIFIED', ccy: 'BTC', amount: 1.0 },     // 100% BTC hedge showcase
      { origin: 'UNIFIED', ccy: 'ETH', amount: 3.5 },
      { origin: 'FUNDING', ccy: 'SOL', amount: 25.0 },
      { origin: 'SPOT', ccy: 'LINK', amount: 200.0 },
    ],
    'mocked-data-bybit-2': [
      { origin: 'UNIFIED', ccy: 'USDT', amount: 32000 },
      { origin: 'EARN', ccy: 'USDT', amount: 10000 },
      { origin: 'UNIFIED', ccy: 'USDC', amount: 12000 },
      { origin: 'UNIFIED', ccy: 'BTC', amount: 0.65 },
      { origin: 'UNIFIED', ccy: 'ETH', amount: 6.0 },
      { origin: 'SPOT', ccy: 'SOL', amount: 60.0 },
      { origin: 'FUNDING', ccy: 'LINK', amount: 450.0 },
    ],
    'mocked-data-bybit-3': [
      { origin: 'UNIFIED', ccy: 'USDT', amount: 15000 },
      { origin: 'FUNDING', ccy: 'USDC', amount: 2000 },
      { origin: 'UNIFIED', ccy: 'BTC', amount: 0.35 },
      { origin: 'UNIFIED', ccy: 'ETH', amount: 2.0 },
      { origin: 'UNIFIED', ccy: 'SOL', amount: 30.0 },
      { origin: 'SPOT', ccy: 'LINK', amount: 150.0 },
    ],
    'mocked-data-bitget-1': [
      { origin: 'USDT-FUTURES', ccy: 'USDT', amount: 14000 },
      { origin: 'EARN', ccy: 'USDT', amount: 4000 },
      { origin: 'USDC-FUTURES', ccy: 'USDC', amount: 4000 },
      { origin: 'COIN-FUTURES', ccy: 'BTC', amount: 0.5 },
      { origin: 'COIN-FUTURES', ccy: 'ETH', amount: 4.0 }, // 50% ETH hedge showcase
      { origin: 'SPOT', ccy: 'SOL', amount: 45.0 },
      { origin: 'SPOT', ccy: 'LINK', amount: 300.0 },
    ],
    'mocked-data-bitget-2': [
      { origin: 'USDT-FUTURES', ccy: 'USDT', amount: 22000 },
      { origin: 'SPOT', ccy: 'USDT', amount: 10000 },
      { origin: 'USDC-FUTURES', ccy: 'USDC', amount: 8000 },
      { origin: 'COIN-FUTURES', ccy: 'BTC', amount: 0.8 },
      { origin: 'COIN-FUTURES', ccy: 'ETH', amount: 5.5 },
      { origin: 'SPOT', ccy: 'SOL', amount: 70.0 },
      { origin: 'EARN', ccy: 'LINK', amount: 500.0 },
    ],
    'mocked-data-bitget-3': [
      { origin: 'USDT-FUTURES', ccy: 'USDT', amount: 12000 },
      { origin: 'USDC-FUTURES', ccy: 'USDC', amount: 3000 },
      { origin: 'COIN-FUTURES', ccy: 'BTC', amount: 0.25 },
      { origin: 'COIN-FUTURES', ccy: 'ETH', amount: 1.5 },
      { origin: 'SPOT', ccy: 'SOL', amount: 20.0 },
      { origin: 'SPOT', ccy: 'LINK', amount: 100.0 },
    ],
    // OKX dual-wallet tagging: UNIFIED (trading) + FUNDING
    'mocked-data-okx-1': [
      { origin: 'UNIFIED', ccy: 'USDT', amount: 20000 },
      { origin: 'FUNDING', ccy: 'USDT', amount: 8000 },
      { origin: 'FUNDING', ccy: 'USDC', amount: 6000 },
      { origin: 'UNIFIED', ccy: 'BTC', amount: 0.5 },      // 50% BTC hedge showcase
      { origin: 'UNIFIED', ccy: 'ETH', amount: 2.0 },
      { origin: 'FUNDING', ccy: 'ETH', amount: 1.0 },
      { origin: 'UNIFIED', ccy: 'SOL', amount: 40.0 },     // SOL long overexposed showcase
      { origin: 'FUNDING', ccy: 'LINK', amount: 250.0 },
    ],
    'mocked-data-okx-2': [
      { origin: 'UNIFIED', ccy: 'USDT', amount: 38000 },
      { origin: 'FUNDING', ccy: 'USDT', amount: 12000 },
      { origin: 'UNIFIED', ccy: 'USDC', amount: 10000 },
      { origin: 'FUNDING', ccy: 'USDC', amount: 5000 },
      { origin: 'UNIFIED', ccy: 'BTC', amount: 1.2 },
      { origin: 'UNIFIED', ccy: 'ETH', amount: 6.0 },
      { origin: 'EARN', ccy: 'ETH', amount: 2.0 },
      { origin: 'UNIFIED', ccy: 'SOL', amount: 85.0 },
      { origin: 'FUNDING', ccy: 'LINK', amount: 600.0 },
    ],
    'mocked-data-okx-3': [
      { origin: 'UNIFIED', ccy: 'USDT', amount: 11000 },
      { origin: 'FUNDING', ccy: 'USDT', amount: 5000 },
      { origin: 'FUNDING', ccy: 'USDC', amount: 3500 },
      { origin: 'UNIFIED', ccy: 'BTC', amount: 0.3 },
      { origin: 'UNIFIED', ccy: 'ETH', amount: 2.5 },
      { origin: 'UNIFIED', ccy: 'SOL', amount: 35.0 },
      { origin: 'FUNDING', ccy: 'LINK', amount: 180.0 },
    ],
  };

  // Track which primary wallet receives unrealized PnL per (connectionId, ccy)
  const uPnlByConnCcy = new Map();
  positions.forEach(p => {
    const key = `${p.connectionId}:${(p.ccy || '').toUpperCase()}`;
    uPnlByConnCcy.set(key, (uPnlByConnCcy.get(key) || 0) + (p.unrealizedPnl || 0));
  });

  accounts.forEach(acc => {
    const rows = walletAllocations[acc.connectionId] || [];
    const appliedUPnl = new Set();

    rows.forEach(({ origin, ccy, amount }) => {
      const price = PRICE_MAP[ccy] || 1.0;
      const key = `${acc.connectionId}:${ccy}`;
      const isTradingWallet = ['UNIFIED', 'USDT-FUTURES', 'COIN-FUTURES', 'USDC-FUTURES'].includes(origin);
      const uPnlCoin = (isTradingWallet && !appliedUPnl.has(key)) ? (uPnlByConnCcy.get(key) || 0) : 0;
      if (uPnlCoin !== 0) appliedUPnl.add(key);

      const walletCoin = round(amount, 6);
      const equityCoin = round(Math.max(0, walletCoin + uPnlCoin), 6);
      const usdValue = round(walletCoin * price, 2);
      const equityUsd = round(equityCoin * price, 2);

      // raw.equity is in COIN units (matching useHedgeData.ts!), raw.usdValue is in USD units.
      balances.push({
        id: `${acc.connectionId}-${origin}-${ccy}`,
        connectionId: acc.connectionId,
        exchange: acc.exchange,
        label: acc.label,
        ...accMetaFields(acc),
        ccy,
        amount: walletCoin,
        usdValue,
        walletBalance: walletCoin,
        totalEquity: equityUsd,
        availableMargin: round(equityUsd * 0.82, 2),
        unrealizedPnl: round(uPnlCoin * price, 2),
        raw: {
          mockData: true,
          ccy,
          origin,
          equity: equityCoin,
          eq: equityCoin,
          usdValue: equityUsd,
          eqUsd: equityUsd,
          unrealisedPnl: round(uPnlCoin, 6),
        },
      });
    });
  });

  // 3. GENERATE CLOSED POSITIONS HISTORY (history.json)
  // 35-45 trades per account (~360 total) with weighted coverage across today..365d
  const historyBuckets = [
    { weight: 0.10, minAge: 10 * 60 * 1000, maxAge: DAY },        // Today
    { weight: 0.16, minAge: DAY, maxAge: 7 * DAY },               // 7d
    { weight: 0.14, minAge: 7 * DAY, maxAge: 14 * DAY },          // 14d
    { weight: 0.20, minAge: 14 * DAY, maxAge: 30 * DAY },         // 30d
    { weight: 0.16, minAge: 30 * DAY, maxAge: 90 * DAY },         // 90d
    { weight: 0.14, minAge: 90 * DAY, maxAge: 180 * DAY },        // 180d
    { weight: 0.10, minAge: 180 * DAY, maxAge: 360 * DAY },       // 365d
  ];

  const histPool = [...SYMBOL_CONFIGS, EXTRA_INSTRUMENT_CONFIGS[0], EXTRA_INSTRUMENT_CONFIGS[1], EXTRA_INSTRUMENT_CONFIGS[2]];

  accounts.forEach(acc => {
    const numHistory = randomInt(38, 45);
    for (let j = 0; j < numHistory; j++) {
      const conf = j < 2
        ? EXTRA_INSTRUMENT_CONFIGS[j % 3] // guarantee FUTURES & OPTION coverage per account
        : randomItem(histPool);
      const symbol = formatSymbolForExchange(acc.exchange, conf);
      const side = randomItem(['long', 'short']);
      const isWin = Math.random() < 0.62;
      const leverage = conf.instType === 'OPTION' ? 1 : randomItem([5, 10, 15, 20, 25]);

      const entryPrice = round(conf.price * randomNum(0.92, 1.08), conf.price < 1 ? 4 : 2);
      const pnlPct = isWin ? randomNum(0.015, 0.09) : -randomNum(0.01, 0.05);
      const closePrice = side === 'long'
        ? round(entryPrice * (1 + pnlPct), conf.price < 1 ? 4 : 2)
        : round(entryPrice * (1 - pnlPct), conf.price < 1 ? 4 : 2);

      const sizeRaw = conf.instType === 'OPTION'
        ? randomNum(1, 4)
        : (conf.price > 1000 ? randomNum(0.05, 1.5) : (conf.price > 50 ? randomNum(5, 50) : randomNum(50, 2000)));
      const coinSize = round(sizeRaw, conf.price > 1000 ? 4 : 2);
      const notionalUsd = round(coinSize * entryPrice, 2);

      let realizedPnl = 0;
      let fundingFee = 0;
      let tradingFee = 0;
      let closedPnl = 0;
      let histSize = coinSize;

      if (conf.instType === 'INVERSE') {
        realizedPnl = side === 'long'
          ? round(coinSize * (closePrice - entryPrice) / closePrice, 6)
          : round(coinSize * (entryPrice - closePrice) / closePrice, 6);
        fundingFee = round(randomNum(-0.0005, 0.0012), 6);
        tradingFee = round(-coinSize * 0.0006 * 2, 6);
        closedPnl = round(realizedPnl + fundingFee + tradingFee, 6);
        // Bybit inverse stores contract USD value in size and coin size in raw.cumEntryValue
        if (acc.exchange === 'bybit') {
          histSize = round(notionalUsd, 2);
        }
      } else {
        realizedPnl = side === 'long'
          ? round((closePrice - entryPrice) * coinSize, 2)
          : round((entryPrice - closePrice) * coinSize, 2);
        fundingFee = conf.instType === 'PERP' ? round(randomNum(-1.5, 4.0), 2) : 0;
        tradingFee = round(-notionalUsd * 0.0006 * 2, 2);
        closedPnl = round(realizedPnl + fundingFee + tradingFee, 2);
      }

      const marginUsd = notionalUsd / leverage;
      const pnlUsdForRoi = conf.instType === 'INVERSE' ? realizedPnl * closePrice : realizedPnl;
      const roi = marginUsd > 0 ? round((pnlUsdForRoi / marginUsd) * 100, 2) : 0;

      const bucket = pickWeighted(historyBuckets);
      const closeUpdateTime = Math.floor(now - randomNum(bucket.minAge, bucket.maxAge));
      const durationMs = Math.floor(randomNum(15 * 60 * 1000, 5 * DAY));
      const createdTime = closeUpdateTime - durationMs;
      const marginMode = randomItem(['cross', 'isolated']);

      let rawHist;
      if (acc.exchange === 'bitget') {
        const productType = conf.instType === 'INVERSE'
          ? 'COIN-FUTURES'
          : (conf.perpType === 'USDC-M' ? 'USDC-FUTURES' : 'USDT-FUTURES');
        rawHist = {
          mockData: true,
          leverage: String(leverage),
          marginMode,
          instType: productType,
          productType,
          marginCoin: conf.ccy,
        };
      } else if (acc.exchange === 'bybit') {
        const category = conf.instType === 'INVERSE' ? 'inverse' : (conf.instType === 'OPTION' ? 'option' : 'linear');
        rawHist = {
          mockData: true,
          leverage: String(leverage),
          marginMode,
          instType: conf.perpType,
          category,
          ...(conf.instType === 'INVERSE'
            ? { cumEntryValue: String(coinSize) }
            : { cumEntryValue: String(notionalUsd) }),
        };
      } else {
        const okxInstType = conf.instType === 'FUTURES' ? 'FUTURES' : (conf.instType === 'OPTION' ? 'OPTION' : 'SWAP');
        rawHist = {
          mockData: true,
          lever: String(leverage),
          mgnMode: marginMode,
          instType: okxInstType,
        };
      }

      history.push({
        id: `hist-${histIdCounter++}`,
        connectionId: acc.connectionId,
        exchange: acc.exchange,
        label: acc.label,
        ...accMetaFields(acc),
        symbol,
        baseCoin: conf.baseCoin,
        quoteCoin: conf.quoteCoin,
        ccy: conf.ccy,
        side,
        realizedPnl,
        closedPnl,
        closeUpdateTime,
        createdTime,
        entryPrice,
        closePrice,
        size: histSize,
        notionalUsd,
        fundingFee,
        tradingFee,
        leverage,
        marginMode,
        positionMode: 'hedge',
        roi,
        instrumentType: conf.instType,
        raw: rawHist,
      });
    }
  });

  // 4. GENERATE ORDERS (orders.json)
  // Helper to build exchange-accurate inverse/linear order value & fee semantics
  const buildOrder = (params) => {
    const {
      acc,
      symbol,
      category,
      perpType,
      side,
      positionSide,
      type,
      status,
      price,
      avgPrice,
      coinQty,
      filledCoinQty,
      triggerPrice,
      reduceOnly = false,
      timeInForce = 'GTC',
      createdTime,
      updatedTime,
      leverage = 10,
      marginMode = 'cross',
      executionScope,
      closeFraction,
      tpTriggerPrice,
      slTriggerPrice,
      tpOrderPrice,
      slOrderPrice,
      isPositionTpsl,
      parentOrderId,
      feeCurrency,
    } = params;

    const effPrice = price > 0 ? price : (avgPrice > 0 ? avgPrice : 1);
    const isInverse = category === 'INVERSE';
    const baseNotionalUsd = round(coinQty * effPrice, 2);
    const filledNotionalUsd = round(filledCoinQty * effPrice, 2);
    const displayUsd = filledCoinQty > 0 ? filledNotionalUsd : baseNotionalUsd;

    let qty = coinQty;
    let filledQty = filledCoinQty;
    let value = displayUsd;
    const raw = { mockData: true, instType: perpType };

    if (isInverse) {
      // Contracts expressed in USD across Bybit/Bitget/OKX (OrderRow.tsx & TradeHistory.tsx)
      qty = Math.max(1, Math.round(baseNotionalUsd));
      filledQty = filledCoinQty > 0 ? Math.max(1, Math.round(filledNotionalUsd)) : 0;
      if (acc.exchange === 'bybit') {
        // Bybit inverse: value (cumExecValue) is in COIN units
        value = round(filledCoinQty > 0 ? filledCoinQty : coinQty, 6);
      } else if (acc.exchange === 'bitget') {
        // Bitget inverse: value & raw.quoteVolume in USD
        value = displayUsd;
        raw.quoteVolume = String(displayUsd);
      } else {
        // OKX inverse: value in USD
        value = displayUsd;
      }
    }

    const absFee = filledCoinQty > 0
      ? (isInverse ? round(filledCoinQty * 0.0005, 6) : round(filledNotionalUsd * 0.0005, 4))
      : 0;
    const fees = absFee > 0 ? signedFeeForExchange(acc.exchange, absFee) : 0;
    const resolvedFeeCcy = feeCurrency || (isInverse ? symbol.split('-')[0].replace(/USD.*/, '') : (symbol.includes('USDC') ? 'USDC' : 'USDT'));

    const order = {
      id: `ord-${orderIdCounter++}`,
      exchangeOrderId: `ext-ord-${orderIdCounter}`,
      connectionId: acc.connectionId,
      exchange: acc.exchange,
      label: acc.label,
      ...accMetaFields(acc),
      symbol,
      category,
      side,
      positionSide,
      type,
      status,
      price,
      avgPrice,
      qty,
      filledQty,
      value,
      ...(triggerPrice !== undefined ? { triggerPrice } : {}),
      reduceOnly,
      timeInForce,
      createdTime: Math.floor(createdTime),
      updatedTime: Math.floor(updatedTime),
      fees,
      feeCurrency: resolvedFeeCcy,
      leverage,
      marginMode,
      ...(executionScope !== undefined ? { executionScope } : {}),
      ...(closeFraction !== undefined ? { closeFraction } : {}),
      ...(tpTriggerPrice !== undefined ? { tpTriggerPrice } : {}),
      ...(slTriggerPrice !== undefined ? { slTriggerPrice } : {}),
      ...(tpOrderPrice !== undefined ? { tpOrderPrice } : {}),
      ...(slOrderPrice !== undefined ? { slOrderPrice } : {}),
      ...(isPositionTpsl !== undefined ? { isPositionTpsl } : {}),
      ...(parentOrderId !== undefined ? { parentOrderId } : {}),
      raw,
    };

    orders.push(order);
    return order;
  };

  // 4.1 Linked Open Orders for Trade Projections Models 1-4 (tied directly to showcase positions)
  // Bybit 1 — BTCUSD Short (entry 68,000, mark 68,450, 1.0 BTC short hedge): scaling short + partial TP + full TP + full SL
  const bybitBtcEntry = buildOrder({
    acc: bybit1,
    symbol: 'BTCUSD',
    category: 'INVERSE',
    perpType: 'COIN-M',
    side: 'sell',
    positionSide: 'short',
    type: 'LIMIT',
    status: 'NEW',
    price: 70200,
    avgPrice: 0,
    coinQty: 0.2,
    filledCoinQty: 0,
    tpTriggerPrice: 63500,
    slTriggerPrice: 73800,
    tpOrderPrice: 63450,
    slOrderPrice: 73850,
    createdTime: now - 4 * 3600 * 1000,
    updatedTime: now - 3 * 3600 * 1000,
    leverage: 10,
    feeCurrency: 'BTC',
  });
  buildOrder({
    acc: bybit1,
    symbol: 'BTCUSD',
    category: 'INVERSE',
    perpType: 'COIN-M',
    side: 'buy',
    positionSide: 'short',
    type: 'TAKE_PROFIT',
    status: 'NEW',
    price: 64500,
    avgPrice: 0,
    coinQty: 0.5,
    filledCoinQty: 0,
    triggerPrice: 64600,
    reduceOnly: true,
    executionScope: 'PARTIAL',
    closeFraction: 0.5,
    parentOrderId: bybitBtcEntry.id,
    createdTime: now - 3 * 3600 * 1000,
    updatedTime: now - 2 * 3600 * 1000,
    leverage: 10,
    feeCurrency: 'BTC',
  });
  buildOrder({
    acc: bybit1,
    symbol: 'BTCUSD',
    category: 'INVERSE',
    perpType: 'COIN-M',
    side: 'buy',
    positionSide: 'short',
    type: 'TAKE_PROFIT',
    status: 'NEW',
    price: 62000,
    avgPrice: 0,
    coinQty: 1.0,
    filledCoinQty: 0,
    triggerPrice: 62000,
    reduceOnly: true,
    executionScope: 'FULL_POSITION',
    closeFraction: 1,
    isPositionTpsl: true,
    createdTime: now - 2 * 3600 * 1000,
    updatedTime: now - 90 * 60 * 1000,
    leverage: 10,
    feeCurrency: 'BTC',
  });
  buildOrder({
    acc: bybit1,
    symbol: 'BTCUSD',
    category: 'INVERSE',
    perpType: 'COIN-M',
    side: 'buy',
    positionSide: 'short',
    type: 'STOP_LOSS',
    status: 'NEW',
    price: 73000,
    avgPrice: 0,
    coinQty: 1.0,
    filledCoinQty: 0,
    triggerPrice: 73000,
    reduceOnly: true,
    executionScope: 'FULL_POSITION',
    closeFraction: 1,
    isPositionTpsl: true,
    createdTime: now - 2 * 3600 * 1000,
    updatedTime: now - 90 * 60 * 1000,
    leverage: 10,
    feeCurrency: 'BTC',
  });

  // Bybit 1 — ETHUSDT Long (entry 3,350, mark 3,420, 5.0 ETH): scaling buy + partial TP + partial SL + full SL
  buildOrder({
    acc: bybit1,
    symbol: 'ETHUSDT',
    category: 'PERP',
    perpType: 'USDT-M',
    side: 'buy',
    positionSide: 'long',
    type: 'LIMIT',
    status: 'PARTIALLY_FILLED',
    price: 3320,
    avgPrice: 3320,
    coinQty: 2.0,
    filledCoinQty: 0.8,
    createdTime: now - 6 * 3600 * 1000,
    updatedTime: now - 45 * 60 * 1000,
    leverage: 10,
    feeCurrency: 'USDT',
  });
  buildOrder({
    acc: bybit1,
    symbol: 'ETHUSDT',
    category: 'PERP',
    perpType: 'USDT-M',
    side: 'sell',
    positionSide: 'long',
    type: 'TP',
    status: 'NEW',
    price: 3600,
    avgPrice: 0,
    coinQty: 2.5,
    filledCoinQty: 0,
    triggerPrice: 3590,
    reduceOnly: true,
    executionScope: 'PARTIAL',
    closeFraction: 0.5,
    createdTime: now - 5 * 3600 * 1000,
    updatedTime: now - 4 * 3600 * 1000,
    leverage: 10,
    feeCurrency: 'USDT',
  });
  buildOrder({
    acc: bybit1,
    symbol: 'ETHUSDT',
    category: 'PERP',
    perpType: 'USDT-M',
    side: 'sell',
    positionSide: 'long',
    type: 'SL',
    status: 'NEW',
    price: 3240,
    avgPrice: 0,
    coinQty: 2.5,
    filledCoinQty: 0,
    triggerPrice: 3250,
    reduceOnly: true,
    executionScope: 'PARTIAL',
    closeFraction: 0.5,
    createdTime: now - 5 * 3600 * 1000,
    updatedTime: now - 4 * 3600 * 1000,
    leverage: 10,
    feeCurrency: 'USDT',
  });
  buildOrder({
    acc: bybit1,
    symbol: 'ETHUSDT',
    category: 'PERP',
    perpType: 'USDT-M',
    side: 'sell',
    positionSide: 'long',
    type: 'STOP_LOSS',
    status: 'NEW',
    price: 3180,
    avgPrice: 0,
    coinQty: 5.0,
    filledCoinQty: 0,
    triggerPrice: 3180,
    reduceOnly: true,
    executionScope: 'FULL_POSITION',
    closeFraction: 1,
    isPositionTpsl: true,
    createdTime: now - 5 * 3600 * 1000,
    updatedTime: now - 4 * 3600 * 1000,
    leverage: 10,
    feeCurrency: 'USDT',
  });

  // Bitget 1 — ETHUSD Short (2.0 ETH hedge): partial TP + trailing stop + attached SL
  buildOrder({
    acc: bitget1,
    symbol: 'ETHUSD',
    category: 'INVERSE',
    perpType: 'COIN-M',
    side: 'buy',
    positionSide: 'short',
    type: 'TAKE_PROFIT',
    status: 'NEW',
    price: 3150,
    avgPrice: 0,
    coinQty: 1.0,
    filledCoinQty: 0,
    triggerPrice: 3160,
    reduceOnly: true,
    executionScope: 'PARTIAL',
    closeFraction: 0.5,
    createdTime: now - 8 * 3600 * 1000,
    updatedTime: now - 6 * 3600 * 1000,
    leverage: 5,
    feeCurrency: 'ETH',
  });
  buildOrder({
    acc: bitget1,
    symbol: 'ETHUSD',
    category: 'INVERSE',
    perpType: 'COIN-M',
    side: 'buy',
    positionSide: 'short',
    type: 'TRAILING_STOP',
    status: 'NEW',
    price: 3680,
    avgPrice: 0,
    coinQty: 2.0,
    filledCoinQty: 0,
    triggerPrice: 3680,
    reduceOnly: true,
    executionScope: 'FULL_POSITION',
    closeFraction: 1,
    isPositionTpsl: true,
    createdTime: now - 7 * 3600 * 1000,
    updatedTime: now - 5 * 3600 * 1000,
    leverage: 5,
    feeCurrency: 'ETH',
  });

  // OKX 1 — SOL-USD-SWAP Long: scaling buy + partial TP + full SL
  buildOrder({
    acc: okx1,
    symbol: 'SOL-USD-SWAP',
    category: 'INVERSE',
    perpType: 'COIN-M',
    side: 'buy',
    positionSide: 'long',
    type: 'LIMIT',
    status: 'NEW',
    price: 174,
    avgPrice: 0,
    coinQty: 15,
    filledCoinQty: 0,
    createdTime: now - 10 * 3600 * 1000,
    updatedTime: now - 9 * 3600 * 1000,
    leverage: 5,
    feeCurrency: 'SOL',
  });
  buildOrder({
    acc: okx1,
    symbol: 'SOL-USD-SWAP',
    category: 'INVERSE',
    perpType: 'COIN-M',
    side: 'sell',
    positionSide: 'long',
    type: 'TP',
    status: 'NEW',
    price: 205,
    avgPrice: 0,
    coinQty: 20,
    filledCoinQty: 0,
    triggerPrice: 204,
    reduceOnly: true,
    executionScope: 'PARTIAL',
    closeFraction: 0.5,
    createdTime: now - 9 * 3600 * 1000,
    updatedTime: now - 8 * 3600 * 1000,
    leverage: 5,
    feeCurrency: 'SOL',
  });
  buildOrder({
    acc: okx1,
    symbol: 'SOL-USD-SWAP',
    category: 'INVERSE',
    perpType: 'COIN-M',
    side: 'sell',
    positionSide: 'long',
    type: 'SL',
    status: 'NEW',
    price: 165,
    avgPrice: 0,
    coinQty: 40,
    filledCoinQty: 0,
    triggerPrice: 165,
    reduceOnly: true,
    executionScope: 'FULL_POSITION',
    closeFraction: 1,
    isPositionTpsl: true,
    createdTime: now - 9 * 3600 * 1000,
    updatedTime: now - 8 * 3600 * 1000,
    leverage: 5,
    feeCurrency: 'SOL',
  });

  // Standalone PENDING entry order (no matching open position -> populates PENDING tab in Trade Projections)
  buildOrder({
    acc: bitget1,
    symbol: 'AVAXUSDT',
    category: 'PERP',
    perpType: 'USDT-M',
    side: 'buy',
    positionSide: 'long',
    type: 'OCO',
    status: 'NEW',
    price: 30.5,
    avgPrice: 0,
    coinQty: 120,
    filledCoinQty: 0,
    tpTriggerPrice: 36.8,
    slTriggerPrice: 28.0,
    tpOrderPrice: 36.7,
    slOrderPrice: 27.9,
    createdTime: now - 3 * 3600 * 1000,
    updatedTime: now - 2 * 3600 * 1000,
    leverage: 5,
    feeCurrency: 'USDT',
  });

  // 4.2 General Open & Closed Orders across all 9 accounts
  const orderTypesPool = ['LIMIT', 'LIMIT', 'MARKET', 'TP', 'SL', 'CONDITIONAL', 'TRAILING_STOP', 'OCO'];
  const closedStatusPool = ['FILLED', 'FILLED', 'FILLED', 'FILLED', 'CANCELLED', 'REJECTED', 'TRIGGERED', 'UNTRIGGERED'];
  const orderAgeBuckets = [
    { weight: 0.25, minAge: 15 * 60 * 1000, maxAge: 2 * DAY },
    { weight: 0.25, minAge: 2 * DAY, maxAge: 7 * DAY },
    { weight: 0.25, minAge: 7 * DAY, maxAge: 30 * DAY },
    { weight: 0.15, minAge: 30 * DAY, maxAge: 90 * DAY },
    { weight: 0.10, minAge: 90 * DAY, maxAge: 180 * DAY },
  ];

  accounts.forEach(acc => {
    const numOrders = randomInt(32, 42);
    for (let j = 0; j < numOrders; j++) {
      // Ensure every category (PERP, INVERSE, SPOT, FUTURES, OPTION) appears
      const conf = j < 5
        ? (j === 0 ? SYMBOL_CONFIGS[0]
          : j === 1 ? SYMBOL_CONFIGS[7]
          : j === 2 ? EXTRA_INSTRUMENT_CONFIGS[4]
          : j === 3 ? EXTRA_INSTRUMENT_CONFIGS[0]
          : EXTRA_INSTRUMENT_CONFIGS[2])
        : randomItem(ALL_CONFIGS);
      const symbol = formatSymbolForExchange(acc.exchange, conf);
      const side = randomItem(['buy', 'sell']);
      const type = j < orderTypesPool.length ? orderTypesPool[j] : randomItem(orderTypesPool);
      const isOpen = j < 4;
      const status = isOpen
        ? (Math.random() < 0.25 ? 'PARTIALLY_FILLED' : 'NEW')
        : (j >= 4 && j < 4 + closedStatusPool.length ? closedStatusPool[j - 4] : randomItem(closedStatusPool));

      const priceOffset = isOpen ? (side === 'buy' ? 0.97 : 1.03) : randomNum(0.985, 1.015);
      const price = round(conf.price * priceOffset, conf.price < 1 ? 4 : 2);
      const avgPrice = status === 'FILLED' || status === 'PARTIALLY_FILLED' ? price : 0;

      const qtyRaw = conf.instType === 'OPTION'
        ? randomNum(1, 3)
        : (conf.price > 1000 ? randomNum(0.05, 1.2) : (conf.price > 50 ? randomNum(5, 45) : randomNum(50, 1800)));
      const coinQty = round(qtyRaw, conf.price > 1000 ? 4 : 2);
      const filledCoinQty = status === 'FILLED'
        ? coinQty
        : (status === 'PARTIALLY_FILLED' ? round(coinQty * randomNum(0.2, 0.7), conf.price > 1000 ? 4 : 2) : 0);

      const isTp = type === 'TP';
      const isSl = type === 'SL' || type === 'TRAILING_STOP';
      const hasAttached = type === 'OCO' || (type === 'LIMIT' && Math.random() < 0.2);
      const triggerPrice = (isTp || isSl || type === 'CONDITIONAL')
        ? round(price * (isTp ? (side === 'sell' ? 0.995 : 1.005) : (side === 'sell' ? 1.005 : 0.995)), conf.price < 1 ? 4 : 2)
        : undefined;
      const executionScope = (isTp || isSl)
        ? (Math.random() < 0.5 ? 'FULL_POSITION' : 'PARTIAL')
        : undefined;
      const closeFraction = executionScope === 'FULL_POSITION' ? 1 : (executionScope === 'PARTIAL' ? randomItem([0.25, 0.5, 0.75]) : undefined);
      const tpTriggerPrice = hasAttached ? round(price * (side === 'buy' ? 1.08 : 0.92), conf.price < 1 ? 4 : 2) : undefined;
      const slTriggerPrice = hasAttached ? round(price * (side === 'buy' ? 0.95 : 1.05), conf.price < 1 ? 4 : 2) : undefined;

      const ageBucket = isOpen
        ? { minAge: 10 * 60 * 1000, maxAge: 4 * DAY }
        : pickWeighted(orderAgeBuckets);
      const updatedTime = now - randomNum(ageBucket.minAge, ageBucket.maxAge);
      const createdTime = updatedTime - randomNum(5000, 3600 * 1000);

      buildOrder({
        acc,
        symbol,
        category: conf.instType,
        perpType: conf.perpType,
        side,
        positionSide: randomItem(['long', 'short', 'net']),
        type,
        status,
        price,
        avgPrice,
        coinQty,
        filledCoinQty,
        triggerPrice,
        reduceOnly: isTp || isSl,
        timeInForce: randomItem(['GTC', 'GTC', 'IOC', 'FOK', 'PostOnly']),
        createdTime,
        updatedTime,
        leverage: conf.instType === 'SPOT' || conf.instType === 'OPTION' ? 1 : randomItem([5, 10, 20]),
        marginMode: randomItem(['cross', 'isolated']),
        executionScope,
        closeFraction,
        tpTriggerPrice,
        slTriggerPrice,
        tpOrderPrice: tpTriggerPrice ? round(tpTriggerPrice * (side === 'buy' ? 0.999 : 1.001), conf.price < 1 ? 4 : 2) : undefined,
        slOrderPrice: slTriggerPrice ? round(slTriggerPrice * (side === 'buy' ? 0.998 : 1.002), conf.price < 1 ? 4 : 2) : undefined,
        isPositionTpsl: executionScope === 'FULL_POSITION',
        feeCurrency: conf.ccy,
      });
    }
  });

  // 5. GENERATE FUNDING SUMMARIES (funding.json)
  // DECIMAL rates (e.g. 0.00012 displayed as 0.0120% by FundingDashboard & KpiRankingList!)
  const fundingCoins = [
    { symbol: 'BTCUSDT', okxSymbol: 'BTC-USDT-SWAP', instrumentType: 'USDT-M', baseRate: 0.00012 },
    { symbol: 'ETHUSDT', okxSymbol: 'ETH-USDT-SWAP', instrumentType: 'USDT-M', baseRate: 0.00015 },
    { symbol: 'SOLUSDT', okxSymbol: 'SOL-USDT-SWAP', instrumentType: 'USDT-M', baseRate: 0.00022 },
    { symbol: 'LINKUSDT', okxSymbol: 'LINK-USDT-SWAP', instrumentType: 'USDT-M', baseRate: 0.00010 },
    { symbol: 'AVAXUSDT', okxSymbol: 'AVAX-USDT-SWAP', instrumentType: 'USDT-M', baseRate: 0.00018 },
    { symbol: 'DOGEUSDT', okxSymbol: 'DOGE-USDT-SWAP', instrumentType: 'USDT-M', baseRate: 0.00030 },
    { symbol: 'XRPUSDT', okxSymbol: 'XRP-USDT-SWAP', instrumentType: 'USDT-M', baseRate: -0.00005 },
    { symbol: 'BTCUSD', okxSymbol: 'BTC-USD-SWAP', instrumentType: 'COIN-M', baseRate: 0.00011 },
    { symbol: 'ETHUSD', okxSymbol: 'ETH-USD-SWAP', instrumentType: 'COIN-M', baseRate: 0.00014 },
    { symbol: 'SOLUSD', okxSymbol: 'SOL-USD-SWAP', instrumentType: 'COIN-M', baseRate: 0.00019 },
    { symbol: 'LINKUSD', okxSymbol: 'LINK-USD-SWAP', instrumentType: 'COIN-M', baseRate: -0.00004 },
    { symbol: 'BTCUSDC', okxSymbol: 'BTC-USDC-SWAP', instrumentType: 'USDC-M', baseRate: 0.00010 },
    { symbol: 'ETHUSDC', okxSymbol: 'ETH-USDC-SWAP', instrumentType: 'USDC-M', baseRate: 0.00012 },
    { symbol: 'SOLUSDC', okxSymbol: 'SOL-USDC-SWAP', instrumentType: 'USDC-M', baseRate: -0.00003 },
  ];

  exchanges.forEach(exchange => {
    fundingCoins.forEach(fc => {
      const symbol = exchange === 'okx' ? fc.okxSymbol : fc.symbol;
      const rateMultiplier = exchange === 'bybit' ? 1.0 : (exchange === 'bitget' ? 1.05 : 0.95);
      const eightHourRate = fc.baseRate * rateMultiplier; // decimal: e.g. 0.00012 = 0.012%

      const lastRate = eightHourRate * randomNum(0.85, 1.15);
      const todaySum = lastRate * 3 * randomNum(0.9, 1.1);
      const currentMonthSum = todaySum * 21 * randomNum(0.8, 1.2);
      const lastMonthSum = todaySum * 30 * randomNum(0.85, 1.15);
      const last3MonthsSum = lastMonthSum * 3 * randomNum(0.9, 1.1);
      const last6MonthsSum = last3MonthsSum * 2 * randomNum(0.85, 1.15);
      const last12MonthsSum = last6MonthsSum * 2 * randomNum(0.85, 1.15);

      fundingSummaries.push({
        id: `${exchange}-${symbol}`,
        exchange,
        symbol,
        instrumentType: fc.instrumentType,
        last12MonthsFundingRate: exchange !== 'okx' ? last12MonthsSum.toFixed(8) : undefined,
        last6MonthsFundingRate: exchange !== 'okx' ? last6MonthsSum.toFixed(8) : undefined,
        last3MonthsFundingRate: last3MonthsSum.toFixed(8),
        lastMonthFundingRate: lastMonthSum.toFixed(8),
        currentMonthFundingRate: currentMonthSum.toFixed(8),
        todayFundingRate: todaySum.toFixed(8),
        lastFundingRate: lastRate.toFixed(8),
        lastFundingTime: String(Math.floor(now - randomNum(10 * 60 * 1000, 7 * 60 * 60 * 1000))),
        updatedAt: now,
      });
    });
  });

  // Shared transaction age buckets covering today..365d (dense in recent 30d for default charts/filters)
  const txAgeBuckets = [
    { weight: 0.16, minAge: 5 * 60 * 1000, maxAge: DAY },        // Today (intraday)
    { weight: 0.22, minAge: DAY, maxAge: 7 * DAY },              // 7d
    { weight: 0.14, minAge: 7 * DAY, maxAge: 14 * DAY },         // 14d
    { weight: 0.18, minAge: 14 * DAY, maxAge: 30 * DAY },        // 30d
    { weight: 0.12, minAge: 30 * DAY, maxAge: 90 * DAY },        // 90d
    { weight: 0.10, minAge: 90 * DAY, maxAge: 180 * DAY },       // 180d
    { weight: 0.08, minAge: 180 * DAY, maxAge: 360 * DAY },      // 365d
  ];

  // 6. GENERATE BYBIT TRANSACTIONS (bybit-transactions.json)
  // Covers ALL 9 universal types & ALL 4 categories (spot, linear, inverse, option)
  const bybitAccounts = accounts.filter(a => a.exchange === 'bybit');
  const bybitTypeSpecs = [
    { type: 'TRADE', sub: 'Order', universal: 'TRADE' },
    { type: 'TRADE', sub: 'Order', universal: 'TRADE' },
    { type: 'SETTLEMENT', sub: 'Funding', universal: 'FUNDING_FEE' },
    { type: 'TRANSFER_IN', sub: 'Transfer In', universal: 'TRANSFER_IN' },
    { type: 'TRANSFER_OUT', sub: 'Transfer Out', universal: 'TRANSFER_OUT' },
    { type: 'LIQUIDATION', sub: 'Liquidation', universal: 'LIQUIDATION' },
    { type: 'INTEREST', sub: 'Margin Interest', universal: 'INTEREST' },
    { type: 'BONUS', sub: 'Trading Bonus', universal: 'REWARDS' },
    { type: 'AIRDROP', sub: 'Airdrop Reward', universal: 'REWARDS' },
    { type: 'DELIVERY', sub: 'Expiry Delivery', universal: 'DELIVERY' },
    { type: 'CONVERT', sub: 'Currency Convert', universal: 'OTHERS' },
  ];
  const bybitInverseConfs = SYMBOL_CONFIGS.filter(s => s.instType === 'INVERSE');

  bybitAccounts.forEach(acc => {
    // Seed recent inverse trades across today..14d so useHedgePerformance always has live anchor prices
    for (let k = 0; k < 6; k++) {
      const conf = bybitInverseConfs[k % bybitInverseConfs.length];
      const transTime = Math.floor(now - k * 2 * DAY - randomNum(60_000, 6 * 3600_000));
      const tradePriceNum = round(conf.price * randomNum(0.96, 1.04), conf.price < 1 ? 4 : 2);
      const qtyNum = round(conf.price > 1000 ? randomNum(0.05, 0.5) : randomNum(5, 25), 4);
      const feeNum = round(qtyNum * 0.0005, 6); // Bybit positive = cost paid
      const cashFlowNum = round(randomNum(-0.002, 0.004), 6);
      const changeNum = round(cashFlowNum - feeNum, 6);
      bybitTransactions.push({
        id: `${acc.connectionId}-raw-${txIdCounter}-${transTime}`,
        connectionId: acc.connectionId,
        exchange: 'bybit',
        label: acc.label,
        ...accMetaFields(acc),
        rawId: `raw-${txIdCounter}`,
        symbol: conf.symbol,
        category: 'inverse',
        side: k % 2 === 0 ? 'Sell' : 'Buy',
        transactionTime: transTime,
        type: 'TRADE',
        transSubType: 'Order',
        qty: String(qtyNum),
        size: String(qtyNum),
        currency: conf.ccy,
        tradePrice: String(tradePriceNum),
        funding: '0',
        fee: String(feeNum),
        cashFlow: String(cashFlowNum),
        change: String(changeNum),
        cashBalance: String(round(randomNum(0.3, 1.8), 4)),
        feeRate: '0.0005',
        bonusChange: '0',
        tradeId: `trade-${txIdCounter}`,
        orderId: `order-${txIdCounter}`,
        orderLinkId: `link-order-${txIdCounter}`,
        raw: { mockData: true, category: 'inverse', instType: 'inverse' },
      });
      txIdCounter++;
    }

    for (let j = 0; j < 44; j++) {
      // Guarantee every universal type appears at least once per account
      const spec = j < bybitTypeSpecs.length ? bybitTypeSpecs[j] : randomItem(bybitTypeSpecs);
      const isOption = spec.type === 'DELIVERY' && j % 2 === 0;
      const conf = isOption ? EXTRA_INSTRUMENT_CONFIGS[2] : randomItem(SYMBOL_CONFIGS);
      const category = isOption
        ? 'option'
        : (conf.instType === 'INVERSE' ? 'inverse' : (Math.random() < 0.2 ? 'spot' : 'linear'));
      const side = spec.universal === 'TRADE' ? randomItem(['Buy', 'Sell']) : 'None';
      const ccy = conf.ccy;
      const bucket = pickWeighted(txAgeBuckets);
      const transTime = Math.floor(now - randomNum(bucket.minAge, bucket.maxAge));

      const isCoinUnit = conf.instType === 'INVERSE';
      const tradePrice = (spec.universal === 'TRADE' || spec.universal === 'LIQUIDATION' || spec.universal === 'DELIVERY')
        ? String(round(conf.price * randomNum(0.95, 1.05), conf.price < 1 ? 4 : 2))
        : '0';
      const qty = String(round(conf.price > 1000 ? randomNum(0.05, 1.2) : randomNum(5, 45), 4));
      const funding = spec.universal === 'FUNDING_FEE'
        ? String(round(isCoinUnit ? randomNum(-0.0008, 0.0012) : randomNum(-8, 15), isCoinUnit ? 6 : 4))
        : '0';
      // Bybit positive fee = cost paid (src/utils/feeSign.ts)
      const fee = (spec.universal === 'TRADE' || spec.universal === 'LIQUIDATION' || spec.universal === 'DELIVERY')
        ? String(round(isCoinUnit ? randomNum(0.00005, 0.0004) : randomNum(0.5, 4.5), isCoinUnit ? 6 : 4))
        : '0';
      let cashFlowNum = 0;
      if (spec.universal === 'TRANSFER_IN') cashFlowNum = isCoinUnit ? randomNum(0.05, 0.4) : randomNum(1000, 9000);
      else if (spec.universal === 'TRANSFER_OUT') cashFlowNum = isCoinUnit ? -randomNum(0.02, 0.2) : -randomNum(500, 4500);
      else if (spec.universal === 'LIQUIDATION') cashFlowNum = isCoinUnit ? -randomNum(0.002, 0.01) : -randomNum(80, 450);
      else if (spec.universal === 'INTEREST') cashFlowNum = isCoinUnit ? -randomNum(0.0001, 0.0006) : -randomNum(2, 18);
      else if (spec.universal === 'REWARDS') cashFlowNum = isCoinUnit ? randomNum(0.0002, 0.002) : randomNum(5, 65);
      else if (spec.universal === 'DELIVERY') cashFlowNum = isCoinUnit ? randomNum(-0.002, 0.006) : randomNum(-120, 320);
      else if (spec.universal === 'OTHERS') cashFlowNum = isCoinUnit ? randomNum(-0.001, 0.001) : randomNum(-25, 25);
      else if (spec.universal === 'TRADE') cashFlowNum = isCoinUnit ? randomNum(-0.004, 0.009) : randomNum(-180, 420);

      const cashFlow = String(round(cashFlowNum, isCoinUnit ? 6 : 2));
      const change = String(round(parseFloat(cashFlow) + parseFloat(funding) - parseFloat(fee), isCoinUnit ? 6 : 2));
      const cashBalance = String(round(isCoinUnit ? randomNum(0.4, 2.5) : randomNum(15000, 65000), isCoinUnit ? 4 : 2));
      const bonusChange = spec.universal === 'REWARDS' ? String(round(isCoinUnit ? 0.0005 : randomNum(5, 30), isCoinUnit ? 6 : 2)) : '0';

      bybitTransactions.push({
        id: `${acc.connectionId}-raw-${txIdCounter}-${transTime}`,
        connectionId: acc.connectionId,
        exchange: 'bybit',
        label: acc.label,
        ...accMetaFields(acc),
        rawId: `raw-${txIdCounter}`,
        symbol: conf.symbol,
        category,
        side,
        transactionTime: transTime,
        type: spec.type,
        transSubType: spec.sub,
        qty,
        size: qty,
        currency: ccy,
        tradePrice,
        funding,
        fee,
        cashFlow,
        change,
        cashBalance,
        feeRate: '0.0006',
        bonusChange,
        tradeId: `trade-${txIdCounter}`,
        orderId: `order-${txIdCounter}`,
        orderLinkId: `link-order-${txIdCounter}`,
        raw: { mockData: true, category, instType: category },
      });
      txIdCounter++;
    }
  });

  // 6.1 GENERATE BITGET TRANSACTIONS (bitget-transactions.json)
  // Covers ALL 9 universal types & ALL 6 categories (spot, usdt-futures, coin-futures, usdc-futures, margin, other)
  const bitgetAccounts = accounts.filter(a => a.exchange === 'bitget');
  const bitgetTypeSpecs = [
    { type: 'ORDER_DEALT_IN', sub: 'trade_buy', universal: 'TRADE', posType: 'open_long', group: 'trade' },
    { type: 'ORDER_DEALT_OUT', sub: 'trade_sell', universal: 'TRADE', posType: 'close_long', group: 'trade' },
    { type: 'FUNDING_FEE_IN', sub: 'funding_income', universal: 'FUNDING_FEE', posType: 'funding', group: 'funding' },
    { type: 'FUNDING_FEE_OUT', sub: 'funding_expense', universal: 'FUNDING_FEE', posType: 'funding', group: 'funding' },
    { type: 'TRANSFER_IN', sub: 'deposit', universal: 'TRANSFER_IN', posType: 'transfer', group: 'transfer' },
    { type: 'TRANSFER_OUT', sub: 'withdraw', universal: 'TRANSFER_OUT', posType: 'transfer', group: 'transfer' },
    { type: 'LIQUIDATION', sub: 'force_close', universal: 'LIQUIDATION', posType: 'close_long', group: 'liquidation' },
    { type: 'INTEREST', sub: 'margin_interest', universal: 'INTEREST', posType: 'interest', group: 'interest' },
    { type: 'BONUS', sub: 'trading_bonus', universal: 'REWARDS', posType: 'bonus', group: 'reward' },
    { type: 'TRIAL_FUND', sub: 'trial_fund_grant', universal: 'REWARDS', posType: 'reward', group: 'reward' },
    { type: 'DELIVERY', sub: 'delivery_settle', universal: 'DELIVERY', posType: 'delivery', group: 'delivery' },
    { type: 'CONVERT', sub: 'asset_convert', universal: 'OTHERS', posType: 'convert', group: 'other' },
  ];
  const bitgetCategories = ['spot', 'usdt-futures', 'coin-futures', 'usdc-futures', 'margin', 'other'];

  bitgetAccounts.forEach(acc => {
    for (let j = 0; j < 46; j++) {
      const spec = j < bitgetTypeSpecs.length ? bitgetTypeSpecs[j] : randomItem(bitgetTypeSpecs);
      const forcedCategory = j < bitgetCategories.length ? bitgetCategories[j] : null;
      const conf = forcedCategory === 'coin-futures'
        ? randomItem(SYMBOL_CONFIGS.filter(s => s.instType === 'INVERSE'))
        : (forcedCategory === 'usdc-futures'
          ? randomItem(SYMBOL_CONFIGS.filter(s => s.perpType === 'USDC-M'))
          : randomItem(SYMBOL_CONFIGS));
      const category = forcedCategory || (
        conf.instType === 'INVERSE' ? 'coin-futures'
          : (conf.perpType === 'USDC-M' ? 'usdc-futures'
            : (Math.random() < 0.18 ? 'spot' : (Math.random() < 0.1 ? 'margin' : 'usdt-futures')))
      );
      const side = spec.type === 'ORDER_DEALT_IN' ? 'Buy' : (spec.type === 'ORDER_DEALT_OUT' ? 'Sell' : 'None');
      const ccy = conf.ccy;
      const isCoinUnit = category === 'coin-futures';
      const bucket = pickWeighted(txAgeBuckets);
      const transTime = Math.floor(now - randomNum(bucket.minAge, bucket.maxAge));

      const tradePrice = (spec.universal === 'TRADE' || spec.universal === 'LIQUIDATION' || spec.universal === 'DELIVERY')
        ? String(round(conf.price * randomNum(0.95, 1.05), conf.price < 1 ? 4 : 2))
        : '0';
      const qty = String(round(conf.price > 1000 ? randomNum(0.05, 1.2) : randomNum(5, 45), 4));
      const funding = spec.universal === 'FUNDING_FEE'
        ? String(round(spec.type === 'FUNDING_FEE_IN'
          ? (isCoinUnit ? randomNum(0.0001, 0.001) : randomNum(1, 18))
          : (isCoinUnit ? -randomNum(0.0001, 0.0008) : -randomNum(1, 12)), isCoinUnit ? 6 : 4))
        : '0';
      // Bitget negative fee = cost paid (src/utils/feeSign.ts)
      const fee = (spec.universal === 'TRADE' || spec.universal === 'LIQUIDATION' || spec.universal === 'DELIVERY')
        ? String(round(isCoinUnit ? -randomNum(0.00005, 0.0004) : -randomNum(0.4, 3.8), isCoinUnit ? 6 : 4))
        : '0';
      let cashFlowNum = 0;
      if (spec.universal === 'TRANSFER_IN') cashFlowNum = isCoinUnit ? randomNum(0.05, 0.4) : randomNum(1000, 8000);
      else if (spec.universal === 'TRANSFER_OUT') cashFlowNum = isCoinUnit ? -randomNum(0.02, 0.2) : -randomNum(500, 4000);
      else if (spec.universal === 'LIQUIDATION') cashFlowNum = isCoinUnit ? -randomNum(0.002, 0.01) : -randomNum(70, 400);
      else if (spec.universal === 'INTEREST') cashFlowNum = isCoinUnit ? -randomNum(0.0001, 0.0005) : -randomNum(2, 16);
      else if (spec.universal === 'REWARDS') cashFlowNum = isCoinUnit ? randomNum(0.0002, 0.002) : randomNum(5, 55);
      else if (spec.universal === 'DELIVERY') cashFlowNum = isCoinUnit ? randomNum(-0.002, 0.005) : randomNum(-90, 260);
      else if (spec.universal === 'OTHERS') cashFlowNum = isCoinUnit ? randomNum(-0.001, 0.001) : randomNum(-20, 20);
      else if (spec.universal === 'TRADE') cashFlowNum = isCoinUnit ? randomNum(-0.003, 0.008) : randomNum(-140, 360);

      const cashFlow = String(round(cashFlowNum, isCoinUnit ? 6 : 2));
      const change = String(round(parseFloat(cashFlow) + parseFloat(funding) + parseFloat(fee), isCoinUnit ? 6 : 2));
      const cashBalance = String(round(isCoinUnit ? randomNum(0.3, 2.2) : randomNum(12000, 55000), isCoinUnit ? 4 : 2));
      const bonusChange = spec.universal === 'REWARDS' ? String(round(isCoinUnit ? 0.0004 : randomNum(5, 25), isCoinUnit ? 6 : 2)) : '0';

      bitgetTransactions.push({
        id: `${acc.connectionId}-bg-${txIdCounter}-${transTime}`,
        connectionId: acc.connectionId,
        exchange: 'bitget',
        label: acc.label,
        ...accMetaFields(acc),
        rawId: `bg-raw-${txIdCounter}`,
        billId: `bg-bill-${txIdCounter}`,
        symbol: conf.symbol,
        category,
        side,
        transactionTime: transTime,
        type: spec.type,
        transSubType: spec.sub,
        positionType: spec.posType,
        groupType: spec.group,
        qty,
        size: qty,
        amount: qty,
        currency: ccy,
        tradePrice,
        funding,
        fee,
        feeCurrency: ccy,
        cashFlow,
        change,
        cashBalance,
        balance: cashBalance,
        bonusChange,
        feeRate: '0.0006',
        tradeId: `bg-trade-${txIdCounter}`,
        orderId: `bg-ord-${txIdCounter}`,
        orderLinkId: `bg-link-${txIdCounter}`,
        extra: spec.universal === 'OTHERS' ? 'Converted dust to USDT' : (spec.universal === 'REWARDS' ? 'Campaign bonus distribution' : ''),
        raw: { mockData: true, category, businessType: spec.type, groupType: spec.group },
      });
      txIdCounter++;
    }
  });

  // 6.2 GENERATE OKX TRANSACTIONS (okx-transactions.json)
  // Covers ALL 9 universal types with proper typeCode & subTypeCode & ALL 5 categories (SPOT, MARGIN, SWAP, FUTURES, OPTION)
  const okxAccounts = accounts.filter(a => a.exchange === 'okx');
  const okxTypeSpecs = [
    { type: 'Trade', sub: 'Buy', typeCode: '2', subTypeCode: '1', universal: 'TRADE' },
    { type: 'Trade', sub: 'Sell', typeCode: '2', subTypeCode: '2', universal: 'TRADE' },
    { type: 'Funding fee', sub: 'Funding income', typeCode: '8', subTypeCode: '173', universal: 'FUNDING_FEE' },
    { type: 'Funding fee', sub: 'Funding expense', typeCode: '8', subTypeCode: '174', universal: 'FUNDING_FEE' },
    { type: 'Transfer', sub: 'Transfer In', typeCode: '1', subTypeCode: '11', universal: 'TRANSFER_IN' },
    { type: 'Transfer', sub: 'Transfer Out', typeCode: '1', subTypeCode: '12', universal: 'TRANSFER_OUT' },
    { type: 'Liquidation', sub: 'Liquidation close', typeCode: '5', subTypeCode: '100', universal: 'LIQUIDATION' },
    { type: 'Interest', sub: 'Interest deduction', typeCode: '18', subTypeCode: '110', universal: 'INTEREST' },
    { type: 'Rewards', sub: 'Airdrop reward', typeCode: '26', subTypeCode: '180', universal: 'REWARDS' },
    { type: 'Delivery', sub: 'Delivery settlement', typeCode: '3', subTypeCode: '113', universal: 'DELIVERY' },
    { type: 'Convert', sub: 'Easy convert', typeCode: '30', subTypeCode: '250', universal: 'OTHERS' },
  ];
  const okxCategories = ['SPOT', 'MARGIN', 'SWAP', 'FUTURES', 'OPTION'];

  okxAccounts.forEach(acc => {
    for (let j = 0; j < 46; j++) {
      const spec = j < okxTypeSpecs.length ? okxTypeSpecs[j] : randomItem(okxTypeSpecs);
      const forcedCategory = j < okxCategories.length ? okxCategories[j] : null;
      let conf;
      if (forcedCategory === 'OPTION') conf = EXTRA_INSTRUMENT_CONFIGS[2];
      else if (forcedCategory === 'FUTURES') conf = EXTRA_INSTRUMENT_CONFIGS[0];
      else if (forcedCategory === 'SPOT') conf = EXTRA_INSTRUMENT_CONFIGS[4];
      else if (forcedCategory === 'SWAP') conf = randomItem(SYMBOL_CONFIGS.filter(s => s.instType === 'INVERSE'));
      else conf = randomItem(SYMBOL_CONFIGS);

      const category = forcedCategory || (
        conf.instType === 'INVERSE' ? 'SWAP'
          : (Math.random() < 0.16 ? 'SPOT' : (Math.random() < 0.12 ? 'MARGIN' : 'SWAP'))
      );
      const symbol = formatSymbolForExchange('okx', conf);
      const side = spec.sub === 'Buy' ? 'Buy' : (spec.sub === 'Sell' ? 'Sell' : 'None');
      const ccy = conf.ccy;
      const isCoinUnit = conf.instType === 'INVERSE' || category === 'OPTION';
      const bucket = pickWeighted(txAgeBuckets);
      const transTime = Math.floor(now - randomNum(bucket.minAge, bucket.maxAge));

      const tradePriceNum = round(conf.price * randomNum(0.95, 1.05), conf.price < 1 ? 4 : 2);
      const tradePrice = (spec.universal === 'TRADE' || spec.universal === 'LIQUIDATION' || spec.universal === 'DELIVERY')
        ? String(tradePriceNum)
        : '0';
      const qtyNum = round(conf.price > 1000 ? randomNum(0.05, 1.2) : randomNum(5, 45), 4);
      const contractVal = conf.instType === 'INVERSE' ? (conf.baseCoin === 'BTC' ? 100 : 10) : 0.01;
      const contracts = isCoinUnit ? String(Math.max(1, Math.round((qtyNum * tradePriceNum) / contractVal))) : String(round(qtyNum / contractVal, 2));
      const totalValueUsd = String(round(qtyNum * tradePriceNum, 2));

      const funding = spec.universal === 'FUNDING_FEE'
        ? String(round(spec.sub === 'Funding income'
          ? (isCoinUnit ? randomNum(0.0001, 0.001) : randomNum(1.2, 16.5))
          : (isCoinUnit ? -randomNum(0.0001, 0.0008) : -randomNum(1.0, 14.0)), isCoinUnit ? 6 : 4))
        : '0';
      // OKX negative fee = cost paid (src/utils/feeSign.ts)
      const fee = (spec.universal === 'TRADE' || spec.universal === 'LIQUIDATION' || spec.universal === 'DELIVERY')
        ? String(round(isCoinUnit ? -randomNum(0.00005, 0.0004) : -randomNum(0.45, 4.2), isCoinUnit ? 6 : 4))
        : '0';
      let cashFlowNum = 0;
      let pnlNum = 0;
      if (spec.universal === 'TRANSFER_IN') cashFlowNum = isCoinUnit ? randomNum(0.05, 0.4) : randomNum(1500, 10000);
      else if (spec.universal === 'TRANSFER_OUT') cashFlowNum = isCoinUnit ? -randomNum(0.02, 0.2) : -randomNum(600, 5000);
      else if (spec.universal === 'LIQUIDATION') { cashFlowNum = isCoinUnit ? -randomNum(0.002, 0.01) : -randomNum(85, 420); pnlNum = cashFlowNum; }
      else if (spec.universal === 'INTEREST') cashFlowNum = isCoinUnit ? -randomNum(0.0001, 0.0005) : -randomNum(2, 15);
      else if (spec.universal === 'REWARDS') cashFlowNum = isCoinUnit ? randomNum(0.0002, 0.002) : randomNum(8, 60);
      else if (spec.universal === 'DELIVERY') { cashFlowNum = isCoinUnit ? randomNum(-0.002, 0.005) : randomNum(-100, 290); pnlNum = cashFlowNum; }
      else if (spec.universal === 'OTHERS') cashFlowNum = isCoinUnit ? randomNum(-0.001, 0.001) : randomNum(-18, 18);
      else if (spec.universal === 'TRADE') { cashFlowNum = isCoinUnit ? randomNum(-0.003, 0.008) : randomNum(-150, 380); pnlNum = cashFlowNum; }

      const cashFlow = String(round(cashFlowNum, isCoinUnit ? 6 : 2));
      const change = String(round(parseFloat(cashFlow) + parseFloat(funding) + parseFloat(fee), isCoinUnit ? 6 : 2));
      const cashBalance = String(round(isCoinUnit ? randomNum(0.35, 2.4) : randomNum(18000, 75000), isCoinUnit ? 4 : 2));
      const positionBalance = String(round(parseFloat(cashBalance) * 0.45, isCoinUnit ? 4 : 2));

      okxTransactions.push({
        id: `${acc.connectionId}-okx-${txIdCounter}-${transTime}`,
        connectionId: acc.connectionId,
        exchange: 'okx',
        label: acc.label,
        ...accMetaFields(acc),
        rawId: `okx-raw-${txIdCounter}`,
        billId: `okx-bill-${txIdCounter}`,
        symbol,
        category,
        side,
        transactionTime: transTime,
        type: spec.type,
        typeCode: spec.typeCode,
        subType: spec.sub,
        subTypeCode: spec.subTypeCode,
        transSubType: spec.sub,
        qty: String(qtyNum),
        size: String(qtyNum),
        cryptoQty: String(qtyNum),
        contracts,
        contractVal: String(contractVal),
        totalValueUsd,
        pnl: String(round(pnlNum, isCoinUnit ? 6 : 2)),
        currency: ccy,
        tradePrice,
        funding,
        fee,
        feeCurrency: ccy,
        cashFlow,
        change,
        cashBalance,
        balance: cashBalance,
        positionBalance,
        feeRate: '0.0005',
        tradeId: `okx-trade-${txIdCounter}`,
        orderId: `okx-ord-${txIdCounter}`,
        orderLinkId: `okx-link-${txIdCounter}`,
        extra: spec.universal === 'REWARDS' ? 'OKX Earn / Airdrop credit' : (spec.universal === 'OTHERS' ? 'Quick convert balance adjustment' : ''),
        raw: { mockData: true, instType: category, sz: contracts, ctVal: String(contractVal), subType: spec.subTypeCode },
      });
      txIdCounter++;
    }
  });

  // 7. GENERATE BILLS (bills.json)
  // Covers deposit, withdrawal, funding (used by OrderHistory.tsx!), fee, and transfer across 0..90d
  const billTypes = ['deposit', 'withdrawal', 'funding', 'funding', 'fee', 'transfer'];
  const billAgeBuckets = [
    { weight: 0.25, minAge: 10 * 60 * 1000, maxAge: 3 * DAY },
    { weight: 0.25, minAge: 3 * DAY, maxAge: 7 * DAY },
    { weight: 0.25, minAge: 7 * DAY, maxAge: 30 * DAY },
    { weight: 0.25, minAge: 30 * DAY, maxAge: 90 * DAY },
  ];

  accounts.forEach(acc => {
    const numBills = randomInt(8, 12);
    for (let j = 0; j < numBills; j++) {
      // Guarantee every bill type appears at least once per account
      const type = j < billTypes.length ? billTypes[j] : randomItem(billTypes);
      const ccy = type === 'funding' || type === 'fee'
        ? randomItem(['USDT', 'USDC', 'BTC', 'ETH'])
        : randomItem(['USDT', 'USDC', 'BTC', 'ETH', 'SOL']);
      const price = PRICE_MAP[ccy] || 1.0;

      let amount = 0;
      if (type === 'funding') {
        const usdTarget = randomNum(-18, 32);
        amount = ccy === 'USDT' || ccy === 'USDC' ? round(usdTarget, 4) : round(usdTarget / price, 6);
      } else if (type === 'fee') {
        const usdTarget = -randomNum(1.5, 22);
        amount = ccy === 'USDT' || ccy === 'USDC' ? round(usdTarget, 4) : round(usdTarget / price, 6);
      } else if (type === 'transfer') {
        const usdTarget = randomNum(-3000, 5000);
        amount = ccy === 'USDT' || ccy === 'USDC' ? round(usdTarget, 2) : round(usdTarget / price, 4);
      } else if (ccy === 'USDT' || ccy === 'USDC') {
        amount = type === 'deposit' ? round(randomNum(1000, 25000), 2) : round(-randomNum(500, 10000), 2);
      } else {
        const usdTarget = type === 'deposit' ? randomNum(1500, 20000) : randomNum(500, 8000);
        amount = type === 'deposit' ? round(usdTarget / price, 4) : round(-usdTarget / price, 4);
      }

      const bucket = j < 2 ? billAgeBuckets[0] : pickWeighted(billAgeBuckets);
      const timestamp = Math.floor(now - randomNum(bucket.minAge, bucket.maxAge));

      bills.push({
        id: `bill-${billIdCounter++}`,
        connectionId: acc.connectionId,
        exchange: acc.exchange,
        label: acc.label,
        ...accMetaFields(acc),
        type,
        amount,
        ccy,
        timestamp,
        raw: { mockData: true },
      });
    }
  });

  // Output all JSON files
  const outDir = path.join(process.cwd(), 'src', 'mock');
  fs.writeFileSync(path.join(outDir, 'accounts.json'), JSON.stringify(accounts, null, 2));
  fs.writeFileSync(path.join(outDir, 'balances.json'), JSON.stringify(balances, null, 2));
  fs.writeFileSync(path.join(outDir, 'positions.json'), JSON.stringify(positions, null, 2));
  fs.writeFileSync(path.join(outDir, 'history.json'), JSON.stringify(history, null, 2));
  fs.writeFileSync(path.join(outDir, 'orders.json'), JSON.stringify(orders, null, 2));
  fs.writeFileSync(path.join(outDir, 'bills.json'), JSON.stringify(bills, null, 2));
  fs.writeFileSync(path.join(outDir, 'funding.json'), JSON.stringify(fundingSummaries, null, 2));
  fs.writeFileSync(path.join(outDir, 'bybit-transactions.json'), JSON.stringify(bybitTransactions, null, 2));
  fs.writeFileSync(path.join(outDir, 'bitget-transactions.json'), JSON.stringify(bitgetTransactions, null, 2));
  fs.writeFileSync(path.join(outDir, 'okx-transactions.json'), JSON.stringify(okxTransactions, null, 2));

  console.log('All mock data generated successfully:');
  console.log(`- Accounts: ${accounts.length}`);
  console.log(`- Balances: ${balances.length}`);
  console.log(`- Positions: ${positions.length}`);
  console.log(`- History Positions: ${history.length}`);
  console.log(`- Orders: ${orders.length}`);
  console.log(`- Funding Summaries: ${fundingSummaries.length}`);
  console.log(`- Bybit Transactions: ${bybitTransactions.length}`);
  console.log(`- Bitget Transactions: ${bitgetTransactions.length}`);
  console.log(`- OKX Transactions: ${okxTransactions.length}`);
  console.log(`- Bills: ${bills.length}`);
}

generate();
