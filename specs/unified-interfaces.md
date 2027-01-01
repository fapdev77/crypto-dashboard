# Unified Interfaces Specification (`unified-interfaces.md`)

This document defines the unified interfaces (`UnifiedBalance`, `UnifiedPosition`, `UnifiedHistoryPosition`, `UnifiedBillRecord`, `SymbolPnLRecord`, `UnifiedOrder`, `FundingFeeAggregated`, `FundingRateSummary`, `BybitTransactionLogEntry`, `BitgetTransactionLogEntry`, `OkxTransactionLogEntry`, and `UniversalTxType`) to serve as the single source of truth for the frontend UI. It maps exchange-specific API payloads to normalized fields as defined in `src/types.ts`.

---

## 0. Common Type Aliases

These type aliases are shared across all unified interfaces and defined in `src/types.ts`:

```typescript
export type ExchangeName = 'bybit' | 'bitget' | 'okx';
export type PositionSide = 'long' | 'short' | 'net';
export type UnifiedMarginMode = 'cross' | 'isolated' | 'unknown';
export type UnifiedPositionMode = 'hedge' | 'one_way' | 'unknown';
export type UnifiedInstrumentType = 'SPOT' | 'PERP' | 'INVERSE' | 'FUTURES' | 'OPTION' | 'UNKNOWN';
export type UnifiedAssetCategory = 'CRYPTO' | 'STOCK' | 'UNKNOWN';
export type UnifiedOrderStatus = 'NEW' | 'FILLED' | 'CANCELLED' | 'PARTIALLY_FILLED' | 'UNTRIGGERED' | 'TRIGGERED' | 'REJECTED';
export type UnifiedOrderType = 'LIMIT' | 'MARKET' | 'TP' | 'SL' | 'CONDITIONAL' | 'TRAILING_STOP' | 'OCO';
export type OrderExecutionScope = 'FULL_POSITION' | 'PARTIAL';
export type BillType = 'deposit' | 'withdrawal' | 'funding' | 'fee' | 'transfer' | 'other';
```

| Type | Used by | Purpose |
|------|---------|---------|
| `ExchangeName` | All interfaces | Supported exchange identifiers |
| `PositionSide` | UnifiedPosition, UnifiedHistoryPosition, UnifiedOrder | Direction of a position |
| `UnifiedMarginMode` | UnifiedPosition, UnifiedHistoryPosition, UnifiedOrder | Cross vs isolated margin |
| `UnifiedPositionMode` | UnifiedPosition | Hedge vs one-way mode |
| `UnifiedInstrumentType` | UnifiedPosition, UnifiedHistoryPosition, UnifiedOrder | Instrument class (spot, perp, inverse, futures, option) |
| `UnifiedAssetCategory` | AssetClassifierAggregator | High-level asset classification (crypto, stock, unknown) |
| `UnifiedOrderStatus` | UnifiedOrder | Order lifecycle state |
| `UnifiedOrderType` | UnifiedOrder | Order type (limit, market, TP, SL, conditional, trailing stop, OCO) |
| `OrderExecutionScope` | UnifiedOrder | Full position vs partial execution scope |
| `BillType` | UnifiedBillRecord | Wallet flow classification |

---

## 1. Unified Balance Interface (`UnifiedBalance`)

Designed to capture wallet equity, margin parameters, and coin balances across Spot and Derivatives accounts.

```typescript
export interface UnifiedBalance {
  id: string; // e.g., 'connId-ccy'
  connectionId: string;
  exchange: ExchangeName; // 'bybit' | 'bitget' | 'okx'
  accountType?: 'classic' | 'uta';
  environment?: string;
  bybitRegion?: string;
  label: string;
  ccy: string;
  amount: number;
  usdValue: number;
  totalEquity?: number;
  walletBalance?: number;
  availableMargin?: number;
  unrealizedPnl?: number;
  raw?: RawBalanceItem;
}
```

### 1.1 OKX Triple Balance Integration (Trading, Funding & Earn)

To provide a complete representation of user assets on OKX without double counting, the `OkxAdapter` aggregates balances from **Unified Trading**, **Funding**, and **Earn** concurrently:
1. **Trading Account (`/api/v5/account/balance`):** Fetches active trading equity, adjusted equity, available margin, and floating unrealized profit/loss across all assets.
2. **Funding Account (`/api/v5/asset/balances`):** Fetches passive asset holdings (available and frozen) when `includeFunding !== false`.
3. **Earn Account (when `includeEarn !== false`):**
   - **Simple Earn Flexible (`/api/v5/finance/savings/balance`):** Fetches lent/flexible saving principal (`amt`) and earnings metadata.
   - **On-chain Earn (`/api/v5/finance/staking-defi/orders-active`):** Fetches active staking/DeFi order principals (`investData[].amt`, or `fastRedemptionData[].redeemingAmt` when not already covered by `investData`) plus earnings/protocol/APY metadata.
   - **Double-Counting Prevention:** Endpoints that already combine trading + funding + redeeming balances across the whole account — **ETH Staking** (`/api/v5/finance/staking-defi/eth/balance`), **SOL Staking** (`/api/v5/finance/staking-defi/sol/balance`), and **Stable Rewards** (`/api/v5/finance/stable-rewards/balance`) — as well as **Auto-lend** (`details[].autoLendMtAmt`) are intentionally **not** added on top of Trading/Funding/Earn.
4. **Valuation Aggregation:** Dynamic exchange rates are extracted on-the-fly from active trading-account valuations, falling back to cached token USD prices and stablecoin/fiat rates (never inventing a 1:1 rate for unknown crypto assets). Funding and Earn assets are summed into the parent account's `raw.accountMetrics` (`totalEquity` and `walletBalance`) without setting root `totalEquity` on passive rows.
5. **Visual Segregation:** Asset origins are tracked using unique ID suffixes (`-UNIFIED-`, `-FUNDING-`, and `-EARN-`). Both Simple Earn Flexible and On-chain Earn consolidate per currency under a single `-EARN-<CCY>` row displaying the unified `Earn` badge (consistent with Bitget), with detailed breakdown stored in `raw.earnBreakdown`.

### Mappings Table
| Field | Bybit (V5 UTA) | Bitget (V2) | OKX (V5) | Description |
| :--- | :--- | :--- | :--- | :--- |
| `amount` | `walletBalance` / `equity` | `available` + `frozen` | `cashBal` | Liquid asset amount |
| `usdValue` | `usdValue` | `usdtEquity` (or item count * price) | `eqUsd` | Asset USD value |
| `totalEquity` | `totalEquity` | `usdtEquity` (account level) | `totalEq` | Account total value |
| `walletBalance` | `totalWalletBalance` | `usdtBalance` / `crossedMaxAvailable` | `adjEq` | Net balance (cash + margin) |
| `availableMargin`| `totalAvailableBalance`| `crossedMaxAvailable` / `available` | `availEq` | Free margin available |
| `unrealizedPnl` | `totalPerpUPL` | `unrealizedPL` | `upl` | Open positions floating profit |

---

## 2. Unified Position Interface (`UnifiedPosition`)

Captures active futures/margin positions with unified sides and metrics.

```typescript
export interface UnifiedPosition {
  id: string; // Ex: 'connId-okx-BTC-USDT-long'
  connectionId: string;
  exchange: ExchangeName;
  accountType?: 'classic' | 'uta';
  environment?: string;
  bybitRegion?: string;
  label: string; // Account label/name
  symbol: string;
  baseCoin: string; // E.g., 'BTC'
  quoteCoin: string; // E.g., 'USDT' or 'USD'
  ccy?: string; // Margin/PNL currency (e.g. USDT, BTC)
  side: PositionSide; // 'long' | 'short' | 'net'
  size: number; // For position size
  notionalUsd?: number; // True notional value from API
  entryPrice: number;
  markPrice: number;
  unrealizedPnl: number;
  realizedPnl: number;
  closedPnl?: number; // Net closed position profit (after all fees)
  leverage: number;
  marginMode?: UnifiedMarginMode; // 'cross' | 'isolated' | 'unknown'
  positionMode?: UnifiedPositionMode; // 'hedge' | 'one_way' | 'unknown'
  margin?: number; // Position Margin / Isolated Margin
  maintenanceMargin?: number; // Maintenance Margin value (calculated or fetched directly)
  marginRatio?: number; // Tiered MMR or Margin Ratio (%)
  liquidationPrice?: number;
  breakEvenPrice?: number;
  roe?: number; // Return on Equity (%)
  tp?: number; // Take profit limit
  sl?: number; // Stop loss limit
  tpMode?: 'full' | 'partial';
  slMode?: 'full' | 'partial';
  instrumentType?: UnifiedInstrumentType; // 'SPOT' | 'PERP' | 'INVERSE' | 'FUTURES' | 'OPTION' | 'UNKNOWN'
  accumulatedFunding?: string;
  accumulatedTradingFee?: string;
  raw?: RawPositionData; // To store the original broker data if needed
}
```

