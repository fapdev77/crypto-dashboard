# Technical Specifications & Architecture Design

> **Document Version:** 2.72.0  
> **Status:** Production-Ready & Verified  
> **Test Coverage:** 130 test files, 1065 passing tests (Vitest 4.1)

---

## 1. Purpose (O Porquê)
O **Crypto Portfolio Manager (CPM)** soluciona o problema de fragmentação de informações no trading e gestão de carteiras de criptomoedas. Ele consolida, em tempo real, saldos de carteiras, histórico contábil de transações, métricas de hedge delta-neutral, taxas de financiamento (funding rates) e posições de derivativos de três exchanges isoladas (**Bitget**, **Bybit**, **OKX**) sob uma interface de "painel único de vidro" (Single Pane of Glass).

O objetivo central é fornecer velocidade analítica extrema, inteligência quantitativa (incluindo o assistente e auditor **PIKA**) e uma postura de segurança **Zero-Trust**: as credenciais de API do usuário nunca são armazenadas em servidores terceiros, operando estritamente de forma local no navegador.

---

## 2. System Architecture (Hybrid-Proxy Client)
O CPM adota uma arquitetura em duas camadas (2-Tier Local Hybrid-Proxy) projetada para superar as restrições de CORS impostas pelos navegadores sem comprometer o isolamento de segredos:

```
┌────────────────────────────────────────────────────────────────────────┐
│                   Tier 1: Client-Side (React 19 / Vite)                │
│                                                                        │
│  [UI Components & Views] ◄──► [Zustand 5 Micro-Stores]                 │
│             │                           │                              │
│             ├─► [i18n, Theme & Currency] ┼─► (6 Locales / 5 Themes /   │
│             │                           │      Frankfurter v2 + CoinGecko)│
│             ├─► [Web Crypto API] ───────┼─► (Local Key Encryption)     │
│             │   (PBKDF2 600k + AES-GCM) │                              │
│             ├─► [IndexedDB SWR Cache] ──┴─► (14 Object Stores)         │
│             │   (crypto-dashboard-cache)                               │
│             ├─► [PIKA AI Subsystem] ────► (Ollama / Gemini / 7 Tools)  │
│             │                                                          │
│             └─► [BaseExchangeAdapter] (Client-side HMAC-SHA256 Sign)   │
│                       │                                                │
│                       ▼ (Pre-signed Headers + Body)                    │
└───────────────────────┼────────────────────────────────────────────────┘
                        │ hybridFetch (Client direct or /api/proxy)
                        ▼
┌────────────────────────────────────────────────────────────────────────┐
│               Tier 2: Backend "Dumb" Relay (Express / Serverless)       │
│                                                                        │
│   Node.js / Express Proxy (`server.ts` & Vercel `/api/proxy.ts`)       │
│   • SSRF Protection: Rigorous Domain Allowlist Validation              │
│   • Zero-Knowledge: Forwards pre-signed headers without tampering      │
│   • Zero-Storage: Never persists secrets, logs, or payload bodies      │
└───────────────────────┼────────────────────────────────────────────────┘
                        │
                        ▼ (Official REST Endpoints)
             ┌──────────┴──────────┐
             ▼                     ▼
     [Bybit V5 UTA]         [OKX V5 API]
     [api.bybit.com]        [api.okx.com]
     [bybit.nl / etc]              ▼
                            [Bitget V2 API]
                            [api.bitget.com]
```

- **Tier 1: Client-Side (React 19 / Vite / TypeScript):**
  - Gerencia toda a UI, renderizações reativas, micro-stores (Zustand 5.0), polling REST, e criptografia nativa no navegador (`window.crypto.subtle`).
  - Credenciais de API residem exclusivamente em `localStorage`, protegidas por senha mestra com PBKDF2 (600.000 iterações) e AES-GCM 256-bit, com bloqueio global de sessão e tela mandatória de migração.
  - Conexões WebSockets de dados sensíveis são excluídas do painel operacional, operando apenas de forma pontual e isolada na ferramenta de diagnóstico **API Tester**.
- **Tier 2: Backend "Dumb" Relay (`server.ts` & Vercel Serverless `/api/proxy.ts`):**
  - Servidor mínimo e estático em Node.js/Express cuja única função é atuar como relé para contornar o bloqueio de CORS dos navegadores.
  - Não armazena nem processa segredos: recebe cabeçalhos criptográficos já montados e assinados na ponta do cliente, repassando-os de forma transparente para os endpoints oficiais das corretoras.
  - Valida rigorosamente os domínios de destino contra uma allowlist estrita para prevenir vulnerabilidades de SSRF.

---

## 3. Tech Stack & Dependency Risk Graph

