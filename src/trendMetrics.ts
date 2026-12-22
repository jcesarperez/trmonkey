import type { DailyPrice } from './marketData'

export function movingAverage(prices: DailyPrice[], sessions: number): (number | undefined)[] {
  return prices.map((_, index) => {
    if (index + 1 < sessions) return undefined
    const window = prices.slice(index + 1 - sessions, index + 1)
    if (window.some(price => !Number.isFinite(price.close) || price.close <= 0)) return undefined
    return window.reduce((sum, price) => sum + price.close, 0) / sessions
  })
}

export function distanceFromSma50(prices: DailyPrice[]): number | undefined {
  const latest = prices.at(-1)?.close
  const sma50 = movingAverage(prices, 50).at(-1)
  if (latest === undefined || sma50 === undefined) return undefined
  const difference = 100 * (latest / sma50 - 1)
  return Number.isFinite(difference) ? difference : undefined
}
