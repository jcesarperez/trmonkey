// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { expect, test, vi } from 'vitest'
import { EulerpoolSearch } from './instrumentSearch'
import { validSession } from './history'
import { MarketDataError } from './marketData'

const metadata = { exchange: 'XETRA', venue: 'XETRA', code: 'XNAS', name: 'Xtrackers NASDAQ 100 UCITS ETF 1C', isin: 'IE00BMFKG444', currency: 'EUR', type: 'ETF' }
const throughSessionDate = '2026-12-22'
const days = Array.from({ length: 900 }, (_, index) => new Date(Date.parse(throughSessionDate) - index * 86400000).toISOString().slice(0, 10)).filter(date => validSession('XETR:XNAS', date) && validSession('XNGS:NEW', date))
const eod = days.map((date, index) => ({ exchange: 'XETRA', code: 'XNAS', date, close: 59.44 - index / 100 }))
const chart = { currency: 'EUR', t: days.map(date => Date.parse(date) / 1000), c: eod.map(row => row.close) }
const request = { instrumentId: 'XETR:XNAS:etf:EUR', sessions: 500, throughSessionDate }

test('recovers a missing US listing by exact ISIN and checks the quoted listing', async () => {
  const provider = new EulerpoolSearch('fixture-key')
  const isin = 'US67066G1040'
  const foreign = { code: 'NVD', exchange: 'F', currency: 'EUR', type: 'Stock', isin }
  const us = { code: 'NVDA', exchange: 'US', venue: 'NASDAQ', currency: 'USD', type: 'Stock' }
  const mock = vi.spyOn(provider as unknown as { request(path: string): Promise<unknown> }, 'request')
    .mockResolvedValueOnce([foreign])
    .mockResolvedValueOnce({ results: [{ ticker: 'NVD.F', isin }, { ticker: 'NVDA', isin }] })
    .mockResolvedValueOnce([us])
  try {
    expect(await provider.search(isin.toLowerCase())).toMatchObject([{ id: 'XNGS:NVDA', isin }, { ticker: 'NVD' }])
    expect(mock.mock.calls.map(([path]) => path)).toEqual([
      'market/global/tickers?isin=US67066G1040&limit=100',
      'equity/search?q=US67066G1040',
      'market/global/tickers?code=NVDA&exchange=US&limit=100',
    ])
    mock.mockResolvedValueOnce([{ ...us, isin }])
    expect(await provider.search(isin)).toHaveLength(1)
    expect(mock).toHaveBeenCalledTimes(4)
    mock.mockResolvedValueOnce([foreign]).mockRejectedValueOnce(new MarketDataError('rateLimited'))
    expect(await provider.search(isin)).toMatchObject([{ ticker: 'NVD', isin }])
    mock.mockResolvedValueOnce([foreign])
      .mockResolvedValueOnce({ results: [{ ticker: 'NVDA', isin }] })
      .mockResolvedValueOnce([{ ...us, isin: 'US0378331005' }])
    expect(await provider.search(isin)).toMatchObject([{ ticker: 'NVD', isin }])
  } finally { provider.disconnect() }
})

test('searches by a single name term and filters the candidate listings locally', async () => {
  const provider = new EulerpoolSearch('fixture-key')
  const mock = vi.spyOn(provider as unknown as { request(path: string): Promise<unknown> }, 'request')
    .mockResolvedValue([metadata, { ...metadata, code: 'OTHER', name: 'Xtrackers World ETF' }])
  try {
    expect(await provider.search('nasdaq xtrackers')).toMatchObject([{ id: request.instrumentId }])
    expect(mock).toHaveBeenCalledTimes(1)
    expect(mock.mock.calls[0][0]).toContain('name=xtrackers')
  } finally { provider.disconnect() }
})