- **Core Framework & Runtime:** React 19, TypeScript ~5.8, Vite 6, Node.js LTS (engines `>=24`).
- **Styling & UI Engine:** Tailwind CSS v4 (`@theme` CSS variables), sistema multi-temas (`themeMode.ts`), Lucide React (ícones), Radix UI (Tooltips acessíveis).
- **Internationalization (i18n):** `i18next` e `react-i18next` com 6 idiomas suportados (`pt-BR`, `pt-PT`, `en-US`, `en-GB`, `es-419`, `it-IT`, 3.402 chaves cada).
- **Multi-Currency System:** `CurrencyService.ts` integrado concorrentemente à **Frankfurter API v2** (`api.frankfurter.dev`) e à **CoinGecko API** (`api.coingecko.com` para USDT/USD), com TTL configurável (5–60 min), cache offline e diagnósticos (`CurrencyApiDiagnostics`).
- **State Management:** Zustand 5.0 (arquitetura desacoplada de **14 micro-stores** com persistência local).
- **Data Caching & Persistence:** IndexedDB nativo via biblioteca `idb` 8.0, com SWR (Stale-While-Revalidate) e versionamento de banco (`DB_VERSION 12`).
- **Precision Math:** Big.js para cálculos financeiros de alta sensibilidade (evita perdas de precisão por ponto flutuante em taxas de funding e ratios de hedge).
- **AI Subsystem:** `@google/genai` (v1.29.0) para integração direta com Gemini Cloud, client REST nativo para Ollama local (`localhost:11434`), `react-markdown` e `remark-gfm` para formatação rica de respostas.
- **Reporting & Charts:** Recharts 3.8 (gráficos interativos de Open Interest, CVD, Hedge Pro e Telemetria de IA), jsPDF + jsPDF-AutoTable (exportação visual de PDFs), SheetJS `xlsx` (exportação de planilhas).
- **Test Automation:** Vitest 4.1 com jsdom e `@testing-library/react`. Cobertura contínua com **130 arquivos de teste e 1065 testes unitários e de integração automatizados** 100% verdes.

### 3.1. Terminologia de Mercado Mantida em Inglês

Decisão de produto, não pendência de tradução: o jargão técnico abaixo permanece **em inglês nos 6 locales** (`pt-BR`, `pt-PT`, `en-US`, `en-GB`, `es-419`, `it-IT`), inclusive quando aparece dentro de uma frase traduzida (ex.: "`PnL` realizado", "posição `Long`").

| Termo | Uso no app |
|---|---|
| **Long** / **Short** | Lado da posição (`Long`, `Short`, `Open Long`, `Close Short`, `Longs`/`Shorts` nas estatísticas). |
| **Hedge** | Conceito de proteção do capital e rótulos de cobertura. |
| **Hedge Pro** | Nome do painel Delta-Neutral da sidebar. |
| **PnL** | Resultado financeiro (`PnL`, `Unrealized PnL`, `Realized PnL`, `Total PnL`). |
| **ROE** | Retorno sobre a margem, exibido ao lado do PnL. |
| **Funding** / **Funding Fee** | Taxas de financiamento de contratos perpétuos. |

Regra de revisão: esses termos **não devem ser traduzidos nem apontados como texto faltante de i18n**; alterá-los é decisão de produto. O que continua sujeito à tradução é todo o texto ao redor (rótulos, tooltips, mensagens, vazios e confirmações) e a formatação de valores, que sempre segue a moeda fiat ativa e o locale selecionado.

---

## 4. Normalization Layer & Exchange Adapters

O CPM adota o **Padrão Adapter** associado a um orquestrador centralizador (`ExchangeAggregator.ts`). Essa camada isola a heterogeneidade das APIs das corretoras e garante a aderência estrita aos princípios SOLID (especialmente SRP e Open/Closed Principle).

### 4.1. Interface Unificada (`IExchangeAdapter`)
Localizada em `src/services/adapters/IExchangeAdapter.ts`, dita o contrato formal exigido para cada corretora integrada:
- `fetchAndNormalize(key, start, end)`: Recuperação e normalização de posições fechadas (`UnifiedHistoryPosition[]`).
- `fetchBills(key, start, end)`: Recuperação do fluxo de caixa e depósitos/saques (`UnifiedBillRecord[]`).
- `getOpenOrders(key)` & `getHistoryOrders(key, start, end)`: Normalização de ordens ativas e executadas (`UnifiedOrder[]`).
- `fetchInstrumentMetadata(symbol)`: Classificação de tipo de instrumento e base/quote.

### 4.2. Base Abstrata e Tolerância a Clock Skew (`BaseExchangeAdapter`)
Todas as implementações concretas herdam de `BaseExchangeAdapter` (`src/services/adapters/BaseExchangeAdapter.ts`):
- **Time Synchronization Engine:** Dispara chamadas de sincronização com throttling de 5 minutos aos endpoints públicos das corretoras (`/api/v5/public/time` na OKX, `/v5/market/time` na Bybit, `/api/v2/public/time` na Bitget).
- **Offset Calibration:** Calcula `timeOffset = serverTime - localTime`. Ao assinar payloads HMAC-SHA256, utiliza `Date.now() + this.timeOffset`, prevenindo rejeições por timestamp expirado (e.g. Bybit `recvWindow` < 5000ms).

