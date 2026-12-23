import { useEffect, useRef, useState } from 'react'
import { liveQuery } from 'dexie'
import { collectionDatabase, toggleMembership, type SavedInstrument } from './collections'
import { applyTheme, saveTheme, type Theme } from './theme'
import { demoInstruments, defaultOptions, visibleInstruments, trends, signals, type Instrument, type Collection, type ListOptions, type Sort } from './instruments'
import { messages, type Language, type Messages } from './messages'
import { PriceChart } from './PriceChart'
import { Search, errorText } from './Search'
import { fixtureListings, fixtureSearch, TwelveDataSearch } from './instrumentSearch'
import type { DailyHistory, InstrumentMetadata } from './marketData'
import { listingIdentity } from './marketData'
import { eligibleHistoryDate } from './history'
import { calculateTrend } from './trendMetrics'
import { calculateSignal } from './strategy'

export type { Language } from './messages'

function Membership({ instrument, message }: { instrument: Instrument; message: Messages }) {
  return <span className="membership">{instrument.collections.map(collection => message[collection]).join(' · ')}</span>
}

function TrendLabel({ instrument, message }: { instrument: Instrument; message: Messages }) {
  if (!instrument.trend) return <span className="trend-label">{message.missingData}</span>
  return <span className="trend-label" title={instrument.calculationDate}><i className={'trend-dot ' + instrument.trend} />{message[instrument.trend]}</span>
}

function SignalLabel({ instrument, message }: { instrument: Instrument; message: Messages }) {
  const strategy = instrument.strategy
  return <span className="signal-label" title={strategy?.sessionDate}>{strategy?.signal ? message[strategy.signal] : <Missing message={message} />}</span>
}

function Missing({ message }: { message: Messages }) {
  return <span title={message.missingData} aria-label={message.missingData}>—</span>
}

function UserMenu({ message, theme, language, onTheme, onLanguage, provider, onProvider, onClear }: {
  message: Messages; theme: Theme; language: Language
  onTheme: (theme: Theme) => void; onLanguage: (language: Language) => void
  provider: TwelveDataSearch | null; onProvider: (provider: TwelveDataSearch | null) => void; onClear: () => void
}) {
  const menu = useRef<HTMLDetailsElement>(null)
  const [key, setKey] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<unknown>()
  async function connect() {
    if (!key.trim()) return
    const candidate = new TwelveDataSearch(key.trim())
    setKey('')
    setPending(true)
    setError(undefined)
    try {
      await candidate.validate()
      onProvider(candidate)
    } catch (error) {
      candidate.disconnect()
      setError(error)
    } finally { setPending(false) }
  }

  useEffect(() => {
    function closeOutside(event: PointerEvent) {
      if (!menu.current?.contains(event.target as Node)) menu.current?.removeAttribute('open')
    }
    document.addEventListener('pointerdown', closeOutside)
    return () => document.removeEventListener('pointerdown', closeOutside)
  }, [])

  return <details className="user-menu" ref={menu} onKeyDown={event => {
    if (event.key === 'Escape') {
      menu.current?.removeAttribute('open')
      menu.current?.querySelector('summary')?.focus()
    }
  }}>
    <summary className="icon-button user-button" aria-label={message.userMenu} title={message.userMenu}>
      <span className="user-icon" aria-hidden="true" />
    </summary>
    <div className="user-popover">
      <label>{message.theme}<select value={theme} onChange={event => onTheme(event.target.value as Theme)}>
        <option value="light">{message.light}</option><option value="dark">{message.dark}</option>
      </select></label>
      <label>{message.language}<select value={language} onChange={event => onLanguage(event.target.value as Language)}>
        <option value="en" lang="en">English</option><option value="es" lang="es">Español</option>
      </select></label>
      <div className="provider-settings">
        <strong>{message.provider} / {provider ? message.connected : message.fixture}</strong>
        {provider ? <><button className="reset-button" onClick={() => onProvider(null)}>{message.disconnect}</button>
          <button className="reset-button" onClick={onClear}>{message.clearCache}</button></> :
          <form onSubmit={event => { event.preventDefault(); void connect() }}>
            <label htmlFor="api-key">{message.apiKey}</label>
            <input id="api-key" type="password" autoComplete="off" value={key} onChange={event => setKey(event.target.value)} disabled={pending} />
            <button className="reset-button" disabled={pending || !key.trim()}>{pending ? message.connecting : message.connect}</button>
          </form>}
        {Boolean(error) && <p role="status">{errorText(error, message)}</p>}
        <p>{message.keyHint}</p>
      </div>
    </div>
  </details>
}

