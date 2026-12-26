// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { EulerpoolSearch } from './instrumentSearch'
import { historyDatabase, maximumHistories, saveSnapshot } from './historyCache'
import { readCredential, replaceCredential } from './credentials'
import { collectionDatabase, toggleMembership } from './collections'

const request = { instrumentId: 'XNGS:AAPL', sessions: 500, throughSessionDate: '2026-12-22' }
const next = { ...request, throughSessionDate: '2026-12-23' }
const eod = Array.from({ length: 501 }, (_, index) => ({
  exchange: 'US', code: 'AAPL', date: new Date(Date.parse(next.throughSessionDate) - index * 86400000).toISOString().slice(0, 10), close: 150 + index,
}))
const providers: EulerpoolSearch[] = []
let fixtureKey: string
function connect(key = fixtureKey, revision = 'a') {
  const provider = new EulerpoolSearch(key, revision)
  providers.push(provider)
  return provider
}

const fetchMock = vi.fn(async (url: string) => {
  if (url.includes('/eod/')) return Response.json(eod)
  if (url.includes('/splits?')) return Response.json([])
  throw new Error('Unexpected endpoint')
})

beforeEach(async () => {
  fixtureKey = crypto.randomUUID()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-23T12:00:00Z'))
  vi.stubGlobal('fetch', fetchMock)
  fetchMock.mockClear()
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
  const adjusted = eod.map(row => ({ ...row, code: 'NVDA', adjusted_close: row.close / 2 }))
  const stock = { ...request, instrumentId: 'XNGS:NVDA' }
  fetchMock.mockResolvedValueOnce(Response.json(adjusted))
    .mockResolvedValueOnce(Response.json({ code: 'addon_required', addon: 'actions', plan: 'free' }, { status: 403 }))
  const history = await provider.dailyHistory(stock)
  expect(history.priceBasis).toBe('splitAndDividendAdjusted')
  expect(history.prices.at(-1)?.close).toBe(adjusted[1].adjusted_close)
  expect(await connect().dailyHistory(stock)).toEqual(history)
  expect(fetchMock).toHaveBeenCalledTimes(2)

  fetchMock.mockResolvedValueOnce(Response.json([{ exchange: 'US', code: 'ANT', date: '2026-12-21', close: 100 }]))
    .mockResolvedValueOnce(Response.json([{ symbol: 'NASDAQ:ANT', currency: 'USD', date: request.throughSessionDate, close: 101 }]))
  const short = await provider.dailyHistory({ ...request, instrumentId: 'XNGS:ANT' })
  expect(short).toMatchObject({ priceBasis: 'raw', prices: [{ sessionDate: request.throughSessionDate, close: 101 }] })
  expect(fetchMock).toHaveBeenCalledTimes(4)
})

test('keeps a generic forbidden split request distinct from a missing add-on', async () => {
  fetchMock.mockResolvedValueOnce(Response.json(eod))
    .mockResolvedValueOnce(Response.json({}, { status: 403 }))
    .mockResolvedValueOnce(Response.json({}, { status: 403 }))
  await expect(connect().dailyHistory(request)).rejects.toMatchObject({ code: 'notEntitled' })
})

test('stores history automatically and reuses it on reload, including smaller requests', async () => {
  const provider = connect()
  const original = await provider.dailyHistory(request)
  expect(await historyDatabase.histories.count()).toBe(1)
  provider.disconnect()
  const reloaded = connect()
  expect(await reloaded.dailyHistory(request)).toEqual(original)
  expect((await reloaded.dailyHistory({ ...request, sessions: 10 })).prices).toEqual(original.prices.slice(-10))
  expect(fetchMock).toHaveBeenCalledTimes(2)
  const [record] = await historyDatabase.histories.toArray()
  expect(record).toMatchObject({ account: 'a', sessions: 500, history: { currency: 'USD', priceBasis: 'splitAdjusted', throughSessionDate: request.throughSessionDate } })
  expect(JSON.stringify(record)).not.toContain(fixtureKey)
  expect(await reloaded.cachedHistories([{ ...request, throughSessionDate: '2026-12-21' }])).toEqual([])
})