### 4.3. Implementações Concretas de Adaptadores
1. **BybitAdapter (`BybitAdapter.ts`):**
   - Consome a API Bybit V5 Unified Trading Account (UTA).
   - Unifica posições lineares (USDT/USDC) e inversas (settled na moeda base).
   - Suporte a múltiplos ambientes (Mainnet e Testnet) e 15 perfis regionais dedicados (`bybitEndpoints.ts`): Global (`api.bybit.com`), Bytick (`api.bytick.com`), Brasil/Argentina padrão e International (`x-site-id: BRA_BTL` / `ARG_BTL`), Holanda (`api.bybit.nl`), Turquia (`api.bybit.tr`), Cazaquistão (`api.bybit.kz`), Geórgia (`api.bybitgeorgia.ge`), UAE (`api.bybit.ae`), EEA (`api.bybit.eu`), Indonésia (`api.bybit.id`), Japão (`api.manepa.jp` / `api-testnet.manepa.jp`) e Hong Kong (`api.spark-fintech.com` / `api-testnet.spark-fintech.com` com cabeçalho `x-refer-site-id: HKG`).
   - Short-Polling coordenado de MarkPrice e PnL não realizado no `useMultiExchangeWS`.
2. **BitgetClassicAdapter & BitgetUTAAdapter (`BitgetClassicAdapter.ts`, `BitgetUTAAdapter.ts`, `BitgetAdapter.ts`):**
   - **BitgetClassicAdapter:** Opera no ecossistema clássico de carteiras segregadas da Bitget (Mix/Futures via `/api/v2/mix/account/bill` e Spot via `/api/v2/spot/account/assets`).
   - **BitgetUTAAdapter:** Opera no novo modelo de conta unificada de trading da Bitget (`/api/v2/user/bills-record`).
   - **Precificação Dinâmica de Tokens:** Consulta em tempo real `/api/v2/spot/market/tickers` com cache de 60 segundos e fallback via proxy (`fetchTokenUsdPrice`), evitando avaliações incorretas de moedas mantidas na carteira de financiamento.
   - Suporte a seleção de subcontas (`isSubAccount`) e controle de inclusão da carteira de funding (`includeFunding`).
3. **OkxAdapter (`OkxAdapter.ts`):**
   - Consome a API OKX V5 com autenticação por chave, secret e passphrase.
   - **Dual-Wallet Engine:** Consulta simultânea da conta de trading (`/api/v5/account/balance`) e da carteira de funding (`/api/v5/asset/balances`), com avaliação patrimonial consolidada e tags visuais `UNIFIED` e `FUNDING`.
   - Paginação baseada em cursors temporais descendentes (`after` / `billId`).

### 4.4. Camada de Unificadores Matemáticos (`src/utils/`)
- `inverseUtils.ts`: Resolve a assimetria matemática de dimensionamento entre derivativos lineares e inversos:
  - *Bybit Inversa:* O campo `size` representa o montante em USD; o base size em cripto é derivado de `cumEntryValue / entryPrice`.
  - *Bybit Linear:* O campo `size` representa o montante em cripto; o notional em USD é `cumEntryValue`.
  - *Bitget Inversa:* Multiplica o número bruto de contratos pelo valor contratual (`getBitgetInverseContractVal`) para se obter a quantidade real na moeda base.
  - *OKX:* Escalonamento pelo multiplicador do contrato (`ctVal`).
- `instrumentTypeMapper.ts`: Converte categorias heterogêneas para o enum canônico `UnifiedInstrumentType` (`SPOT`, `PERP`, `INVERSE`, `FUTURES`, `OPTION`).
- `transactionTypeMapper.ts`: Classifica as transações brutas de Bybit, Bitget e OKX no padrão universal de 10 categorias (`UniversalTxType`).

---

## 5. Data Flow and Synchronization Engines

O CPM opera múltiplos mecanismos especializados de sincronização em segundo plano para garantir frescor de dados sem sobrecarregar as APIs das corretoras:

```
[UI Components]
       │
       ├─► (Instant Render via IndexedDB) ──► [crypto-dashboard-cache]
       │                                              ▲
       └─► (Incremental Delta Trigger) ────┐          │ (Merge & Save)
                                           ▼          │
                                   [UnifiedSyncManager]
                                           │
                                   [ExchangeAdapters]
                                           │
                                   (CORS proxyFetch)
                                           ▼
                                 [Official REST APIs]
```