function FilterMenu({ options, onChange, message }: { options: ListOptions; onChange: (options: ListOptions) => void; message: Messages }) {
  const menu = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    function closeOutside(event: PointerEvent) {
      if (!menu.current?.contains(event.target as Node)) menu.current?.removeAttribute('open')
    }
    document.addEventListener('pointerdown', closeOutside)
    return () => document.removeEventListener('pointerdown', closeOutside)
  }, [])

  function checks<K extends 'collections' | 'trends' | 'signals'>(key: K, values: ListOptions[K]) {
    return values.map(value => {
      const current = options[key] as string[]
      return <label key={value}><input type="checkbox" checked={current.includes(value)} onChange={() => {
        onChange({ ...options, [key]: current.includes(value) ? current.filter(item => item !== value) : [...current, value] })
      }} />{message[value]}</label>
    })
  }

  return <details className="filter-menu" ref={menu} onKeyDown={event => {
    if (event.key === 'Escape') {
      menu.current?.removeAttribute('open')
      menu.current?.querySelector('summary')?.focus()
    }
  }}>
    <summary className="icon-button" aria-label={message.filters} title={message.filters}>···</summary>
    <div className="filter-popover">
      <fieldset><legend>{message.collections}</legend>{checks('collections', ['portfolio', 'watchlist'])}</fieldset>
      <fieldset><legend>{message.trend}</legend>{checks('trends', trends)}
        <label><input type="checkbox" checked={options.unknownTrend} onChange={event => onChange({ ...options, unknownTrend: event.target.checked })} />{message.missingData}</label></fieldset>
      <fieldset><legend>{message.signal}</legend>{checks('signals', signals)}
        <label><input type="checkbox" checked={options.unknownSignal} onChange={event => onChange({ ...options, unknownSignal: event.target.checked })} />{message.missingData}</label></fieldset>
      <label className="sort-label">{message.sort}
        <select value={options.sort} onChange={event => onChange({ ...options, sort: event.target.value as Sort, direction: event.target.value === 'name' ? 'asc' : 'desc' })}>
          {(['default', 'name', 'difference', 'trend', 'signal'] as const).map(sort => <option key={sort} value={sort}>{message[sort]}</option>)}
        </select>
      </label>
      <label className="sort-label">{message.direction}<select disabled={options.sort === 'default'} value={options.direction} onChange={event => onChange({ ...options, direction: event.target.value as ListOptions['direction'] })}>
        <option value="asc">{message.asc}</option><option value="desc">{message.desc}</option>
      </select></label>
      <button className="reset-button" onClick={() => onChange(defaultOptions)}>{message.reset}</button>
    </div>
  </details>
}

