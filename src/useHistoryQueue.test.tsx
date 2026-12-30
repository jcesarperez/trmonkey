// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { MarketDataError, type DailyHistory, type DailyHistoryRequest, type MarketDataSource } from './marketData'
import { useHistoryQueue } from './useHistoryQueue'

const id = 'XNGS:AAPL'
const ids = [id]
const container = document.createElement('div')
let root: ReturnType<typeof createRoot>

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] })
  vi.setSystemTime(new Date('2026-12-22T20:59:00Z'))
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => root.unmount())
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function History({ source, selected }: { source: MarketDataSource; selected: string | null }) {
  const { results, loading } = useHistoryQueue(source, ids, selected, 0)
  const history = results[id]?.history
  return <output aria-busy={loading}>{history?.prices.at(-1)?.sessionDate}</output>
}

test.each([
  { outcome: 'success', refreshError: undefined },
  { outcome: 'quota pause', refreshError: new MarketDataError('rateLimited', 30) },
  { outcome: 'success with an empty cache', refreshError: undefined, emptyCache: true },
  { outcome: 'success with a newer cached series', refreshError: undefined, alreadyCovered: true },
  { outcome: 'quota pause with a newer cached series', refreshError: new MarketDataError('rateLimited', 30), alreadyCovered: true },
  { outcome: 'quota rejection with a newer cached series', refreshError: new MarketDataError('rateLimited', 30), alreadyCovered: true, reject: true },
  { outcome: 'network failure', refreshError: new MarketDataError('network') },
])('uses the new trading date after a late $outcome', async ({ refreshError, emptyCache, alreadyCovered, reject }) => {
  const previous: DailyHistory = {
    instrumentId: id, source: 'Eulerpool', currency: 'USD', priceBasis: 'splitAdjusted',
    throughSessionDate: '2026-12-21', fetchedAt: '2026-12-22T20:59:00Z',
    prices: [{ sessionDate: '2026-12-21', close: 150 }],
  }
  const current: DailyHistory = {
    ...previous, throughSessionDate: '2026-12-22', fetchedAt: '2026-12-22T21:00:00Z',
    prices: [{ sessionDate: '2026-12-22', close: 151 }],
  }
  let finishPrevious!: (history: DailyHistory) => void
  let finishCurrent!: (history: DailyHistory) => void
  const pending = new Promise<DailyHistory>((resolve, fail) => {
    finishPrevious = history => reject ? fail(refreshError) : resolve(history)
  })
  const refresh = new Promise<DailyHistory>(resolve => { finishCurrent = resolve })
  const dailyHistory = vi.fn((request: DailyHistoryRequest) =>
    request.throughSessionDate === previous.throughSessionDate ? pending : refresh)
  const cachedHistories = vi.fn(async (requests: DailyHistoryRequest[]) => {
    if (emptyCache || requests[0].throughSessionDate === previous.throughSessionDate) return []
    return alreadyCovered ? [current] : [{ ...previous, stale: true, needsRefresh: true }]
  })
  const source: MarketDataSource = { search: async () => [], dailyHistory, cachedHistories }

  await act(async () => root.render(<History source={source} selected={id} />))
  expect(dailyHistory.mock.calls[0][0].throughSessionDate).toBe(previous.throughSessionDate)

  // At 16:00 New York time the next session becomes eligible.
  await act(async () => { vi.advanceTimersByTime(60_000) })
  expect(cachedHistories).toHaveBeenLastCalledWith([expect.objectContaining({
    throughSessionDate: current.throughSessionDate,
  })])
  expect(container.textContent).toBe(emptyCache ? '' : alreadyCovered ? current.throughSessionDate : previous.throughSessionDate)
  expect(container.firstElementChild?.getAttribute('aria-busy')).toBe(String(!alreadyCovered))
  expect(dailyHistory).toHaveBeenCalledTimes(1)

  await act(async () => finishPrevious({ ...previous, refreshError }))
  if (alreadyCovered) {
    await act(async () => { vi.advanceTimersByTime(30_000) })
    expect(container.textContent).toBe(current.throughSessionDate)
    expect(dailyHistory).toHaveBeenCalledTimes(1)
    return
  }
  if (refreshError?.code === 'rateLimited') {
    await act(async () => { vi.advanceTimersByTime(29_999) })
    expect(dailyHistory).toHaveBeenCalledTimes(1)
    expect(container.textContent).toBe(previous.throughSessionDate)
    await act(async () => { vi.advanceTimersByTime(1) })
  }
  expect(container.textContent).toBe(previous.throughSessionDate)
  expect(container.firstElementChild?.getAttribute('aria-busy')).toBe('true')
  await act(async () => finishCurrent(current))
  expect(dailyHistory.mock.calls.map(([request]) => request.throughSessionDate))
    .toEqual([previous.throughSessionDate, current.throughSessionDate])
  expect(container.textContent).toBe(current.throughSessionDate)
})