### 5.1. Sincronização de Histórico (SWR & Coordenação Global)
- **SWR (Stale-While-Revalidate):** Na montagem das abas de histórico, os hooks (`usePositionHistory`, `useOrderReports`) leem instantaneamente o cache local do IndexedDB e iniciam requisições em segundo plano para capturar novos deltas.
- **Global Sync Coordination (`lastSyncTime`):** A navegação entre abas de histórico consulta o timestamp global de sincronização. Se uma sincronização foi concluída recentemente, fetches externos concorrentes são bloqueados.
- **Scroll Position Reset (`useLayoutEffect`):** Ao alternar de aba, o sistema reseta imediatamente a rolagem para o topo do documento, garantindo visualização ergonômica sem saltos visuais.
- **Padronização Temporal (`dateTimeHelper.ts`, `FilterBar.tsx`, `HistoryLimitWarning.tsx`):** Todas as 10 telas com filtro temporal (`PortfolioPerformance`, `ConsolidatedNetChangeReport`, `Bybit/Bitget/OKX Transactions`, `OrderHistory`, `TradeHistory`, `ClosedPositions`, `PnLBySymbol` e `ReportsDashboard`) compartilham `DEFAULT_TIME_PERIOD_MS` (7 dias), o catálogo localizado de 12 predefinições (`getLocalizedTimePeriodOptions`, incluindo `MTD`, `YTD` e `CustomDateRangeModal`), resolução estrita de limites em **UTC-0** via `resolvePeriodDateRange` (delegando a `resolveUtcPeriodDateRange` com aritmética `Date.UTC` imune a horário de verão, mantendo exibição local 24h em linhas/exportações) e o indicador padronizado abaixo da linha de controles do `FilterBar` (`formatUtcPeriodSummary`, alinhado à direita em `data-testid="filterbar-period-summary"` exibindo a janela UTC calculada + contagem de dias, intervalos customizados abertos/fechados ou histórico completo em *All Time*, removendo a duplicação antiga de `PrimaryResultSection` em `PortfolioPerformance`), além da estimativa de alcance em `estimateRequestedPeriodDays` para alertar sobre o limite de 90 dias das APIs da OKX e Bitget. No Histórico de Trades (`TradeHistory`), a filtragem e ordenação avaliam a data efetiva de execução (`updatedTime || createdTime`).

### 5.2. Transaction Log Sync Engines (Bybit, Bitget, OKX)
- **Progressive Deep Sync:** Cada exchange possui uma engine dedicada (`useBybitTransactionSync`, `useBitgetTransactionSync`, `useOkxTransactionSync`) que realiza o backfill estruturado do histórico em blocos de 7 dias, salvando checkpoints de progresso (`meta-stores`).
- **Sync Incremental:** Concluído o deep sync, requisições de baixa frequência buscam apenas eventos ocorridos após o último timestamp cacheado.
- **Sumário Executivo nos Modais (Total Stats Summary):** Modais de detalhes calculam em tempo real totais agregados de volume, taxas pagas e variação patrimonial do lote transacional.

### 5.3. Consolidated Net Change Aggregation Pipeline
- **Orquestração Cross-Exchange:** O hook `useConsolidatedTransactions` consome logs normalizados de Bybit, Bitget e OKX através da interface unificada.
- **Agregação Hierárquica:** O pipeline agrupa dados primariamente por Corretora (`exchange`) e secundariamente por Ativo (`currency`), computando somatórios de volume de trades, depósitos, saques, taxas e funding com precisão decimal via `Big.js`.
- **4 Macro KPI Cards:** Calcula os indicadores consolidados no topo do painel (*Total Transactions*, *Total Funding PnL*, *Total Transaction Fees*, *Consolidated Net Change*).
- **Exportação Multiformato:** Emissão de relatórios em CSV, Excel (.xlsx) e PDF diagramado com jsPDF-AutoTable.

### 5.4. Portfolio Performance Engine (`usePortfolioPerformance.ts`)
- **Pipeline Analítico Integrado:** Transforma os extratos contínuos de transações e saldos em um conjunto completo de métricas executivas de desempenho e risco:
  - *Balance Evolution & Cash Flow:* Curva dual de evolução patrimonial e variação líquida acumulada.
  - *Temporal Breakdown:* Decomposição de resultados por mês e por dia da semana (segunda a domingo).
  - *Price Milestone Analysis:* Amostragem de PnL por faixas/degraus de preço do ativo selecionado.
  - *Primary Results:* Capital Investido, Saldo Final, Resultado Bruto, Resultado Líquido, ROI Líquido %, Retorno Acumulado e Taxa Anualizada.
  - *Operations & Fees:* Contagem de transações, segregação de taxas (Trading vs Funding vs Transfers) e cálculo da Razão de Arrasto de Taxas (**Fee Drag Ratio**).
  - *Advanced Risk Metrics:* Profit Factor com classificação qualitativa, Win Rate diário e Índice de Consistência (desvio padronizado dos retornos diários).
