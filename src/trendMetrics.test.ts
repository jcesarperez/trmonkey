import { describe, expect, test } from 'vitest'
import { calculateTrend, movingAverage, distanceFromSma50, type Trend } from './trendMetrics'

function history(closes: number[]) {
  return closes.map((close, index) => ({ sessionDate: new Date(Date.UTC(2024, 0, index + 1)).toISOString().slice(0, 10), close }))
}

const rising = Array.from({ length: 200 }, (_, index) => 100 + index)
const falling = [...rising].reverse()
const flat = Array(200).fill(200)

const cases: [string, number[], Trend][] = [
  ['aligned rising averages', rising, 'strongBullish'],
  ['rising averages with a recent pullback', [...rising.slice(0, -1), 270], 'bullish'],
  ['flat price and averages', flat, 'neutral'],
  ['flat decimal price and averages', Array(200).fill(176.53), 'neutral'],
  ['falling averages with a recent bounce', [...falling.slice(0, -1), 130], 'bearish'],
  ['aligned falling averages', falling, 'strongBearish'],
  ['price equals SMA 10 with rising averages', [...rising.slice(0, -1), 294], 'bullish'],
  ['conflicting votes with one equality', [...Array(150).fill(100), ...Array(40).fill(98.75), ...Array(9).fill(110), 60], 'neutral'],
]

describe('five-level SMA trend', () => {
  test.each(cases)('%s', (_, closes, expected) => {
    expect(calculateTrend(history(closes)).trend).toBe(expected)
  })

  test('uses the latest observation, full rolling windows and consistent percentage distance', () => {
    const prices = history(rising)
    const metrics = calculateTrend(prices)
    expect(metrics).toMatchObject({ calculationDate: prices.at(-1)?.sessionDate, price: 299, sma10: 294.5, sma50: 274.5, sma200: 199.5 })
    expect(metrics.difference).toBeCloseTo(100 * (299 / 274.5 - 1))
    expect(distanceFromSma50(prices)).toBe(metrics.difference)
    expect(movingAverage(prices, 10).slice(0, 10)).toEqual([...Array(9).fill(undefined), 104.5])
    expect(movingAverage(prices, 200).at(-1)).toBe(metrics.sma200)
  })

  test('exposes only the available indicators for short or empty history', () => {
    expect(calculateTrend([])).toEqual({})
    expect(calculateTrend(history(rising.slice(0, 9)))).toMatchObject({ price: 108, sma10: undefined, trend: undefined })
    expect(calculateTrend(history(rising.slice(0, 49)))).toMatchObject({ sma10: 143.5, sma50: undefined, difference: undefined, trend: undefined })
    expect(calculateTrend(history(rising.slice(0, 199)))).toMatchObject({ sma50: 273.5, sma200: undefined, trend: undefined })
  })

  test.each([0, -1, NaN, Infinity])('rejects invalid close %s', close => {
    const prices = history([...rising.slice(0, -1), close])
    expect(calculateTrend(prices)).toEqual({})
    expect(movingAverage(prices, 10).every(value => value === undefined)).toBe(true)
  })

  test('rejects malformed, duplicate and out-of-order session dates', () => {
    const prices = history(rising)
    for (const date of ['2024-02-30', 'not-a-date', prices[198].sessionDate]) {
      expect(calculateTrend([...prices.slice(0, -1), { sessionDate: date, close: 299 }])).toEqual({})
    }
    expect(calculateTrend([...prices].reverse())).toEqual({})
  })

  test('known missing sessions block affected windows without blocking the shorter valid ones', () => {
    const prices = history(rising)
    const missing = prices[100].sessionDate
    prices.splice(100, 1)
    prices.unshift({ sessionDate: '2023-12-29', close: 99 })
    expect(calculateTrend(prices, [missing])).toMatchObject({ sma10: 294.5, sma50: 274.5, sma200: undefined, trend: undefined })
    expect(calculateTrend(prices, ['2023-12-25']).trend).toBe('strongBullish')
  })
})
