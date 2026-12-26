import { expect, test } from 'vitest'
import { fixtureSearch, normalizeListings, rankListings } from './instrumentSearch'
import { visibleInstruments, defaultOptions } from './instruments'

test('ranks the US listing first for an exact US ISIN and company shares above related ETFs', async () => {
  const [nvda] = await fixtureSearch.search('us67066g1040')
  expect(nvda).toMatchObject({ id: 'XNGS:NVDA', currency: 'USD' })
  const listings = normalizeListings([
    { code: 'NVD', name: 'NVIDIA Corporation', type: 'Stock', exchange: 'F', currency: 'EUR', isin: nvda.isin },
    { code: '3LNV', name: 'GraniteShares 3x Long NVIDIA Daily ETP', type: 'ETF', exchange: 'LSE', currency: 'USD' },
    { code: 'NVDA', name: 'NVIDIA Corporation', type: 'Stock', exchange: 'US', venue: 'NASDAQ', currency: 'USD', isin: nvda.isin },
  ])
  expect(rankListings([listings[0], listings[2]], 'us67066g1040', new Set([listings[0].id])).map(item => item.ticker)).toEqual(['NVDA', 'NVD'])
  expect(rankListings(listings, 'nvidia', new Set()).map(item => item.ticker)).toEqual(['NVDA', 'NVD', '3LNV'])
  expect(rankListings(listings, '3lnv', new Set())[0].ticker).toBe('3LNV')
})

test('normalizes Eulerpool listing records and preserves separately quoted listings', () => {
  const apple = { code: 'AAPL', exchange: 'US', venue: 'NASDAQ', currency: 'USD', type: 'Common Stock' }
  const xnas = { code: 'XNAS', exchange: 'XETRA', venue: 'XETRA', currency: 'EUR', type: 'ETF', isin: 'IE00BMFKG444' }
  const results = normalizeListings([apple, apple, { ...apple, delisted: true }, xnas, { ...xnas, exchange: 'LSE', currency: 'USD' }, { ...xnas, type: 'BOND' }, { ...xnas, currency: null }])
  expect(results.map(item => item.id)).toEqual(['XNGS:AAPL', 'XETR:XNAS:etf:EUR', 'XLON:XNAS:etf:USD'])
  expect(results[1]).toMatchObject({ isin: 'IE00BMFKG444', source: 'Eulerpool', currency: 'EUR' })
  expect(visibleInstruments([{ ...results[1], collections: ['watchlist'] }], defaultOptions)).toHaveLength(1)
})

test('fixture searches names and identifiers without exposing illustrative analytics', async () => {
  const result = await fixtureSearch.search('  aPpLe  ')
  expect(result[0]).toMatchObject({ id: 'XNGS:AAPL', ticker: 'AAPL' })
  expect(result[0]).not.toHaveProperty('price')
  expect(await fixtureSearch.search('arcx:spy')).toHaveLength(1)
  expect(await fixtureSearch.search('ie00b53szb19')).toMatchObject([{ id: 'XAMS:CNDX:etf:EUR' }])
})

test('matches all terms in any order across fund names and listing metadata', async () => {
  expect(await fixtureSearch.search('NASDAQ   xtrackers')).toMatchObject([{ ticker: 'XNAS' }])
  expect(await fixtureSearch.search('eur xetra xnas')).toMatchObject([{ ticker: 'XNAS' }])
  expect(await fixtureSearch.search('fondo world fidelity')).toMatchObject([{ type: 'mutualFund' }])
  expect(await fixtureSearch.search('xtrackers USD')).toEqual([])
})

test('deduplicates a traditional fund by ISIN and currency without reusing listing price identity', () => {
  const fund = { code: 'FUND1', exchange: 'EUFUND', currency: 'EUR', type: 'FUND', isin: 'IE00BYX5NX33' }
  const results = normalizeListings([fund, { ...fund, code: 'OTHER' }, { ...fund, currency: 'USD' }, { ...fund, isin: null }])
  expect(results.map(item => item.id)).toEqual(['NAV:IE00BYX5NX33:EUR', 'NAV:IE00BYX5NX33:USD'])
  expect(results[0].type).toBe('mutualFund')
})