- **Arquitetura de Alta Eficiência e Responsividade:**
  - Janela temporal padrão inicial de **7 dias** para cálculo instantâneo, com eixo X temporal contínuo em UTC-0 (`buildEvolutionTimelineConfig`) adaptando ticks ao filtro selecionado (4h intradiário em *Today*, diário/multidiário até 45d, quinzenal/mensal até 185d e mensal com ano em >185d) e ancoragem à janela filtrada.
  - Downsampling temporal com preservação de extremos limitando séries a um máximo de **80 pontos**.
  - Animações SVG Recharts desativadas (`isAnimationActive={false}`) para renderização sem atraso.
  - Subscrições atômicas e granulares no Zustand para eliminar re-renderizações durante sincronizações de fundo.
  - Componentes memoizados (`React.memo`) em todas as 6 seções analíticas.

### 5.5. Funding Sync Engine (Aggregation-First)
- **Pré-Agregação no Serviço:** `FundingService.fetchAndAggregateSummary()` realiza o fetch completo das APIs de taxas de financiamento e pré-calcula os somatórios mensais e acumulados usando Big.js, persistindo apenas registros condensados (`FundingRateSummary`) na store `funding-summaries`.
- **Auto-Sync Inteligente:** O timer de atualização é automaticamente calculado para disparar em `nearestFutureFundingTime + 60s`, atualizando o painel imediatamente após o fechamento da janela de funding.
- **Singleton Locks:** Flags em memória (`syncInProgressRef`, `fetchingRef`, `restartRequestedRef`) previnem disparos concorrentes entre múltiplos componentes.

### 5.6. IndexedDB Schema Overview (DB_VERSION 12)
A base local IndexedDB (`crypto-dashboard-cache`) consolida 14 object stores:

| Store Name | Key Path | Índices | Finalidade |
|---|---|---|---|
| `positionHistory` | `id` | `by-connectionId`, `by-closeUpdateTime` | Histórico de posições fechadas normalizado |
| `cacheMeta` | `connectionId` | — | Metadados de checkpoint do histórico de posições |
| `assetMetadata` | `id` (`exchange_symbol`) | — | Metadados e categorização de instrumentos |
| `orderHistory` | `id` | `by-connectionId`, `by-createdTime` | Histórico de ordens executadas e canceladas |
| `orderCacheMeta` | `connectionId` | — | Metadados de checkpoint do histórico de ordens |
| `bybitRealPnL` | `id` (`connectionId-period`) | — | PnL realizado consolidado por período da Bybit |
| `bybit-transaction-log` | `id` | `by-connectionId`, `by-transactionTime`, `by-symbol`, `by-type`, `by-currency`, `by-category` | Extrato contábil bruto normalizado da Bybit |
| `bybit-transaction-meta` | `connectionId` | — | Checkpoint de sincronização Bybit |
| `bitget-transaction-log` | `id` | `by-connectionId`, `by-transactionTime`, `by-symbol`, `by-type`, `by-currency`, `by-category` | Extrato contábil bruto normalizado da Bitget |
| `bitget-transaction-meta` | `connectionId` | — | Checkpoint de sincronização Bitget |
| `okx-transaction-log` | `id` | `by-connectionId`, `by-transactionTime`, `by-symbol`, `by-type`, `by-currency`, `by-category` | Extrato contábil bruto normalizado da OKX |
| `okx-transaction-meta` | `connectionId` | — | Checkpoint de sincronização OKX |
| `funding-summaries` | `id` (`exchange-symbol`) | `by-exchange`, `by-symbol` | Agregações e somatórios pré-calculados de funding |
| `funding-meta` | `id` (`exchange-symbol`) | `by-exchange` | Metadados de cobertura e frescor de funding |

### 5.7. Armazenamento, Quota e Pruning Histórico (`storageQuota.ts`)
- **Monitoramento em Tempo Real:** Coleta periódica de ocupação via `navigator.storage.estimate()` exibindo espaço consumido e limite do navegador no card `IndexedDBCacheCard.tsx`.
- **Expurgo Seletivo sob Demanda (`pruneHistoryOlderThan`):** Janelas de retenção de 30d, 60d, 90d, 180d, 365d (padrão) e 730d. Remove transações e ordens antigas sem afetar o histórico recente ou os metadados das conexões.

### 5.8. Resiliência de Conexão e Fail-Fast Auth
- **Fail-Fast Incondicional:** Detecção estrita de falhas de credenciais (`isAuthError` analisando HTTP 401/403 e códigos proprietários das corretoras). Ao detectar erro de chave/secret/passphrase/IP, o sistema aborta imediatamente novas tentativas automáticas, protegendo o IP do usuário contra penalidades Cloudflare/Akamai.
- **Backoff Exponencial com Jitter:** Para quedas transitórias de rede ou erros 5xx, o escalonamento aplica intervalos de 5s $\to$ 10s $\to$ 20s $\to$ 40s $\to$ 60s com variação aleatória de jitter, limitado a 5 tentativas antes de acionar o circuit breaker.
- **Global Error Boundary:** Componente raiz que captura exceções não tratadas de renderização no React, oferecendo diagnóstico com stack trace e ações de recuperação rápida ("Reload Dashboard" e "Clear Cache & Reload").

