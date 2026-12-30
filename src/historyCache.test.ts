// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { validSession } from './history'
import { EulerpoolSearch } from './instrumentSearch'
import { historyCoverage, historyDatabase, maximumHistories, refreshAttempt, saveSnapshot } from './historyCache'
import { MarketDataError } from './marketData'
import { readCredential, replaceCredential } from './credentials'
import { collectionDatabase, toggleMembership } from './collections'

const request = { instrumentId: 'XNGS:AAPL', sessions: 500, throughSessionDate: '2026-12-22' }
const next = { ...request, throughSessionDate: '2026-12-23' }
const candles = Array.from({ length: 900 }, (_, index) => ({
  currency: 'USD', final: true, date: new Date(Date.parse(next.throughSessionDate) - index * 86400000).toISOString().slice(0, 10), close: 150 + index,
})).filter(row => validSession(request.instrumentId, row.date))
const providers: EulerpoolSearch[] = []
let fixtureKey: string
function connect(key = fixtureKey, revision = 'a') {
  const provider = new EulerpoolSearch(key, revision)
  providers.push(provider)
  return provider
}

const fetchMock = vi.fn(async (url: string) => {
  if (url.includes('/equity/candles/')) return Response.json(candles)
  throw new Error('Unexpected endpoint')
})

beforeEach(async () => {
  fixtureKey = crypto.randomUUID()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-23T12:00:00Z'))
  vi.stubGlobal('fetch', fetchMock)
  fetchMock.mockReset()
  await historyDatabase.histories.clear()
  await historyDatabase.permissions.clear()
  await replaceCredential((await readCredential())?.revision)
  await collectionDatabase.instruments.clear()
})