test.each(['XNGS', 'XNYS', 'ARCX'])('uses finalized US equity candles for %s in one request', async mic => {
  const provider = new EulerpoolSearch('fixture-key')
  const stock = { ...request, instrumentId: mic + ':NEW' }
  const prices = days.slice(0, 24).map((date, index) => ({ currency: 'USD', date, close: 100 + index, adjusted_close: 80 + index, final: true }))
  const mock = vi.spyOn(provider as unknown as { request(path: string): Promise<unknown> }, 'request').mockResolvedValue(prices)
  try {
    const history = await provider.dailyHistory(stock)
    expect(history.prices).toHaveLength(24)
    expect(history.prices.at(-1)).toEqual({ sessionDate: throughSessionDate, close: 100 })
    expect(history.prices.at(-2)?.close).toBe(101)
    expect(history).toMatchObject({ priceBasis: 'splitAdjusted', freshness: 'current' })
    expect(mock).toHaveBeenCalledTimes(1)
    expect(mock.mock.calls[0][0]).toMatch(/^equity\/candles\/NEW\?from=.*&to=2026-12-22$/)
  } finally { provider.disconnect() }
})

test('ignores provisional equity candles and does not fall back to older feeds', async () => {
  const provider = new EulerpoolSearch('fixture-key')
  const stock = { ...request, instrumentId: 'XNGS:NEW' }
  const mock = vi.spyOn(provider as unknown as { request(path: string): Promise<unknown> }, 'request').mockResolvedValue([
    { currency: 'USD', date: days[0], close: 101, final: false },
    { currency: 'USD', date: days[1], close: 100, final: true },
  ])
  try {
    const history = await provider.dailyHistory(stock)
    expect(history.prices).toEqual([{ sessionDate: days[1], close: 100 }])
    expect(history.freshness).toBe('stale')
    expect(mock).toHaveBeenCalledTimes(1)
  } finally { provider.disconnect() }
})

test.each([{ currency: 'EUR', final: true }, { currency: 'USD', final: undefined }])('rejects invalid equity candle metadata: %j', async fields => {
  const provider = new EulerpoolSearch('fixture-key')
  const mock = vi.spyOn(provider as unknown as { request(path: string): Promise<unknown> }, 'request')
    .mockResolvedValue([{ date: throughSessionDate, close: 100, ...fields }])
  try {
    await expect(provider.dailyHistory({ ...request, instrumentId: 'XNGS:NEW' })).rejects.toMatchObject({ code: 'invalidResponse' })
    expect(mock).toHaveBeenCalledTimes(1)
  } finally { provider.disconnect() }
})

test('loads recent daily ETF prices from global EOD rather than the stale legacy quotes', async () => {
  const provider = new EulerpoolSearch('fixture-key')
  const mock = vi.spyOn(provider as unknown as { request(path: string): Promise<unknown> }, 'request').mockImplementation(async path => {
    if (path.startsWith('market/global/tickers?')) return [metadata]
    if (path.startsWith('market/global/eod/XETRA/XNAS?')) return eod
    if (path.startsWith('market/global/splits?')) return []
    throw new Error('Unexpected request: ' + path)
  })
  try {
    await provider.search('IE00BMFKG444')
    const history = await provider.dailyHistory(request)
    expect(history.prices).toHaveLength(500)
    expect(history.prices.at(-1)).toEqual({ sessionDate: throughSessionDate, close: 59.44 })
    expect(history.stale).toBe(false)
    expect(mock).toHaveBeenCalledTimes(3)
  } finally { provider.disconnect() }
})

test('falls back to the full daily chart series when global EOD has insufficient data', async () => {
  const provider = new EulerpoolSearch('fixture-key')
  const mock = vi.spyOn(provider as unknown as { request(path: string): Promise<unknown> }, 'request').mockImplementation(async path => {
    if (path.startsWith('market/global/tickers?')) return [metadata]
    if (path.startsWith('market/global/eod/XETRA/XNAS?')) return eod.slice(0, 7)
    if (path.startsWith('market/global/splits?')) return []
    if (path.startsWith('charting/ohlcv/XNAS.DE?')) return chart
    throw new Error('Unexpected request: ' + path)
  })
  try {
    await provider.search('IE00BMFKG444')
    const history = await provider.dailyHistory(request)
    expect(history.prices).toHaveLength(500)
    expect(history.prices.at(-1)).toEqual({ sessionDate: throughSessionDate, close: 59.44 })
    expect(history.priceBasis).toBe('providerQuote')
    expect(mock).toHaveBeenCalledTimes(4)
  } finally { provider.disconnect() }
})