### 5.9. Motor Multi-Temas e Tokenização CSS (`themeMode.ts` & `index.css`)
- **5 Paletas Integradas:** `dark` (Terminal Dark), `light` (Terminal Light), `wise-dark` (`#0a0a0a` / `#171717` / `#2b7fff`), `wise-light` (`#ffffff` / `#f3f3f5` / `#2b7fff`) e `custom` (Customizado).
- **Hidratação Pre-Paint (Zero FOUC):** `src/main.tsx` invoca `readStoredThemeMode()` e `applyThemeMode()` sincronamente antes da montagem do React para definir `data-mode`, `data-theme-palette`, `color-scheme` e variáveis CSS customizadas (`--canvas` até `--warning`).
- **Adaptação Perceptual de Contraste:** A função `isHexColorLight()` calcula luminância ITU-R BT.601 do token `canvas` no modo `custom` para alternar `data-mode="light|dark"` automaticamente e adaptar os tokens de marca das corretoras (`[data-mode="light"] [data-theme="bitget|okx|bybit"]`).
- **Customizador & Gerenciamento de Temas:** `ThemeSettingsCard.tsx` oferece 4 predefinições (`THEME_PRESETS`), 10 tokens editáveis (`TOKEN_FIELDS`), prévia simulada e CRUD completo de temas salvos nomeados (`savedCustomThemes`); `ThemeModeButton.tsx` no cabeçalho exibe o tema ativo e fornece o atalho **"Custom design"** via eventos `navigate-to-tab` e `open-theme-customizer`.

---

## 6. PIKA AI Subsystem Architecture (v2.0+)

O **PIKA (Portfolio Information & Knowledge Assistant)** é um subsistema completo de inteligência analítica quantitativa integrado ao CPM:

```
┌────────────────────────────────────────────────────────────────────────┐
│                        PIKA AI Subsystem Architecture                  │
│                                                                        │
│   [UI: AiChatDrawer / AiPikaChatButton] ◄───► [useAiChatStore]         │
│                     │                                                  │
│                     ▼                                                  │
│             [aiAdapter.ts]                                             │
│                     │                                                  │
│         ┌───────────┴───────────┐                                      │
│         ▼                       ▼                                      │
│  [OllamaProvider]       [GeminiProvider]                               │
│  (Local REST 11434)     (@google/genai SDK)                            │
│         │                       │                                      │
│         └───────────┬───────────┘                                      │
│                     ▼                                                  │
│          [aiToolRegistry.ts]                                           │
│                     │ (Dispatches tool calls)                          │
│                     ▼                                                  │
│          [aiToolExecutors.ts] ──► Reads from Zustand Stores & IndexedDB │
│                     │                                                  │
│                     ├─► Privacy Mode Masking Applied                   │
│                     ├─► [aiAuditLogger.ts] ──► Records telemetry       │
│                     └─► Formatted Data Return to Model                 │
└────────────────────────────────────────────────────────────────────────┘
```

### 6.1. Componentes Centrais
- **`aiAdapter.ts`:** Orquestrador desacoplado de provedores (`ollama`, `gemini`, `openrouter`, `openai`, `anthropic`, `custom`) com failover automático entre modelo primário (`llama3.2:latest`) e fallback (`gemini-3.8-flash`).
- **`aiToolRegistry.ts` & `aiToolExecutors.ts`:** Registro centralizado das **7 ferramentas de leitura** (`aiGetPortfolioBalances`, `aiGetOpenPositions`, `aiGetHedgeCorrelationSummary`, `aiGetFundingFeesHistory`, `aiGetMarketFundingRates`, `aiGetTradingFeesHistory`, `aiGetClosedPositionsSummary`) em conformidade com JSON Schema de Function Calling. O executor acessa diretamente as micro-stores Zustand e os caches locais do IndexedDB.
- **`aiAuditLogger.ts` & `aiFeatureFlag.ts`:** Registram cada interação com payloads e latência para auditoria JSON/CSV, e controlam o kill-switch global via `AI_CHAT_BOT_ENABLED` / `VITE_AI_CHAT_BOT_ENABLED`.
- **`aiRateLimiter.ts` & `aiErrorFormatter.ts`:** Controlam a frequência de chamadas e normalizam mensagens de erro das APIs de IA para formatos legíveis pelo usuário.
- **Mascaramento Automático no Modo Privacidade:** Se o usuário ativar o Modo Privacidade, o `aiToolExecutors.ts` transforma valores financeiros nominais em percentuais ou máscaras, garantindo que nenhum saldo absoluto seja vazado para prompts de IA.

---

## 7. State Management & Micro-Stores Architecture

O CPM implementa uma malha de micro-stores especializadas com Zustand 5.0:

1. **`useApiKeysStore`:** Armazena credenciais (`id`, `exchange`, `apiKey`, `apiSecret`, `passphrase`, `accountType`, `environment`, `bybitRegion`, `includeFunding`, `isSubAccount`, `isActive`). Gerencia o desbloqueio global e criptografia PBKDF2/AES-GCM.
2. **`useConnectionStore`:** Monitora o status das conexões em tempo real (`'connecting' | 'connected' | 'disconnected' | 'error'`).
3. **`useBalancesStore`:** Mantém os saldos normalizados (`UnifiedBalance[]`) com suporte a tags `UNIFIED` e `FUNDING`.
4. **`usePositionsStore`:** Mantém as posições ativas de futuros (`UnifiedPosition[]`).
5. **`useOrdersStore`:** Mantém ordens ativas e em aberto (`UnifiedOrder[]`).
6. **`useSyncCoordinatorStore`:** Coordenador em memória de timestamps e snapshots compartilhados de sincronização.
7. **`useFundingStore`:** Gerencia taxas ao vivo, somatórios agregados, favoritos, histórico e agendamento de auto-sync.
8. **`useMarketAnalyticsStore`:** Gerencia o estado de análise quantitativa cross-exchange (Open Interest, CVD, Arbitragem de Funding, Sentimento e Inverse Coin-M Dashboard).
9. **`useLogStore`:** Gerencia o terminal de logs com retenção em memória de até 10.000 entradas.
10. **`useAiSettingsStore`:** Configurações de provedores de IA (Ollama, Gemini, custom), modelos ativos e de fallback, e instruções de sistema.
11. **`useAiTelemetryStore`:** Telemetria de requisições de IA, contagem diária de tokens, latências e taxas de sucesso.
12. **`useAiChatStore`:** Histórico de conversas com o PIKA, sessões, drawer e status de execução de ferramentas.
13. **`useSettingsStore`:** Configurações globais do terminal: idioma ativo (6 idiomas), moeda fiat base (USD, BRL, EUR, GBP), `fiatRatesTtlMinutes` (5–60m), `usdtRate` & `apiDiagnostics` (Frankfurter + CoinGecko), `themeMode`, `customThemeTokens`, `customThemeName`, `savedCustomThemes`, Modo Simulação, TTL de catálogo de símbolos (1–24h), refresh de histórico/funding e retenção de cache (30d a 2 anos).
14. **`usePwaUpdateStore`:** Ciclo de vida do Service Worker do PWA e notificações de nova versão.

---

## 8. Application Views & Navigation Modules

- **Dashboard Principal (`Dashboard.tsx`):** Visão executiva de patrimônio, alocação e tabela hierárquica de carteiras.
- **Positions Ticker (`PositionsTicker.tsx`):** Marquee superior contínuo com cotações e PnL flutuante das posições abertas.
- **Hedge Pro (Módulo Delta-Neutral & Contratos Inversos):** Submenu no nível raiz da sidebar com duas telas dedicadas a derivativos **COIN-M / Inversos**:
  - **Hedge Pro (`HedgeProDashboard.tsx`):** Monitora proteção e exposição Delta-Neutral em tempo real com modelo Beyond-100%, barra de exposição e gaveta por moeda.
  - **Hedge Performance (`components/HedgePro/HedgePerformance/HedgePerformance.tsx`):** Auditoria histórica diária em UTC (`useHedgePerformance.ts` + `hedgePerformanceEngine.ts` + `historicalDailyPrice.ts`) que compara o patrimônio realizado na moeda e em USD contra o contrafactual *Hold* ajustado pelos mesmos depósitos/saques, com alternância entre **Saldo Total** e **Carteira Coin-M**, decomposição de Alpha, aviso de posições Inverse abertas e exportação CSV/Excel/PDF.
- **Positions (`OpenPositions.tsx` & `ClosedPositions.tsx`):** Posições abertas em dois modos — **Detailed** (`PositionCard.tsx`: todas as métricas, Hedge/Exposição e grid expansível) e **Lite** (`PositionCardLite.tsx`: uma linha de seis colunas — corretora/conta/símbolo, lado/alavancagem/modo, tamanho/valor, PnL realizado, PnL não realizado e entrada/marcação/liquidação — com cabeçalho compartilhado (`PositionsLiteHeader`) e empilhamento de uma coluna por linha no mobile) — e histórico contábil de posições fechadas com estatísticas completas e exportações.
- **Orders (`OpenOrders.tsx` & `OrderHistory.tsx`):** Ordens abertas com visualização de gatilhos e histórico de ordens com regex.
- **Transactions History:**
  - **Consolidated Net Change (`ConsolidatedNetChangeReport.tsx`):** Painel executivo consolidado com 4 macro KPI cards, agrupamento hierárquico por Corretora e Moeda, e exportação multiformato.
  - **Corretoras Específicas (`BybitTransactions.tsx`, `BitgetTransactions.tsx`, `OkxTransactions.tsx`):** Extratos contábeis normalizados em 10 categorias universais e modais com Total Stats Summary.
