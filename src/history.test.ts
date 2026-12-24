import { expect, test } from 'vitest'
import { eligibleHistoryDate } from './history'
import { normalizeStockHistory, normalizeEodHistory, normalizeChartHistory, normalizeEtfQuotes, normalizeFundHistory } from './instrumentSearch'

const request = { instrumentId: 'XNGS:NVDA', sessions: 500, throughSessionDate: '2026-12-22' }
const symbol = 'NASDAQ:NVDA'
const row = { symbol, currency: 'USD' }

test('normalizes completed sessions and adjusts raw prices for historical splits', () => {
  const history = normalizeStockHistory([
    { ...row, date: '2026-12-23', close: 150 }, { ...row, date: '2026-12-22', close: 140 }, { ...row, date: '2024-06-07', close: 1300 },
  ], [{ ...row, execution_date: '2024-06-10', factor: 10 }], request, symbol, 'USD')
  expect(history.prices).toEqual([{ sessionDate: '2024-06-07', close: 130 }, { sessionDate: '2026-12-22', close: 140 }])
  expect(history.priceBasis).toBe('splitAdjusted')
})

test('rejects mismatched symbols, currencies and conflicting valuations', () => {
  const values = [{ ...row, date: '2026-12-22', close: 140 }]
  expect(() => normalizeStockHistory([{ ...values[0], symbol: 'NASDAQ:MSFT' }], [], request, symbol, 'USD')).toThrow('invalidResponse')
  expect(() => normalizeStockHistory([{ ...values[0], currency: 'EUR' }], [], request, symbol, 'USD')).toThrow('invalidResponse')
  expect(() => normalizeStockHistory([...values, { ...values[0], close: 141 }], [], request, symbol, 'USD')).toThrow('invalidResponse')
  expect(() => normalizeStockHistory([{ ...values[0], close: 0 }], [], request, symbol, 'USD')).toThrow('invalidResponse')
})

test('uses the verified exchange-specific EOD closes through the latest eligible date', () => {
  const etf = { ...request, instrumentId: 'XETR:XNAS:etf:EUR' }
  const listing = { exchange: 'XETRA', code: 'XNAS' }
  const data = [
    { ...listing, date: '2026-12-22', close: 59.44, adjusted_close: 59.44 },
    { ...listing, date: '2026-12-21', close: 60.24 },
    { ...listing, date: '2026-12-18', close: 60.21 },
    { ...listing, date: '2026-12-23', close: 60 },
  ]
  const result = normalizeEodHistory(data, [], etf, 'XETRA', 'XNAS', 'XETRA:XNAS', 'EUR')
  expect(result).toMatchObject({ currency: 'EUR', priceBasis: 'splitAdjusted', stale: false })
  expect(result.prices.map(row => row.close)).toEqual([60.21, 60.24, 59.44])
  expect(() => normalizeEodHistory([{ ...data[0], exchange: 'LSE' }], [], etf, 'XETRA', 'XNAS', 'XETRA:XNAS', 'EUR')).toThrow('invalidResponse')
  expect(() => normalizeEodHistory([{ ...data[0], currency: 'USD' }], [], etf, 'XETRA', 'XNAS', 'XETRA:XNAS', 'EUR')).toThrow('invalidResponse')
})

test('a short US EOD series can contain newer closes than the global prices feed', () => {
  const listing = { ...request, instrumentId: 'XNGS:NEW' }
  const dates = ['2026-12-18', '2026-12-21', '2026-12-22']
  const eod = dates.map((date, index) => ({ exchange: 'US', code: 'NEW', date, close: 100 + index }))
  const latest = normalizeEodHistory(eod, [], listing, 'US', 'NEW', 'NASDAQ:NEW', 'USD')
  const older = normalizeStockHistory([{ symbol: 'NASDAQ:NEW', currency: 'USD', date: dates[0], close: 100 }], [], listing, 'NASDAQ:NEW', 'USD')
  expect(latest.prices.at(-1)?.sessionDate).toBe('2026-12-22')
  expect(latest.stale).toBe(false)
  expect(older.prices.at(-1)?.sessionDate).toBe('2026-12-18')
  expect(older.stale).toBe(true)
})

test('normalizes the alternate daily chart candles without changing their currency or date', () => {
  const etf = { ...request, instrumentId: 'XETR:XNAS:etf:EUR' }
  const chart = { t: [1797552000, 1797811200, 1797897600], c: [60.21, 60.24, 59.44], currency: 'EUR' }
  expect(normalizeChartHistory(chart, etf, 'EUR')).toMatchObject({ prices: [
    { sessionDate: '2026-12-18', close: 60.21 }, { sessionDate: '2026-12-21', close: 60.24 }, { sessionDate: '2026-12-22', close: 59.44 },
  ], stale: false })
  expect(() => normalizeChartHistory({ ...chart, currency: 'USD' }, etf, 'EUR')).toThrow('invalidResponse')
})

test('normalizes the verified Xetra ETF quote response with its listing currency', () => {
  const etf = { ...request, instrumentId: 'XETR:XNAS:etf:EUR' }
  expect(normalizeEtfQuotes([[1797494400000, 59.03], [Date.parse('2026-12-23'), 60]], etf, 'EUR')).toMatchObject({ currency: 'EUR', priceBasis: 'providerQuote', prices: [{ sessionDate: '2026-12-17', close: 59.03 }], stale: true })
})

test('keeps the latest ETF quote per day and skips unresolved conflicts at the same timestamp', () => {
  const etf = { ...request, instrumentId: 'XETR:XNAS:etf:EUR' }
  const morning = Date.parse('2026-03-19T00:00:00Z')
  const afternoon = Date.parse('2026-03-19T16:30:00Z')
  const conflict = Date.parse('2026-03-20T16:30:00Z')
  const result = normalizeEtfQuotes([
    [afternoon, 48.71], [morning, 48.6843], [afternoon, 48.71],
    [conflict, 49], [conflict, 48], [Date.parse('2026-03-23'), 49.5],
  ], etf, 'EUR')
  expect(result.prices).toEqual([
    { sessionDate: '2026-03-19', close: 48.71 },
    { sessionDate: '2026-03-23', close: 49.5 },
  ])
})

test('uses the unadjusted NAV of the exact fund share class', () => {
  const isin = 'IE00BYX5NX33'
  const fund = { ...request, instrumentId: `NAV:${isin}:EUR` }
  const values = [{ isin, date: '2026-12-21', nav: 14.5789, adjusted_nav: 20 }]
  expect(normalizeFundHistory(values, fund, isin, 'EUR')).toMatchObject({ currency: 'EUR', priceBasis: 'nav', prices: [{ sessionDate: '2026-12-21', close: 14.5789 }] })
  expect(() => normalizeFundHistory([{ ...values[0], isin: 'OTHER' }], fund, isin, 'EUR')).toThrow('invalidResponse')
})

test('advances the eligible history date at 06:00 New York time and delays international observations', () => {
  expect(eligibleHistoryDate(new Date('2026-12-23T10:59:00Z'))).toBe('2026-12-21')
  expect(eligibleHistoryDate(new Date('2026-12-23T11:00:00Z'))).toBe('2026-12-22')
  expect(eligibleHistoryDate(new Date('2026-12-23T12:00:00Z'), 'NAV:IE00BYX5NX33:EUR')).toBe('2026-12-22')
})
