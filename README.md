# TRMonkey

[**Open TRMonkey**](https://jcesarperez.github.io/trmonkey/) · [What's new](CHANGELOG.md)

Which stocks, ETFs or funds are trending up? TRMonkey brings your portfolio and watchlist into one list so you can compare trends and open a chart to see what’s behind each one. It’s free for personal use, in English and Spanish, with light and dark themes.

## Try it without an account

Choose **Explore demonstration** on the welcome screen. Open **NVIDIA** and switch between **10d** and **1Y** to compare the recent move with the longer trend. The demo uses simulated prices and resets when you leave it.

## Follow your own instruments

1. On the welcome screen, [create a free Eulerpool account](https://eulerpool.com/developers/register). Copy your personal API key from the [dashboard](https://eulerpool.com/developers/dashboard), paste it into TRMonkey and select **Connect**.
2. Search by name, ticker or ISIN using at least three characters. Check the exchange and currency, or the fund share class, before choosing a result.
3. Select **Add to Portfolio**, **Add to Watchlist** or both. Each instrument appears once in **My instruments**, sorted by ticker (A–Z) by default. Open **···** to filter by list, trend or signal and change the sort order.
4. Open an instrument to see its ISIN when available, the last price or fund valuation, its date and the chart. Select **About** at the bottom of the app for the calculation rules.

Your browser stores your lists, preferences, key and cached prices on this device. Requests go directly to [Eulerpool](https://eulerpool.com/). The user menu lets you change or remove your key and check usage against the free plan's 100 daily and 1,000 monthly requests. Select the TRMonkey logo to request missing or outdated closes and recheck fund NAVs, even after the initial daily fund check, without reloading current exchange-listed histories or bypassing the quota.

The published app uses Umami Cloud to count visits and actions when analytics is enabled. Shared actions include the demo or connected mode. The app omits search terms, instrument details, credentials, query strings, fragments and referrers from analytics.

## Read the signals

**SMA 50** is the average closing price over 50 sessions. A value of **+5%** in **vs SMA 50** means the latest close is 5% above that average.

The **trend** ranges from strongly bearish to strongly bullish. It compares the latest close with SMA 10, SMA 10 with SMA 50, and SMA 50 with SMA 200.

The **strategy** signals Buy when the close is above SMA 50 and SMA 50 is above SMA 200. The reverse order gives Sell. Other combinations give Hold. These are mechanical signals for exploring the data, not personalized advice.

Coverage varies by listing and plan. Prices can be delayed, and both calculations need 200 sessions of usable history.

TRMonkey shows the date of the last available close or fund valuation. It withholds Buy, Hold and Sell when a newer session is due or the calendar cannot confirm the latest date. The chart and trend still describe the available history. A delayed close can update the signal while the app stays open; fund valuations may be published on a later business day and can remain delayed at the provider.

For US USD listings, TRMonkey uses finalized daily equity candles, whose closing prices already account for splits. Fund histories use the reported NAV with the ISIN and currency verified in the same API response, avoiding a separate metadata request. For other exchange listings, if your Eulerpool plan excludes corporate actions, TRMonkey uses prices adjusted for splits and dividends when they cover the entire history. Otherwise it uses the reported closing prices. The chart identifies the price basis.

## How we develop

We track work in [GitHub issues](https://github.com/jcesarperez/trmonkey/issues) and use trunk-based development on `develop`. We [explore data sources](docs/market-data-contract.md) and build small proofs of concept. We use Matt Pocock’s `improve-codebase-architecture` skill to find ways to simplify modules and make them easier to test. His `retro` skill helps identify improvements to our workflow after a session.

We test every UI change locally in Codex’s integrated browser on desktop and mobile layouts. Vitest checks calculations with fixed histories and provider behavior with mocked responses. CI runs the tests and production build before releases from `main`.

### Session calendars

The local calendars in `src/history.ts` cover 2024–2027. Session labels use the exchange's local date. For US equities and ETFs, XNAS, XNGS, XNMS, XNCM, XNYS and ARCX use the 16:00 New York core close and 13:00 early closes. Check the [Nasdaq calendar](https://www.nasdaq.com/market-activity/stock-market-holiday-schedule?year=2026), [NYSE calendar](https://www.nyse.com/markets/hours-calendars) and [exceptional closures](https://ir.nasdaq.com/news-releases/news-release-details/nasdaq-announces-closure-its-us-markets-honor-national-day-0).

XETR uses the regular 17:30 Berlin close. XFRA uses 22:00 for stocks and ETFs, with 20:00 on specified holidays. The [Frankfurt and Xetra calendar](https://www.cashmarket.deutsche-boerse.com/cash-en/trading/trading-calendar-and-trading-hours) and [2026 schedule](https://www.cashmarket.deutsche-boerse.com/resource/blob/4580826/3e974decb414d6769cc2bc8e601f6c9a/data/xetra-trading-calendar-2026.pdf) list closures. The [2026 final session](https://www.cashmarket.deutsche-boerse.com/resource/blob/5673886/22764993c4b1617c5f465186066344e6/data/Final%20trading%20session%202026.pdf) ends at 14:00 in Frankfurt and 14:10 after Xetra trade-at-close. The 2027 final session is unverified pending its circular.

For XLON, XSWX, XAMS, XMIL, XPAR, XMAD, XMUN, XDUS, XSTO and XBRU, the cutoff is the previous local date. Unknown venues and fund classes without a documented schedule use the previous UTC date. These histories are unverified and automatically checked once per date; the logo allows an additional manual NAV check. Eulerpool's NAV examples give valuation dates without publication deadlines. To enable a fund signal, add the exact `NAV:ISIN:currency` schedule with its dealing dates, publication deadlines and validity period from the fund manager.

To extend coverage, check the annual exchange calendars and final-session notices, update the date range and exceptions in `src/history.ts`, and test the new year boundary, holidays and early closes in `src/history.test.ts`. For an incomplete verified session, the cache schedules up to two retries, one hour after the first check and at least four hours after the second, but no earlier than 07:00 UTC on the day after the requested session. Opening the app after the scheduled retry triggers the check; it does not need to be open overnight. Retry timestamps and quota resets use UTC. Quota blocks can delay requests.

### Verify analytics after deployment

Set the GitHub Actions variable `UMAMI_WEBSITE_ID` to the public website ID from Umami Cloud before the Pages build. An empty value disables analytics. Tracking runs only on the published TRMonkey site.

Open the published app once in a fresh browser profile. Enter the demo, search for NVIDIA, open the result, remove it from Portfolio and add it back. Apply one filter. Check for one pageview and one occurrence each of `demo_started`, `search_completed`, `chart_opened`, `instrument_added` and `filter_applied`. The last four events should have `mode=demo`.

In Umami, compare unique visitors and event totals for each action over weekly and monthly date ranges. Filter shared actions by `mode` to compare demo and connected use. Visitor counts are estimates because Umami's default identifier depends on the network and browser and rotates monthly. [Metric definitions](https://docs.umami.is/docs/metric-definitions)