- **Analytics:**
  - **Portfolio Performance (`PortfolioPerformance.tsx`):** Painel no topo do submenu Analytics com evolução de balanço/resultado, análise temporal mensal e dia-a-dia, marcos de preço, resultados primários, análise de taxas e métricas de risco (Profit Factor, Win Rate, Consistency Index).
  - **Market Analytics (`MarketAnalyticsDashboard.tsx`):** Terminal quantitativo cross-exchange com regimes de mercado, arbitragem de funding, CVD e Inverse Coin-M Dashboard.
  - **PnL by Symbol (`PnLBySymbol.tsx`):** Distribuição de lucros e prejuízos por ativo com segregação Long vs Short.
  - **Funding Fees (`FundingDashboard.tsx`):** Monitoramento e comparação de taxas de financiamento multi-período.
- **Reports (`ReportsDashboard.tsx`):** Central de exportação de relatórios em PDF, Excel e CSV.
- **Settings & Preferences (`Settings.tsx`):** Painel modular com **10 cards de governança** (Idioma, Moeda & `CurrencyApiDiagnostics`; Aparência & Temas via `ThemeSettingsCard`; Preferências & Testes; Segurança & Backup `.enc` via `SecurityBackupCard`; Versão & Changelog via `VersionInfoCard`; Armazenamento IndexedDB via `IndexedDBCacheCard`; Especificações de Exchange; Cache do Catálogo de Símbolos; Funding Fees Sync + `FundingSyncTimingPanel`; e Zona de Perigo).
- **System Tools & Security (`ApiKeys.tsx`, `MandatoryVaultMigrationScreen.tsx`, `VaultSetupNoticeModal.tsx`, `ConnectionLogTerminal.tsx`, `ApiTester.tsx`, `AiSettings.tsx`):** Gerenciamento seguro de credenciais, fluxo obrigatório de migração de vault com 600k iterações, logs em tempo real, diagnósticos e parâmetros de IA.

---

## 9. Mocks, Types & Schema Consistency Protocol

Qualquer alteração em interfaces unificadas (`src/types.ts`) ou schemas de banco de dados deve obedecer ao protocolo rigoroso de sincronização:
1. **Mock Generators:** Atualizar `src/mock/generateMocks.js` (para os 10 fixtures JSON em `src/mock/`) e `src/mock/marketAnalyticsMock.ts` (para simulações quantitativas do Market Analytics e Coin-M).
2. **IndexedDB Versioning:** Incrementar `DB_VERSION` em `historyCache.ts` e registrar funções de migração para novos índices.
3. **TypeScript & Testes:** Executar `npm run lint` (`tsc --noEmit`) e `npm test` para assegurar que toda a suíte de testes unitários e de integração permaneça 100% verde (130 arquivos de teste, 1065 testes passando).
4. **Validação em Modo Simulação:** Ativar temporariamente `useMockData = true` para verificar visualmente todos os painéis e gráficos antes do deploy.

---

## 10. Release & Documentation Contract

O versionamento é automático (`semantic-release`) e a documentação viaja no mesmo commit de release — ela não espera o PR seguinte:

1. **Análise e notas:** `@semantic-release/commit-analyzer`, `release-notes-generator` e `changelog` calculam a próxima versão a partir das mensagens de commit.
2. **Bump:** `@semantic-release/npm` (`npmPublish: false`) grava a versão em `package.json`.
3. **Sync da documentação:** `tools/sync-release-docs.mjs` roda no hook `prepare` e reescreve as declarações de versão de `README.md`, `index.html`, `metadata.json`, specs e manuais. Ele reutiliza `VERSION_RULES` e `listDocFiles` exportados por `tools/verify-docs.mjs`, então guarda e corretor não podem divergir. Apenas a versão é reescrita: faixas históricas entre crases e versões de dependência citadas no meio da linha permanecem intactas, e o EOL de cada arquivo é preservado.
4. **Publicação:** `@semantic-release/github` cria a release e `@semantic-release/git` commita `package.json`, `package-lock.json`, `CHANGELOG.md` e os documentos sincronizados, com a mensagem `chore(release): X [skip ci]`.

Contagens de testes e de chaves i18n **não** são propagadas pelo release: elas só mudam com o código, então continuam responsabilidade do PR que altera o código, onde `npm run verify:docs` mede a suíte. Por isso o passo "Documentation Sync Check" do CI roda apenas em PR — o commit de release carrega `[skip ci]`.

`npm run verify:docs` também falha se `.releaserc.json` deixar de carregar `./tools/sync-release-docs.mjs`: sem esse plugin, o release volta a publicar com a documentação na versão anterior.

---

*Crypto Portfolio Manager — Institutional Multi-Exchange Architecture & Zero-Trust Engineering (v2.72.0).*