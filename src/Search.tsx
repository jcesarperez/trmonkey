import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { track, type Mode } from './analytics'
import { MarketDataError, minimumSearchLength, isShareClass, type InstrumentMetadata } from './marketData'
import type { Instrument } from './instruments'
import { listingMetadata, matchingListings, rankListings, type InstrumentSearch } from './instrumentSearch'
import type { Messages } from './messages'

export function errorText(error: unknown, message: Messages) {
  if (!(error instanceof MarketDataError)) return message.network
  return error.code === 'rateLimited' ? message.rateLimited + ' ' + (error.retryAfter ?? 60) + ' s.' : message[error.code]
}

export function Search({ instruments, source, message, onSelect, mode }: {
  mode: Mode
  instruments: Instrument[]; source: InstrumentSearch; message: Messages; onSelect: (instrument: InstrumentMetadata) => void
}) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const [attempt, setAttempt] = useState(0)
  const [response, setResponse] = useState<{ query: string; source: InstrumentSearch; attempt: number; results?: InstrumentMetadata[]; error?: unknown }>()
  const normalized = query.trim().toLowerCase()
  const shown = open && normalized.length > 0
  const current = response?.query === normalized && response.source === source && response.attempt === attempt ? response : undefined
  let results = current?.results?.slice() ?? []
  if (current) {
    const saved = instruments.filter(item => item.collections.length)
    for (const item of matchingListings(saved, normalized)) {
      if (!results.some(result => result.id === item.id)) results.push(listingMetadata(item))
    }
    results = rankListings(results, normalized, new Set(saved.map(item => item.id)))
  }
  const activeResult = results[active]
  const reported = useRef<typeof response>(undefined)

  useEffect(() => {
    if (shown && current?.results && reported.current !== current) {
      reported.current = current
      track('search_completed', mode)
    }
  }, [shown, current, mode])

  useEffect(() => {
    if (!open || normalized.length < minimumSearchLength) return
    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      try {
        const results = await source.search(normalized, controller.signal)
        if (!controller.signal.aborted) setResponse({ query: normalized, source, attempt, results })
      } catch (error) {
        if (!controller.signal.aborted) setResponse({ query: normalized, source, attempt, error })
      }
    }, 600)
    return () => { window.clearTimeout(timer); controller.abort() }
  }, [normalized, open, source, attempt])

  function select(instrument: InstrumentMetadata) {
    onSelect(instrument)
    setQuery('')
    setOpen(false)
    setActive(-1)
  }

  function handleKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') { setOpen(false); setActive(-1); return }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      setOpen(true)
      if (results.length) setActive(index => event.key === 'ArrowDown' ? Math.min(index + 1, results.length - 1) : Math.max(index - 1, 0))
    } else if (event.key === 'Enter' && shown && (activeResult || results[0])) {
      event.preventDefault()
      select(activeResult || results[0])
    }
  }

  useEffect(() => {
    if (activeResult) document.getElementById('result-' + activeResult.id)?.scrollIntoView?.({ block: 'nearest' })
  }, [activeResult])

  return <div className="search" onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) { setOpen(false); setActive(-1) }
  }}>
    <span className="search-icon" aria-hidden="true" />
    <input role="combobox" aria-label={message.search} aria-expanded={shown} aria-controls={shown ? 'search-results' : undefined}
      aria-autocomplete="list" aria-activedescendant={shown && activeResult ? 'result-' + activeResult.id : undefined}
      placeholder={message.searchPlaceholder} value={query} onFocus={() => setOpen(true)}
      onChange={event => { setQuery(event.target.value); setOpen(true); setActive(-1); setResponse(undefined) }} onKeyDown={handleKey} />
    {shown && <div className="search-dropdown">
      <div id="search-results" role="listbox" aria-label={message.search} aria-busy={normalized.length >= minimumSearchLength && !current}>
        {results.map((instrument, index) => {
          const saved = instruments.find(item => item.id === instrument.id)
          const collections = saved?.collections ?? []
          const market = isShareClass(instrument.id) ? message.nav : instrument.exchange ?? instrument.mic
          const metadata = [market, instrument.source, instrument.currency,
            instrument.type && message[instrument.type], instrument.isin ?? saved?.isin,
            instrument.requiredPlan && `${message.plan}: ${instrument.requiredPlan}`]
          return <button key={instrument.id} id={'result-' + instrument.id} role="option" tabIndex={-1}
            aria-selected={index === active} className={index === active ? 'active-result' : ''} onMouseDown={event => event.preventDefault()} onClick={() => select(instrument)}>
            <span className="search-identity"><strong>{[instrument.ticker, ...(instrument.aliases ?? [])].join(" / ")}</strong><span>{instrument.name ?? instrument.ticker}</span></span>
            <span className="search-meta">
              <span>{metadata.filter(Boolean).join(' · ')}</span>
              {collections.length > 0 && <span className="search-collections">
                {collections.map(collection => <span className="membership" key={collection}>{message[collection]}</span>)}
              </span>}
            </span>
          </button>
        })}
      </div>
      {(normalized.length < minimumSearchLength || !current || current.error || results.length === 0) && <div className="no-results" role="status">
        {normalized.length < minimumSearchLength ? message.minQuery : !current ? message.loading : current.error ? errorText(current.error, message) : message.noResults}
        {Boolean(current?.error) && <button onClick={() => { setAttempt(value => value + 1); setActive(-1) }}>{message.retry}</button>}
      </div>}
    </div>}
  </div>
}