test.each(['tick', 'visibility'])('wakes a sleeping history on %s without changing its target', async trigger => {
  vi.setSystemTime(new Date('2026-12-29T08:00Z'))
  const delayed: DailyHistory = {
    instrumentId: id, source: 'Eulerpool', currency: 'USD', priceBasis: 'splitAdjusted',
    throughSessionDate: '2026-12-28', fetchedAt: new Date().toISOString(),
    prices: [{ sessionDate: '2026-12-24', close: 150 }],
    attempt: { target: '2026-12-28', count: 1, attemptedAt: Date.now(), nextAt: Date.now() + 3600000 },
  }
  const dailyHistory = vi.fn().mockResolvedValueOnce(delayed).mockResolvedValueOnce({
    ...delayed, attempt: undefined, prices: [{ sessionDate: '2026-12-28', close: 151 }],
  })
  const source: MarketDataSource = { search: async () => [], dailyHistory }
  await act(async () => root.render(<History source={source} selected={null} />))
  await act(async () => { vi.advanceTimersByTime(59 * 60000) })
  await act(async () => root.render(<History source={source} selected={id} />))
  expect(container.firstElementChild?.getAttribute('aria-busy')).toBe('false')
  expect(dailyHistory).toHaveBeenCalledOnce()
  await act(async () => {
    if (trigger === 'tick') vi.advanceTimersByTime(60000)
    else {
      vi.setSystemTime(new Date('2026-12-29T09:00Z'))
      document.dispatchEvent(new Event('visibilitychange'))
    }
  })
  expect(container.textContent).toBe('2026-12-28')
  await act(async () => { vi.advanceTimersByTime(3600000) })
  expect(dailyHistory).toHaveBeenCalledTimes(2)
})

test.each(['initial load', 'selection', 'late cache read'])('refreshes a flagged short history once on %s even when the date matches', async trigger => {
  const short: DailyHistory = {
    instrumentId: id, source: 'Eulerpool', currency: 'USD', priceBasis: 'splitAdjusted',
    throughSessionDate: '2026-12-22', fetchedAt: '2026-12-22T21:00:00Z', stale: true,
    prices: [{ sessionDate: '2026-12-22', close: 150 }],
  }
  const refreshed: DailyHistory = {
    ...short, stale: false,
    prices: [{ sessionDate: short.throughSessionDate, close: 151 }],
  }
  let finish!: (history: DailyHistory) => void
  const pending = new Promise<DailyHistory>(resolve => { finish = resolve })
  const dailyHistory = vi.fn(() => pending)
  const flagged = { ...short, needsRefresh: true }
  let cached = trigger === 'selection' ? { ...short, needsRefresh: false } : flagged
  const cachedHistories = vi.fn(async () => [cached])
  const source: MarketDataSource = { search: async () => [], dailyHistory, cachedHistories }
  const render = (selected: string | null) => act(async () => root.render(<History source={source} selected={selected} />))

  vi.setSystemTime(new Date('2026-12-23T12:00:00Z'))
  await render(null)
  expect(dailyHistory).toHaveBeenCalledTimes(trigger === 'selection' ? 0 : 1)
  cached = flagged
  let finishRead!: (histories: typeof flagged[]) => void
  if (trigger === 'late cache read') {
    cachedHistories.mockImplementationOnce(() => new Promise(resolve => { finishRead = resolve }))
  }
  await render(id)
  expect(cachedHistories).toHaveBeenCalledTimes(2)
  expect(container.textContent).toBe('2026-12-22')
  expect(dailyHistory).toHaveBeenCalledTimes(1)
  expect(dailyHistory).toHaveBeenCalledWith({
    instrumentId: id, sessions: 500, throughSessionDate: short.throughSessionDate, expectedDate: short.throughSessionDate,
  }, expect.any(AbortSignal))

  cached = { ...refreshed, needsRefresh: false }
  await act(async () => finish(refreshed))
  if (trigger === 'late cache read') {
    await act(async () => finishRead([flagged]))
    expect(container.textContent).toBe('2026-12-22')
    expect(dailyHistory).toHaveBeenCalledTimes(1)
  }
  await render(null)
  expect(container.textContent).toBe('2026-12-22')
  expect(dailyHistory).toHaveBeenCalledTimes(1)
})

test.each(['network', 'authentication', 'notEntitled'] as const)('handles a %s failure racing a cache read', async code => {
  const cached: DailyHistory = {
    instrumentId: id, source: 'Eulerpool', currency: 'USD', priceBasis: 'splitAdjusted',
    throughSessionDate: '2026-12-18', fetchedAt: '2026-12-22T20:58:00Z',
    prices: [{ sessionDate: '2026-12-18', close: 150 }],
  }
  let rejectRequest!: (error: MarketDataError) => void
  let finishRead!: (histories: DailyHistory[]) => void
  const dailyHistory = vi.fn(() => new Promise<DailyHistory>((_, reject) => { rejectRequest = reject }))
  const cachedHistories = vi.fn(async () => [] as DailyHistory[])
  const source: MarketDataSource = { search: async () => [], dailyHistory, cachedHistories }

  await act(async () => root.render(<History source={source} selected={null} />))
  cachedHistories.mockImplementationOnce(() => new Promise(resolve => { finishRead = resolve }))
  await act(async () => root.render(<History source={source} selected={id} />))
  if (code === 'network') await act(async () => finishRead([cached]))
  await act(async () => rejectRequest(new MarketDataError(code)))
  if (code !== 'network') await act(async () => finishRead([cached]))

  expect(container.textContent).toBe(code === 'network' ? '2026-12-18' : '')
  expect(container.firstElementChild?.getAttribute('aria-busy')).toBe('false')
  expect(dailyHistory).toHaveBeenCalledTimes(1)
})
