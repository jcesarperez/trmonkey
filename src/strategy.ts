import type { TrendMetrics } from './trendMetrics'

export type Signal = 'buy' | 'hold' | 'sell'
export type SignalRule = 'alignedBuy' | 'alignedSell' | 'mixedOrEqual' | 'signalUnavailable'

export interface StrategyResult {
  signal?: Signal
  rule: SignalRule
  sessionDate?: string
  price?: number
  sma50?: number
  sma200?: number
}

/** Evaluate the daily SMA alignment using the normalized trend metrics. */
export function calculateSignal({ calculationDate, price, sma50, sma200 }: TrendMetrics): StrategyResult {
  const inputs = { sessionDate: calculationDate, price, sma50, sma200 }
  if (!calculationDate || price === undefined || sma50 === undefined || sma200 === undefined ||
    ![price, sma50, sma200].every(value => Number.isFinite(value) && value > 0)) {
    return { ...inputs, rule: 'signalUnavailable' }
  }
  if (price > sma50 && sma50 > sma200) return { ...inputs, signal: 'buy', rule: 'alignedBuy' }
  if (price < sma50 && sma50 < sma200) return { ...inputs, signal: 'sell', rule: 'alignedSell' }
  return { ...inputs, signal: 'hold', rule: 'mixedOrEqual' }
}