### Mappings Table
| Field | Bybit (V5) | Bitget (V2) | OKX (V5) | Normalization Logic |
| :--- | :--- | :--- | :--- | :--- |
| `id` | Computed | Computed | Computed | Synthesized string to identify position uniquely |
| `symbol` | `symbol` | `symbol` | `instId` | Direct mapping |
| `baseCoin` | Extracted via logic | Extracted via logic | Extracted via logic | Clean asset string e.g., BTC |
| `quoteCoin` | Extracted via logic | Extracted via logic | Extracted via logic | Pair asset string e.g., USDT/USD |
| `ccy` | `settleCoin` / `coin` | `marginCoin` | `ccy` / `marginCoin` | Base asset currency for margin/PnL |
| `instrumentType`| `category` | `instType` | `instType` & `ccy` | Mapped to `UnifiedInstrumentType` |
| `side` | `side` (`Buy`/`Sell`) | `holdSide` / `posSide` | `posSide` | `long`, `short`, `net` |
| `size` | `size` (calc inverse vs USDT) | `total` | `pos` / `notionalUsd / markPx` | Base asset mapped normalized size |
| `notionalUsd`| `positionValue` | `total * markPrice` | `notionalUsd` | Notional USD conversion fallback |
| `entryPrice` | `avgPrice` / `entryPrice` | `openPriceAvg` | `avgPx` | Average entry price |
| `markPrice` | `markPrice` | `markPrice` | `markPx` | Current mark price |
| `unrealizedPnl` | `unrealisedPnl` | `unrealizedPL` | `upl` | Floating PnL |
| `realizedPnl` | `curRealisedPnl` | `achievedProfits` | `realizedPnl` | Already realized profits / fees |
| `leverage` | `leverage` | `leverage` | `lever` | Active position leverage |
| `marginMode` | `tradeMode` / `marginMode`| `marginMode` | `mgnMode` | `cross` \| `isolated` |
| `positionMode` | `positionIdx` | N/A (One Way fallback) | N/A | `hedge` \| `one_way` |
| `margin` | `positionIMByMp` / `positionIM`| `marginSize` | `imr` (cross) / `margin` (isolated) | Active margin assigned. For OKX, `imr` is mapped if cross-margin, and `margin` if isolated-margin. |
| `maintenanceMargin`| `positionMMByMp` / `positionMM`| Calculated (`margin * leverage * keepMarginRate`)| `mmr` | Maintenance margin requirement value |
| `marginRatio`| Computed (`MM / IM * 100`) | `keepMarginRate * 100` | `mgnRatio * 100` | Tiered MMR or Margin Ratio (%) |
| `liquidationPrice`| `liqPrice` | `liquidationPrice`| `liqPx` | Liquidation reference |
| `breakEvenPrice` | `breakEvenPrice` | `breakEvenPrice` | `bePx` | The 0 profit reference price |
| `tp` | `takeProfit` | `takeProfit` | N/A | Take profit reference |
| `sl` | `stopLoss` | `stopLoss` | N/A | Stop loss reference |
| `roe` | Calculated (`UPL / IM`) | Calculated / `uplRatio` | `uplRatio * 100` | Normalized ROE % |
| `closedPnl` | `curRealisedPnl + funding + fee` | `achievedProfits` | `pnl` | Net closed position profit (after all fees) |

---

## 3. Unified History Position Interface (`UnifiedHistoryPosition`)

Standardizes closed positions or trades history to provide a uniform PnL ledger.

```typescript
export interface UnifiedHistoryPosition {
  id: string;
  connectionId: string;
  exchange: ExchangeName;
  accountType?: 'classic' | 'uta';
  environment?: string;
  bybitRegion?: string;
  label: string;
  symbol: string;
  baseCoin: string;
  quoteCoin: string;
  ccy?: string;
  side: PositionSide;
  realizedPnl: number;
  closedPnl?: number;
  closeUpdateTime: number; // timestamp
  createdTime?: number; // open time timestamp
  entryPrice?: number;
  closePrice?: number;
  size?: number;
  fundingFee?: number;
  tradingFee?: number;
  leverage?: number;
  marginMode?: UnifiedMarginMode;
  positionMode?: UnifiedPositionMode;
  notionalUsd?: number;
  roi?: number;
  instrumentType?: UnifiedInstrumentType;
  raw?: RawHistoryPositionData;
}
```

### Mappings Table
| Field | Bybit (V5) | Bitget (V2) | OKX (V5) | Description |
| :--- | :--- | :--- | :--- | :--- |
| `id` | Computed | Computed | Computed | Synthesized string ID (using closed pos ID and/or timestamp) |
| `symbol` | `symbol` | `instId` / `symbol` | `instId` | Direct mapping of the ticker |
| `baseCoin` | Extracted via logic | Extracted via logic | Extracted via logic | Clean asset string e.g., BTC |
| `quoteCoin` | Extracted via logic | Extracted via logic | Extracted via logic | Pair asset string e.g., USDT/USD |
| `ccy` | `settleCoin` / `coin` | `marginCoin` | `ccy` / `marginCoin` | Base asset currency for margin/PnL |
| `side` | `side` (`Buy`/`Sell`) | `holdSide` / `side` | `posSide` / `direction` | `long`, `short`, `net` |
| `realizedPnl` | `closedPnl` | `netProfit` / `achievedProfits` | `realizedPnl` / `pnl` | Total final PnL of closed position |
| `createdTime` | `createdTime` | `cTime` | `cTime` | Milliseconds timestamp of creation |
| `closeUpdateTime`| `updatedTime` | `utime` / `cTime` | `uTime` / `cTime` | Milliseconds timestamp of closure |
| `entryPrice`| `avgEntryPrice`| `openPriceAvg` | `openAvgPx` | Average open order fill price |
| `closePrice`| `avgExitPrice` | `closePriceAvg` | `avgPx` / `closeAvgPx` | Average close order fill price |
| `size` | `closedSize` | `closeTotalPos` | `closeVol` / `closeTotalPos`| Volume of the closed position |
| `fundingFee` | `fundingFee` | `totalFunding` | `fundingFee` | Cost of funding period |
| `tradingFee` | `execFee` | `fee` / sum(openFee, closeFee) | `fee` | Platform trade fee |
| `leverage` | `leverage` | `leverage` | `lever` | Active position leverage upon closing |
| `instrumentType`| Mapped (`category`) | `instType` / `productType` | `instType` | Mapped `UnifiedInstrumentType` |

### Advanced Normalization Logic for Sizing & Value (Inverse vs Linear)

To guarantee exact consistency across all historical positions, the application uses helper utilities in `src/utils/inverseUtils.ts` (specifically `getHistoryPositionSizeAndValue(pos)`) with the following mapping and conversion rules:

#### 1. Bybit
*   **Inverse Contracts (e.g., BTCUSD, ETHUSD):**
    *   The `cumEntryValue` property returned by Bybit API is denominated in the **coin** (e.g., `0.00021896 BTC`).
    *   The `size` property represents the contract size in **USD** (e.g., `13`).
    *   *Result:* Mapped `size` (actual coin size) = `cumEntryValue` (e.g. `0.00021896`), and `notionalUsd` (position value USD) = `size` (e.g. `13`).
*   **Linear/USDT Contracts (e.g., BTCUSDT):**
    *   The `cumEntryValue` property represents the value in **USD/USDT** (e.g., `5588.88 USDT`).
    *   The `size` property represents the size in **coin** (e.g., `0.2 BTC`).
    *   *Result:* Mapped `size` (actual coin size) = `size` (e.g. `0.2`), and `notionalUsd` (position value USD) = `cumEntryValue` (e.g. `5588.88`).

