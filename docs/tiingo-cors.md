# Tiingo in a static PWA

Research and HTTP checks on 2026-12-20.

## Direct access from GitHub Pages

TRMonkey is served at `https://jcesarperez.github.io/trmonkey/`, with browser origin `https://jcesarperez.github.io`. Tiingo documents its [end-of-day endpoints](https://www.tiingo.com/documentation/end-of-day) and [symbol search](https://www.tiingo.com/documentation/utilities/search) on `https://api.tiingo.com`. These requests are cross-origin. GitHub Pages hosts static files and provides no request-time API execution. [GitHub Pages documentation](https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site).

Tiingo supports authentication through the `Authorization: Token <token>` header or the `token` query parameter. A GET request using the query parameter, without custom headers, avoids the preflight request. The response still requires an appropriate `Access-Control-Allow-Origin` header. URL-based credentials also risk appearing in URL logs. Keep header authentication if Tiingo enables it. [Tiingo authentication documentation](https://www.tiingo.com/documentation/general/connecting) · [MDN CORS guide](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS).

HTTP probes of `/tiingo/daily/AAPL` against `api.tiingo.com` used an OPTIONS preflight for GET with `authorization` and a separate GET without credentials.

| Request origin | OPTIONS status | OPTIONS allow-origin | GET status | GET allow-origin |
| --- | --- | --- | --- | --- |
| `https://jcesarperez.github.io` | 200 | Absent | 403 | Absent |
| `http://localhost:5173` | 200 | Absent | 403 | Absent |
| `https://www.tiingo.com` | 200 | Exact origin | 403 | Exact origin |
| `https://app.tiingo.com` | 200 | Absent | 403 | Absent |

The documented API host returned an origin-specific CORS policy for Tiingo's own website, including authorization in the allowed headers, GET and POST in allowed methods, and a preflight cache duration of 86,400 seconds. Probes from GitHub Pages also lacked the CORS response header for SPY history and symbol search. This suggests an existing origin allowlist. Tiingo would need to confirm whether it can add third-party origins. Simple GETs using a deliberately invalid example token in the URL also lacked the allow-origin header on the official `/api/test/` endpoint (HTTP 200) and `/tiingo/daily/AAPL` (HTTP 403). These requests do not establish the response of a valid authenticated GET. Successful authenticated GET responses have yet to be verified.

Changing Fetch settings or installing the PWA cannot grant access to unreadable responses. A regular PWA service worker follows browser origin rules, and `no-cors` produces an opaque response that cannot be parsed. Tiingo's public documentation does not identify a browser-ready alternative host, JSONP mechanism, or historical-price widget with a data API for JavaScript consumers. The documented WebSocket feeds provide live streaming, while SMA 200 needs historical data. [MDN CORS errors](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS/Errors) · [Tiingo API overview](https://www.tiingo.com/documentation/) · [Tiingo integrations](https://www.tiingo.com/documentation/appendix/integrations).

## Recommended approach

Ask Tiingo through its [Developer Program](https://www.tiingo.com/documentation/appendix/developers) whether it can support browser-origin access for `https://jcesarperez.github.io` and optionally `http://localhost:5173`. The developer program already covers applications where individual users supply their own account tokens. It requires attribution and safeguards for user information. Tiingo requests product name, link, description, and contact details for registration, and provides an integration support contact on that page. CORS registration or allowlisting is not documented as a self-service feature.

Specifically ask for:

- CORS support for authenticated GETs to `/tiingo/daily/{ticker}`, `/tiingo/daily/{ticker}/prices` and `/tiingo/utilities/search`, with `Authorization` allowed during preflight.
- Matching access headers on actual responses, including API errors, so the app can distinguish invalid credentials, quota limits, and unavailable symbols.
- Confirmation that the intended personal portfolio, chart, moving-average and deterministic trend or signal display is permitted for Starter accounts, and clarification of the required lifetime of the data and calculation results in the open application.

No support request has been sent. If Tiingo confirms the arrangement, verify in the deployed PWA using an individual Starter token and check an actual successful JSON response for a stock, ETF, historical prices and search, plus a controlled error response. Until then, direct Tiingo integration is unverified.

An origin contains the scheme, host and port. The `/trmonkey/` path is not part of the origin, so the CORS configuration would apply to `https://jcesarperez.github.io` rather than a single repository path. The app should keep the individual token in memory and exclude it from persistent storage and logs.

### Draft inquiry for Tiingo's Developer Program

**Subject:** CORS support for TRMonkey, a free personal-use PWA

Hello Tiingo team,

I'm developing TRMonkey (https://github.com/jcesarperez/trmonkey), a free, minimalist portfolio and trend monitoring progressive web app hosted on GitHub Pages at https://jcesarperez.github.io/trmonkey/.

Each user would register for their own Tiingo account and enter their own API token. The browser would make HTTPS requests directly to Tiingo using the Authorization header. Prices and calculations would be processed locally for the individual user's own view, with no shared feed, project API key or persistent storage of Tiingo data or derived values. Tiingo would be visibly credited in the app.

Could you enable CORS for `https://jcesarperez.github.io` and optionally `http://localhost:5173`, including the Authorization header on GET preflights and the response headers on both successes and errors? We would use the symbol search, daily instrument metadata and end-of-day historical price endpoints.

Could you also confirm that the Developer Program permits this browser-based integration on Starter accounts, including an interactive price chart and moving-average/trend calculations while the user's personal view is open, with results discarded when the operation/view ends?

Thank you for your guidance.

## Free-plan storage and licensing

Tiingo's [pricing](https://www.tiingo.com/pricing) identifies Starter as a free, internal-use plan, with 500 unique symbols per month, 50 requests per hour, 1,000 per day and 1 GB of monthly bandwidth. Per-user token integration follows the Developer Program model. Sharing a project token or publishing centrally fetched data to all visitors would require a redistribution arrangement.

The [Terms of Use](https://www.tiingo.com/tos/) updated 2026-12-03 impose an important additional restriction in section 1.6(a). Starter and trial accounts may process API data and derived results temporarily for the requested operation, with removal upon completion and before the process or session terminates. Persistent storage is prohibited, including local device storage and database records. For TRMonkey, this affects IndexedDB historical prices, cached API results, stored SMA values, trends and signals. Section 1.6(c) also restricts derived products that substitute for or permit reconstruction of underlying data, including certain charts and dashboards. Confirm that private interactive charts and indicators for a user's own token are covered by the Developer Program before implementing them. Paid-plan persistence and deletion are governed by separate provisions in section 1.6(b).

## Other deployment options

| Approach | Assessment |
| --- | --- |
| Tiingo enables the application origin | Preferred. Works with a static PWA and individual credentials, subject to Tiingo confirmation and authenticated testing. |
| User-installed browser extension | An extension can make authenticated requests to a permitted host from its own service worker, using explicit host permissions. This preserves a client-side workflow but requires another installation, browser-specific implementation and review. It has limited mobile support. Consider only after Tiingo confirms the integration path and licensing. |
| User-run local helper | A local download or loopback relay could fetch data using the user's own token. Installation and browser local-network access requirements make this a poor fit for a simple mobile PWA. |
| Managed CORS proxy or serverless function | Technically viable if the service forwards authentication and returns CORS headers. The intermediary receives both the private user credential and data. A generic public proxy has insufficient assurance about token handling, request logging and retention. A custom managed function is still a project-operated backend and would need verified authorization under Tiingo's program and terms. |
| GitHub Actions fetch and static files | Cannot handle arbitrary live requests from individual visitors. A shared-data feed also introduces redistribution and persistent-storage concerns. |

### Optional extension design

If Tiingo confirms that a user-installed extension is permitted, a narrowly scoped Chromium Manifest V3 extension could handle requests locally. Set `host_permissions` to `https://api.tiingo.com/*`, restrict `externally_connectable` to the TRMonkey Pages path (`https://jcesarperez.github.io/trmonkey/*`) and verify the sender's URL again in the message handler. Expose typed operations for search, metadata and price history with validation, fixed provider URLs and no arbitrary URL forwarding. Keep the token in extension session memory, send it in the HTTPS authorization header only from the extension service worker, and return the validated data without logging or persisting it. The user must install the extension and availability varies by browser, particularly on mobile. [Chrome extension network requests](https://developer.chrome.com/docs/extensions/develop/concepts/network-requests) · [Chrome extension messaging](https://developer.chrome.com/docs/extensions/develop/concepts/messaging).

The existing architecture therefore depends on Tiingo enabling or confirming an official browser-compatible access mechanism. If unavailable, an optional user-side helper is a separate architecture decision with an installation trade-off. Any solution also needs to satisfy Tiingo's current free-plan data retention rules.
