# Changelog

## [0.2.3](https://github.com/jcesarperez/trmonkey/releases/tag/v0.2.3) — 2026-12-30

- Refresh market histories after completed trading sessions, using local exchange calendars, holidays and early closes where verified.
- Keep the last available price and trend visible, but withhold Buy, Hold and Sell when a newer session is due or its date cannot be verified. Show why a signal is unavailable.
- Automatically retry delayed closes within quota limits, including after reopening the app. Respect both daily and monthly provider reset times.
- Select the TRMonkey logo to refresh missing or outdated closes and recheck fund valuations without unnecessarily downloading current exchange histories.
- Use finalized US equity candles and the new fund NAV endpoint to reduce Eulerpool requests and obtain the latest available daily history. Fund publication delays may still occur.
- Updated About and the README to explain refreshes, valuations and signal availability.

## [0.2.2](https://github.com/jcesarperez/trmonkey/releases/tag/v0.2.2) · 2026-12-27

- My instruments now sorts by ticker (A–Z) when you open the list or reset the filters.
- TRMonkey now uses Umami Cloud to count visits and six actions, including starting the demo, connecting, searching, adding instruments, opening charts and applying filters.
- Analytics distinguishes demo activity from connected use. It excludes API keys, search terms, instrument details, holdings and market data.

## [0.2.1](https://github.com/jcesarperez/trmonkey/releases/tag/v0.2.1) · 2026-12-26

- Search now puts exact ticker and ISIN matches first. Searching for a company by name brings its shares ahead of related ETFs when the company name matches more closely.
- See the ISIN in the instrument details whenever it is available.
- Keep price charts and trend calculations when your Eulerpool plan excludes corporate actions. The chart indicates whether prices are adjusted for splits and dividends or shown as reported.

## [0.2.0](https://github.com/jcesarperez/trmonkey/releases/tag/v0.2.0) · 2026-12-25

- Try a prefilled demo with simulated prices. Changes stay in the demo.
- Connect a personal Eulerpool key and search stocks, ETFs and mutual funds by name, ticker or ISIN.
- Keep a portfolio and watchlist in one sortable list. Filter by collection, trend or signal.
- Compare prices with 10-, 50- and 200-session moving averages on interactive charts. See five trend levels and separate Buy, Hold and Sell signals.
- See the date of the latest price or fund valuation and whether an update is in progress or failed. The list and chart keep showing the last available data during a refresh.
- On mobile, the moving average legend wraps without overlapping the signal explanation.
- Check daily and monthly usage and retry times in the user menu. Local history caching reduces repeat requests.
- Open About for an explanation of the calculations in English or Spanish.

## [0.1.1](https://github.com/jcesarperez/trmonkey/releases/tag/v0.1.1) · 2026-12-20

- Added light and dark themes.

## [0.1.0](https://github.com/jcesarperez/trmonkey/releases/tag/v0.1.0) · 2026-12-20

- Published the initial project preview on GitHub Pages.
