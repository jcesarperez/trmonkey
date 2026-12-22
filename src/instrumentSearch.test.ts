import { expect, test } from 'vitest'
import { fixtureSearch, normalizeListings } from './instrumentSearch'
import { visibleInstruments, defaultOptions } from './instruments'

test('normalizes and deduplicates listings by MIC and ticker while excluding unsupported markets', () => {
  const apple = { symbol: 'aapl', mic_code: 'XNGS', country: 'United States', currency: 'USD', instrument_type: 'Common Stock' }
  const results = normalizeListings([apple, apple, { ...apple, mic_code: 'XNYS' },
    { ...apple, mic_code: 'IEXG' }, { ...apple, currency: 'EUR' }, { ...apple, instrument_type: 'Preferred Stock' },
    { symbol: 'SPY', mic_code: 'ARCX', instrument_type: 'ETF' }, { symbol: 'UNKNOWN' }])
  expect(results.map(item => item.id)).toEqual(['XNGS:AAPL', 'XNYS:AAPL', 'ARCX:SPY'])
  expect(results[2]).toMatchObject({ ticker: 'SPY', type: 'etf' })
  expect(results[2].name).toBeUndefined()
  expect(visibleInstruments([{ ...results[2], collections: ['watchlist'] }], defaultOptions)).toHaveLength(1)
})

test('fixture searches names and identifiers without exposing illustrative analytics', async () => {
  const result = await fixtureSearch.search('  aPpLe  ')
  expect(result[0]).toMatchObject({ id: 'XNGS:AAPL', ticker: 'AAPL' })
  expect(result[0]).not.toHaveProperty('price')
  expect(await fixtureSearch.search('arcx:spy')).toHaveLength(1)
})
