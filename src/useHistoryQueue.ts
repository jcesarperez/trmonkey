import { useEffect, useMemo, useRef, useState } from 'react'
import { eligibleHistoryDate } from './history'
import { retained } from './historyCache'
import { MarketDataError, type DailyHistory, type DailyHistoryRequest, type MarketDataSource } from './marketData'

type HistoryResult = { history: DailyHistory; refreshing?: boolean; error?: never } | { error: unknown; history?: never; refreshing?: never }

/** A sequential queue for one provider, shared by the saved list and selected detail. */
export function useHistoryQueue(source: MarketDataSource | null, ids: string[], selected: string | null, version: number) {
  const [results, setResults] = useState<Record<string, HistoryResult>>({})
  const generation = useRef<AbortController | null>(null)
  const active = useRef<string | null>(null)
  const [hydrated, setHydrated] = useState<DailyHistoryRequest[] | null>(null)
  const [now, setNow] = useState(() => new Date())
  const requests = useMemo(() => [...new Set(selected ? [selected, ...ids] : ids)].map(instrumentId => ({
    instrumentId, sessions: 500, throughSessionDate: eligibleHistoryDate(now, instrumentId),
  })), [ids, selected, now])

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
    setResults({})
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
      setResults(current => {
        const next = Object.fromEntries(Object.entries(current).filter(([, result]) => !result.history || retained(result.history)))
        for (const request of requests) {
          const id = request.instrumentId
          const result = next[id]
          if (result?.history?.throughSessionDate === request.throughSessionDate) continue
          const cached = histories.find(item => item.instrumentId === id)
          const history = cached ?? result?.history
          if (history) {
            const refreshing = Boolean(cached?.needsRefresh || history.throughSessionDate !== request.throughSessionDate) && !history.refreshError
            next[id] = { history: refreshing ? { ...history, stale: true } : history, refreshing }
          }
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
      setResults(current => ({ ...current, [id]: result }))
      if (error instanceof MarketDataError && error.code === 'rateLimited') {
        const timer = setTimeout(() => {
          active.current = null
          retry(id)
        }, Math.min(86400000, Math.max(1000, (error.retryAfter ?? 60) * 1000)))
        signal.addEventListener('abort', () => clearTimeout(timer), { once: true })
      } else {
        active.current = null
      }
    }
    void source.dailyHistory(request, signal).then(
      history => finish({ history }, history.refreshError),
      error => finish({ error }, error),
    )
  }, [source, requests, hydrated, results, version])

  function retry(id: string) {
    if (active.current === id) return
    setResults(current => {
      const next = { ...current }
      const history = current[id]?.history
      if (history) next[id] = { history, refreshing: true }
      else delete next[id]
      return next
    })
  }

  return { results, retry, loading: Boolean(source && ids.some(id => !results[id] || results[id].refreshing)) }
}
