# TRMonkey

[**Open TRMonkey**](https://jcesarperez.github.io/trmonkey/) · [What's new](CHANGELOG.md)

Which stocks, ETFs or funds are trending up? TRMonkey brings your portfolio and watchlist into one list so you can compare trends and open a chart to see what’s behind each one. It’s free for personal use, in English and Spanish, with light and dark themes.

## Try it without an account

Choose **Explore demonstration** on the welcome screen. Open **NVIDIA** and switch between **10d** and **1Y** to compare the recent move with the longer trend. The demo uses simulated prices and resets when you leave it.

## Follow your own instruments

1. On the welcome screen, [create a free Eulerpool account](https://eulerpool.com/developers/register). Copy your personal API key from the [dashboard](https://eulerpool.com/developers/dashboard), paste it into TRMonkey and select **Connect**.
2. Search by name, ticker or ISIN using at least three characters. Check the exchange and currency, or the fund share class, before choosing a result.
3. Select **Add to Portfolio**, **Add to Watchlist** or both. Each instrument appears once in **My instruments**. Open **···** to filter by list, trend or signal and change the sort order.
4. Open an instrument to see its ISIN when available, the last price or fund valuation, its date and the chart. Select **About** at the bottom of the app for the calculation rules.

Your browser stores your lists, preferences, key and cached prices on this device. Requests go directly to [Eulerpool](https://eulerpool.com/). The user menu lets you change or remove your key and check usage against the free plan’s 100 daily and 1,000 monthly requests.

## Read the signals

**SMA 50** is the average closing price over 50 sessions. A value of **+5%** in **vs SMA 50** means the latest close is 5% above that average.

The **trend** ranges from strongly bearish to strongly bullish. It compares the latest close with SMA 10, SMA 10 with SMA 50, and SMA 50 with SMA 200.

The **strategy** signals Buy when the close is above SMA 50 and SMA 50 is above SMA 200. The reverse order gives Sell. Other combinations give Hold. These are mechanical signals for exploring the data, not personalized advice.

Coverage varies by listing and plan. Prices can be delayed, and both calculations need 200 sessions of usable history.

If your Eulerpool plan excludes corporate actions, TRMonkey uses prices adjusted for splits and dividends when they cover the entire history. Otherwise it uses the reported closing prices. The chart identifies the price basis.

## How we develop

We track work in [GitHub issues](https://github.com/jcesarperez/trmonkey/issues) and use trunk-based development on `develop`. We [explore data sources](docs/market-data-contract.md) and build small proofs of concept. We use Matt Pocock’s `improve-codebase-architecture` skill to find ways to simplify modules and make them easier to test. His `retro` skill helps identify improvements to our workflow after a session.

We test every UI change locally in Codex’s integrated browser on desktop and mobile layouts. Vitest checks calculations with fixed histories and provider behavior with mocked responses. CI runs the tests and production build before releases from `main`.
