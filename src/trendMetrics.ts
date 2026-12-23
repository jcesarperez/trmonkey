import type { DailyPrice } from './marketData'

export type Trend = 'strongBullish' | 'bullish' | 'neutral' | 'bearish' | 'strongBearish'

const trendByScore: Trend[] = ['strongBearish', 'bearish', 'bearish', 'neutral', 'bullish', 'bullish', 'strongBullish']

export interface TrendMetrics {
  calculationDate?: string
  price?: number
  sma10?: number
  sma50?: number
  sma200?: number
  difference10?: number
  difference?: number
  difference200?: number
  trend?: Trend
}

function validDate(date: string): boolean {
  return typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date
}

function validHistory(prices: DailyPrice[]): boolean {
  for (let index = 0; index < prices.length; index++) {
    const price = prices[index]
    if (!price || !validDate(price.sessionDate) || !Number.isFinite(price.close) || price.close <= 0 ||
      (index > 0 && price.sessionDate <= prices[index - 1].sessionDate)) return false
  }
  return true
}

function averageAt(prices: DailyPrice[], index: number, sessions: number, missingSessions: string[]): number | undefined {
  if (index + 1 < sessions) return undefined
  const window = prices.slice(index + 1 - sessions, index + 1)
  if (missingSessions.some(date => date >= window[0].sessionDate && date <= prices[index].sessionDate)) return undefined
  // Center the mean on the first close so a constant decimal series remains exactly equal.
  const reference = window[0].close
  const average = reference + window.reduce((sum, observation) => sum + (observation.close - reference) / sessions, 0)
  return Number.isFinite(average) && average > 0 ? average : undefined
}

export function movingAverage(prices: DailyPrice[], sessions: number, missingSessions: string[] = []): (number | undefined)[] {
  if (!Number.isInteger(sessions) || sessions <= 0 || !validHistory(prices)) return Array(prices.length).fill(undefined)
  return prices.map((_, index) => averageAt(prices, index, sessions, missingSessions))
}

export function distanceFromSma50(prices: DailyPrice[], missingSessions: string[] = []): number | undefined {
  return calculateTrend(prices, missingSessions).difference
}

function compare(a: number, b: number): number {
  return a > b ? 1 : a < b ? -1 : 0
}

export function calculateTrend(prices: DailyPrice[], missingSessions: string[] = []): TrendMetrics {
  const latest = prices.at(-1)
  if (!latest || !validHistory(prices)) return {}
  const sma10 = averageAt(prices, prices.length - 1, 10, missingSessions)
  const sma50 = averageAt(prices, prices.length - 1, 50, missingSessions)
  const sma200 = averageAt(prices, prices.length - 1, 200, missingSessions)
  const distance = (average: number | undefined) => {
    if (average === undefined) return undefined
    const result = 100 * (latest.close / average - 1)
    return Number.isFinite(result) ? result : undefined
  }
  let trend: Trend | undefined
  if (sma10 !== undefined && sma50 !== undefined && sma200 !== undefined) {
    const score = compare(latest.close, sma10) + compare(sma10, sma50) + compare(sma50, sma200)
    trend = trendByScore[score + 3]
  }
  return { calculationDate: latest.sessionDate, price: latest.close, sma10, sma50, sma200, difference10: distance(sma10), difference: distance(sma50), difference200: distance(sma200), trend }
}
