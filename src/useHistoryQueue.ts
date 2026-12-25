import { useEffect, useMemo, useRef, useState } from 'react'
import { eligibleHistoryDate } from './history'
import { canRetainHistory, historyCoverage, retained } from './historyCache'
import { MarketDataError, type DailyHistory, type DailyHistoryRequest, type MarketDataSource } from './marketData'

type HistoryResult =
  | { history: DailyHistory; refreshing?: boolean; attemptedDate?: string; needsRefresh?: boolean; error?: never }
  | { error: unknown; history?: never; refreshing?: never; attemptedDate: string }

// Cache reads and requests can finish in either order. Prefer the newer
// series, and keep a completed check over a cache read of the same snapshot.
function latestHistory(current: HistoryResult | undefined, incoming: HistoryResult) {
  if (current?.error instanceof MarketDataError && !canRetainHistory(current.error) && !incoming.attemptedDate) {
    return current
  }
  if (current?.history && !incoming.history && retained(current.history) && canRetainHistory(incoming.error)) {
    if (current.history.throughSessionDate > incoming.attemptedDate && !current.needsRefresh) return current
    return { history: { ...current.history, stale: true, refreshError: incoming.error }, attemptedDate: incoming.attemptedDate }
  }
  if (!current?.history || !incoming.history) return incoming
  const { throughSessionDate, fetchedAt } = current.history
  if (throughSessionDate !== incoming.history.throughSessionDate) {
    return throughSessionDate > incoming.history.throughSessionDate ? current : incoming
  }
  if (fetchedAt !== incoming.history.fetchedAt) return fetchedAt > incoming.history.fetchedAt ? current : incoming
  return current.attemptedDate && !incoming.attemptedDate ? current : incoming
}

/** A sequential queue for one provider, shared by the saved list and selected detail. */
export function useHistoryQueue(source: MarketDataSource | null, ids: string[], selected: string | null, version: number) {
  const [entries, setEntries] = useState<Record<string, HistoryResult>>({})
  const generation = useRef<AbortController | null>(null)
  const active = useRef<string | null>(null)
  const [hydrated, setHydrated] = useState<DailyHistoryRequest[] | null>(null)
  const [now, setNow] = useState(() => new Date())
  const requests = useMemo(() => [...new Set(selected ? [selected, ...ids] : ids)].map(instrumentId => ({
    instrumentId, sessions: 500, throughSessionDate: eligibleHistoryDate(now, instrumentId),
  })), [ids, selected, now])

  // Evaluate the latest history against the current request, even if it arrived
  // after the eligible date changed.
  const results = useMemo(() => {
    const next = { ...entries }
    for (const request of requests) {
      const entry = entries[request.instrumentId]
      if (!entry?.history) continue
      const { history, needsRefresh } = historyCoverage(entry, request)
      const failed = history.refreshError && (!entry.attemptedDate || entry.attemptedDate === request.throughSessionDate)
      next[request.instrumentId] = { history, refreshing: entry.refreshing || (needsRefresh && !failed) }
    }
    return next
  }, [entries, requests])

  useEffect(() => {
    if (!source) return
    const timer = setInterval(() => {
      const current = new Date()
      const expired = Object.values(results).some(result => result.history && !retained(result.history, current.getTime()))
      if (expired || requests.some(request => eligibleHistoryDate(current, request.instrumentId) !== request.throughSessionDate)) setNow(current)
    }, 60000)
    return () => clearInterval(timer)
  }, [source, requests, results])

  useEffect(() => {
    const controller = new AbortController()
    generation.current = controller
    active.current = null
    setEntries({})
    setHydrated(null)
    return () => { controller.abort(); active.current = null }
  }, [source, version])

  // Read the entire saved list before any slow network request can block the queue.
  useEffect(() => {
    if (!source) return
    let active = true
    async function hydrate() {
      const histories = await source?.cachedHistories?.(requests).catch(() => []) ?? []
      if (!active) return
      setEntries(current => {
        const next = Object.fromEntries(Object.entries(current).filter(([, result]) => !result.history || retained(result.history)))
        for (const cached of histories) {
          const id = cached.instrumentId
          next[id] = latestHistory(next[id], { history: cached, needsRefresh: cached.needsRefresh })
        }
        return next
      })
      setHydrated(requests)
    }
    void hydrate()
    return () => { active = false }
  }, [source, version, requests])

  useEffect(() => {
    const controller = generation.current
    if (!source || !controller || active.current || hydrated !== requests) return
    const request = requests.find(({ instrumentId }) => !results[instrumentId] || results[instrumentId].refreshing)
    if (!request) return
    const id = request.instrumentId
    active.current = id
    const { signal } = controller

    function finish(result: HistoryResult, error?: unknown) {
      if (signal.aborted) return
      setEntries(current => ({ ...current, [id]: latestHistory(current[id], result) }))
      if (error instanceof MarketDataError && error.code === 'rateLimited') {
        const timer = setTimeout(() => {
          active.current = null
          retry(id, true)
        }, Math.min(86400000, Math.max(1000, (error.retryAfter ?? 60) * 1000)))
        signal.addEventListener('abort', () => clearTimeout(timer), { once: true })
      } else {
        active.current = null
      }
    }
    void source.dailyHistory(request, signal).then(
      history => finish({ history, attemptedDate: request.throughSessionDate }, history.refreshError),
      error => finish({ error, attemptedDate: request.throughSessionDate }, error),
    )
  }, [source, requests, hydrated, results, version])

  function retry(id: string, afterPause = false) {
    if (active.current === id) return
    setEntries(current => {
      const next = { ...current }
      const history = current[id]?.history
      // Another tab may have supplied the requested history during the pause.
      if (afterPause && history && !history.refreshError) return next
      if (history) next[id] = { history, refreshing: true }
      else delete next[id]
      return next
    })
  }

  return { results, retry, loading: Boolean(source && ids.some(id => !results[id] || results[id].refreshing)) }
}
