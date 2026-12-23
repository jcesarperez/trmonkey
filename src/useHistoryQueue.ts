import { useEffect, useRef, useState } from 'react'
import { eligibleHistoryDate } from './history'
import { MarketDataError, type DailyHistory, type MarketDataSource } from './marketData'

type HistoryResult = { history: DailyHistory; error?: never } | { error: unknown; history?: never }

/** A sequential queue for one provider, shared by the saved list and selected detail. */
export function useHistoryQueue(source: MarketDataSource | null, ids: string[], selected: string | null, version: number) {
  const [results, setResults] = useState<Record<string, HistoryResult>>({})
  const generation = useRef<AbortController | null>(null)
  const active = useRef<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    generation.current = controller
    active.current = null
    setResults({})
    return () => { controller.abort(); active.current = null }
  }, [source, version])

  useEffect(() => {
    const controller = generation.current
    if (!source || !controller || active.current) return
    const id = [selected, ...ids].find(item => item && !results[item])
    if (!id) return
    active.current = id
    const request = { instrumentId: id, sessions: 500, throughSessionDate: eligibleHistoryDate(new Date(), id) }
    void source.dailyHistory(request, controller.signal).then(history => {
      if (controller.signal.aborted) return
      active.current = null
      setResults(current => ({ ...current, [id]: { history } }))
    }, error => {
      if (controller.signal.aborted) return
      setResults(current => ({ ...current, [id]: { error } }))
      if (error instanceof MarketDataError && error.code === 'rateLimited') {
        // Pause only this provider; other queues remain free to load.
        const timer = setTimeout(() => {
          active.current = null
          setResults(current => { const next = { ...current }; delete next[id]; return next })
        }, Math.min(86400000, Math.max(1000, (error.retryAfter ?? 60) * 1000)))
        controller.signal.addEventListener('abort', () => clearTimeout(timer), { once: true })
      } else {
        active.current = null
      }
    })
  }, [source, ids, selected, results, version])

  function retry(id: string) {
    if (active.current === id) return
    setResults(current => { const next = { ...current }; delete next[id]; return next })
  }

  return { results, retry, loading: Boolean(source && ids.some(id => !results[id])) }
}