test('excludes Frankfurt holiday candles and quotes before comparing feeds', async () => {
  const provider = new EulerpoolSearch('fixture-key')
  const listing = { ...request, instrumentId: 'XFRA:XNAS:etf:EUR', throughSessionDate: '2026-12-28' }
  const dates = ['2026-12-25', '2026-12-24', '2026-12-23', ...days]
  const timestamps = dates.map(date => Date.parse(date))
  const mock = vi.spyOn(provider as unknown as { request(path: string): Promise<unknown> }, 'request').mockImplementation(async path => {
    if (path.startsWith('market/global/tickers?')) return [{ ...metadata, exchange: 'F', venue: 'F' }]
    if (path.startsWith('market/global/eod/F/')) return [{ exchange: 'F', code: 'XNAS', date: dates[2], close: 10 }]
    if (path.startsWith('market/global/splits?')) return []
    if (path.startsWith('charting/ohlcv/')) return { currency: 'EUR', t: timestamps.map(value => value / 1000), c: dates.map(() => 11) }
    if (path.startsWith('etf/quotes/')) return timestamps.map(value => [value, 12])
    throw new Error('Unexpected endpoint')
  })
  try {
    const history = await provider.dailyHistory(listing)
    expect(history.prices).toHaveLength(500)
    expect(history.prices.at(-1)).toEqual({ sessionDate: '2026-12-23', close: 11 })
    expect(history.freshness).toBe('stale')
    expect(mock).toHaveBeenCalledTimes(5)
  } finally { provider.disconnect() }
})

test('retains the last valid Xetra close when the global prices fallback is unavailable', async () => {
  const provider = new EulerpoolSearch('fixture-key')
  const listing = { ...request, instrumentId: 'XETR:TEST:stock:EUR', throughSessionDate: '2026-12-28' }
  const mock = vi.spyOn(provider as unknown as { request(path: string): Promise<unknown> }, 'request').mockImplementation(async path => {
    if (path.startsWith('market/global/eod/')) return [{ exchange: 'XETRA', code: 'TEST', date: '2026-12-23', close: 10 }]
    if (path.startsWith('market/global/splits?')) return []
    throw new MarketDataError('unavailable')
  })
  try {
    const history = await provider.dailyHistory(listing)
    expect(history.prices).toEqual([{ sessionDate: '2026-12-23', close: 10 }])
    expect(history.freshness).toBe('stale')
    expect(mock).toHaveBeenCalledTimes(3)
  } finally { provider.disconnect() }
})

test.each(['GBP', 'GBX'])('uses only explicitly denominated London ETF prices for %s', async currency => {
  const provider = new EulerpoolSearch('fixture-key')
  const london = { ...request, instrumentId: `XLON:XNAQ:etf:${currency}` }
  const mock = vi.spyOn(provider as unknown as { request(path: string): Promise<unknown> }, 'request').mockImplementation(async path => {
    if (path.startsWith('market/global/tickers?')) return [{ ...metadata, exchange: 'LSE', venue: 'LSE', code: 'XNAQ', currency }]
    if (path.startsWith('charting/ohlcv/XNAQ.L?')) return { ...chart, currency: 'GBP', c: days.map(() => 50) }
    if (path.startsWith('market/global/prices/LSE%3AXNAQ?')) return []
    throw new Error('Unexpected request: ' + path)
  })
  try {
    await provider.search(metadata.isin)
    if (currency === 'GBP') {
      const history = await provider.dailyHistory(london)
      expect(history.prices).toHaveLength(500)
      expect(history.prices.at(-1)?.close).toBe(50)
      expect(history).toMatchObject({ priceBasis: 'providerQuote', currency: 'GBP' })
      expect(mock).toHaveBeenCalledTimes(2)
    } else {
      await expect(provider.dailyHistory(london)).rejects.toMatchObject({ code: 'unavailable' })
      expect(mock).toHaveBeenCalledTimes(3)
    }
  } finally { provider.disconnect() }
})