#### 2. Bitget
*   **API Response Consistency:** Bitget's historical position response (`/api/v2/mix/position/history-position`) exhibits inconsistencies in field names depending on the account setup and market conditions.
    *   **Prices:** Uses `openAvgPrice || openPriceAvg` for `entryPrice`, and `closeAvgPrice || closePriceAvg` for `closePrice` to prevent zero prices.
    *   **Quantities:** Uses `closeTotalPos || openTotalPos` as the raw position size.
*   **Contract Sizing Scaling:**
    *   For **Inverse Contracts**, the raw size (contracts) is multiplied by the contract unit value (`getBitgetInverseContractVal(symbol)`) to obtain the true actual coin size.
    *   For **Linear Contracts**, the raw size is used directly as the coin size.

#### 3. OKX
*   **Contract Sizing Scaling:** Mapped `size` is scaled using the contract multiplier (`ctVal` from instrument info) against the closed volume, ensuring the actual coin quantity is reflected.

---

## 4. Unified Bill Record (`UnifiedBillRecord`)

Describes wallet flows such as deposits and withdrawals across platforms.

```typescript
export type BillType = 'deposit' | 'withdrawal' | 'funding' | 'fee' | 'transfer' | 'other';

export interface UnifiedBillRecord {
  id: string;
  connectionId: string;
  exchange: ExchangeName;
  accountType?: 'classic' | 'uta';
  environment?: string;
  bybitRegion?: string;
  label: string;
  type: BillType;
  amount: number;
  ccy: string;
  timestamp: number;
  raw?: RawBillData;
}
```

### Mappings Table
| Field | Bybit (V5) | Bitget (V2) | OKX (V5) | Description |
| :--- | :--- | :--- | :--- | :--- |
| `type` | mapped to args | mapped to args | mapped to args | Either `'deposit'` or `'withdrawal'` |
| `amount` | `amount` | `size` / `amount` | `amt` | Transferred volume |
| `ccy` | `coin` | `coin` | `ccy` | Asset token ticker |
| `timestamp`| `successAt` / `updateTime` | `uTime` / `cTime` | `ts` | Transfer time |

---

## 5. Symbol PnL Record (`SymbolPnLRecord`)

Used mainly by the Analytics Dashboard to aggregate profit and losses by symbol across the accounts and history cache.

```typescript
export interface SymbolPnLRecord {
  symbol: string;
  instrument: string;
  ccy: string;
  totalPnL: Big;
  longPnL: Big;
  shortPnL: Big;
  exchange: ExchangeName;
  lastActivity: number;
}
```

## 6. Unified Order Interface (`UnifiedOrder`)

Captures exchange orders (open and historical) with normalized fields for uniform display.

```typescript
export type UnifiedOrderStatus = 'NEW' | 'FILLED' | 'CANCELLED' | 'PARTIALLY_FILLED' | 'UNTRIGGERED' | 'TRIGGERED' | 'REJECTED';
export type UnifiedOrderType = 'LIMIT' | 'MARKET' | 'TP' | 'SL' | 'CONDITIONAL' | 'TRAILING_STOP' | 'OCO';
export type OrderExecutionScope = 'FULL_POSITION' | 'PARTIAL';

export interface UnifiedOrder {
  id: string;
  exchangeOrderId: string;
  connectionId: string;
  exchange: ExchangeName;
  accountType?: 'classic' | 'uta';
  environment?: string;
  bybitRegion?: string;
  label?: string;
  symbol: string;
  category: UnifiedInstrumentType | string;
  side: 'buy' | 'sell';
  positionSide?: PositionSide;
  type: UnifiedOrderType;
  status: UnifiedOrderStatus;
  price: number;
  avgPrice: number;
  qty: number;
  filledQty: number;
  value?: number;
  triggerPrice?: number;
  executionScope?: OrderExecutionScope;
  closeFraction?: number;
  tpTriggerPrice?: number;
  slTriggerPrice?: number;
  tpOrderPrice?: number;
  slOrderPrice?: number;
  isPositionTpsl?: boolean;
  parentOrderId?: string;
  reduceOnly?: boolean;
  timeInForce?: string;
  createdTime: number;
  updatedTime: number;
  fees?: number;
  leverage?: number;
  marginMode?: UnifiedMarginMode;
  raw?: RawOrderData;
}
```

### Mappings Table
| Field | Bybit (V5) | Bitget (V2) | OKX (V5) | Description |
| :--- | :--- | :--- | :--- | :--- |
| `id` | Computed | Computed | Computed | Synthesized connection+orderId |
| `category` | Mapped (`category`) | Mapped (`productType`) | Mapped (`instType`) | Mapped to `UnifiedInstrumentType` |
| `type` | `orderType` | `orderType` / `planType` | `ordType` | LIMIT, MARKET, TP, SL, CONDITIONAL |
| `status` | `orderStatus` | `state` / `status` | `state` | Unified order execution state |
| `qty` | `qty` | `size` | `sz` | Total ordered quantity |
| `filledQty` | `cumExecQty` | `filledQty` / `baseVolume`| `accFillSz` | Accumulated filled quantity |
| `price` | `price` | `price` | `px` | Target order price |
| `avgPrice` | `avgPrice` | `priceAvg` / `avgPrice` | `avgPx` | Average execution fill price |
| `createdTime`| `createdTime` | `cTime` | `cTime` | Milliseconds timestamp of creation |
| `updatedTime`| `updatedTime` | `uTime` / `cTime` | `uTime` / `cTime` | Milliseconds timestamp of last update |
| `timeInForce`| `timeInForce` | `timeInForce` / `force` | `notionalUsd` (fallback) | Order duration constraints |

### Advanced Normalization Logic for Sizing & Value (Inverse vs Linear Orders)

To ensure accurate representation of active and historical orders, each adapter maps quantities and values to the unified interface according to these guidelines:

1. **Bitget (V2)**
   * **Quantity and Fills:** For both Linear and Inverse (`COIN-FUTURES`) contracts, the Bitget API returns the order size (`o.size`) and filled volume (`o.filledQty || o.baseVolume`) denominated in the underlying coin directly (e.g. `0.03 ETH`). Thus, the values are used without scaling by contract multipliers.
   * **Order Value:** The total USD value is computed by fetching `o.quoteVolume` when available, or fallbacks to the target quantity multiplied by the order price (or average price), ensuring proper visual display of the USD volume.
   * **UI Detection:** The `OrderRow` component automatically detects if the order `qty` is denominated in coin (using the price & value relation), rendering the exact coin amount as the actual size and displaying the correct estimated USD value.

2. **Bybit (V5)**
   * For Inverse contracts, `qty` is mapped to the USD value (contract value), which the UI dynamically parses back into coin size using the order price.

3. **OKX (V5)**
   * For derivatives, quantities are scaled using the cached instrument contract multiplier (`ctVal`), and values are calculated accordingly to match.

---

## 7. Funding Fee Aggregated Interface (`FundingFeeAggregated`)

The computed per-exchange-symbol row used by the Funding Fees Dashboard UI. Combines live current rates (from REST polling) with historical cached summaries (from IndexedDB) to produce period-aggregated values.

```typescript
export interface FundingFeeAggregated {
  exchange: ExchangeName;
  symbol: string;
  instrumentType: 'USDT-M' | 'COIN-M';
  currentPrice?: number;
  nextFundingRate?: number;
  nextFundingTime?: number;
  lastFundingRate?: number;
  todaySum: number;
  currentMonthSum: number;
  lastMonthSum: number;
  last3MonthsSum: number;
  last6MonthsSum?: number;    // undefined for OKX/Bitget (API limited to ~3 months)
  yearSum?: number;           // undefined for OKX/Bitget (API limited to ~3 months)
}
```

### Aggregation Period Definitions

