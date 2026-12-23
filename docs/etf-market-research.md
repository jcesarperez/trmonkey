# ETF Market provider assessment

Research for [issue #9](https://github.com/jcesarperez/trmonkey/issues/9), 23 December 2026. This review covers provider documentation, upstream source policies, public registry records, live API and browser tests, and the implications for TRMonkey's price-history requirements. The separate [international fund-provider assessment](international-fund-data-providers.md) records comparative coverage and HTTP probes. No accounts were created and no provider was contacted.

## Decision

ETF Market offers an unusually accessible, documented API for daily ETF share-class net asset value (NAV) with useful source provenance. It is a promising candidate for a dedicated ETF NAV mode where a particular issuer has substantial historical coverage. Live tests confirmed usable daily NAV history for eight representative ETF share classes and direct browser access. The API does not cover the two tested European mutual funds or EQQQ, and its data use rights, long-term access policy and operating organization remain undocumented. The domain was registered on December 9, 2026, two weeks before this review.

| Requirement | Assessment |
| --- | --- |
| Zero-cost access without user credentials | Currently documented anonymous access. No future pricing commitment found. |
| Direct requests from a static PWA | HTTP 200 for live search and NAV retrieval from the local browser using standard fetch. Pages-origin HTTP probes also returned wildcard CORS. |
| Persistent local cache and derived SMA display | Permission remains unresolved for mixed issuer-sourced data. |
| International ETF discovery | 3,070 unique ISINs in the catalogue, including 1,278 in its European region. Four issuer groups dominate European coverage. |
| 500 eligible daily observations | Confirmed for eight representative ETF share classes, including USD and EUR NAV histories. |
| Listing-specific close in trading currency | API supplies share-class NAV in issuer series currency. |
| Traditional mutual funds | No general mutual-fund universe or NAV endpoint documented. |
| Durable provider dependency | Independent operator, limited public ownership and service-continuity disclosures. |

## Ownership and continuity

The provider calls itself an independent project with no relationship to brokers or fund issuers. It says that coverage is unpaid by issuers and that it carries no brokerage referral links. The [About page](https://www.etf.market/about/) offers an email contact for errors and questions, and the [collector page](https://www.etf.market/about/collector/) offers the same kind of channel for issuers that wish to limit automated collection.

The reviewed public pages do not identify a named maintainer, incorporated operator, registered address, governing jurisdiction, funding source or business plan. A public code repository, software license, data license, changelog, uptime history, service-level agreement and long-term free-access pledge were not located. Searches for the exact domain and collector name on GitHub produced no attributable repository. The [authoritative RDAP record](https://rdap.identitydigital.services/rdap/domain/etf.market) returned HTTP 200 on December 23, 2026. Registration was recorded at 2026-12-09 17:21:42 UTC, expiry at 2027-12-09 17:21:42 UTC and last change on December 14. There was a registrar entry and no disclosed registrant entry in the response. The domain was approximately 14 days old at review time. This does not date the underlying software or establish who operates it. The independently operated website should therefore be treated as a provider whose longevity and operator accountability remain unverified. It currently has working public documentation, a dated catalogue and a public operational view.

The [API documentation](https://www.etf.market/docs/) explains access without a key or registration. No pricing, quota subscription, commercial entitlement or permanent guarantee of anonymous access appears there. The absence of a published fee does not establish a right to continued free service.

## Source chain and operations

ETF Market describes the sources and collection process on its [collector page](https://www.etf.market/about/collector/), [mission control](https://www.etf.market/mission-control/) and [issuer status page](https://www.etf.market/issuers/).

- European and Asia-Pacific fund profiles, portfolios and NAV histories come mainly from issuer product pages and the data services or file downloads linked by those pages. India's Nippon ETF coverage also uses AMFI, the fund industry association.
- US profiles and portfolio data are principally built from SEC EDGAR N-PORT and N-CEN datasets. For several issuers, the identifier is recovered from holdings disclosures of other funds. Some US issuers provide additional NAV histories, while many have only filing-derived facts.
- The collector identifies itself, follows published crawling restrictions and delays, and stops reading a source when rejected. It uses no login or proxy to evade a refusal.
- It schedules source groups through the day. Failed reads can leave the previous successful fund record in place, which makes the individual fact's retrieval date and last NAV observation important. The catalogue-wide date alone is insufficient to identify stale data.
- The service describes building deployment snapshots from files, retaining two weeks of snapshots internally, validating snapshots before deployment, and switching traffic after health checks. The user-facing view publishes a small recent log, with a machine-readable equivalent and a live event stream. Public download or source-code access to those internal snapshots is undocumented.

These are the operator's descriptions of its process. They provide helpful operational clues and a way to diagnose missing coverage. They do not establish independently audited accuracy or uptime.

## Data coverage and meaning

The [home page](https://www.etf.market/) at review time reported **3,070 ETFs and 1,934 daily histories** in Europe, the US and Asia-Pacific. That is approximately 63% of the catalogue by count. It is a provider-reported point-in-time figure and gives no guarantee that a history has 200 or 500 eligible observations. The units are ETF share classes, which may have multiple exchange listings under the same ISIN.

The [API reference](https://etf.market/docs/) identifies the daily series as NAV per share. A distributing share class's NAV excludes dividends paid out, so the resulting change is not total return. The currency and identity must be validated against each series. Because NAV is the share class valuation, a GBP, EUR or USD listing can have distinct exchange prices and trading calendars even when its ISIN is identical. The NAV series can support SMA calculations if the product explicitly introduces this price basis. An exchange-close chart or strategy requires a listing-specific source (including split-adjustment checks). Corporate-action normalisation, revision policy, holiday treatment and source-specific reconstruction of older NAV are not specified in a general published contract.

The [issuer register](https://www.etf.market/issuers/) reported 20 active sources, nine rejected sources and 20 sources not yet included, plus two separately flagged for an owner decision. The table and counts can change after daily runs. Some examples illustrate the coverage boundaries.

| Issuer or source | Coverage at review date |
| --- | --- |
| iShares Europe | UK and German product pages and publisher holdings/NAV services. |
| State Street SPDR Europe | Published product pages and linked holdings and NAV spreadsheets. |
| Global X Europe | Profiles and holdings, without a NAV series. |
| Vanguard Europe | Automated reading rejected on 19 December 2026, following earlier availability. |
| Invesco Europe, Xtrackers, Fidelity International | Refused by the supplier or crawling rules. |
| HSBC, UBS, L&G | Restrictions prevent collection. |
| Amundi and J.P. Morgan UCITS | Issuer table reports collection from professional/adviser contexts; public inclusion awaiting the site's owner decision. |
| US ETF issuers | Regulatory-file data across multiple sponsors. iShares, First Trust, State Street and Vanguard have issuer NAV sources; suppliers such as Invesco, Global X, Direxion, Schwab and WisdomTree have no reported NAV feed. |
| Betashares, iShares Japan, NEXT FUNDS | Daily issuer history and holdings files. |
| Nippon India | NAVs from AMFI and limited issuer metadata, with other source paths restricted. |

The register also reports failures within otherwise functioning issuer groups and keeps the reason visible. This makes coverage and availability checks practical, but the upstream websites remain independent dependencies.

The product catalogue is marketed as ETFs. The provider also publishes ETF portfolios, index comparisons, company data and IPO information. Those ancillary datasets do not provide a generalized market-price service. Nippon India Mutual Fund being an issuer in its catalogue, for example, does not imply support for all the issuer's traditional mutual fund share classes. The Fidelity and Vanguard EUR traditional-fund cases referenced in the [international fund assessment](international-fund-data-providers.md) still need another provider or an eligible manual import. There is also no general stock or exchange-index close price endpoint in the reviewed API reference.

## API and diagnostics

The following documented endpoints are relevant to TRMonkey. The REST interface is the natural fit for the application's direct browser adapter. An MCP endpoint also exists for agent integrations.

| Method and path | Purpose |
| --- | --- |
| `GET /v1/search?q={term}` | Search the ETF catalogue by name, ticker, ISIN and index. Other filters include issuer, geography, currency and income treatment. |
| `GET /v1/etfs.json` | Catalogue with the main fund facts and provenance. |
| `GET /v1/etfs/{isin}.json` | Individual share-class metadata and available source links. |
| `GET /v1/etfs/{isin}/prices.json` | Available daily NAV series with provenance. CSV variant also documented. Missing histories return 404. |
| `GET /v1/issuers.json` | Collection status for suppliers and reasons for gaps. |
| `GET /v1/mission.json` | Recent collector activity and schedule. |
| `GET /healthz` | Active build commit and dataset date. |
| `POST /mcp` | Remote stateless MCP tools for ETF discovery and facts. |

The provider documents an hour of HTTP caching for fixed REST responses, ETags, compression and an open CORS policy. Observed catalogue responses returned `public, max-age=300, s-maxage=3600, stale-while-revalidate=86400` and an ETag. Search returned `no-store`. These transport headers are not data licenses. Search and request-dependent endpoints have a per-client-address limit described only qualitatively. No numerical sustained quota, quota reset schedule, schema compatibility pledge or formal availability guarantee was identified. The versioned REST paths and health endpoint can help detect changes. A pilot should avoid frequent whole-catalogue downloads, debounce search, reuse a permitted local cache and handle 404, throttling and timeouts explicitly. [API and MCP reference](https://www.etf.market/docs/).

Fund facts carry the original source and collection date. A missing-fields representation is documented; a client should preserve this distinction from zeros or inferred values. For TRMonkey, stable identity needs the ISIN, exact share class, series currency, price basis and provenance. A valid history additionally needs distinct chronological observations, positive values, the last actual valuation date, adequate depth for the SMA windows, and comparison against selected publisher dates. Historical data should be refreshed with an overlap if permitted, because the service does not document a no-revisions guarantee.

## Live validation (December 23, 2026)

### Catalogue and discovery

The documented API was accessed over HTTPS without credentials with a descriptive research user agent and `Origin: https://jcesarperez.github.io`. The public `/healthz` returned HTTP 200, status `ok`, data date `2026-12-23` and build `dff5e07+data-20261223T0801`. The catalogue returned 3,070 distinct ISINs and an ETag. All successful endpoints examined returned `Access-Control-Allow-Origin: *`.

`/v1/search?region=europe` returned 1,278 entries (Ireland 1,205, Germany 66, Luxembourg 7). The region is based on the catalogue's classification, rather than a list of securities trading on European venues. The issuer concentration was 987 iShares, 180 State Street SPDR, 63 Vanguard and 48 Global X. EUR was the series/class currency of 403 entries, USD of 610 and GBP of 130. There were 61 entries with no currency in the response and six ticker strings shared by multiple entries. Resolve by ISIN and validate the series currency. The catalogue has no per-listing MIC/quotation currency field and no universal history depth field.

- `q=Nasdaq 100&region=europe` returned eight results, including the CNDX USD accumulating class, NQSE EUR hedged accumulating class, NDXEX distributing class and iShares Nasdaq 100 Swap accumulating/distributing classes. The Global X covered-call fund also appears but returned 404 for prices.
- `q=IE00B53SZB19` returned exactly one share class. CNDX is listed on several venues and currencies according to the [actual issuer](https://www.ishares.com/uk/individual/en/products/253741/ishares-nasdaq-100-ucits-etf). The [NQSE EUR hedged class](https://www.ishares.com/uk/individual/en/products/304353/ishares-nasdaq-100-ucits-etf-nqse-hedged) has a different ISIN (`IE00BYVQ9F29`) and currency, as confirmed by the issuer. The ETF Market search result does not identify a particular exchange listing.
- `q=EQQQ`, `q=Fidelity MSCI World Index Fund` and `q=Vanguard Global Stock Index Fund` each returned a successful response with zero matches. Each exact ISIN's detail and prices resource also returned 404.

### History samples

Daily NAV endpoints were requested by exact share-class ISIN. Eligible history below counts distinct positive finite values with valid dates through 2026-12-21, matching the current conservative completed-observation cutoff. No raw price series are retained in this report or repository.

| Instrument | ISIN | NAV currency | Eligible observations | First to last eligible date | Result |
| --- | --- | --- | ---: | --- | --- |
| iShares Nasdaq 100 CNDX | IE00B53SZB19 | USD | 4,300 | 2010-01-26 to 2026-12-21 | HTTP 200 |
| iShares Nasdaq 100 NQSE EUR Hedged | IE00BYVQ9F29 | EUR | 2,100 | 2018-09-10 to 2026-12-21 | HTTP 200 |
| iShares Nasdaq-100 NDXEX (DE) | DE000A0F5UF5 | USD | 5,216 | 2006-03-27 to 2026-12-21 | HTTP 200 |
| iShares Nasdaq 100 Swap N1UD (Dist) | IE00074JV7J1 | USD | 514 | 2024-12-11 to 2026-12-21 | HTTP 200 |
| iShares Core MSCI World SWDA | IE00B4L5Y983 | USD | 4,406 | 2009-09-25 to 2026-12-21 | HTTP 200 |
| iShares Core S&P 500 CSPX | IE00B5BMR087 | USD | 4,224 | 2010-05-19 to 2026-12-21 | HTTP 200 |
| Vanguard FTSE All-World VWCE | IE00BK5BQT80 | USD | 1,911 | 2019-07-23 to 2026-12-17 | HTTP 200, checked 2026-12-18 |
| Vanguard S&P 500 VUSA (Dist) | IE00B3XXRP09 | USD | 3,116 | 2014-11-18 to 2026-12-17 | HTTP 200, checked 2026-12-18 |
| Invesco EQQQ | IE0032077012 | — | — | — | HTTP 404 |
| Global X Nasdaq 100 Covered Call QYLD | IE00BM8R0J59 | — | — | — | HTTP 404 for history, found in search |
| Fidelity MSCI World Index P EUR Acc (mutual fund) | IE00BYX5NX33 | — | — | — | HTTP 404 |
| Vanguard Global Stock Index EUR Acc (mutual fund) | IE00B03HD191 | — | — | — | HTTP 404 |

The first CNDX, SWDA, CSPX, VWCE and VUSA validation responses had matching date/value array lengths, no duplicate dates, no invalid values or malformed dates, and ascending dates. CNDX and CSPX included the newest 2026-12-22 NAV outside the conservative cutoff, so their total response lengths were 4,301 and 4,225. All eight successful samples exceeded the preferred 500-observation budget. This is a sample of the catalogue, not a census of available histories.

An additional same-date source check agreed with issuer-published values for all seven sampled dates: CNDX and NQSE on December 21 and 22 (within 0.02 in their source currency, allowing the rounded daily change shown on the issuer page), and VWCE on December 15, 16 and 17 (within 0.0002 USD). See the [CNDX issuer NAV](https://www.ishares.com/uk/individual/en/products/253741/ishares-nasdaq-100-ucits-etf), [NQSE issuer NAV](https://www.ishares.com/uk/individual/en/products/304353/ishares-nasdaq-100-ucits-etf-nqse-hedged) and [VWCE issuer history](https://www.vanguard.co.uk/uk-fund-directory/product/etf/equity/9679/ftse-all-world-ucits). The latter already published December 22 prices while ETF Market's latest VWCE NAV remained December 17 because collection had stopped. This demonstrates stale-series risk even when the catalogue data date is current. The recent cross-check does not establish historical adjustment or revision semantics.

### Browser access and error handling

A temporary HTML probe served from the running TRMonkey development origin `http://localhost:5173` executed standard browser `fetch` calls with `credentials: 'omit'`, `cache: 'no-store'` and no custom user-agent or credentials. Search `q=CNDX` returned HTTP 200, response type `cors`, one match. CNDX prices returned HTTP 200, type `cors`, 4,301 dates, `kind=nav`, `currency=USD`. The probe file was removed after testing. No API key, proxy, extension or auth header was necessary. The actual deployed GitHub Pages browser origin has not been tested end to end, although HTTP probes with that origin header returned wildcard CORS. A bare Python user agent had previously received HTTP 403 while the documented public endpoint worked with the descriptive user agent and the normal in-app browser.

### Implications for issue #9

A supplemental NAV adapter would need its own identity and data basis, such as a share-class-level identifier with ISIN and currency independent of `MIC:TICKER:TYPE:CURRENCY`. An existing selected listing should keep its saved ID and exchange close history. NAV display should explicitly identify the valuation basis, its source currency, issuer/source link, latest actual observation date and stale status. Do not mix ETF NAVs with exchange closes within a history or use a hedged class to represent an unhedged listing. The same SMA logic can operate on valid NAV observations once the product accepts that basis. A separate data source is still required for ordinary mutual funds, EQQQ and exchange-specific closes. Legal permission and service continuity remain unverified. Keep both outstanding issue #9 criteria open for the original market-price and mutual-fund requirements.

## Data-use rights

Public JSON and CSV delivery with CORS explicitly facilitates software access. Source URLs are designed to support citation. Neither this access mechanism nor the provider's HTTP cache headers establish the terms for permanent local storage, public app display, derivative calculations, redistribution or sublicensing. The reviewed About and API pages include information-use notices but no explicit data license, general terms, required attribution format, browser storage policy or discussion of downstream commercial or non-commercial rights. Common terms and licensing paths could not be retrieved. No affirmative blanket permission covering the complete mixed dataset was found in the reviewed material.

There are concrete differences between upstream sources.

- The [SEC website dissemination policy](https://www.sec.gov/privacy.htm) permits copying and distribution of public information. Its [EDGAR developer resources](https://www.sec.gov/about/developer-resources) permit programmatic access subject to fair-access controls. The SEC also [encourages appropriate source citation and limits trademark use](https://www.sec.gov/about/privacy-information). These permissions concern SEC content. Where ETF Market takes the NAV from an issuer's website, its series needs separate provenance and policy review.
- A particularly relevant upstream example is the [iShares UK individual-investor terms](https://www.ishares.com/uk/individual/en/compliance/terms-and-conditions), since ETF Market names that site as a source of European iShares data. The terms constrain use to personal and internal purposes, restrict copying, publication, distribution, display and creation of derived material, and call for approval for copying information or data. The review did not establish any special agreement between ETF Market and BlackRock or any right equivalent to a downstream data license. This is a material issue for CNDX and the related iShares series in TRMonkey.
- [State Street's US site terms](https://www.ssga.com/us/en/footer/terms-and-conditions) also contain limits on retransmitting provider and third-party data. The relevant [regional terms](https://www.ssga.com/is/en_gb/footer/terms-and-conditions) restrict reproduction and distribution except for limited personal or internal copies. Confirm the specific source and any authorized arrangement before reusing its NAV through the aggregator.
- The issuer-status register itself distinguishes collection restrictions from permissions for reuse. It identifies sources that require written consent, have commercial-use restrictions, or publish professional-only material. Its documented policy of respecting crawling controls is compatible with conscientious access but does not demonstrate a license for subsequent app use.

The remaining authorization questions apply even to a PWA that is free to end users and keeps its records only in each user's browser. A public app would automate data access and present analytics to an indefinite audience. The permissions needed to do that, to cache source histories in IndexedDB for offline access, and to calculate and display derived signals should be obtained for the data in scope. It would also be prudent to display ETF Market and the original source link, retrieval date, actual NAV date and currency. Any mandatory credit wording or conditions remain unknown.

## Follow-up questions for the operator

Before relying on ETF Market in published TRMonkey, clarify the following with its listed contact. The review did not send these questions.

1. What is the operating entity or maintainer, and is there a documented service policy, support channel and change notification process?
2. Is ongoing anonymous access expected to remain free? What are the exact fair-use limits, and how should a public static PWA retry throttled requests?
3. Which license or terms cover the API, source facts and the history series? Are downstream non-commercial apps, per-user persistent browser caches, offline charting, calculations and signal display explicitly permitted?
4. Does that authorization include issuer data, and can the operator substantiate any upstream permission or approved source-specific exclusions, notably for European iShares and State Street NAV?
5. What attribution is required and are there limitations on history retention, derived data or copying for tests and backups?
6. How are NAV currency, split adjustments, inconsistent historic dates, restatements, defunct ETFs, stale-source errors and source-derived reconstruction handled? Is there a stable schema and deprecation notice period?

The live sample and browser checks establish technical feasibility for a small opt-in NAV adapter. A documented response on the relevant usage rights and support policy would inform whether to activate it in the public PWA. Mutual funds and local-exchange closes remain separate requirements under the [market-data contract](market-data-contract.md).
