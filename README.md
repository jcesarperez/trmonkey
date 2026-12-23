# TRMonkey

**Your trend radar** · *Tu radar de tendencias.*

TRMonkey is a free, minimalist progressive web app for monitoring financial instruments and detecting market trends. It brings a user's portfolio and watchlist into a single workspace, helping them identify trends and examine the moving averages behind them.

The project is in an early prototype stage. The following capabilities are planned:

- Search for instruments by name or identifier.
- Track instruments in a portfolio, a watchlist, or both, and filter and sort them by trend and other relevant indicators.
- Inspect an instrument's price history and moving averages, with an at-a-glance trend indicator.
- Display buy, hold, and sell signals from the daily SMA alignment strategy.
- Provide English and Spanish interfaces, with light and dark themes.

Implementation work is tracked in [GitHub Issues](https://github.com/jcesarperez/trmonkey/issues).

## Quick start

- `npm ci`
- `npm run dev`
- `npm run build`
- `npm test`

## Stack

React · TypeScript · Vite · Tailwind CSS · vite-plugin-pwa · Lightweight Charts · IndexedDB (Dexie) · Vitest.

## Trend analysis and signals

The initial trend model uses 10-, 50-, and 200-session simple moving averages (SMAs) and five trend levels: strongly bullish, bullish, neutral, bearish, and strongly bearish. See the [SMA trend specification](docs/sma-trend.md) for calculation and classification rules.

Buy, hold, and sell are separate strategy signals calculated from the latest completed close, SMA 50 and SMA 200. See the [strategy specification](docs/strategy.md) for the rules and limitations. Trend and signal calculations are independent of the user interface.

Eulerpool is the selected market data provider for the personal-use prototype, using individual API keys and direct browser requests. See the [market data contract and cache strategy](docs/market-data-contract.md) for the initial market coverage, price basis, authentication, cache policy and outstanding public-use licensing questions.

## Languages

English and Spanish. The initial language follows the browser and can be changed in the app.

## Git

- `develop`: trunk, frequent integration and short-lived branches.
- `main`: stable releases promoted from `develop` and published to GitHub Pages.

## CI/CD

- CI on pushes to `develop` and PRs targeting `develop` or `main`.
- CD from `main`: tests, build and deployment to GitHub Pages.
- Releases tagged `vX.Y.Z` on `main`.