| Field | Period | Timestamp Range | Excludes Current Month? |
|-------|--------|----------------|------------------------|
| `nextFundingRate` | Next scheduled settlement | N/A (from current-rates API) | N/A |
| `nextFundingTime` | When next settlement occurs | N/A (from current-rates API) | N/A |
| `lastFundingRate` | Most recent completed settlement | `= summaries[0].lastFundingRate` (newest record) | N/A |
| `todaySum` | Today (UTC day start → now) | `≥ todayStart` | N/A |
| `currentMonthSum` | Current calendar month (1st → now) | `≥ currentMonthStart` | N/A |
| `lastMonthSum` | Previous calendar month | `≥ lastMonthStart AND < currentMonthStart` | ✅ Yes |
| `last3MonthsSum` | Previous 3 calendar months | `≥ threeMonthsAgoStart AND < currentMonthStart` | ✅ Yes |
| `last6MonthsSum` | Previous 6 calendar months | `≥ sixMonthsAgoStart AND < currentMonthStart` | ✅ Yes (Bybit only) |
| `yearSum` | Previous 12 calendar months | `≥ oneYearAgoStart AND < currentMonthStart` | ✅ Yes (Bybit only) |

> **Critical rule:** Multi-month aggregates exclude the current month entirely. The boundary is anchored to the 1st of the current month. For example, on July 15 2026, "Last 6 Months" sums records from January 1 → June 30.

> **OKX limitation:** `last6MonthsSum` and `yearSum` are `undefined` for OKX due to its hard ~3-month API limit.
> **Bitget:** Depth varies per symbol. With up to 15 pages × 100 records, some symbols may reach 6M/12M boundaries, but the fields may remain `undefined` if insufficient records exist.
> **Bybit:** Always populates all fields (400+ day coverage). The UI displays `---` for undefined values.

---

## 8. FundingRateSummary (Aggregation-First Interface)

The **core storage interface** for the funding rates pipeline. A single `FundingRateSummary` object stores all pre-computed period sums for one exchange-symbol pair, replacing the previous approach of storing thousands of individual `UnifiedFundingFee` records in IndexedDB.

```typescript
export interface FundingRateSummary {
  id: string;                      // `${exchange}-${symbol}`
  exchange: ExchangeName;
  symbol: string;
  instrumentType: 'USDT-M' | 'COIN-M';
  last12MonthsFundingRate?: string; // Big.js toFixed(8) — Bybit only (400d coverage)
  last6MonthsFundingRate?: string;  // Big.js toFixed(8) — Bybit only (400d coverage)
  last3MonthsFundingRate: string;   // Big.js toFixed(8) — all exchanges
  lastMonthFundingRate: string;     // Big.js toFixed(8) — previous calendar month only
  currentMonthFundingRate: string;  // Big.js toFixed(8) — current calendar month
  todayFundingRate: string;         // Big.js toFixed(8) — today (00:00 UTC)
  lastFundingRate: string;          // Rate of the most recent settlement record
  lastFundingTime: string;          // ms timestamp of the most recent settlement, as string
  updatedAt: number;                // ms timestamp of last upsert
}
```

**Key design decisions:**
- All rate values stored as **strings with 8 decimal places** (`toFixed(8)` from Big.js) — no native floats, no precision loss
- `last12MonthsFundingRate` and `last6MonthsFundingRate` are **optional** — only populated for Bybit (which provides 400+ days of history)
- Bucket classification uses **calendar-month boundaries**, not sliding windows
- A single row per exchange-symbol: the IndexedDB store is bounded at `N symbols × 3 exchanges`, never growing

### `FundingRateSummary → FundingFeeAggregated` Mapping

| `FundingRateSummary` field | `FundingFeeAggregated` field | Conversion |
|----------------------------|------------------------------|------------|
| `last12MonthsFundingRate` | `yearSum` | `parseFloat()` |
| `last6MonthsFundingRate` | `last6MonthsSum` | `parseFloat()` |
| `last3MonthsFundingRate` | `last3MonthsSum` | `parseFloat()` |
| `lastMonthFundingRate` | `lastMonthSum` | `parseFloat()` |
| `currentMonthFundingRate` | `currentMonthSum` | `parseFloat()` |
| `todayFundingRate` | `todaySum` | `parseFloat()` |
| `lastFundingRate` | `lastFundingRate` | `parseFloat()` |

---

## 9. CurrentFundingRate (Live Snapshot Interface)

Defined in `src/services/funding/FundingService.ts` (not `types.ts`), used for real-time polling:

```typescript
export interface CurrentFundingRate {
  exchange: ExchangeName;
  symbol: string;
  instrumentType: 'USDT-M' | 'COIN-M';
  fundingRate: number;
  nextFundingTime: number;    // ms timestamp
}
```

**Source by exchange:**
| Exchange | Endpoint | Notes |
|----------|----------|-------|
| Bybit | `GET /v5/market/tickers` | Public, no auth. Linear + inverse categories. |
| Bitget | `GET /api/v2/mix/market/current-fund-rate` | Public, no auth. `productType=USDT-FUTURES` / `COIN-FUTURES`. |
| OKX | `GET /api/v5/public/funding-rate` | Public, no auth. `instId=ANY` returns all. |

---

## 10. Funding Sync Engine

### 10.1 Architecture (Aggregation-First)

The current architecture replaces the old incremental-fetch pipeline with an **aggregation-first** approach:

```
useFundingSync.ts
├── fetchCurrentRates()    → FundingService.fetchCurrentRates(exchange)  [rates per symbol]
│                              ├── fetchBybitCurrentRates()  → /v5/market/tickers
│                              ├── fetchBitgetCurrentRates() → /api/v2/mix/market/current-fund-rate
│                              └── fetchOkxCurrentRates()    → /api/v5/public/funding-rate
│
└── syncHistoricalRates(rates)  →  Per-exchange parallel (Promise.all)
     └── syncExchange(exchange, rates, now)
           ├── getFundingMeta()  (freshness check: 8h guard)
           └── asyncPool(staleRates, CONCURRENCY[exchange])
                └── processSummaryForSymbol(rate)
                      ├── FundingService.fetchAndAggregateSummary()
                      │     ├── fetch records from API (pagination)
                      │     ├── Big.js bucket accumulation
                      │     └── return FundingRateSummary
                      └── saveFundingSummariesBatch() [batch write to IndexedDB]
```

### 10.2 Freshness Guard

```
// For each symbol:
const meta = await getFundingMeta(exchange, symbol);
if (meta && (now - meta.latestTimestamp) < FUNDING_CYCLE_MS (8h)) → SKIP
```

### 10.3 Lock Mechanisms

| Guard | Implementation | Purpose |
|-------|---------------|---------|
| Sync in progress | Module-level `{ current: false }` object | Prevents concurrent historical sync runs across all hook instances |
| Fetching current | Module-level `{ current: false }` object | Prevents concurrent current-rates fetches |
| Rate-limit interval | `lastHistoryFetchRef` + store value (`fundingHistoryInterval`) | Prevents re-triggering before configured interval (4-8h) |
| Restart request | Module-level `{ current: false }` object | Queues a manual forceSync restart when a sync is already running |
| Batch concurrency | `asyncPool(items, limit)` per exchange | Controls API load per cycle (6 for Bybit/Bitget, 4 for OKX) |
| Auto-sync | `setTimeout` based on `nextFundingTime + 1min` | Schedules a sync 1 minute after the nearest future funding payment |

### 10.4 Sync Lifecycle

1. **On app start** (`useEffect` in `useFundingSync.ts`):
   - Fetches current rates for all 3 exchanges
   - Kicks off historical sync (aggregation)
   - Schedules next auto-sync based on nearest `nextFundingTime + 60s`

2. **On polling timer** (configurable `fundingPollingInterval`, default 5 min):
   - Re-fetches current rates
   - Re-schedules auto-sync timer

3. **On auto-sync** (`setTimeout` at `nextFundingTime + 60s`):
   - Dispatches `'funding-cache-cleared'` event
   - Triggers a full `forceSync()`: fetch rates → sync historical

4. **On manual "Run Sync Now"**: sets `lastHistoryFetch = 0`, triggers `forceSync()`

5. **On manual "Clear Cache + Sync"**: `clearFundingSummariesCache()` → triggers `forceSync()`

### 10.5 Aggregation Pipeline

**`FundingService.fetchAndAggregateSummary()`** — the core method:

1. Computes calendar-month boundary timestamps (`buildAggregationBoundaries()`)
2. Routes to exchange-specific pagination method:
   - **Bybit:** `fetchBybitRecordsForAggregation()` — reverse cursor via `endTime`, 200/page, up to 10 pages, stop at `last12MStart`
   - **OKX:** `fetchOkxRecordsForAggregation()` — cursor via `after`, 400/page, up to 5 pages, stop at `last3MStart`
   - **Bitget:** `fetchBitgetRecordsForAggregation()` — page-based, 100/page, up to 15 pages, stop at `last3MStart`
