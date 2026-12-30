import { expect, test } from 'vitest'
import { eligibleHistoryDate, freshness, historyTarget } from './history'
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
  const values = { symbol: 'FUND', isin, name: 'Example fund', currency: 'EUR', navs: [
    { date: '2026-12-23', nav: 15 }, // Beyond the requested bound, even if published.
    { date: '2026-12-21', nav: 14.5789, adjusted_nav: 20 },
    { date: '2026-12-18', nav: 14 },
  ] }
  expect(normalizeFundHistory(values, fund, isin, 'EUR')).toMatchObject({ currency: 'EUR', priceBasis: 'nav', prices: [{ sessionDate: '2026-12-18', close: 14 }, { sessionDate: '2026-12-21', close: 14.5789 }] })
  for (const invalid of [{ ...values, isin: 'OTHER' }, { ...values, currency: 'USD' }, { ...values, currency: undefined }, { ...values, navs: [null] }, { ...values, navs: [{ date: 'bad', nav: 15 }] }, values.navs]) {
    expect(() => normalizeFundHistory(invalid, fund, isin, 'EUR')).toThrow('invalidResponse')
  }
  expect(() => normalizeFundHistory({ ...values, navs: [] }, fund, isin, 'EUR')).toThrow('unavailable')
})

test.each([
  ['2026-12-30T07:45Z', 'XNGS:NVDA', '2026-12-29'],
  ['2026-12-30T07:45Z', 'XETR:PPFB:etf:EUR', '2026-12-29'],
  ['2026-12-30T07:45Z', 'XFRA:XNAS:etf:EUR', '2026-12-29'],
  ['2026-12-29T07:51Z', 'XNGS:META', '2026-12-28'],
  ['2026-12-24T17:59Z', 'XNYS:A', '2026-12-23'],
  ['2026-12-24T18:01Z', 'ARCX:SPY', '2026-12-24'],
  ['2026-12-27T12:00Z', 'XNAS:NVDA', '2026-12-24'],
  ['2026-12-27T12:00Z', 'XETR:PPFB:etf:EUR', '2026-12-23'],
  ['2026-12-27T12:00Z', 'XFRA:XNAS:etf:EUR', '2026-12-23'],
  ['2026-03-16T19:59Z', 'XNMS:A', '2026-03-13'],
  ['2026-03-16T20:01Z', 'XNCM:A', '2026-03-16'],
  ['2026-07-03T22:00Z', 'XNGS:A', '2026-07-02'],
  ['2026-07-03T22:00Z', 'XETR:A', '2026-07-03'],
  ['2026-12-28T16:30Z', 'XETR:XNAS:etf:EUR', '2026-12-28'],
  ['2026-12-28T16:30Z', 'XFRA:XNAS:etf:EUR', '2026-12-23'],
  ['2026-12-30T13:00Z', 'XFRA:XNAS:etf:EUR', '2026-12-30'],
  ['2027-01-01T12:00Z', 'XETR:A', '2026-12-30'],
  ['2027-01-01T12:00Z', 'XNYS:A', '2026-12-31'],
])('uses the completed session at %s for %s', (instant, id, expected) => {
  expect(eligibleHistoryDate(new Date(instant), id)).toBe(expected)
})

test('excludes closed and partial Frankfurt rows before calculating the last close', () => {
  const listing = { ...request, instrumentId: 'XFRA:XNAS:etf:EUR', throughSessionDate: '2026-12-28' }
  const data = ['2026-12-23', '2026-12-25', '2026-12-27', '2026-12-29'].map(date => ({ date, exchange: 'F', code: 'XNAS', close: 1 }))
  expect(normalizeEodHistory(data, [], listing, 'F', 'XNAS', 'F:XNAS', 'EUR')).toMatchObject({
    freshness: 'stale', prices: [{ sessionDate: '2026-12-23', close: 1 }],
  })
})

test('uses the exact share class publication deadline and leaves other currencies unverified', () => {
  const id = 'NAV:IE00BYX5NX33:EUR'
  const schedules = { [id]: { timeZone: 'Europe/Dublin', validThrough: '2026-12-31', valuations: [
    { date: '2026-12-23', publishedBy: '2026-12-24T10:00Z' },
    { date: '2026-12-24', publishedBy: '2026-12-29T10:00Z' },
  ] } }
  const before = historyTarget(new Date('2026-12-29T09:59Z'), id, schedules)
  const due = historyTarget(new Date('2026-12-29T10:00Z'), id, schedules)
  expect(before.expectedDate).toBe('2026-12-23')
  expect(due.expectedDate).toBe('2026-12-24')
  expect(freshness({ ...request, instrumentId: id, ...before }, '2026-12-23')).toBe('current')
  expect(freshness({ ...request, instrumentId: id, ...due }, '2026-12-23')).toBe('stale')
  expect(historyTarget(new Date('2026-12-29T10:00Z'), id.replace('EUR', 'USD'), schedules)).toEqual({ expectedDate: null, throughSessionDate: '2026-12-28' })
  expect(historyTarget(new Date('2028-01-01T12:00Z'), 'XNYS:A').expectedDate).toBeNull()
  expect(historyTarget(new Date('2026-12-29T23:30Z'), 'XAMS:A').throughSessionDate).toBe('2026-12-29')
})
