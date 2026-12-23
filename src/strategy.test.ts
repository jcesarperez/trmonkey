import { expect, test } from 'vitest'
import { calculateSignal } from './strategy'
import { calculateTrend } from './trendMetrics'

function history(closes: number[]) {
  return closes.map((close, index) => ({ sessionDate: new Date(Date.UTC(2024, 0, index + 1)).toISOString().slice(0, 10), close }))
}

const rising = Array.from({ length: 200 }, (_, index) => 100 + index)
const falling = [...rising].reverse()

function signal(closes: number[], missingSessions?: string[]) {
  return calculateSignal(calculateTrend(history(closes), missingSessions))
}

test('buys and sells when the close and averages are strictly aligned', () => {
  expect(signal(rising)).toEqual({ signal: 'buy', rule: 'alignedBuy', sessionDate: history(rising).at(-1)?.sessionDate, price: 299, sma50: 274.5, sma200: 199.5 })
  expect(signal(falling)).toMatchObject({ signal: 'sell', rule: 'alignedSell', price: 100, sma50: 124.5, sma200: 199.5 })
})

test('holds during a pullback, bounce or equality', () => {
  const cases = [[...rising.slice(0, -1), 270], [...falling.slice(0, -1), 130], Array(200).fill(100), [...Array(150).fill(80), ...Array(50).fill(100)]]
  for (const closes of cases) expect(signal(closes)).toMatchObject({ signal: 'hold', rule: 'mixedOrEqual' })
})

test('repeats and changes the state as new completed sessions arrive', () => {
  const repeatedBuy = [...rising, 300]
  const pullback = [...repeatedBuy, 150]
  const decline = [...pullback, ...Array.from({ length: 50 }, (_, index) => 149 - index)]
  expect(signal(rising).signal).toBe('buy')
  expect(signal(repeatedBuy).signal).toBe('buy')
  expect(signal(pullback).signal).toBe('hold')
  expect(signal(decline).signal).toBe('sell')
  expect(signal(decline).sessionDate).toBe(history(decline).at(-1)?.sessionDate)
})

test('uses the strategy inputs independently of the five-level trend and SMA 10', () => {
  const metrics = calculateTrend(history([...rising.slice(0, -1), 280]))
  expect(metrics.trend).toBe('bullish')
  expect(calculateSignal(metrics).signal).toBe('buy')
  expect(calculateSignal({ ...metrics, trend: undefined, sma10: undefined }).signal).toBe('buy')
})

test('returns unavailable for insufficient, invalid or missing history and inputs', () => {
  for (const result of [signal([]), signal(rising.slice(0, 199)), signal([...rising.slice(0, -1), 0]), signal(rising, [history(rising)[100].sessionDate]), calculateSignal({ calculationDate: '2024-01-01', price: 100, sma50: NaN, sma200: 80 })]) {
    expect(result.rule).toBe('signalUnavailable')
    expect(result.signal).toBeUndefined()
  }
  expect(signal(rising.slice(0, 199)).sessionDate).toBe(history(rising)[198].sessionDate)
})