3. Classifies each record into calendar-month buckets using Big.js arithmetic
4. Returns `FundingRateSummary` (or all-zero `zeroSummary()` on error)

### 10.6 API Pagination Strategies

| Exchange | Strategy | Page Size | Max Pages | Stop Condition | Delay Between Pages |
|----------|----------|-----------|-----------|----------------|-------------------|
| **Bybit** | Reverse cursor (`endTime`) | 200 | 10 | `oldest ≤ last12MStart` or partial page | 65ms |
| **OKX** | Cursor-based (`after`) | 400 | 5 | `oldest ≤ last3MStart` or partial page | 250ms |
| **Bitget** | Page-based (`pageNo`) | 100 | 15 | `oldest ≤ last3MStart` or partial page | 65ms |

### 10.7 Error Handling

- **Per-symbol:** Exceptions in `processSummaryForSymbol` are caught individually, logged, and don't block other symbols
- **`fetchWithRetry`:** 3 retries with exponential backoff (1s, 2s, 4s) for rate-limit errors or null responses
- **`fetchAndAggregateSummary`:** Returns `zeroSummary()` (all `"0.00000000"`) on any unhandled exception — never throws
- **Per-exchange:** `asyncPool` uses `Promise.allSettled` — individual symbol failures are absorbed
- **IndexedDB:** `saveFundingSummariesBatch` failures are caught per batch

---

## 11. Funding Store (Zustand)

Defined in `src/store/fundingStore.ts`:

```typescript
export interface SyncPerformance {
  fetchSec: number;     // time spent fetching data from APIs
  writeSec: number;     // time spent writing to IndexedDB
  totalSec: number;     // total sync time
  symbols: number;      // number of symbols synced
  timestamp: number;    // when the sync completed
}

export interface ExchangeTimingData {
  name: string;         // exchange name ('bybit', 'okx', 'bitget')
  synced: number;       // symbols successfully synced
  stale: number;        // total stale symbols
  totalSec: number;     // total seconds for this exchange
  avgMs: number;        // average milliseconds per symbol
}
```

**State fields:**

| Field | Type | Persisted? | Description |
|-------|------|------------|-------------|
| `favorites` | `string[]` | ✅ | Base coins user has favorited |
| `currentRates` | `CurrentFundingRate[]` | ❌ | Live funding rate snapshots |
| `isSyncing` | `boolean` | ❌ | Whether a sync is in progress |
| `syncProgress` | `number` (0-100) | ❌ | Sync completion percentage |
| `syncMessage` | `string` | ❌ | Current sync status message |
| `lastHistoryFetch` | `number` | ✅ | Timestamp of last historical sync |
| `lastSyncPerformance` | `SyncPerformance \| null` | ✅ | Performance metrics from last sync |
| `lastExchangeTimings` | `ExchangeTimingData[]` | ✅ | Per-exchange timing breakdowns |
| `nextFundingTime` | `number` | ✅ | Nearest future funding payment time |
| `nextScheduledSyncTime` | `number` | ✅ | Scheduled auto-sync timestamp (0 = not scheduled) |

**Persist strategy** (`partialize`):
```typescript
partialize: (state) => ({
  favorites: state.favorites,
  lastHistoryFetch: state.lastHistoryFetch,
  lastSyncPerformance: state.lastSyncPerformance,
  lastExchangeTimings: state.lastExchangeTimings,
  nextFundingTime: state.nextFundingTime,
  nextScheduledSyncTime: state.nextScheduledSyncTime,
})
```
Transient fields (`currentRates`, `isSyncing`, etc.) are NOT persisted to localStorage.

---

## 12. Funding Cache Stores (IndexedDB via `historyCache.ts`)

### 12.1 Object Stores (DB_VERSION 12)

| Store Name | Key Path | Indexes | Description |
|-----------|----------|---------|-------------|
| `funding-summaries` | `id` (string) | `by-exchange`, `by-symbol` | Pre-computed period sums per exchange-symbol |
| `funding-meta` | `id` (string) | `by-exchange` | Coverage metadata (freshness guard) |

### 12.2 CRUD Operations

| Function | Store | Description |
|----------|-------|-------------|
| `saveFundingSummary(summary)` | `funding-summaries` | Single upsert |
| `saveFundingSummariesBatch(summaries[])` | `funding-summaries` | Batch upsert in a single transaction |
| `getAllFundingSummaries()` | `funding-summaries` | Read ALL summaries across all exchanges |
| `getFundingSummaryByKey(exchange, symbol)` | `funding-summaries` | Read one specific summary |
| `clearFundingSummariesCache()` | `funding-summaries` + `funding-meta` | Clear everything (atomic transaction) |
| `getFundingMeta(exchange, symbol)` | `funding-meta` | Read coverage metadata |
| `updateFundingMeta(exchange, symbol, oldest, latest)` | `funding-meta` | Upsert coverage metadata |

### 12.3 Migration (v9 → v10 → v12)

| Action | Details |
|--------|---------|
| Delete `funding-fees` store | Removes all raw individual settlement records |
| Create `funding-summaries` store | New store with `by-exchange` and `by-symbol` indexes |
| Preserve `funding-meta` store | Unchanged, all metadata entries retained |
| Add Bitget & OKX tx logs (v11/v12) | Dedicated stores for transaction logs and metadata |

### 12.4 Metadata Schema (unchanged)

```typescript
export interface FundingMeta {
  id: string;                 // "exchange-symbol"
  exchange: ExchangeName;
  symbol: string;
  oldestTimestamp: number;    // oldest cached record (used for depth checks)
  latestTimestamp: number;    // most recent cached record (used for freshness guard)
  recordCount?: number;
  updatedAt: number;
}
```

### 12.5 Global IndexedDB Cache Database Architecture (`crypto-dashboard-cache` - DB_VERSION 12)

| Store Name | Key Path | Indexes | Associated Unified Interface |
|---|---|---|---|
| `positionHistory` | `id` | `by-connectionId`, `by-closeUpdateTime` | `UnifiedHistoryPosition` |
| `cacheMeta` | `connectionId` | — | `{ connectionId, lastFetchTimestamp, updatedAt }` |
| `assetMetadata` | `id` | — | `{ id, category: UnifiedAssetCategory, updatedAt }` |
| `orderHistory` | `id` | `by-connectionId`, `by-createdTime` | `UnifiedOrder` |
| `orderCacheMeta` | `connectionId` | — | `{ connectionId, lastFetchTimestamp, updatedAt }` |
| `bybitRealPnL` | `id` | — | `{ id, connectionId, period, pnlData, updatedAt }` |
| `bybit-transaction-log` | `id` | `by-connectionId`, `by-transactionTime`, `by-symbol`, `by-type`, `by-currency`, `by-category` | `BybitTransactionLogEntry` |
| `bybit-transaction-meta` | `connectionId` | — | `{ connectionId, oldestTransactionTime, latestTransactionTime, totalRecords, updatedAt }` |
| `bitget-transaction-log` | `id` | `by-connectionId`, `by-transactionTime`, `by-symbol`, `by-type`, `by-currency`, `by-category` | `BitgetTransactionLogEntry` |
| `bitget-transaction-meta` | `connectionId` | — | `{ connectionId, oldestTransactionTime, latestTransactionTime, totalRecords, updatedAt }` |
| `okx-transaction-log` | `id` | `by-connectionId`, `by-transactionTime`, `by-symbol`, `by-type`, `by-currency`, `by-category` | `OkxTransactionLogEntry` |
| `okx-transaction-meta` | `connectionId` | — | `{ connectionId, oldestTransactionTime, latestTransactionTime, totalRecords, updatedAt }` |
| `funding-summaries` | `id` | `by-exchange`, `by-symbol` | `FundingRateSummary` |
| `funding-meta` | `id` | `by-exchange` | `FundingMeta` |

---

## 13. Transaction Log Interfaces (Bybit, Bitget, OKX)

### 13.1. Bybit Transaction Log Entry (`BybitTransactionLogEntry`)

Captures the full raw payload from Bybit's `/v5/account/transaction-log` endpoint after normalization.

