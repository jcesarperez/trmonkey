# Eulerpool API examples for development

Use these shapes for deterministic tests before spending a live API request. They were derived from the authenticated December 23, 2026 investigation, with fabricated short price series and public instrument identifiers. Values in the examples are illustrative, not market observations. The active application requests approximately 500 valid daily observations, not the tiny arrays shown here. Keep API keys in the browser's credential storage or an authorized local test input; never commit them or print them in logs.

Base URL: `https://api.eulerpool.com/api/1/`. Send the personal key as `Authorization: Bearer <YOUR_KEY>` over HTTPS. The free personal plan allows 100 requests per UTC day and 1,000 per month. [Pricing](https://eulerpool.com/financial-data-api/pricing) · [Authentication](https://eulerpool.com/developers/authentication).

## Reference data

`GET equity/search?q=IE00BMFKG444` (validation and general search)

```json
{"count":1,"results":[{"name":"Xtrackers NASDAQ 100 UCITS ETF 1C","isin":"IE00BMFKG444","ticker":"XNAS.DE","type":"etf","currency":null}]}
```

A null currency is possible, and this result alone is insufficient to identify a quoted listing.

`GET market/global/tickers?isin=IE00BMFKG444&limit=100`

```json
[
  {"exchange":"XETRA","code":"XNAS","name":"Xtrackers NASDAQ 100 UCITS ETF 1C","country":"Germany","venue":"XETRA","currency":"EUR","type":"ETF","isin":"IE00BMFKG444","delisted":false},
  {"exchange":"LSE","code":"XNAS","name":"Xtrackers NASDAQ 100 UCITS ETF","country":"UK","venue":"LSE","currency":"USD","type":"ETF","isin":"IE00BMFKG444","delisted":false}
]
```

Also accepts `code`, `name`, and `exchange` filters. Retain the exchange, currency and ISIN. Distinct listings of the same share class must remain distinct. [Global tickers reference](https://eulerpool.com/developers/api/market/global/tickers).

## Current daily EOD prices

`GET market/global/eod/XETRA/XNAS?from=2024-01-01&to=2026-12-22&limit=550`

```json
[
  {"exchange":"XETRA","code":"XNAS","date":"2026-12-22","open":60.0,"high":61.0,"low":59.0,"close":60.5,"adjusted_close":60.5,"volume":1000},
  {"exchange":"XETRA","code":"XNAS","date":"2026-12-21","open":58.0,"high":60.0,"low":57.5,"close":59.0,"adjusted_close":59.0,"volume":1100}
]
```

Global EOD returned completed sessions through December 22 for XNAS Xetra in the real probe. It includes exchange/code, not always currency; currency comes from the verified listing. Use `close` for the established strategy and apply verified splits separately. `adjusted_close` includes distributions. The US route is `market/global/eod/US/AAPL`. On December 24 the full-window test returned 500 usable AAPL sessions and only seven XNAS EOD rows. See the [browser verification](market-data-contract.md#free-account-browser-verification-december-24-2026). [Global EOD reference](https://eulerpool.com/developers/api/market/global/eod).

For a recently listed US stock, a December 24 comparison with the same December 22 cutoff returned 24 EOD sessions through December 22 and 21 global price sessions through December 18. The previous 200-row EOD threshold discarded the newer history. A short stock series reaching the requested date now needs only EOD and split requests. When short EOD coverage ends earlier, compare the fallback series and retain one validated history. The synthetic fixtures in `src/eulerpoolHistory.test.ts` cover both paths.

## Daily chart fallback

`GET charting/ohlcv/XNAS.DE?resolution=D&from=1797552000&to=1797897600`

```json
{"t":[1797552000,1797811200,1797897600],"o":[59.5,60.0,60.1],"h":[61.0,61.0,60.5],"l":[59.0,59.5,59.0],"c":[60.0,60.5,59.8],"v":[1000,1200,1300],"currency":"EUR"}
```

Dates are Unix seconds. Validate matching array lengths and currency. This alternative also returned the December 22 close in the live test. The vendor does not specify the historical adjustment policy for this series. Never splice independently sourced series into one SMA calculation.

The London chart for `XNAQ.L` returned `currency: "GBP"` and 625 daily points for the 900-day window. For a listing in pence, require `GBX` or `GBp` and reject `GBP`. The London fixtures in `src/eulerpoolHistory.test.ts` exercise both outcomes.

## Legacy ETF quote fallback

`GET etf/quotes/XNAS.DE?startdate=1797379200000&enddate=1797897600000`

```json
[[1797379200000,58.4],[1797408000000,59.0],[1797494400000,60.1]]
```

Dates are Unix milliseconds. Duplicated calendar days with different times occurred in both XNAS and WEBN, so retain the latest timestamp per day and omit conflicting values at that exact timestamp. The original ISIN-only query resolved a London listing with a different scale. Prefer a verified exchange-qualified ticker and never infer currency from the quote values. The previous feed ended on December 17 in live tests even when later dates were requested. [ETF quotes reference](https://eulerpool.com/developers/api/etf/quotes).

## Stock prices and split events

`GET market/global/prices/NASDAQ%3ANVDA?from=2024-01-01&to=2026-12-22&limit=550`

```json
[{"symbol":"NASDAQ:NVDA","date":"2026-12-22","open":120.0,"high":122.0,"low":119.5,"close":121.0,"volume":100000,"currency":"USD"}]
```

`GET market/global/splits?symbol=NASDAQ%3ANVDA&from=2024-01-01&to=2026-12-22&limit=100`

```json
[{"symbol":"NASDAQ:NVDA","exchange":"NASDAQ","mic":"XNGS","execution_date":"2024-06-10","factor":10,"split_from":1,"split_to":10,"currency":"USD"}]
```

Historical raw stock prices are adjusted using the ratio, for example a hypothetical 1,200 USD close before a 10-for-1 split becomes 120 USD. The event date itself is already post-split. [Global prices reference](https://eulerpool.com/developers/api/market/global/prices) · [Splits reference](https://eulerpool.com/developers/api/market/global/splits).

## European fund NAV (legacy route)

`GET funds/nav/IE00BYX5NX33?from=2024-01-01&to=2026-12-22&limit=550`

```json
[{"isin":"IE00BYX5NX33","date":"2026-12-22","nav":14.5,"adjusted_nav":15.0}]
```

Use the unadjusted `nav` value and the exact share-class currency from reference data. Some ETF ISINs return an empty array in this endpoint. [European fund NAV reference](https://eulerpool.com/developers/api/funds/nav).

## Local verification

- `src/eulerpoolHistory.test.ts` mocks the reference lookup, new EOD history, split request and alternate chart endpoint, including their expected request count.
- `src/history.test.ts` contains fixtures for raw prices, splits, currency and identity mismatches, NAV and duplicate quote dates.
- `src/instrumentSearch.test.ts` covers listing identity and deduplication.
- `src/App.history.test.tsx` verifies saved collections and automatic metric loading with mocked data.
- `http://localhost:5173/?demo` provides local illustrative data without provider requests. Use it for layout, responsiveness, languages and themes.

On December 26, 2026, both US price routes returned HTTP 200 while the Free account's split request returned HTTP 403 with this minimal response:

```json
{"code":"addon_required","addon":"actions","plan":"free"}
```

After this response, skip further split requests for the active provider session. Use the complete `adjusted_close` series (splits and dividends) when available, otherwise use raw closes throughout. Label the basis in the detail view. Other permission failures still require normal error handling.

Responses can be empty arrays even with HTTP 200. HTTP 401, 403, 404 and 429 must be handled without corrupting saved data. When testing quota failures locally, mock the status and retry information instead of deliberately exhausting the account.

### Browser access to quota headers

An authenticated GET to `equity/search?q=AAPL` from the local development origin returned HTTP 200. The browser could not read the quota headers. A separate curl request with the same origin returned the following header shape, with account values omitted.

```http
Access-Control-Allow-Origin: *
Access-Control-Expose-Headers: mcp-session-id
X-RateLimit-Limit: <monthly limit>
X-RateLimit-Remaining: <monthly balance>
X-RateLimit-Reset: <Unix seconds>
X-RateLimit-Limit-Day: <daily limit>
X-RateLimit-Remaining-Day: <daily balance>
X-RateLimit-Reset-Day: <Unix seconds>
```

TRMonkey uses local estimates when the browser cannot read the remaining balances. See [Eulerpool rate limits](https://eulerpool.com/developers/rate-limits).

### Holiday rows in the December 29, 2026 Free check

With an inclusive December 28 cutoff, Frankfurt EOD ended on December 23. Both alternative ETF feeds included December 24 and 25, when Frankfurt was closed. Minimal synthetic examples of those rows follow.

```json
{"currency":"EUR","t":[1798070400,1798156800],"c":[10,11]}
```

```json
[[1798070400000,10],[1798156800000,11]]
```

The chart uses seconds and the quote feed uses milliseconds. Both normalize to the same closed dates. A separate Xetra stock returned EOD through December 23 and HTTP 404 from global prices. The fixtures in `src/eulerpoolHistory.test.ts` cover both cases.

### Daily candles on December 30, 2026

One authenticated Free-plan browser check of `GET equity/candles/AAPL?from=2024-07-12&to=2026-12-29` returned a JSON array with 619 observations. The latest row was dated December 29, in USD, with `final: true`, while the existing US history in the app ended on December 28. Each row included `date`, `timestamp`, `open`, `high`, `low`, `close`, `adjusted_close`, `volume`, `currency` and `final`. Minimal synthetic shape:

```json
[{"date":"2026-12-29","timestamp":1798502400000,"close":100,"adjusted_close":99,"currency":"USD","final":true}]
```

The [daily candles reference](https://eulerpool.com/developers/api/equity/candles) specifies split-adjusted OHLCV and a separate distribution-adjusted close. Reject unfinished (`final: false`) candles, and do not adjust splits twice. The direct probe counted one quota request; the existing history was not modified.

### Mutual fund NAV check on December 30, 2026

One authenticated Free-plan browser check of `mutual-fund/nav/{isin}` for a EUR share class returned the expected ISIN and currency in an object containing a `navs` array. The latest valuation was December 23, no newer than the existing feed. Minimal synthetic shape:

```json
{"symbol":"FUND","isin":"IE00BYX5NX33","name":"Example fund","currency":"EUR","navs":[{"date":"2026-12-23","nav":12.5}]}
```

The [new NAV reference](https://eulerpool.com/developers/api/mutual/fund/nav) uses an envelope rather than the legacy array of individual ISIN-tagged rows. TRMonkey now validates the envelope's share-class identity and currency before normalizing its unadjusted NAV observations. This avoids a separate metadata lookup on each cold history refresh (one request instead of two). Existing cached NAV histories remain usable.

A follow-up Free-plan check on December 30 requested the legacy `funds/nav/{isin}` through December 30 and again ended on December 23. The alternative `desk/price/assets/NAV:{isin}` was unavailable for this identifier. The fund issuer and an independent NAV history also reported December 23 as their latest published valuation. No fresher series was established, so switching routes would not resolve this case. The [issuer's prospectus](https://www.ishares.com/gls-download/literature/prospectus/blackrock-index-selection-fund-prospectus-en.pdf) distinguishes business days, dealing days, valuation points and next-business-day availability; it does not establish a specific intraday deadline for publication by Eulerpool. The UK Boxing Day holiday fell on December 28 in 2026. A share-class-specific calendar and publication policy are therefore necessary to assess a missing NAV reliably.

A second EUR share class, domiciled in Luxembourg, returned the December 24 NAV on both the legacy and new NAV endpoints (exact ISIN match and correct currency). The new endpoint returned 550 observations and the alternative chart route was unavailable. The fund manager's public factsheet already displayed the December 28 NAV. This confirms a provider-side delay for at least one fund, without evidence that migrating to the new endpoint would improve it. Manually rechecking NAVs is useful, but cannot obtain data not yet supplied by Eulerpool.