function InstrumentList({ instruments, selected, options, onOptions, onSelect, message, language, demo, loading, error, onRetry, onDiscover }: {
  instruments: Instrument[]; selected: string | null; options: ListOptions; onOptions: (options: ListOptions) => void
  onSelect: (ticker: string, origin: HTMLButtonElement) => void; message: Messages; language: Language; demo: boolean
  loading: boolean; error: boolean; onRetry: () => void; onDiscover: () => void
}) {
  const rows = visibleInstruments(instruments, options, language)
  const saved = instruments.some(instrument => instrument.collections.length)
  const smaNumber = new Intl.NumberFormat(language, { maximumFractionDigits: 2, minimumFractionDigits: 2 })
  const number = new Intl.NumberFormat(language, { style: 'percent', signDisplay: 'always', minimumFractionDigits: 1, maximumFractionDigits: 1 })
  return <>
    <div className="panel-heading">
      <h2>{message.myInstruments} <span className="instrument-count">{rows.length}</span>{demo && <span className="instrument-count">{message.demo}</span>}</h2>
      <FilterMenu options={options} onChange={onOptions} message={message} />
    </div>
    <div className="list-scroll">
      <div className="instrument-table" role="table" aria-label={message.myInstruments}>
        <div className="table-heading instrument-grid" role="row">
          <span role="columnheader">{message.instrument}</span><span role="columnheader">{message.difference}</span>
          <span role="columnheader">{message.trend}</span><span role="columnheader">{message.signal}</span>
        </div>
        {rows.map(instrument => <div role="row" className={'instrument-row instrument-grid' + (selected === instrument.id ? ' selected-row' : '')} key={instrument.id}>
          <div role="cell"><button className="instrument-select" aria-pressed={selected === instrument.id}
            onClick={event => onSelect(instrument.id, event.currentTarget)}>
            <strong>{instrument.ticker}</strong>{instrument.name && <span className="instrument-name">{instrument.name}</span>}
            <span className="instrument-meta">{[instrument.exchange ?? instrument.mic, instrument.currency, instrument.type && message[instrument.type]].filter(Boolean).join(' · ')}</span>
            <Membership instrument={instrument} message={message} />
          </button></div>
          <span role="cell" className={'difference' + ((instrument.difference ?? 0) > 0 ? ' positive' : (instrument.difference ?? 0) < 0 ? ' negative' : '')}>{instrument.difference === undefined ? <Missing message={message} /> : number.format(instrument.difference / 100)}</span>
          <div role="cell" className="list-trend" title={instrument.calculationDate && ([10, 50, 200] as const).map(period => {
            const value = instrument[`sma${period}`]
            return `SMA ${period}: ${value === undefined ? message.missingData : smaNumber.format(value)}`
          }).join(" / ")}><TrendLabel instrument={instrument} message={message} />{instrument.calculationDate && <small>{instrument.calculationDate}</small>}</div>
          <span role="cell"><SignalLabel instrument={instrument} message={message} /></span>
        </div>)}
      </div>
      {loading ? <p className="empty-state" role="status">{message.listLoading}</p> : error ? <div className="empty-state" role="alert"><p>{message.listError}</p><button className="reset-button" onClick={onRetry}>{message.retry}</button></div> : rows.length === 0 && <div className="empty-state"><h3>{saved ? message.filteredEmpty : message.empty}</h3>
        {saved ? <button className="reset-button" onClick={() => onOptions(defaultOptions)}>{message.reset}</button> : <><p>{message.emptyHint}</p><button className="reset-button" onClick={onDiscover}>{message.search}</button></>}
      </div>}
    </div>
  </>
}