```typescript
export interface BybitTransactionLogEntry {
  // Primary key = `${connectionId}-${rawId}-${transactionTime}`
  id: string;
  connectionId: string;
  exchange: 'bybit';
  label: string;

  // Raw data preserved from Bybit
  rawId: string;
  symbol: string;
  category: string;        // linear, inverse, spot, option
  side: 'Buy' | 'Sell' | 'None';
  transactionTime: number; // ms timestamp
  type: string;            // TRADE, SETTLEMENT, DELIVERY, LIQUIDATION, BONUS, TRANSFER, etc.
  transSubType: string;
  qty: string;
  size: string;
  currency: string;
  tradePrice: string;
  funding: string;
  fee: string;
  cashFlow: string;
  change: string;          // change = cashFlow + funding - fee
  cashBalance: string;
  feeRate: string;
  bonusChange: string;
  tradeId: string;
  orderId: string;
  orderLinkId: string;

  raw: Record<string, unknown>;
}
```

### 13.2. Bitget Transaction Log Entry (`BitgetTransactionLogEntry`)

Captures transaction logs and bills across Bitget Classic (`/api/v2/mix/account/bill`, `/api/v2/spot/account/bills`) and UTA (`/api/v2/user/bills-record`).

```typescript
export interface BitgetTransactionLogEntry {
  // Primary key = `${connectionId}-${rawId}-${transactionTime}`
  id: string;
  connectionId: string;
  exchange: 'bitget';
  accountType?: 'classic' | 'uta';
  label: string;

  rawId: string;
  symbol: string;
  category: string;        // SPOT, MARGIN, USDT-FUTURES, COIN-FUTURES, USDC-FUTURES, OTHER
  side: 'Buy' | 'Sell' | 'None' | string;
  transactionTime: number; // ms timestamp
  type: string;            // TRANSFER_IN, ORDER_DEALT_IN, ORDER_DEALT_OUT, FUNDING_FEE_IN, etc.
  transSubType?: string;
  groupType?: string;
  positionType?: string;
  qty?: string;
  size?: string;
  amount?: string;
  currency: string;
  tradePrice?: string;
  funding?: string;
  fee: string;
  feeCurrency?: string;
  cashFlow: string;
  change: string;          // net change
  cashBalance: string;
  balance?: string;
  positionAmount?: string;
  positionBalance?: string;
  feeRate?: string;
  bonusChange?: string;
  tradeId?: string;
  orderId?: string;
  orderLinkId?: string;
  extra?: string;

  raw: Record<string, unknown>;
}
```

### 13.3. OKX Transaction Log Entry (`OkxTransactionLogEntry`)

Captures financial and account bills from OKX (`/api/v5/account/bills` e `/api/v5/account/bills-archive`).

```typescript
export interface OkxTransactionLogEntry {
  // Primary key = `${connectionId}-${rawId}-${transactionTime}`
  id: string;
  connectionId: string;
  exchange: 'okx';
  label: string;

  rawId: string;
  billId?: string;
  symbol: string;
  category: string;        // SPOT, MARGIN, SWAP, FUTURES, OPTION
  side: 'Buy' | 'Sell' | 'None' | string;
  transactionTime: number; // ms timestamp
  type: string;            // Type display (Trade, Funding fee, Transfer, etc.)
  transSubType?: string;   // SubType display (Buy, Sell, Funding expense, etc.)
  subType?: string;
  typeCode?: string;
  subTypeCode?: string;
  qty?: string;
  size?: string;
  contracts?: string;
  contractVal?: string;
  cryptoQty?: string;
  totalValueUsd?: string;
  amount?: string;
  currency: string;
  tradePrice?: string;
  funding?: string;
  fee: string;
  feeCurrency?: string;
  cashFlow: string;
  change: string;          // balChg
  cashBalance: string;     // bal
  balance?: string;
  positionBalance?: string;
  feeRate?: string;
  bonusChange?: string;
  tradeId?: string;
  orderId?: string;
  orderLinkId?: string;
  pnl?: string;
  extra?: string;

  raw: Record<string, unknown>;
}
```

### 13.4. Universal Transaction Mapper (`UniversalTxType` & `transactionTypeMapper.ts`)

To provide consistent visualization, badge coloring, and cross-exchange transaction analysis across Bybit, Bitget, and OKX, CPM normalizes hundreds of exchange-specific event codes into 10 universal categories:

```typescript
export type UniversalTxType =
  | 'ALL'
  | 'TRADE'
  | 'FUNDING_FEE'
  | 'TRANSFER_IN'
  | 'TRANSFER_OUT'
  | 'LIQUIDATION'
  | 'INTEREST'
  | 'REWARDS'
  | 'DELIVERY'
  | 'OTHERS';
```

| Universal Type | Badge Label | Bybit Source Types | Bitget Source Types | OKX Source Codes / Subtypes | Description |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `TRADE` | Trade | `TRADE` | `ORDER_DEALT_IN`, `ORDER_DEALT_OUT`, `TRANSACTION_FEE` | `2` (Trade), buy/sell executions, close PnL | Trades and order executions |
| `FUNDING_FEE` | Funding Fee | `SETTLEMENT` | `FUNDING_FEE_IN`, `FUNDING_FEE_OUT` | `14` (Funding Fee), funding expense/income | Periodic swap funding payments and receipts |
| `TRANSFER_IN` | Transfer In | `TRANSFER` (cashFlow > 0) | `TRANSFER_IN`, `DEPOSIT` | `1` (Transfer), `20` (Deposit), incoming subaccount | Deposits and incoming transfers |
| `TRANSFER_OUT` | Transfer Out | `TRANSFER` (cashFlow < 0) | `TRANSFER_OUT`, `WITHDRAW` | `1` (Transfer), `21` (Withdrawal), outgoing subaccount | Withdrawals and outgoing transfers |
| `LIQUIDATION` | Liquidation | `LIQUIDATION`, `ADL` | `LIQUIDATION`, `FORCE_CLOSE` | `3` (Delivery), forced close, auto-deleveraging | Forced liquidations and ADL events |
| `INTEREST` | Interest | `INTEREST` | `INTEREST`, `BORROW_FEE` | `7` (Interest), borrow charges and loan deductions | Margin interest and borrowing fees |
| `REWARDS` | Rewards | `BONUS`, `AIRDROP` | `REWARD_BONUS`, `COUPON` | `13` (Claim), trial funds, vouchers, fee rebates | Bonuses, trial funds, and fee rebates |
| `DELIVERY` | Delivery | `DELIVERY` | `SETTLE_DELIVERY` | `3` (Delivery), futures delivery and option exercises | Contract expirations and settlements |
| `OTHERS` | Others | `CONVERT`, `OTHER` | `OTHER`, `SYSTEM_ADJUST` | `8` (Fee deduction), conversions, misc. entries | Miscellaneous system adjustments |

### Key Fields for Financial Auditing

| Field | Description | Used By |
|-------|-------------|---------|
| `transactionTime` | Timestamp of the event | Sorting, grouping, period filtering |
| `type` | Native or standardized event type | Filtering and universal category classification |
| `funding` | Funding fee amount (positive = received, negative = paid) | KPI cards, PnL computation, `computeRealPnL()` |
| `fee` | Trading fee amount | Net fee auditing, PnL computation |
| `cashFlow` | Cash flow component of the transaction | `computeRealPnL()` — `cashFlow + funding - fee` |
| `change` | Net change to wallet balance (`cashFlow + funding - fee`) | Reconciliation with exchange wallet balance |

### Sync & Cache Services

| Service | IndexedDB Store | Functions |
|---------|-----------------|-----------|
| `BybitTransactionService` | `bybit-transaction-log`, `bybit-transaction-meta` | `syncWithCache()`, `syncIncremental()`, `computeStats()`, `filterEntries()` |
| `BitgetTransactionService` | `bitget-transaction-log`, `bitget-transaction-meta` | `syncWithCache()`, `syncIncremental()`, `computeStats()`, `filterEntries()` |
| `OkxTransactionService` | `okx-transaction-log`, `okx-transaction-meta` | `syncWithCache()`, `syncIncremental()`, `computeStats()`, `filterEntries()` |

### Computed Statistics (`computeStats`)

Returns derived metrics from filtered entries for each exchange:

```typescript
{
  totalCount: number;
  typeBreakdown: Record<string, number>;
  stable: CurrencyStats;
  perCurrency: Record<string, CurrencyStats>;
  aggregatedUsd: CurrencyStats;
}
```

