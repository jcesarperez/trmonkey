# Market data contract and cache strategy

## Decision (#5)

TRMonkey will use Twelve Data Basic with an individual API key entered by each user at runtime. The static PWA remains on GitHub Pages and communicates directly with Twelve Data over HTTPS. No backend or shared account is required. The initial coverage is USD-denominated US-listed common stocks and ETFs on NASDAQ, NYSE and NYSE Arca. Other instruments were outside the initial scope; the expanded scope is documented below. Intraday and real-time signals remain outside scope.

The provider comparison is recorded in [market-data-providers.md](market-data-providers.md). The [Twelve Data research and live validation](twelve-data-byok.md) establishes successful name/ticker searches and 250 distinct daily price observations for each of AAPL, JPM, SPY and VTI with a real Basic account, including CORS and authentication headers. Only 249 prior dates were counted toward the historical requirement because the final response date was still inside the provider's EOD publication window. A follow-up test returned 500 distinct prior-day-bounded observations for AAPL and SPY, at one credit per instrument. The technical provider dependency for #2 and #4 is resolved.

The individual user's private-use model is the selected design assumption. Twelve Data has not expressly confirmed that a public static BYOK client qualifies for Basic personal use or specified an active-plan cache lifetime. The following cache limits are TRMonkey's conservative product choices, subject to the applicable provider and dataset terms. They do not establish external-display or redistribution rights. See [usage guidance](https://support.twelvedata.com/en/articles/18932660-how-you-can-use-the-data) and [Terms of Use, §§2, 4, 12 and 16](https://twelvedata.com/terms).

## Expanded coverage (#9)

The prototype accepts the original US common stocks and ETFs, plus ETFs and mutual funds from the Twelve Data catalog with an identifiable MIC, ticker and three-letter quoted currency. International equities, derivatives, instruments without an identifiable listing and other fund types remain outside scope. A catalog match is selectable even when the account cannot retrieve its history.

### Provider coverage and validation

On December 23, 2026, public `/symbol_search` requests with `show_plan=true` and the provider's demo credential returned the following real listings. The provider also publishes recent historical observations for the linked international examples.

| Instrument | Listing | Quoted currency | Minimum individual plan reported |
| --- | --- | --- | --- |
| [iShares NASDAQ 100 UCITS ETF USD (Acc)](https://twelvedata.com/markets/365491/etf/lse/cndx/historical-data) | XLON:CNDX | USD | Grow |
| [Same accumulating fund, Amsterdam listing](https://twelvedata.com/markets/435475/etf/euronext/cndx/historical-data) | XAMS:CNDX | EUR | Grow |
| [Invesco EQQQ NASDAQ-100 UCITS ETF Dist](https://twelvedata.com/markets/290025/etf/xetr/eqqq/historical-data) | XETR:EQQQ | EUR | Grow |
| [Invesco EQQQ, London listing](https://twelvedata.com/markets/683933/etf/lse/eqqq/historical-data) | XLON:EQQQ | GBp | Grow |
| [Fidelity MSCI World Index Fund EUR P Acc](https://twelvedata.com/markets/188782/mutual-fund/fsx/0p0001cldk/historical-data) | XFRA:0P0001CLDK | EUR | Grow |
| Vanguard 500 Index Fund Admiral Shares | XNAS:VFIAX | USD | Basic |

ISIN `IE00B53SZB19` returned multiple listings, including the London USD and GBp and Amsterdam EUR listings. EQQQ also returned an unrelated USD US ETF, demonstrating why ticker alone cannot identify an instrument. Direct demo `/time_series` calls for EQQQ, CNDX, 0P0001CLDK and VFIAX returned HTTP 401. Live authenticated 200/500-observation depth and NAV semantics for these new listings therefore still require validation with an appropriately entitled account. Catalog pages and public search verify availability and recent observations, but do not establish that the user's account can retrieve them.

[Individual pricing](https://twelvedata.com/pricing) lists Basic at $0, Grow from $29/month for global EOD securities, and Pro from $99/month with wider market access and mutual funds NAV. The per-symbol search results report the minimum plan for that catalog entry; actual endpoint access remains authoritative. Dedicated fund metadata endpoints require higher plans, and the Basic search endpoint can look up an ISIN without the add-on needed to return ISIN values. A paid plan or another provider with suitable market licenses would be necessary where Basic lacks access. The existing individual-key private-use assumption and unresolved public deployment licensing remain applicable.

### Expanded identity and observations

- Preserve existing USD US IDs (`MIC:TICKER`). New ETF/fund IDs include `MIC:TICKER:TYPE:CURRENCY` to retain distinct listings and quoted share classes, including USD and EUR classes. Search accepts names, symbols and ISIN in the `symbol` parameter, requests up to 120 matches, and displays the minimum plan when supplied. ISIN is optional metadata; several listings may share an ISIN. Missing MIC or currency for expanded entries is unsupported.
- Keep ticker and MIC in collection records as before. Expanded IDs carry type and currency so saved instruments can be identified after reload without persisting provider metadata. A change of MIC, ticker, share class or quoted currency may require migration. If identical provider ticker/MIC/type combinations return the wrong currency, reject the history rather than silently accepting a different listing.
- ETF histories request split-adjusted local-market closing prices. Mutual funds use reported daily valuations with `adjust=none` and the explicit `Mutual Fund` type, classified as NAV observations. This preserves reported NAV changes, including distributions and any unit splits; there is no total-return reconstruction or currency conversion. The provider's `close` is used as the NAV for mutual-fund rows, subject to the live validation noted above. Reject mismatched type, MIC, ticker or currency. GBp/GBX represents British pence and remains in pence, without conversion to pounds. Other quoted units are displayed using the provider's currency code.
- Keep daily observation dates as returned in the venue's local calendar. For expanded listings, including US mutual funds, request through two UTC calendar dates prior to today, leaving a conservative publication buffer across time zones and funds that publish after valuation. The previous US stock/ETF New York schedule remains unchanged. A fund valuation calendar may differ from the exchange calendar, so individual holidays and publication gaps are not synthesized. The data date is shown and SMA windows count valid reported observations; known missing sessions invalidate affected windows. Coverage remains unverified without a calendar integration.
- Request up to 500 observations from the same `/time_series` endpoint. Use existing per-key quota, in-memory history and lookup retention, cancellation and credential separation. Paid accounts retain the prototype's conservative 8/minute and 800/day scheduler. Entitlement failures are localized and do not remove collection membership. See [symbol search](https://twelvedata.com/docs/discovery/symbol-search) and [time series](https://twelvedata.com/docs/market-data/time-series).

## Data contract

The TypeScript contract in [`src/marketData.ts`](../src/marketData.ts) is the application-facing boundary. A Twelve Data adapter will translate API results into these types. The interface contains no React, collection membership, credentials, SMA, trend or strategy state. Implement the lookup adapter and its fixture in #2, and the historical-price integration in #4.

| Type | Purpose |
| --- | --- |
| `InstrumentMetadata` | Identity and available static metadata of a tradable listing. |
| `DailyPrice` | One valid daily observation for a completed session, including close and optionally OHLCV fields. |
| `DailyHistoryRequest` | Selected listing, number of sessions and inclusive exchange-local end date. |
| `DailyHistory` | Normalized history, source, currency, adjustment basis, retrieval timestamp and date bound. |
| `MarketDataSource` | Asynchronous `search` and `dailyHistory` methods, with optional cancellation via `AbortSignal`. |
| `MarketDataError` | Recoverable provider/network failures with a stable error code and optional retry delay. |

### Instrument discovery (baseline)

The expanded policy in #9 supersedes the initial scope and identity rules below for new ETF and mutual fund listings.

- Use [`/symbol_search`](https://twelvedata.com/docs/discovery/symbol-search) with the trimmed query and map `symbol`, `instrument_name`, `mic_code`, exchange, currency and instrument type. Apply case-insensitive query normalization for the cache. Restrict results to the initial US scope by country, currency, listing MIC and supported security types when those details are available.
- Identify a listing with the normalized `MIC:TICKER` key, e.g. `XNGS:AAPL`, `XNYS:JPM`, `ARCX:SPY`. Preserve the exact MIC received and the symbol needed for history. NASDAQ segment MICs can differ from its operating MIC, so the exact listing identity matters. Duplicate results with the same normalized listing key collapse to one. Multiple markets with the same ticker remain distinct; exclude secondary trading venues like IEX from the initial scope. These IDs are stable for the listing and ticker, and can be migrated if the exchange or symbol changes later.
- Ticker and valid MIC are needed to identify a selectable listing. Name, exchange label, currency and type remain optional in the contract. Display a missing name as the ticker and omit unavailable metadata. Exclude results whose listing cannot be identified or whose known market, currency or type falls outside the prototype scope; do not manufacture identity or currency.
- The search result does not contain analytical state or collection membership. Join membership by `instrument.id` using the local portfolio/watchlist store. Existing illustrative data can be adapted with fixture IDs in #2.
- Search results can include listings outside the caller's access entitlement. A returned result does not guarantee historical data availability. Handle entitlement failure only when history is requested. [Catalog and entitlement guidance](https://support.twelvedata.com/en/articles/5332349-commercial-and-personal-usage).

### Historical data (baseline)

The #9 observation and publication policies apply to expanded instruments.

- Use [`/time_series`](https://twelvedata.com/docs/market-data/time-series) with the selected `symbol`, explicit `mic_code`, `interval=1day`, `adjust=splits`, and appropriate date range/output size. Ensure the returned symbol, MIC, currency and interval match the request. Confirm the currency from the returned metadata before displaying or calculating prices.
- Use split-adjusted closing prices for all SMAs, price distances and displayed historical series. This avoids artificial price discontinuities from splits while retaining actual price movements around dividends. Record `priceBasis: 'splitAdjusted'` so histories from other bases cannot be mixed. Dividends are not reinvested, and this is a price-trend model rather than total-return analysis.
- EOD data is consolidated and available on Basic after midnight in New York on the next trading day. Only request and retain daily observations up to the last eligible date. Derive the date bound using `America/New_York`, excluding the current New York calendar date. Schedule normal daily refresh after 06:00 New York time to allow for provider publication; until then the previous eligible bound remains in use. This time is a product choice, not a guaranteed publication time. Use the requested inclusive bound in the contract irrespective of the vendor's exact date-boundary semantics; filter any returned observation after the bound and avoid dropping the last eligible date accidentally. A response containing the current session is excluded even after the regular US market close. [US stock market data](https://support.twelvedata.com/en/articles/9935903-us-stock-market-data).
- Initial history for trend calculation can request 250 completed sessions. For the one-year chart request 500 sessions, which normally gives enough warm-up for a 200-session SMA across approximately one visible trading year. Both cost one history credit per symbol. A chart window requiring `n` visible SMA 200 points needs at least `n + 199` observations. The daily history method supports shorter returned histories, e.g. a recently listed instrument.
- Parse decimal strings as finite numbers. Accept only positive finite closes, optional valid OHLC/volume fields, ISO exchange-local session dates, ascending order and at most one observation per date. Conflicting duplicate dates or invalid required closes result in an invalid-response error rather than silently dropping a session. An empty valid history is an unavailable-data condition. If a holiday or weekend has no bar, there is no session to insert. Never substitute previous closes or generate synthetic sessions. If a known scheduled session is missing, record it in `missingSessions` and withhold affected SMA/trend windows. Until an exchange calendar is integrated, unknown gaps cannot be distinguished reliably from closures; expose available observations and disclose that coverage is unverified. A short history cannot produce a longer SMA.

### Errors and cancellation

The provider adapter handles both HTTP status and JSON error objects. It returns an empty search list for a successful no-results response. It rejects failures using `MarketDataError`: invalid/missing key (`authentication`), access forbidden (`notEntitled`), exhausted quota (`rateLimited`), unavailable symbol or history (`unavailable`), transport/CORS/timeout (`network`), or malformed/invalid payload (`invalidResponse`). Retry delay is optional and is measured in seconds. Aborted operations remain standard cancellation (`AbortError`), not user-facing failures. Translate errors in the UI and never expose provider messages containing tokens or raw request details. A successful response for an old search must not replace the results of a newer search.

## Credentials and deployment

Each user creates a Basic account with Twelve Data and enters their own API key. Keep it in memory for the active application session and provide a clear disconnect action. Use `Authorization: apikey <user key>` and `credentials: 'omit'`; send the key only to `https://api.twelvedata.com`. No `VITE_*` secret, repository file, shared key, analytics, URL parameter, debug log, service-worker cache or browser persistent credential store is needed. The key is usable by the app's runtime JavaScript, and this exposure relies on the user's trust in the published application code. [Authentication and secure storage](https://twelvedata.com/docs/introduction/quickstart).

Use the browser's normal CORS mechanism and HTTPS. The deployed GitHub Pages origin has been verified by preflight and authenticated requests. Keep dependencies small and avoid third-party scripts that can access credentials. GitHub Pages projects on the same origin share browser storage; separate database names alone do not provide origin isolation. Static assets may be precached for the offline shell, but data API requests must bypass Workbox and HTTP caching (`cache: 'no-store'`).

## Cache and refresh policy

Use Dexie (already present in the project) for a bounded, private provider cache. Cache normalized data only. Keep the collections store (#3) independent of the provider cache so disconnecting, clearing cache, changing keys or losing access does not delete the user's own portfolio/watchlist choices.

| Data | Cache key | Refresh and retention |
| --- | --- | --- |
| Search responses | Normalized query and account scope | In memory for 15 minutes; two minutes for successful empty results. Keep only the most recent 50 distinct queries. Errors are not cached as no-results. |
| Instrument metadata | Provider, account scope, listing ID | IndexedDB, refresh on lookup after 24 hours; expire seven days after latest successful retrieval. |
| Historical prices | Provider, account scope, listing ID, price basis | IndexedDB, store a single normalized rolling snapshot of up to 500 sessions with `fetchedAt`, `throughSessionDate` and requested session count in its cache record. Refresh after the requested eligible EOD bound advances and on explicit refresh subject to quota; expire seven days after latest successful retrieval. |
| SMA, distance, trend and signal | Derived from eligible history | Recompute in memory when data changes. Avoid persistent derived-value duplication and invalidate when history expires. |
| User collections/preferences | Local user-owned records | Persist independently, keeping provider-derived metadata in the expiring data cache. |

Seven days is an application retention limit, chosen to bound stale data and allow a weekend or short offline interval. It is not a provider-specified retention period. The Terms specify deletion on termination/expiration within 30 days, while support guidance is less restrictive. Apply the stricter contract. Purge expired records at startup and before use, purge provider cache immediately upon disconnect, known termination or key change, and provide a visible manual clearing action. A closed/offline PWA cannot independently observe account termination or guarantee deletion while it is not running. Tell users to clear provider data when they cancel their subscription or lose eligibility. [Retention and deletion terms](https://twelvedata.com/terms), [client-side cache guidance](https://support.twelvedata.com/en/articles/5615854-credits), [historical cache guidance](https://support.twelvedata.com/en/articles/5656039-how-to-get-historical-prices).

Use a local one-way digest of the user key (with browser-generated salt) solely to identify the cache account scope; never retain or log the key itself. Keep one active scope per browser. A changed scope clears previous provider records. On a new application session, obtain the key and validate it with `/api_usage` before allowing cached provider data to be displayed. Do not equate this successful check with entitlement to every symbol. Authentication failure or explicit loss of entitlement invalidates affected data. If an already validated session goes offline, show its still-retained data with source, last available session and stale status. Retain the offline shell and user collection membership when provider data is unavailable. The adapter can also be constructed with in-memory-only caching if persistence terms or user preferences require it.

For requested history, reuse a cached snapshot only if it covers the requested date bound and number of observations, or the previous response recorded that the same request returned a short history. Slice longer histories when serving smaller requests. On refresh, request the complete rolling window and replace the old snapshot atomically after validation. Full replacement keeps prices consistent after split corrections and costs one `/time_series` credit per symbol. Replace a shorter valid series when appropriate for a newly listed instrument, but keep the prior eligible snapshot on transient partial/malformed failures. Compare the latest available session with the requested date bound and show the actual data date. Weekends and holidays can yield no new session; avoid repeated automatic requests for the same date bound even when the most recent bar is older. A known missing expected session can trigger one delayed retry, subject to quota. If refresh fails transiently, use any eligible cached history and label it stale; a known permission failure makes the affected history unavailable. Recalculate indicators from the same snapshot used for the chart and summary.

### Credits and scheduling

Basic allows 8 credits per minute and 800 per day (daily reset at 00:00 UTC). Budget one credit per symbol search and one per history symbol even if an endpoint returns no usage headers. A 23-instrument daily refresh consumes at most 23 history credits across at least three minute windows; 500-session history uses the same credit cost as 250. [Credits](https://support.twelvedata.com/en/articles/5615854-credits), [API limits](https://twelvedata.com/docs/introduction/quickstart).

- Debounce search by 350 ms and start remote lookups at two characters. Prioritize interactive searches and selected-instrument history over background refresh. Cancel stale operations and deduplicate matching requests already in flight; an already dispatched request still counts against the local budget.
- Use a shared request scheduler for search, historical prices and `/api_usage` per active account. Reserve credits before dispatch and enforce both minute and daily windows. For multiple tabs, share reservations using an IndexedDB read/write transaction per account scope and UTC window; the provider remains authoritative if other apps use the same key. Quota bookkeeping contains counters only, independent of stored market data.
- Refresh a selected instrument on demand. When #4 adds background list analysis, queue only instruments in the user's collections whose data is stale, letting interactive activity take precedence. No polling in the background when the page is inactive and no full-catalog history downloads.
- A 429 pauses affected calls until the provider's indicated reset or retry delay. If no delay is readable, wait for the next minute window and make at most one automatic retry. On daily exhaustion, pause until the next UTC day. Other transient errors use limited retry/backoff; do not automatically retry authentication, entitlement or invalid-data errors. Return useful status to the UI during deferral. Authenticated tests showed credit headers were sent but not exposed through CORS, so use local accounting and the optional `/api_usage` response rather than depending on those headers.

## Issue #5 completion and handoff

| Acceptance criterion | Result |
| --- | --- |
| Compare viable free providers with primary sources and representative experiments | Documented in the [research comparison](market-data-providers.md). |
| Select provider, coverage, price basis, permitted usage, limits and trade-offs | Twelve Data Basic, individual keys, split-adjusted USD US EOD history. Public BYOK and exact provider retention rights remain unconfirmed, with the usage assumptions documented above. |
| Verify representative search and at least 200 completed sessions | Verified with real Basic stock and ETF queries, including 500 prior-day-bounded sessions for AAPL and SPY, documented in [Basic-account validation](twelve-data-byok.md). |
| Define a provider-independent data contract and cache/refresh approach | TypeScript boundary and policy defined here. |
| Document credential-safe integration | Runtime individual keys, direct browser requests, no shared or embedded secrets; browser runtime and licensing constraints documented. |
| Resolve provider dependency for #2 and #4 | The technical choice and contract are ready. Implement search in #2 and history/chart in #4, without coupling them to React or provider JSON. |

This document records the selection decision and design. Public deployment still requires a provider usage arrangement that supports the intended individual-key model. The adapter, UI, collection persistence and analysis implementation belong to the subsequent issues.
