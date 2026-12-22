# Twelve Data with user-owned API keys

Research date: 2026-12-20. Scope: the public TRMonkey PWA at `https://jcesarperez.github.io/trmonkey/`, with each visitor supplying their own Twelve Data API key, direct browser requests, and private IndexedDB storage for instruments, price history and trend analysis.

## Decision

Twelve Data Basic with user-owned keys has since been selected for the prototype. The [market data contract and cache strategy](market-data-contract.md) records the implementation decisions and remaining public-use licensing questions.

Twelve Data is technically promising for this architecture, but the free Basic plan for the public BYOK (bring your own key) application remains **unconfirmed**. Historical price caching is explicitly contemplated for internal use during an active subscription. The licensing guidance does not expressly address a publicly hosted standalone client where each visitor is the licensed customer, and there are inconsistencies in the published guidance about personal display and retention. Obtain written confirmation covering this architecture before depending on it for the public PWA.

## Data availability and API limits

| Requirement | Official evidence |
| --- | --- |
| Free plan | Basic costs $0, allows 8 API credits per minute and 800 daily (the daily quota resets at midnight UTC). [Individual pricing](https://twelvedata.com/pricing), [Introduction, API credits and limits](https://twelvedata.com/docs/introduction/libraries). |
| US listed stocks and ETFs | Basic's pricing card lists US equity and ETF real-time data; the [US stock market data guide, Historical and end-of-day data](https://support.twelvedata.com/en/articles/9935903-us-stock-market-data) confirms consolidated historical/EOD US stock data on Basic without an additional exchange license, published after midnight Eastern time on the next trading day. The standard real-time feed represents about 5% of US trading volume. OTC and overnight feeds have separate licensing. Confirm ordinary Basic ETF daily-history access for non-trial tickers because the [Trial guide](https://support.twelvedata.com/en/articles/5335783-trial) indicates broader ETF support requires upgrades. |
| Instrument search | [`/symbol_search`](https://twelvedata.com/docs/discovery/symbol-search) searches names and symbols, costs one credit per request and starts on Basic. The [Commercial and personal usage guide, Exchanges listed outside your plan](https://support.twelvedata.com/en/articles/5332349-commercial-and-personal-usage) says catalog results include markets beyond the caller's entitlements. |
| Daily history | [`/time_series`](https://twelvedata.com/docs/market-data/time-series) starts on Basic, costs one credit per symbol and accepts `interval=1day`, `outputsize=250` (maximum 5,000), exchange/MIC selectors, and date boundaries. Split adjustment is the default (`adjust=splits`). Daily dates are exchange-local. These fields provide inputs for SMA 10/50/200. |

Use closed daily sessions and refresh the split-adjusted history when necessary, since corporate actions can revise prior bars. The free quota permits small watchlists with controlled request scheduling. Handle authorization, entitlement, rate-limit and data-unavailability errors according to the [API introduction, Errors](https://twelvedata.com/docs/introduction/libraries).

## Authentication and direct browser access

The [API introduction, Authentication and Best practices](https://twelvedata.com/docs/introduction/libraries) documents a query parameter and recommends the HTTP header `Authorization: apikey <key>`. It also advises secure key storage and says: “never expose it in client-side code or public repositories.” The [Terms of Use](https://twelvedata.com/terms) §§2.3(m), 4.1(c)–(e) and 4.3 require credential confidentiality, responsibility for account activity and security safeguards.

There is no public source reviewed that expressly permits third-party browser-based BYOK or provides a stable published browser-origin authorization policy. A user typing their own key and the browser submitting it directly to Twelve Data avoids publishing a bundled shared key or transmitting it to a TRMonkey server. Browser JavaScript still has access to that secret, including through malicious same-origin scripts or compromised application releases. Obtain confirmation that this personal-key arrangement satisfies the provider's confidentiality and client-side instructions.

If authorized, use HTTPS with the recommended authorization header and cookie-free requests (`credentials: 'omit'`). Keep the key in memory by default, avoid logging it or caching credential-bearing requests, avoid transmitting it to any other service, and provide clear key/cache removal. IndexedDB or localStorage alone cannot protect a key from code executing under the same origin. On GitHub Pages, paths under `jcesarperez.github.io` share the same origin, so path separation alone provides no storage isolation from other projects on that host.

### Live HTTP/CORS test

TRMonkey research tested the official public `demo` credential on 2026-12-20, sending `Origin: https://jcesarperez.github.io`. The following three routes returned `204` to OPTIONS preflights requesting `GET` with `authorization`, with `Access-Control-Allow-Origin: *`, authorization allowed, and GET/OPTIONS allowed. GET requests using the documented `Authorization: apikey demo` header returned HTTP `200` and `Access-Control-Allow-Origin: *`.

| Request | GET response |
| --- | --- |
| `/symbol_search?symbol=Apple` | 30 results |
| `/symbol_search?symbol=SPY` | 30 results |
| `/time_series?symbol=AAPL&interval=1day&outputsize=250&adjust=splits` | 250 records |

The demo GET responses had no `Cache-Control`, `Access-Control-Expose-Headers` or `api-credits-*` headers. The [Credits guide, Best practices](https://support.twelvedata.com/en/articles/5615854-credits) describes usage headers, but browser access to those headers was not established. Respect documented per-minute and daily quotas with client-side scheduling and optionally `/api_usage` if available. The earlier query-parameter demo tests returned HTTP 200 and wildcard CORS as well. These were HTTP probes with the actual deployment origin specified, establishing compatible response headers for browser fetch with no cookies. Trial data alone does not establish account entitlements or a binding right to use or retain the data.

### Basic-account validation (2026-12-22)

A personal Basic account was used with the same GitHub Pages origin and the documented authorization header. The credential was obtained from an encrypted, Git-ignored local file and was passed only to `api.twelvedata.com`. No credential or actual price values were recorded in this note.

| Request | Observed result |
| --- | --- |
| Search Apple | HTTP 200; AAPL, XNGS found. |
| Search SPY | HTTP 200; ARCX and IEXG listings found. |
| Search JPM and JPMorgan Chase | HTTP 200; XNYS and IEXG listings found. Searching only JPMorgan returned results, but the expected US JPM listing was absent from the returned page. |
| Daily history AAPL (XNGS) | HTTP 200; 250 distinct daily dates; positive close on every row. |
| Daily history JPM (XNYS) | HTTP 200; 250 distinct daily dates; positive close on every row. |
| Daily history SPY (ARCX) | HTTP 200; 250 distinct daily dates; positive close on every row. |
| Daily history VTI (ARCX) | HTTP 200; 250 distinct daily dates; positive close on every row. |
| `/api_usage` | HTTP 200; minute limit of 8 observed, matching documented Basic plan. |

All successful responses returned `Access-Control-Allow-Origin: *`. The four histories used `interval=1day`, `outputsize=250`, `adjust=splits` and the explicit listing MIC; they spanned 2025-12-24 through 2026-12-22. The latest returned date was the day of testing, after the US regular market close but before the provider's documented next-day consolidated EOD publication window. Excluding that latest record still leaves 249 unique prior dates, sufficient for SMA 200; production must use confirmed completed and published sessions. Real-account history responses included credit usage headers, but lacked `Access-Control-Expose-Headers`, so JavaScript cannot assume access to them. Search may return several venues for one ticker; validate listing identity by MIC rather than deduplicating on ticker alone. The tests confirm discovery and daily history for representative US stocks and ETFs on Basic, including NYSE Arca. They do not establish licensing rights for public BYOK deployment or retention.

A follow-up Basic validation on 2026-12-22 requested `outputsize=500`, `end_date=2026-12-22`, `order=asc`, `interval=1day`, `adjust=splits` and explicit MIC for AAPL (XNGS) and SPY (ARCX). Both returned HTTP 200, wildcard CORS and 500 distinct daily observations with positive closes, ending on 2026-12-21 (the intended prior-day bound). The credit usage increased by one for each instrument. This supports the proposed 500-session rolling history and the requested end-date handling for these US listings.

## Licensing and personal display

The [Terms of Use](https://twelvedata.com/terms), updated November 28, 2026, §1 includes explicitly authorized computer systems in the definition of Authorized User. §§2.1–2.2 grant the customer limited internal access, including processing, storing, and permitted display. §§2.3–2.4 restrict credential sharing, commercial free-tier use, competitive products, and transferring data or access, subject to separately granted rights. §§3.1–3.3 require compliance with applicable exchange-specific conditions.

The [usage guide, Plans at a glance and Common use cases](https://support.twelvedata.com/en/articles/18932660-how-you-can-use-the-data) describes Basic as usable for an individual's private chart/dashboard and research. It requires Venture or Enterprise where an app or its systems serve outside users with prices, charts, signals or scores, and Enterprise+ where data is supplied to another system. The [individual pricing page](https://twelvedata.com/pricing), Basic card, labels its use as internal non-display, in tension with the personal chart example. The comparison and FAQ on that page say individual plans are for personal/internal use. [Business pricing](https://twelvedata.com/pricing-business) distinguishes external display rights and starts Venture at $149/month, or $124/month billed annually.

Under the proposed BYOK architecture, the visitor is the API customer and the browser does their private analysis. The hosting operator distributes application code and has no access to the visitor's key or market data. That supports an internal-use interpretation from the visitor's perspective. The guidance on external apps nevertheless leaves this exact public-hosted model ambiguous. A free, open-source project and per-user keys do not, by themselves, establish the display license. Confirm both the personal Basic screen-display right and the public BYOK client model explicitly. The [nonprofit programme eligibility](https://support.twelvedata.com/en/articles/11116616-non-profit-organisation-subscription) requires a registered nonprofit or academic institution; the fact that TRMonkey is free does not establish eligibility. If a business license applies, the [Attribution rules](https://support.twelvedata.com/en/articles/12647398-attribution-rules) require linked provider credit near externally displayed data.

## Local storage and derived values

- The [Terms](https://twelvedata.com/terms) §§2.2(a), 2.3(g) and 16.1 allow internal storage under applicable plan and dataset retention restrictions. The [API introduction, Best practices](https://twelvedata.com/docs/introduction/libraries) recommends caching frequently accessed responses, and the [historical price guide, Combined usage](https://support.twelvedata.com/en/articles/5656039-how-to-get-historical-prices) recommends caching history and updating it. The [Credits guide, Best practices](https://support.twelvedata.com/en/articles/5615854-credits) specifically recommends client-side storage for slowly changing endpoint output such as `/stocks`. No numeric general active-plan cache lifetime was found in the reviewed public documentation. Neither guidance specifies a separate IndexedDB rule or a distinct retention exemption for provider-sourced metadata. Treat both raw history and returned metadata as provider data subject to the same conditions pending confirmation.
- The [Terms](https://twelvedata.com/terms) §§12.5 and 16.2 require access to cease at termination and deletion of data within 30 days after expiration or termination, with possible certification. The [usage guide, Keeping data after your plan ends](https://support.twelvedata.com/en/articles/18932660-how-you-can-use-the-data) says internal retention is allowed afterward unless dataset conditions require deletion. The guide and contract give different instructions. Follow the stricter contract until Twelve Data provides a written clarification of which applies. The 30-day deadline concerns deletion after the subscription ends and does not establish a general rolling cache TTL.
- The [Terms](https://twelvedata.com/terms) §§1, 2.2(c), 6.2 recognize customer-generated outputs when underlying data cannot be reconstructed. The [usage guide, Your own signals and scores](https://support.twelvedata.com/en/articles/18932660-how-you-can-use-the-data) distinguishes price-level outputs (charts and averages) from irreversibly transformed signals. SMA values are price-level data and should be handled like history. A discrete five-level trend may qualify as derived data, subject to non-reconstructability and permitted usage. External signal display is still scoped by plan. Retention of independent user-entered portfolio/watchlist information is a separate matter from retention of provider-sourced data.

If the deployment is authorized, store provenance and timestamps alongside data, allow users to purge provider records including prices, metadata and price-level indicators, and account for expiration/termination. A long-lived PWA that can run offline cannot independently detect every subscription cancellation or dataset entitlement change, so define a permitted validity window and revalidation policy with Twelve Data. Keep user-owned portfolio/watchlist records independent so a provider data purge does not erase the user's own work.

## Questions for written confirmation

1. May a publicly hosted, free/open-source static PWA distribute a client in which each individual user supplies their own Basic API key and only their local browser sees prices, charts and derived trends, with no central aggregation or redistribution?
2. Does that arrangement meet the security requirements when users enter their keys at runtime and the browser uses the authorization header? May the key be stored locally at the user's option?
3. May a Basic customer display US stock and ETF historical daily bars from non-trial symbols in that private client? Which plan and exchange entitlements apply?
4. May the client persist provider-sourced metadata, adjusted daily history and SMA values in private IndexedDB while the plan remains valid? What exact maximum retention period or revalidation frequency applies, and how should data be deleted on plan expiration, termination or key removal? How does the post-plan support guidance reconcile with Terms §§12.5 and 16.2?
5. May the user retain locally computed price-level averages and non-reconstructable trend classifications after the subscription ends, and is external redistribution licensing irrelevant when nobody else receives them?

No provider contact or account creation was undertaken by the project research process. The follow-up Basic validation used a user-provided account only for the limited direct requests described above.