---

## 14. Unifiers and Mathematical Standardizations (`src/utils/`)

A unificação perfeita dos dados repousa sobre utilitários determinísticos e de alta precisão baseados na biblioteca `Big.js` para cálculos financeiros críticos.

### 14.1. Tratamento de Posições e Históricos Inversos (`inverseUtils.ts`)
Para sanar o problema de as corretoras reportarem tamanhos e volumes em unidades fundamentalmente distintas dependendo do tipo de margem (Linear vs Inversa), as lógicas de conversão foram centralizadas:

#### 1. Cálculo de Posições Abertas (`getOpenPositionSizeAndValue`)
*   **Contratos Lineares (ex: BTCUSDT):** 
    *   Tamanho (`size`) = Quantidade de Moedas (`size` bruto).
    *   Valor Nocional USD (`notionalUsd`) = `size` × `markPrice`.
*   **Contratos Inversos Bybit (ex: BTCUSD):**
    *   Tamanho em Cripto (`size`) = `positionIM` (margem) / `entryPrice` ou derivado de `positionValue` / `entryPrice`. No caso Bybit, como o `size` enviado é em USD, convertemos para tamanho de moeda dividindo o valor nocional (USD) pelo preço de entrada (`value / entryPrice`).
    *   Valor Nocional USD (`notionalUsd`) = `size` bruto (que já representa a quantidade em USD do contrato).
*   **Contratos Inversos Bitget (ex: BTCUSD):**
    *   Tamanho em Cripto (`size`) = `size` bruto × `contractValue` (obtido via `getBitgetInverseContractVal(symbol)`).
    *   Valor Nocional USD (`notionalUsd`) = `size` (em cripto) × `markPrice`.

#### 2. Cálculo de Posições Fechadas / Histórico (`getHistoryPositionSizeAndValue`)
*   **Bybit Linear:**
    *   `size` = `size` bruto (em cripto).
    *   `notionalUsd` = `cumEntryValue` (já retornado em USD/USDT).
*   **Bybit Inversa:**
    *   `size` = `cumEntryValue` (valor bruto em cripto).
    *   `notionalUsd` = `size` bruto (volume contratual em USD).
*   **Bitget Inversa:**
    *   `size` = `closeTotalPos` × `getBitgetInverseContractVal(symbol)`.
    *   `notionalUsd` = `size` × `closePrice`.

### 14.2. Extração de Moedas e Mapeamento de Atributos (`unifiers.ts`)
*   **Direção da Posição (`mapPositionSide`):** Normaliza as strings `Buy`/`Sell`/`long`/`short`/`net` para as variantes literais `'long' | 'short' | 'net'`.
*   **Modo de Margem (`mapMarginMode`):** Normaliza `cross`/`isolated`/`fixed`/`crossed`/`0`/`1` para as variantes literais `'cross' | 'isolated' | 'unknown'`.
*   **Ativos Base e Cotação (`extractBaseCoin` & `extractQuoteCoin`):** 
    *   OKX: Realiza o split por hífen (ex: `BTC-USDT-SWAP` -> Base: `BTC`, Quote: `USDT`).
    *   Bybit & Bitget: Filtra sub-caracteres (como `_` em spot) e fatias de strings conhecidas (sufixos `USDT`, `USDC`, `USD`, `PERP`) de forma determinística para isolar os tickers reais das moedas.
*   **Moeda de Liquidação (`extractCcy`):** Extrai a moeda de liquidação/margem apropriada com fallback para a moeda de cotação.

### 14.3. Detecção de Quantidade em Ordens (`detectQtyIsCoin`)
Localizado em `src/utils/inverseUtils.ts`, resolve ambiguidades de representação de ordens em contratos inversos:
*   **Bitget:** `qtyIsCoin = true` (tamanho já vem expresso na moeda subjacente).
*   **OKX & Bybit (Inversos):** `qtyIsCoin = false` (tamanho expresso em contratos cotados em USD).
*   **Outras / Mocks:** Heurística comparativa calculando a proximidade matemática entre `actualVal` e as projeções `qty * price` vs `qty`.

### 14.4. Mapeamento Unificado de Tipos de Instrumentos (`mapInstrumentType`)
Localizado em `src/utils/instrumentTypeMapper.ts`, mapeia categorias nativas das corretoras para `UnifiedInstrumentType` (`'SPOT' | 'PERP' | 'INVERSE' | 'FUTURES' | 'OPTION' | 'UNKNOWN'`):
*   **Bybit:** `LINEAR` -> `PERP`, `INVERSE` -> `INVERSE`, `SPOT` -> `SPOT`, `OPTION` -> `OPTION`.
*   **Bitget:** `USDT-FUTURES` / `USDC-FUTURES` -> `PERP`, `COIN-FUTURES` -> `INVERSE`, `SPOT` -> `SPOT`.
*   **OKX:** `SWAP` com USDT/USDC -> `PERP`, `SWAP` com coin margin -> `INVERSE`, `FUTURES` com USDT/USDC -> `FUTURES`, `FUTURES` com coin margin -> `INVERSE`, `SPOT`/`MARGIN` -> `SPOT`, `OPTION` -> `OPTION`.

---

## 15. Modelo Matemático de Exposição do Hedge Pro (`src/utils/hedgeUtils.ts`)

O módulo `hedgeUtils.ts` define a matemática autoritativa do **Hedge Pro Dashboard** para monitoramento de risco e proteção de capital através de contratos inversos (COIN-M).

### 15.1. Princípio Fundamental de Proteção (Inverse Short)
*   **Inverse Short (Perna Protegida):** Trava o valor em USD no preço de entrada (`entryPrice`) através da função `getInverseShortUsdEntryValue(pos)`:
    *   **Bybit / OKX:** O `notionalUsd` representa o valor nominal contratual fixo em USD e não oscila com o `markPrice`.
    *   **Bitget:** O valor protegido é calculado multiplicando a quantidade em moeda (`size`) pelo preço de entrada (`entryPrice`).
    *   O montante protegido é limitado (capped) pelo saldo total existente na mesma moeda (`totalAssetBal`).
*   **Inverse Long (Perna Exposta e Alavancada):** Não oferece proteção de capital; a totalidade do saldo da moeda mais o valor alavancado da posição sofrem variação com a oscilação do ativo.

### 15.2. Fórmulas de Exposição e Níveis por Posição (`HedgePositionLevels`)
Para cada posição ativa associada ao saldo da moeda:
1.  **Valor da Posição em USD (`positionValueUsd`):** `notionalUsd` ou `size * markPrice`.
2.  **Entrada em USD (`entryUsd`):** Para Shorts = `getInverseShortUsdEntryValue(pos)`; Para Longs = `0`.
3.  **Valor Protegido (`protectedUsd`):** Para Shorts = `min(entryUsd, assetBalUsd)`; Para Longs = `0`.
4.  **Valor Exposto Base (`exposedBaseUsd`):** `max(0, assetBalUsd - protectedUsd)`.
5.  **Valor Alavancado (`leveragedUsd`):** Para Longs = `positionValueUsd`; Para Shorts = `0`.
6.  **Valor Total Exposto (`exposedUsd`):** `exposedBaseUsd + leveragedUsd`.
7.  **Condição de Sobre-exposição (`overexposed`):** Ativada se `exposedPct > 100%` (posições Long) ou se a posição não possui saldo de cobertura associado (`totalAssetBal <= 0`).

### 15.3. Modelo de Portfólio Além de 100% (Beyond-100% Model)
A barra global de exposição consolida o capital do portfólio usando como base de 100% o **Total Equity** (`Σ balance usdValue`):
*   `Protected % = (Total Protected / Total Equity) * 100`
*   `Exposed % = (max(0, Total Equity - Total Protected) / Total Equity) * 100`
*   `Leveraged % = (Total Leveraged / Total Equity) * 100` (estende além dos 100% da barra para indicar risco de alavancagem direcional).

---

## 16. API Credentials & Configuration Interface (`ApiCredentials`)

Localizada em `src/store/apiKeysStore.ts`, define a estrutura canônica das credenciais de conexão do usuário com suporte a roteamento regional, subcontas e carteiras de funding:

```typescript
export type Exchange = 'bybit' | 'bitget' | 'okx';
export type AccountType = 'classic' | 'uta';
export type ApiEnvironment = 'mainnet' | 'testnet';
export type BybitRegion =
  | 'global'
  | 'global_bytick'
  | 'brazil'
  | 'brazil_int'
  | 'argentina'
  | 'argentina_int'
  | 'netherlands'
  | 'turkey'
  | 'kazakhstan'
  | 'georgia'
  | 'uae'
  | 'eea'
  | 'indonesia'
  | 'japan'
  | 'hongkong';

export interface ApiCredentials {
  id: string;
  label: string;
  exchange: Exchange;
  apiKey: string;
  apiSecret: string;
  passphrase?: string;
  isActive: boolean;
  accountType?: AccountType; // Bitget: 'classic' vs 'uta'
  environment?: ApiEnvironment; // Bybit: 'mainnet' vs 'testnet'
  bybitRegion?: BybitRegion; // Bybit: regional domain / origin header
  includeFunding?: boolean; // Seletor para ler saldo de funding/spot
  isSubAccount?: boolean; // Marcação visual de subconta subordinada
}
```

---

## 17. Market Analytics & Quantitative Derivatives Interfaces (`src/types/marketAnalytics.ts`)

Define as estruturas normalizadas para o terminal quantitativo cross-exchange:

```typescript
export type MarketType = 'ALL' | 'PERP' | 'INVERSE' | 'SPOT';
export type MarketAnalyticsTimeframe = '5m' | '15m' | '30m' | '1h' | '4h' | '1d';

export type MarketRegime =
  | 'LONG_ACCUMULATION'
  | 'SHORT_SQUEEZE'
  | 'AGGRESSIVE_SHORTING'
  | 'LONG_LIQUIDATION'
  | 'NEUTRAL_CONSOLIDATION';

export interface FundingArbitrageOpportunity {
  symbol: string;
  highestExchange: ExchangeName;
  highestRate: number;
  lowestExchange: ExchangeName;
  lowestRate: number;
  spread8h: number;
  spreadApr: number; // spread8h * 3 * 365
  longExchange: ExchangeName;
  shortExchange: ExchangeName;
  nextFundingTime: number;
}

export type CvdDivergenceType = 'BULLISH_ABSORPTION' | 'BEARISH_ABSORPTION' | 'NONE';

export interface MarketAnalyticsSnapshot {
  symbol: string;
  timestamp: number;
  currentPrice: number;
  priceChange24h: number;
  volume24h: number;
  openInterestUsd: number;
  openInterestChange24h: number;
  benchmarkFundingRate8h: number;
  benchmarkFundingApr: number;
  netTakerCvd: number;
  sentimentIndex: number; // 0 to 100 (Fear & Greed)
  regime: MarketRegime;
  arbitrage: FundingArbitrageOpportunity[];
  cvdDivergence: CvdDivergenceType;
  smartMoneySentiment: {
    retailRatio: number;
    topTraderRatio: number;
    divergenceAlert: boolean;
  };
}
```

---

## 18. PIKA AI Subsystem Interfaces (`src/types/aiTypes.ts` & `src/services/ai/aiToolRegistry.ts`)

Define as estruturas de dados para o subsistema de inteligência quantitativa e auditoria:

```typescript
export type AiProviderType = 'gemini' | 'ollama' | 'openrouter' | 'openai' | 'anthropic' | 'custom';

// 7 ferramentas registradas em AI_TOOL_DEFINITIONS (src/services/ai/aiToolRegistry.ts)
export type RegisteredAiToolName =
  | 'aiGetPortfolioBalances'
  | 'aiGetOpenPositions'
  | 'aiGetHedgeCorrelationSummary'
  | 'aiGetFundingFeesHistory'
  | 'aiGetMarketFundingRates'
  | 'aiGetTradingFeesHistory'
  | 'aiGetClosedPositionsSummary';

export interface AiModelConfig {
  id: string;
  name: string;
  provider: AiProviderType;
  modelId: string;
  baseUrl?: string;
  apiKey?: string;
  isActive: boolean;
  isPrimary: boolean;
  isFallback: boolean;
  fallbackOrder?: number;
  temperature: number;
  topP: number;
  maxTokens: number;
  systemInstruction?: string;
  maxRpm: number; // 0 = unlimited
  maxRpd: number; // 0 = unlimited
  currentRpmCount?: number;
  currentRpdCount?: number;
  lastUsedTimestamp?: number;
  lastPingStatus?: 'healthy' | 'unreachable' | 'deprecated' | 'quota_exceeded' | 'unknown';
  lastPingLatencyMs?: number;
  lastPingMessage?: string;
  lastPingAt?: number;
  supportsTools?: boolean;
}

export interface AiAuditToolInvocation {
  name: string;
  args: Record<string, any>;
  executionTimeMs: number;
  resultSummary: string;
}

export interface AiChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: number;
  status?: 'sending' | 'thinking' | 'streaming' | 'complete' | 'error' | 'cancelled';
  toolsInvoked?: AiAuditToolInvocation[];
  usedModelName?: string;
  wasFallback?: boolean;
  errorMessage?: string;
  auditLogId?: string;
  rawDebug?: AiRawDebugData;
  unverifiedData?: boolean;
  auditWarning?: string;
  incompatibleToolModel?: boolean;
  recommendedModelSuggestion?: string;
}

export interface AiAuditLogEntry {
  id: string;
  timestamp: number;
  modelId: string;
  modelName: string;
  provider: AiProviderType;
  wasFallback: boolean;
  fallbackReason?: string;
  type: 'chat_query' | 'diagnostic_chip' | 'tool_execution';
  userMessage: string;
  assistantResponse: string;
  toolsInvoked: AiAuditToolInvocation[];
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  durationMs: number;
  latencyFirstTokenMs?: number;
  status: 'success' | 'rate_limited' | 'error' | 'refused_out_of_scope' | 'cancelled';
  errorMessage?: string;
  fullPayloadSnapshot?: {
    sentPrompt?: string;
    rawToolResults?: any;
    requestPayload?: any;
    rawResponse?: any;
    rawDebug?: AiRawDebugData;
  };
  rawDebug?: AiRawDebugData;
}

export interface AiTelemetryStats {
  totalCalls: number;
  totalPromptTokens: number;
  totalCompletionTokens: number;
  totalTokens: number;
  totalDurationMs: number;
  averageLatencyMs: number;
  estimatedCostUsd: number;
  lastActivityTimestamp: number | null;
}
```

---

## 19. Theme Engine & Currency Diagnostics Interfaces

### 19.1 Multi-Theme & Custom Palette Interfaces (`src/utils/themeMode.ts`)

Define os 5 modos visuais suportados (`dark`, `light`, `wise-dark`, `wise-light`, `custom`), os 10 tokens editáveis (+ 3 tokens derivados) e os temas salvos no `useSettingsStore`:

```typescript
export const THEME_MODES = ['dark', 'light', 'wise-dark', 'wise-light', 'custom'] as const;
export type ThemeMode = (typeof THEME_MODES)[number];

export interface CustomThemeTokens {
  canvas: string;
  surface: string;
  elevated: string;
  elevatedHover?: string;
  line: string;
  lineStrong?: string;
  fg: string;
  fgMuted: string;
  accent: string;
  accentHover?: string;
  success?: string;
  danger?: string;
  warning?: string;
}

export interface SavedCustomTheme {
  id: string;
  name: string;
  palette: CustomThemeTokens;
  updatedAt: number;
}

export interface ThemePreset {
  id: string;
  nameKey: string;
  palette: CustomThemeTokens;
}
```

### 19.2 Currency & Stablecoin API Diagnostics (`src/services/currency/currencyTypes.ts`)

```typescript
export type SupportedLocale = 'en-US' | 'en-GB' | 'it-IT' | 'es-419' | 'pt-BR' | 'pt-PT';
export type SupportedFiatCurrency = 'USD' | 'EUR' | 'GBP' | 'BRL';

export interface ApiProviderDiagnostic {
  status: 'connected' | 'cached' | 'error';
  lastUpdated: number | null;
  latencyMs?: number;
  error?: string | null;
  endpoint: string;
}

export interface CurrencyApiDiagnostics {
  frankfurter: ApiProviderDiagnostic; // https://api.frankfurter.dev/v2/rates
  coingecko: ApiProviderDiagnostic;   // https://api.coingecko.com/api/v3/simple/price
}
```

