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
  expect(await fixtureSearch.search('ie00b53szb19')).toMatchObject([{ id: 'XAMS:CNDX:etf:EUR' }])
})


test('distinguishes UCITS listings, share classes and NAV instruments without changing US IDs', () => {
  const etf = { symbol: 'CNDX', instrument_name: 'iShares Nasdaq 100 UCITS ETF', instrument_type: 'ETF', mic_code: 'XLON', currency: 'USD', isin: 'IE00B53SZB19', access: { plan: 'Grow' } }
  const fund = { symbol: '0P0001CLDK', instrument_type: 'Mutual Fund', mic_code: 'XFRA', currency: 'EUR' }
  const listings = normalizeListings([etf, etf, { ...etf, mic_code: 'XAMS', currency: 'EUR' }, { ...etf, symbol: 'CNX1', currency: 'GBp' }, fund, { ...fund, currency: undefined }, { ...fund, instrument_type: 'Bond' }])
  expect(listings.map(item => item.id)).toEqual(['XLON:CNDX:etf:USD', 'XAMS:CNDX:etf:EUR', 'XLON:CNX1:etf:GBX', 'XFRA:0P0001CLDK:mutualFund:EUR'])
  expect(listings[0]).toMatchObject({ isin: 'IE00B53SZB19', requiredPlan: 'Grow' })
  expect(listings[3].type).toBe('mutualFund')
})