afterEach(() => {
  for (const provider of providers.splice(0)) provider.disconnect()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

test('uses adjusted closes when the Free plan blocks splits and reuses the result on reload', async () => {
  const provider = connect()
  const adjusted = candles.filter(row => validSession('XETR:NVDA', row.date)).map(row => ({ ...row, exchange: 'XETRA', code: 'NVDA', currency: 'EUR', adjusted_close: row.close / 2 }))
  const stock = { ...request, instrumentId: 'XETR:NVDA:stock:EUR' }
  fetchMock.mockResolvedValueOnce(Response.json(adjusted))
    .mockResolvedValueOnce(Response.json({ code: 'addon_required', addon: 'actions', plan: 'free' }, { status: 403 }))
  const history = await provider.dailyHistory(stock)
  expect(history.priceBasis).toBe('splitAndDividendAdjusted')
  expect(history.prices.at(-1)?.close).toBe(adjusted[1].adjusted_close)
  expect(await connect().dailyHistory(stock)).toEqual(history)
  expect(fetchMock).toHaveBeenCalledTimes(2)

  fetchMock.mockResolvedValueOnce(Response.json([{ exchange: 'XETRA', code: 'ANT', date: '2026-12-21', close: 100 }]))
    .mockResolvedValueOnce(Response.json([{ symbol: 'XETRA:ANT', currency: 'EUR', date: request.throughSessionDate, close: 101 }]))
  const short = await provider.dailyHistory({ ...request, instrumentId: 'XETR:ANT:stock:EUR' })
  expect(short).toMatchObject({ priceBasis: 'raw', prices: [{ sessionDate: request.throughSessionDate, close: 101 }] })
  expect(fetchMock).toHaveBeenCalledTimes(4)
})

test('keeps a generic forbidden split request distinct from a missing add-on', async () => {
  fetchMock.mockResolvedValueOnce(Response.json(candles.map(row => ({ ...row, exchange: 'XETRA', code: 'AAPL', currency: 'EUR' }))))
    .mockResolvedValueOnce(Response.json({}, { status: 403 }))
    .mockResolvedValueOnce(Response.json({}, { status: 403 }))
  await expect(connect().dailyHistory({ ...request, instrumentId: 'XETR:AAPL:stock:EUR' })).rejects.toMatchObject({ code: 'notEntitled' })
})

test('stores history automatically and reuses it on reload, including smaller requests', async () => {
  const provider = connect()
  const original = await provider.dailyHistory(request)
  expect(await historyDatabase.histories.count()).toBe(1)
  provider.disconnect()
  const reloaded = connect()
  expect(await reloaded.dailyHistory(request)).toEqual(original)
  expect((await reloaded.dailyHistory({ ...request, sessions: 10 })).prices).toEqual(original.prices.slice(-10))
  expect(fetchMock).toHaveBeenCalledTimes(1)
  const [record] = await historyDatabase.histories.toArray()
  expect(record).toMatchObject({ account: 'a', sessions: 500, history: { currency: 'USD', priceBasis: 'splitAdjusted', throughSessionDate: request.throughSessionDate } })
  expect(JSON.stringify(record)).not.toContain(fixtureKey)
  expect(await reloaded.cachedHistories([{ ...request, throughSessionDate: '2026-12-21' }])).toEqual([])
})

test('refreshes for greater depth, a new bound and expiry after seven days', async () => {
  const short = { ...request, sessions: 250 }
  fetchMock.mockResolvedValueOnce(Response.json(candles.slice(0, 201)))
  expect((await connect().dailyHistory(short)).prices).toHaveLength(200)
  expect((await connect().dailyHistory(short)).prices).toHaveLength(200)
  expect(fetchMock).toHaveBeenCalledTimes(1)
  expect((await connect().dailyHistory(request)).prices).toHaveLength(500)
  vi.setSystemTime(new Date('2026-12-23T21:00:00Z'))
  expect((await connect().dailyHistory(next)).prices.at(-1)?.sessionDate).toBe(next.throughSessionDate)
  expect(fetchMock).toHaveBeenCalledTimes(3)
  vi.setSystemTime(new Date('2026-12-30T21:00:00Z'))
  expect(await connect().cachedHistories([next])).toEqual([])
  await connect().dailyHistory(next)
  expect(fetchMock).toHaveBeenCalledTimes(4)
})

test.each([['network', 503], ['rateLimited', 429]] as const)('retains the original observation on %s and never extends its lifetime', async (code, status) => {
  const history = await connect().dailyHistory(request)
  vi.setSystemTime(new Date('2026-12-23T21:00:00Z'))
  const reloaded = connect()
  expect(await reloaded.cachedHistories([next])).toEqual([{ ...history, freshness: 'stale', stale: true, needsRefresh: true }])
  fetchMock.mockResolvedValueOnce(Response.json({}, { status }))
  const fallback = await reloaded.dailyHistory(next)
  expect(fallback).toMatchObject({ ...history, freshness: 'stale', stale: true, refreshError: { code }, attempt: { target: next.throughSessionDate } })
  expect((await historyDatabase.histories.toArray())[0].history).toMatchObject({ prices: history.prices, fetchedAt: history.fetchedAt })
  expect(await connect().cachedHistories([request])).toMatchObject([history])
})

function mockLocks() {
  let tail = Promise.resolve()
  const lock = vi.fn((_name: string, _options: LockOptions, run: () => Promise<unknown>) => {
    const result = tail.then(run)
    tail = result.then(() => {})
    return result
  })
  vi.stubGlobal('navigator', { locks: { request: lock } })
  return lock
}

test('deduplicates concurrent requests within a provider and across tabs with Web Locks', async () => {
  const lock = mockLocks()
  const first = connect()
  const [list, detail, otherTab] = await Promise.all([first.dailyHistory(request), first.dailyHistory(request), connect().dailyHistory(request)])
  expect(detail).toEqual(list)
  expect(otherTab).toEqual(list)
  expect(lock).toHaveBeenCalledTimes(2)
  expect(fetchMock).toHaveBeenCalledTimes(1)
})

test.each([true, false])('deduplicates retries after reload and across tabs, late close arrives: %s', async arrives => {
  mockLocks()
  const target = { ...request, throughSessionDate: '2026-12-28' }
  const delayed = [{ ...candles[0], date: '2026-12-24' }, ...candles]
  const complete = [{ ...candles[0], date: target.throughSessionDate }, ...delayed]
  let feed = delayed
  fetchMock.mockImplementation(async url => {
    if (url.includes('/equity/candles/')) return Response.json(feed)
    return Response.json([], { status: 404 })
  })
  const at = (time: string) => vi.setSystemTime(new Date('2026-12-29T' + time + 'Z'))
  at('08:00')
  const first = await connect().dailyHistory(target)
  expect(first).toMatchObject({ freshness: 'stale', attempt: { count: 1, target: target.throughSessionDate } })
  expect(fetchMock).toHaveBeenCalledTimes(1)
  expect(fetchMock.mock.calls[0][0]).toContain('to=2026-12-28')
  at('08:59')
  expect(await connect().cachedHistories([target])).toEqual([first])
  expect(await connect().dailyHistory(target)).toEqual(first)
  expect(fetchMock).toHaveBeenCalledTimes(1)
  at('09:00')
  if (arrives) feed = complete
  const [a, b] = await Promise.all([connect().dailyHistory(target), connect().dailyHistory(target)])
  expect(a).toEqual(b)
  expect(fetchMock).toHaveBeenCalledTimes(2)
  if (arrives) {
    expect(a.freshness).toBe('current')
    expect(a.prices.at(-1)?.sessionDate).toBe(target.throughSessionDate)
  } else {
    expect(a.attempt).toMatchObject({ count: 2, nextAt: Date.parse('2026-12-29T13:00Z') })
    at('12:59')
    expect(await connect().dailyHistory(target)).toEqual(a)
    at('13:00')
    feed = candles
    const last = await connect().dailyHistory(target)
    expect(last.attempt).toMatchObject({ count: 3, nextAt: null })
    expect(last.prices).toEqual(a.prices)
    expect(last.fetchedAt).toBe(a.fetchedAt)
  }
  at('20:00')
  await connect().dailyHistory(target)
  expect(fetchMock).toHaveBeenCalledTimes(arrives ? 2 : 3)
})

test('reserves the final retry for the next UTC morning, including after reload and manual refresh', async () => {
  const target = { ...request, throughSessionDate: '2026-12-29', expectedDate: '2026-12-29' }
  const delayed = [{ ...candles[0], date: '2026-12-24' }, ...candles]
  const complete = [{ ...candles[0], date: target.throughSessionDate }, ...delayed]
  let feed = delayed
  fetchMock.mockImplementation(async url => {
    if (url.includes('/equity/candles/')) return Response.json(feed)
    return Response.json([], { status: 404 })
  })
  vi.setSystemTime(new Date('2026-12-29T21:00Z'))
  const first = await connect().dailyHistory(target)
  expect(first.attempt?.nextAt).toBe(Date.parse('2026-12-29T22:00Z'))
  vi.setSystemTime(new Date('2026-12-29T22:00Z'))
  const second = await connect().dailyHistory(target)
  expect(second.attempt?.nextAt).toBe(Date.parse('2026-12-30T07:00Z'))
  vi.setSystemTime(new Date('2026-12-30T06:00Z'))
  const before = fetchMock.mock.calls.length
  expect(await connect().dailyHistory(target)).toEqual(second)
  expect(fetchMock).toHaveBeenCalledTimes(before)
  const manual = await connect().dailyHistory({ ...target, retry: true })
  expect(manual.attempt).toMatchObject({ count: 2, nextAt: second.attempt?.nextAt })
  expect(fetchMock.mock.calls.length).toBeGreaterThan(before)
  vi.setSystemTime(new Date('2026-12-30T07:45Z'))
  feed = complete
  expect(await connect().cachedHistories([target])).toMatchObject([{ freshness: 'stale', needsRefresh: true }])
  const current = await connect().dailyHistory(target)
  expect(current).toMatchObject({ freshness: 'current' })
  expect(current.prices.at(-1)?.sessionDate).toBe(target.throughSessionDate)
  const after = fetchMock.mock.calls.length
  expect(await connect().dailyHistory({ ...target, retry: true })).toEqual(current)
  expect(fetchMock).toHaveBeenCalledTimes(after)
})

test('a manual retry does not bypass a provider rate limit', () => {
  const target = { ...request, expectedDate: request.throughSessionDate, retry: true }
  const attempt = refreshAttempt(target, undefined, new MarketDataError('rateLimited', 60))
  const history = { instrumentId: request.instrumentId, source: 'Eulerpool', currency: 'USD', priceBasis: 'raw' as const,
    throughSessionDate: request.throughSessionDate, fetchedAt: new Date().toISOString(), prices: [{ sessionDate: '2026-12-21', close: 150 }] }
  expect(historyCoverage({ history, sessions: 500, attempt }, target).needsRefresh).toBe(false)
  expect(historyCoverage({ history, sessions: 500, attempt }, target, Date.now() + 60000).needsRefresh).toBe(true)
})

test('rechecks legacy rows and ignores the stored stale flag and the old cutoff', async () => {
  await connect().dailyHistory(request)
  const [record] = await historyDatabase.histories.toArray()
  await historyDatabase.histories.put({ ...record, history: {
    ...record.history, throughSessionDate: '2026-12-27', stale: false,
    prices: [...record.history.prices.slice(-200), { sessionDate: '2026-12-24', close: 1 }, { sessionDate: '2026-12-25', close: 2 }],
  } })
  vi.setSystemTime(new Date('2026-12-27T12:00Z'))
  const weekend = { ...request, throughSessionDate: '2026-12-24' }
  const current = await connect().dailyHistory(weekend)
  expect(current.freshness).toBe('current')
  expect(current.prices.at(-1)?.sessionDate).toBe('2026-12-24')
  expect(fetchMock).toHaveBeenCalledTimes(1)
})

test('checks an unknown NAV schedule once per UTC date, even if the last valuation is older', async () => {
  const isin = 'IE00BYX5NX33'
  const nav = { ...request, instrumentId: 'NAV:' + isin + ':EUR' }
  fetchMock.mockImplementation(async url => {
    expect(url).toContain('/mutual-fund/nav/' + isin + '?')
    return Response.json({ isin, currency: 'EUR', navs: [{ date: '2026-12-18', nav: 12 }] })
  })
  expect(await connect().dailyHistory(nav)).toMatchObject({ freshness: 'unverified', prices: [{ sessionDate: '2026-12-18', close: 12 }] })
  vi.setSystemTime(new Date('2026-12-23T23:59Z'))
  await connect().dailyHistory(nav)
  expect(fetchMock).toHaveBeenCalledTimes(1)
  vi.setSystemTime(new Date('2026-12-24T00:00Z'))
  await connect().dailyHistory({ ...nav, throughSessionDate: '2026-12-23' })
  expect(fetchMock).toHaveBeenCalledTimes(2)
})

test('manually rechecks fund NAV on the same UTC date without bypassing a rate limit', async () => {
  const isin = 'IE00BYX5NX33'
  const nav = { ...request, instrumentId: 'NAV:' + isin + ':EUR', expectedDate: null }
  let latest = '2026-12-18'
  fetchMock.mockImplementation(async url => {
    expect(url).toContain('/mutual-fund/nav/' + isin + '?')
    return Response.json({ isin, currency: 'EUR', navs: [{ date: latest, nav: 12 }] })
  })
  const provider = connect()
  expect((await provider.dailyHistory(nav)).prices.at(-1)?.sessionDate).toBe(latest)
  latest = '2026-12-22'
  expect((await provider.dailyHistory(nav)).prices.at(-1)?.sessionDate).toBe('2026-12-18')
  expect(fetchMock).toHaveBeenCalledTimes(1)
  expect((await provider.dailyHistory({ ...nav, retry: true })).prices.at(-1)?.sessionDate).toBe(latest)
  expect(fetchMock).toHaveBeenCalledTimes(2)
  fetchMock.mockResolvedValueOnce(Response.json({}, { status: 429, headers: { 'Retry-After': '60' } }))
  const paused = await provider.dailyHistory({ ...nav, retry: true })
  expect(paused).toMatchObject({ freshness: 'unverified', refreshError: { code: 'rateLimited' } })
  expect(await provider.dailyHistory({ ...nav, retry: true })).toEqual(paused)
  expect(fetchMock).toHaveBeenCalledTimes(3)
})

test('keeps the previous close offline and waits for an explicit retry', async () => {
  const previous = await connect().dailyHistory(request)
  vi.setSystemTime(new Date('2026-12-23T21:00Z'))
  fetchMock.mockRejectedValueOnce(new TypeError('offline'))
  const failed = await connect().dailyHistory(next)
  expect(failed).toMatchObject({ freshness: 'stale', fetchedAt: previous.fetchedAt, refreshError: { code: 'network' } })
  expect(await connect().dailyHistory(next)).toEqual(failed)
  expect(fetchMock).toHaveBeenCalledTimes(2)
  expect((await connect().dailyHistory({ ...next, retry: true })).freshness).toBe('current')
  expect(fetchMock).toHaveBeenCalledTimes(3)
})

test('isolates accounts, invalidates on clear, replacement and removal, and preserves collections', async () => {
  await toggleMembership({ id: request.instrumentId, mic: 'XNGS', ticker: 'AAPL' }, 'portfolio')
  await replaceCredential(undefined, { id: 'eulerpool', key: fixtureKey, revision: 'a' })
  const first = connect()
  await first.dailyHistory(request)
  expect(await connect('fixture-b').cachedHistories([request])).toEqual([])
  expect(await connect(fixtureKey, 'b').cachedHistories([request])).toEqual([])
  await first.clear()
  expect(await historyDatabase.histories.count()).toBe(0)
  await first.dailyHistory(request)
  expect(fetchMock).toHaveBeenCalledTimes(2)
  await replaceCredential('a', { id: 'eulerpool', key: 'fixture-b', revision: 'b' })
  expect(await historyDatabase.histories.count()).toBe(0)
  const second = connect('fixture-b', 'b')
  await second.dailyHistory(request)
  await replaceCredential('b')
  expect(await historyDatabase.histories.count()).toBe(0)
  expect(await historyDatabase.permissions.count()).toBe(0)
  expect(await collectionDatabase.instruments.get(request.instrumentId)).toMatchObject({ collections: ['portfolio'] })
})

test('handles storage failures without losing results or making duplicate downloads', async () => {
  const provider = connect()
  vi.spyOn(historyDatabase.histories, 'put').mockRejectedValueOnce(new Error('Storage full'))
  const history = await provider.dailyHistory(request)
  expect(await historyDatabase.histories.count()).toBe(0)
  vi.spyOn(historyDatabase.histories, 'bulkGet').mockRejectedValueOnce(new Error('Storage unavailable'))
  expect(await provider.dailyHistory(request)).toEqual(history)
  expect(fetchMock).toHaveBeenCalledTimes(1)
})

test('refreshes a stale short history from the previous adapter only once', async () => {
  await connect().dailyHistory(request)
  const [record] = await historyDatabase.histories.toArray()
  await historyDatabase.histories.put({
    ...record, checkedShortEod: undefined, checkedEquityCandles: undefined,
    attempt: { target: request.throughSessionDate, count: 3, attemptedAt: Date.now(), nextAt: null },
    history: { ...record.history, prices: record.history.prices.slice(-24, -4), stale: true },
  })
  const provider = connect()
  expect(await provider.cachedHistories([request])).toMatchObject([{ freshness: 'stale', stale: true, needsRefresh: true }])
  fetchMock.mockResolvedValueOnce(Response.json(candles.slice(1, 25)))
  const refreshed = await provider.dailyHistory(request)
  expect(refreshed.prices).toHaveLength(24)
  expect(refreshed.stale).toBe(false)
  expect(await connect().dailyHistory(request)).toEqual(refreshed)
  expect(fetchMock).toHaveBeenCalledTimes(2)
})

test('a late response from another tab cannot restore a cleared snapshot', async () => {
  const first = connect()
  let respond!: (response: Response) => void
  const response = new Promise<Response>(resolve => { respond = resolve })
  fetchMock.mockReturnValueOnce(response)
  const loading = first.dailyHistory(request)
  await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledOnce())
  await connect().clear()
  respond(Response.json(candles))
  await loading
  expect(await historyDatabase.histories.count()).toBe(0)
})

test('rejects invalid stored identity, basis, currency and observations independently', async () => {
  const provider = connect()
  const history = await provider.dailyHistory(request)
  const [record] = await historyDatabase.histories.toArray()
  for (const change of [
    { instrumentId: 'XNGS:OTHER' }, { currency: 'EUR' }, { priceBasis: 'nav' as const },
    { prices: [{ sessionDate: '2026-12-23', close: 100 }] }, { prices: [{ sessionDate: '2026-12-22', close: 0 }] },
  ]) {
    await historyDatabase.histories.put({ ...record, history: { ...history, ...change } })
    expect(await connect().cachedHistories([request])).toEqual([])
  }
})

test('evicts the oldest snapshot at the size limit and separates NAV classes from listings', async () => {
  const history = await connect().dailyHistory(request)
  const version = (await historyDatabase.permissions.get('a'))!
  const [record] = await historyDatabase.histories.toArray()
  const nav = { ...request, instrumentId: 'NAV:IE00BYX5NX33:EUR' }
  const navHistory = { ...history, instrumentId: nav.instrumentId, priceBasis: 'nav' as const, currency: 'EUR' }
  vi.advanceTimersByTime(1000)
  await saveSnapshot(version, record.scope, { sessions: 500, history: { ...navHistory, fetchedAt: new Date().toISOString() } })
  expect((await connect().cachedHistories([request, nav])).map(item => item.priceBasis)).toEqual(['splitAdjusted', 'nav'])
  expect(await connect().cachedHistories([{ ...nav, instrumentId: 'NAV:IE00BYX5NX33:USD' }])).toEqual([])
  for (let index = 0; index < maximumHistories - 1; index++) {
    await saveSnapshot(version, record.scope, { sessions: 500, history: { ...history, instrumentId: 'XNGS:TEST' + index, fetchedAt: new Date().toISOString() } })
  }
  expect(await historyDatabase.histories.count()).toBe(maximumHistories)
  expect(await connect().cachedHistories([request])).toEqual([])
})
