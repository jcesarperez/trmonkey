# Daily SMA alignment strategy

Implemented for [issue #7](https://github.com/jcesarperez/trmonkey/issues/7).

Use the latest completed daily session's split-adjusted close (P), 50-session simple moving average (SMA 50) and 200-session simple moving average (SMA 200), calculated over the full available history by the [SMA trend module](sma-trend.md). Use full precision. SMA 10 and the five-level trend label are independent indicators and do not enter the decision.

## Decision table

| Condition | Signal | Rule |
| --- | --- | --- |
| No history loaded | Pending | No result yet |
| Missing session date or any required value unavailable, non-finite or non-positive | Unavailable | `signalUnavailable` |
| P > SMA 50 > SMA 200 | Buy | `alignedBuy` |
| P < SMA 50 < SMA 200 | Sell | `alignedSell` |
| All other valid combinations, including any equality | Hold | `mixedOrEqual` |

The strategy reports a persistent daily state, dated to the latest observation. The same signal can repeat every session while the condition holds and changes when the ordering changes. There is no crossover event, elapsed-time expiry or dependency on prior signals. Cached observations retain their original session date, and the UI indicates stale history where available. Loading, failed retrieval and incomplete data do not create a new signal. The rule result carries the session date, closing price, both averages and the rule identifier for display and explanation. The list and detail panel share that result.

At least 200 valid observations are needed. Known missing sessions inside a required window make the corresponding average unavailable. The data source does not yet verify complete exchange-calendar coverage.

Portfolio and watchlist membership are tracking preferences. The strategy does not require actual positions, quantities, entry prices or cash balances. Buy and sell represent aligned market conditions and hold represents a mixed or equal ordering, regardless of holdings.

## Representative scenarios and scope

Vitest uses deterministic historical price sequences. A steady rise produces buy, a steady decline produces sell, a flat period or pullback against the prevailing average alignment produces hold, and a sustained reversal changes the state. Short, malformed and incomplete histories produce unavailable signals. The same bullish trend label can occur during both buy and hold conditions.

These rules are an initial, unoptimized trend-following heuristic for the prototype. The synthetic scenarios establish decision behavior only. Profitability, transaction costs, dividends, execution timing, risk management and performance across real instruments have not been evaluated. The state is informational and does not execute trades or account for an investor's circumstances.
