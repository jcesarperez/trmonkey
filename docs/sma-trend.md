# Five-level SMA trend classification

Implemented for [issue #6](https://github.com/jcesarperez/trmonkey/issues/6).

## Inputs and calculations

Use the split-adjusted closing price of each completed daily trading session, in ascending exchange-local date order, as specified by the [market data contract](market-data-contract.md). The calculation date is the date of the latest observation, which can differ from the current date or retrieval date. The classifier takes normalized prices and optionally verified missing session dates. It has no provider or UI runtime dependencies.

For each date, SMA N is the arithmetic mean of the last N closes, including that date. The chosen periods are 10, 50 and 200 sessions. Distance to SMA 50 is `100 * (latest close / SMA 50 - 1)`, expressed as a signed percentage. Compute these from the full supplied history before restricting the chart's displayed range.

Dates must be valid ISO `YYYY-MM-DD` dates in strictly increasing order, with finite positive numeric closes. Reject malformed, duplicated or unordered observations, and expose unavailable metrics for invalid or empty input. Each SMA is unavailable until it has N observations and is unavailable if a known missing session falls inside its window. Do not interpolate absent closes; calendar coverage remains unverified until a trading calendar is available. The latest actual observation is the calculation date even if the requested bound is later. Short histories can yield the available shorter SMAs and distance, but the trend itself requires all three averages.

## Decision table

Let P be the latest close. Compare each adjacent pair in the sequence P, SMA 10, SMA 50, SMA 200. Each comparison contributes +1 if the left value is greater, -1 if it is less and 0 if equal. Sum the three votes. Use full-precision values for classification; UI rounding has no effect.

| Score | Trend |
| --- | --- |
| +3 | Strongly bullish |
| +1 or +2 | Bullish |
| 0 | Neutral |
| -1 or -2 | Bearish |
| -3 | Strongly bearish |
| Any required value unavailable | Unavailable |

Unanimous strict ordering is necessary for a strong trend. Mixed comparisons retain the direction of their majority, with ties and complete equality classified as neutral. A single opposite vote in an otherwise aligned trend reduces its strength. No percentage threshold, slope, crossing event or additional parameter is required for the initial prototype. This keeps the symmetric classification easy to interpret and avoids introducing unvalidated tolerances. It can change when values cross or become equal on subsequent sessions.

The list and selected-instrument panel use the same result as the chart for a loaded history. The list shows the latest calculation date, trend and distance; the panel also displays the latest SMA values alongside the chart series. The same averages are available in the list trend cell tooltip. Before history is loaded, or when it is unavailable, the corresponding instrument displays unavailable analysis. Buy, hold and sell strategy signals are defined independently in the [strategy specification](strategy.md).