function InstrumentDetail({ instrument, message, theme, language, expanded, onExpand, onClose, onCollection, backRef, saving, saveError, loading, error, onRetry, illustrative, stale }: {
  instrument: Instrument; message: Messages; theme: Theme; language: Language; expanded: boolean
  onExpand: () => void; onClose: () => void; onCollection: (collection: Collection) => void
  backRef: React.RefObject<HTMLButtonElement | null>
  saving: boolean; saveError: boolean
  loading: boolean; error?: unknown; onRetry: () => void; illustrative: boolean; stale: boolean
}) {
  const quote = instrument.price !== undefined && instrument.currency ? instrument.currency === 'GBX' ? `${new Intl.NumberFormat(language).format(instrument.price)} GBX` : new Intl.NumberFormat(language, { style: 'currency', currency: instrument.currency }).format(instrument.price) : '—'
  const previous = instrument.history?.at(-2)?.close
  const change = previous && instrument.price !== undefined ? instrument.price / previous - 1 : undefined
  return <>
    <div className="detail-navigation">
      <button ref={backRef} className="back-button" onClick={onClose}><span aria-hidden="true">←</span> {message.back}</button>
      <div className="desktop-actions">
        <button className="view-button" onClick={onExpand}><span aria-hidden="true">{expanded ? '↙' : '↗'}</span> {expanded ? message.reduce : message.expand}</button>
        <button className="icon-button close-button" aria-label={message.close} title={message.close} onClick={onClose}>×</button>
      </div>
    </div>
    <div className="detail-content">
      <section className="instrument-summary">
        <div className="summary-identity"><div><h2>{instrument.ticker}</h2><p>{instrument.name}</p><small>{[instrument.exchange ?? instrument.mic, instrument.currency, instrument.type && message[instrument.type], instrument.requiredPlan && `${message.plan}: ${instrument.requiredPlan}`].filter(Boolean).join(' · ')}</small></div>
          <div className="quote">{quote}{change !== undefined && <small className={change >= 0 ? 'positive' : 'negative'}>{new Intl.NumberFormat(language, { style: 'percent', signDisplay: 'always', maximumFractionDigits: 2 }).format(change)} {message.dailyChange}</small>}{instrument.history?.at(-1) && <small>{instrument.history.at(-1)?.sessionDate}</small>}</div></div>
        <div className="summary-bottom">
          <div className="summary-status"><div><small>{message.trend}</small><TrendLabel instrument={instrument} message={message} /></div>
            <div><small>{message.signal}</small><SignalLabel instrument={instrument} message={message} /></div></div>
          <div className="collection-actions">
            {(['portfolio', 'watchlist'] as const).map(collection => {
              const included = instrument.collections.includes(collection)
              return <button key={collection} disabled={saving} aria-pressed={included} aria-label={(included ? message.remove : message.add) + ' ' + message[collection]}
                className={included ? 'collection-button included' : 'collection-button'} onClick={() => onCollection(collection)}>
                <span aria-hidden="true">{included ? '−' : '+'}</span> {included ? message.remove : message.add} {message[collection]}
              </button>
            })}
          </div>
        </div>
        {saveError && <p role="alert">{message.saveError}</p>}
      </section>
      {loading ? <p role="status" className="no-results">{message.historyLoading}</p> : error ? <div role="alert" className="no-results"><p>{errorText(error, message)}</p><button className="reset-button" onClick={onRetry}>{message.retry}</button></div> : instrument.history ? <>
        <PriceChart history={instrument.history} missingSessions={instrument.missingSessions} metrics={instrument} theme={theme} message={message} language={language} illustrative={illustrative} nav={instrument.priceBasis === 'nav'} />
        {!illustrative && <p className="signal-rules">{stale && message.staleHistory + ' '}{instrument.priceBasis === 'nav' ? message.navCoverage : message.historyCoverage} {instrument.history.length < 200 && message.insufficientHistory}</p>}
      </> : <p className="no-results">{message.noHistory}</p>}
      <p className="signal-rules">{instrument.strategy?.sessionDate && `${instrument.strategy.sessionDate} · `}{message[instrument.strategy?.rule ?? "signalPending"]}</p>
    </div>
  </>
}