test('refreshes for greater depth, a new bound and expiry after seven days', async () => {
  const short = { ...request, sessions: 250 }
  fetchMock.mockResolvedValueOnce(Response.json(eod.slice(0, 201)))
  expect((await connect().dailyHistory(short)).prices).toHaveLength(200)
  expect((await connect().dailyHistory(short)).prices).toHaveLength(200)
  expect(fetchMock).toHaveBeenCalledTimes(2)
  expect((await connect().dailyHistory(request)).prices).toHaveLength(500)
  expect((await connect().dailyHistory(next)).prices.at(-1)?.sessionDate).toBe(next.throughSessionDate)
  expect(fetchMock).toHaveBeenCalledTimes(6)
  vi.setSystemTime(new Date('2026-12-30T12:00:00Z'))
  expect(await connect().cachedHistories([next])).toEqual([])
  await connect().dailyHistory(next)
  expect(fetchMock).toHaveBeenCalledTimes(8)
})

test.each([['network', 503], ['rateLimited', 429]] as const)('retains the original observation on %s and never extends its lifetime', async (code, status) => {
  const history = await connect().dailyHistory(request)
  const reloaded = connect()
  expect(await reloaded.cachedHistories([next])).toEqual([{ ...history, stale: true, needsRefresh: true }])
  fetchMock.mockResolvedValueOnce(Response.json({}, { status }))
  const fallback = await reloaded.dailyHistory(next)
  expect(fallback).toMatchObject({ ...history, stale: true, refreshError: { code } })
  expect((await historyDatabase.histories.toArray())[0].history).toEqual(history)
  expect(await connect().cachedHistories([request])).toEqual([history])
})

test('deduplicates concurrent requests within a provider and across tabs with Web Locks', async () => {
  let tail = Promise.resolve()
  const lock = vi.fn((_name: string, _options: LockOptions, run: () => Promise<unknown>) => {
    const result = tail.then(run)
    tail = result.then(() => {})
    return result
  })
  vi.stubGlobal('navigator', { locks: { request: lock } })
  const first = connect()
  const [list, detail, otherTab] = await Promise.all([first.dailyHistory(request), first.dailyHistory(request), connect().dailyHistory(request)])
  expect(detail).toEqual(list)
  expect(otherTab).toEqual(list)
  expect(lock).toHaveBeenCalledTimes(2)
  expect(fetchMock).toHaveBeenCalledTimes(2)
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
  expect(fetchMock).toHaveBeenCalledTimes(4)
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
  expect(fetchMock).toHaveBeenCalledTimes(2)
})

test('refreshes a stale short history from the previous adapter only once', async () => {
  await connect().dailyHistory(request)
  const [record] = await historyDatabase.histories.toArray()
  await historyDatabase.histories.put({
    ...record, checkedShortEod: undefined,
    history: { ...record.history, prices: record.history.prices.slice(-24, -4), stale: true },
  })
  const provider = connect()
  expect(await provider.cachedHistories([request])).toMatchObject([{ stale: true, needsRefresh: true }])
  fetchMock.mockResolvedValueOnce(Response.json(eod.slice(1, 25)))
  const refreshed = await provider.dailyHistory(request)
  expect(refreshed.prices).toHaveLength(24)
  expect(refreshed.stale).toBe(false)
  expect(await connect().dailyHistory(request)).toEqual(refreshed)
  expect(fetchMock).toHaveBeenCalledTimes(4)
})

test('a late response from another tab cannot restore a cleared snapshot', async () => {
  const first = connect()
  let respond!: (response: Response) => void
  const response = new Promise<Response>(resolve => { respond = resolve })
  fetchMock.mockReturnValueOnce(response)
  const loading = first.dailyHistory(request)
  await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledOnce())
  await connect().clear()
  respond(Response.json(eod))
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