export function App({ initialLanguage, initialTheme, demo = false, initialProvider = null }: { initialLanguage: Language; initialTheme: Theme; demo?: boolean; initialProvider?: TwelveDataSearch | null }) {
  const [language, setLanguage] = useState(initialLanguage)
  const [theme, setTheme] = useState(initialTheme)
  const [discovered, setInstruments] = useState<Instrument[]>(demo ? demoInstruments : [])
  const [saved, setSaved] = useState<SavedInstrument[]>([])
  const [listStatus, setListStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [listAttempt, setListAttempt] = useState(0)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState(false)
  const [provider, setProvider] = useState<TwelveDataSearch | null>(initialProvider)
  const [histories, setHistories] = useState<Record<string, DailyHistory>>({})
  const [historyAttempt, setHistoryAttempt] = useState(0)
  const [historyResponse, setHistoryResponse] = useState<{ id: string; attempt: number; error?: unknown }>()
  const [searchVersion, setSearchVersion] = useState(0)
  const [options, setOptions] = useState(defaultOptions)
  const [selected, setSelected] = useState<string | null>(null)
  const [detailTicker, setDetailTicker] = useState<string | null>(null)
  const [expanded, setExpanded] = useState(false)
  const origin = useRef<HTMLButtonElement | null>(null)
  const backRef = useRef<HTMLButtonElement>(null)
  const searchRef = useRef<HTMLDivElement>(null)
  const restoreFocus = useRef(false)
  const message = messages[language]
  const baseInstruments = demo ? discovered : [
    ...saved.map(item => ({
      ...(listingIdentity(item.id).type ? listingIdentity(item.id) : undefined),
      ...(!provider ? fixtureListings.find(instrument => instrument.id === item.id) : undefined),
      ...discovered.find(instrument => instrument.id === item.id),
      ...item,
    })),
    ...discovered.filter(item => !saved.some(instrument => instrument.id === item.id)),
  ]
  const instruments = baseInstruments.map(instrument => {
    const history = histories[instrument.id]
    if (!history) return instrument
    const metrics = calculateTrend(history.prices, history.missingSessions)
    return { ...instrument, currency: history.currency, priceBasis: history.priceBasis, history: history.prices, missingSessions: history.missingSessions, ...metrics, strategy: calculateSignal(metrics) }
  })
  const detail = instruments.find(instrument => instrument.id === detailTicker)
  const currentResponse = historyResponse?.id === selected && historyResponse.attempt === historyAttempt ? historyResponse : undefined

  useEffect(() => {
    if (!selected || !provider) return
    const controller = new AbortController()
    provider.dailyHistory({ instrumentId: selected, sessions: 500, throughSessionDate: eligibleHistoryDate(new Date(), selected) }, controller.signal).then(history => {
      if (controller.signal.aborted) return
      setHistories(current => ({ ...current, [selected]: history }))
      setHistoryResponse({ id: selected, attempt: historyAttempt })
    }, error => {
      if (controller.signal.aborted) return
      setHistories(current => { const next = { ...current }; delete next[selected]; return next })
      setHistoryResponse({ id: selected, attempt: historyAttempt, error })
    })
    return () => controller.abort()
  }, [selected, provider, historyAttempt])

  useEffect(() => {
    if (demo) return
    setListStatus('loading')
    const subscription = liveQuery(() => collectionDatabase.instruments.toArray()).subscribe({
      next: items => { setSaved(items); setListStatus('ready') },
      error: () => setListStatus('error'),
    })
    return () => subscription.unsubscribe()
  }, [demo, listAttempt])

  useEffect(() => { document.documentElement.lang = language }, [language])
  useEffect(() => { applyTheme(theme) }, [theme])
  useEffect(() => {
    const mobile = window.matchMedia('(max-width: 760px)').matches
    const animated = mobile && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (selected && mobile) {
      const timer = window.setTimeout(() => backRef.current?.focus({ preventScroll: true }), animated ? 360 : 0)
      return () => window.clearTimeout(timer)
    }
    if (!selected && restoreFocus.current) {
      const timer = window.setTimeout(() => {
        restoreFocus.current = false
        if (origin.current?.isConnected) origin.current.focus({ preventScroll: true })
        else searchRef.current?.querySelector('input')?.focus({ preventScroll: true })
      }, animated ? 360 : 0)
      return () => window.clearTimeout(timer)
    }
  }, [selected])

  function select(ticker: string, button?: HTMLButtonElement) {
    const instrument = baseInstruments.find(item => item.id === ticker)
    if (!demo && instrument) setInstruments(current => current.some(item => item.id === ticker) ? current : [...current, { ...instrument, collections: [] }])
    setSaveError(false)
    restoreFocus.current = false
    origin.current = button ?? null
    setSelected(ticker)
    setDetailTicker(ticker)
    setHistoryAttempt(value => value + 1)
  }

  function selectResult(metadata: InstrumentMetadata) {
    setInstruments(current => {
      const existing = current.find(item => item.id === metadata.id)
      if (!provider && existing) return current
      const next = { ...metadata, collections: existing?.collections ?? [] }
      return existing ? current.map(item => item.id === metadata.id ? next : item) : [...current, next]
    })
    select(metadata.id)
  }

  function clearProviderData(connected = Boolean(provider)) {
    provider?.clear()
    setHistories({})
    setHistoryResponse(undefined)
    setSearchVersion(value => value + 1)
    setInstruments(current => current.flatMap(item => {
      const fixture = demo ? demoInstruments.find(example => example.id === item.id) : undefined
      if (fixture && !connected) return [{ ...fixture, collections: item.collections }]
      if (fixture) return [{ id: fixture.id, ticker: fixture.ticker, mic: fixture.mic, name: fixture.name,
        exchange: fixture.exchange, currency: fixture.currency, type: fixture.type, collections: item.collections }]
      return item.collections.length ? [{ id: item.id, ticker: item.ticker, mic: item.mic, collections: item.collections }] : []
    }))
    close()
  }

  function changeProvider(next: TwelveDataSearch | null) {
    clearProviderData(Boolean(next))
    provider?.disconnect()
    setProvider(next)
  }

  function close() {
    restoreFocus.current = true
    setSelected(null)
    setExpanded(false)
  }

  async function toggleCollection(collection: Collection) {
    if (!detail || saving) return
    if (!demo) {
      setSaving(true)
      setSaveError(false)
      try { await toggleMembership(detail, collection) }
      catch { setSaveError(true) }
      finally { setSaving(false) }
      return
    }
    setInstruments(current => current.map(instrument => instrument.id !== detailTicker ? instrument : {
      ...instrument,
      collections: instrument.collections.includes(collection)
        ? instrument.collections.filter(item => item !== collection) : [...instrument.collections, collection],
    }))
  }

  return <main data-theme={theme} className="app">
    <header className="app-header">
      <div className="brand">
        <img src="./monkey.svg" alt="" className="brand-mark" />
        <div><h1>trmonkey</h1><p>{message.tagline}</p></div>
      </div>
      <div className="header-search" ref={searchRef}><Search key={searchVersion} instruments={instruments} source={provider ?? fixtureSearch} message={message} onSelect={selectResult} /></div>
      <div className="settings">
        <UserMenu message={message} theme={theme} language={language} onTheme={next => {
          setTheme(next)
          saveTheme(next)
        }} onLanguage={setLanguage} provider={provider} onProvider={changeProvider} onClear={() => clearProviderData()} />
      </div>
    </header>
    <div className={'workspace' + (selected ? ' has-detail' : '') + (expanded ? ' expanded' : '')}>
      <section className="panel list-panel" aria-label={message.myInstruments}>
        <InstrumentList instruments={instruments} selected={detailTicker} options={options} onOptions={setOptions} onSelect={select} message={message} language={language} demo={demo && !provider}
          loading={!demo && listStatus === 'loading'} error={!demo && listStatus === 'error'} onRetry={() => setListAttempt(value => value + 1)} onDiscover={() => searchRef.current?.querySelector('input')?.focus()} />
      </section>
      <section className="panel detail-panel" inert={!selected} aria-hidden={!selected}>
        {detail && <InstrumentDetail key={detail.id} instrument={detail} message={message} language={language} theme={theme} expanded={expanded}
          loading={Boolean(provider && !currentResponse)} error={currentResponse?.error} onRetry={() => setHistoryAttempt(value => value + 1)} illustrative={demo && !provider} stale={Boolean(histories[detail.id]?.stale)}
          onExpand={() => setExpanded(value => !value)} onClose={close} onCollection={toggleCollection} backRef={backRef} saving={saving || (!demo && listStatus !== 'ready')} saveError={saveError} />}
      </section>
    </div>
  </main>
}
