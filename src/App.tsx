import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { liveQuery } from 'dexie'
import { collectionDatabase, restoreSavedMetadata, toggleMembership, type SavedInstrument } from './collections'
import { applyTheme, saveTheme, type Theme } from './theme'
import { demoInstruments, defaultOptions, visibleInstruments, trends, signals, type Instrument, type Collection, type ListOptions, type Sort } from './instruments'
import { messages, type Language, type Messages } from './messages'
import { PriceChart } from './PriceChart'
import { Search, errorText } from './Search'
import { KeyForm, Preferences, RemoveKey } from './CredentialControls'
import { QuotaPanel } from './QuotaPanel'
import { About } from './About'
import { fixtureListings, fixtureSearch, EulerpoolSearch } from './instrumentSearch'
import type { InstrumentMetadata } from './marketData'
import { listingIdentity, isShareClass, shareClassIsin } from './marketData'
import { useHistoryQueue } from './useHistoryQueue'
import { calculateTrend } from './trendMetrics'
import { calculateSignal } from './strategy'
import { historyDatabase } from './historyCache'
import { track, type Mode } from './analytics'

export type { Language } from './messages'

function TrendLabel({ instrument, message }: { instrument: Instrument; message: Messages }) {
  if (!instrument.trend) return <span className="trend-label">{message.missingData}</span>
  return <span className="trend-label" title={instrument.calculationDate}><i className={'trend-dot ' + instrument.trend} />{message[instrument.trend]}</span>
}

function SignalLabel({ instrument, message }: { instrument: Instrument; message: Messages }) {
  const strategy = instrument.strategy
  return <span className="signal-label" title={strategy?.sessionDate}>{strategy?.signal ? message[strategy.signal] : <Missing message={message} />}</span>
}

function HistoryWarning({ instrument, message }: { instrument: Instrument; message: Messages }) {
  const { freshness, history } = instrument
  const warning = freshness === 'stale' || freshness === 'unverified' ? message[freshness]
    : history && history.length < 200 ? message.insufficientHistory : undefined
  return warning ? <small className="history-warning">{warning}</small> : null
}

function HistoryDate({ instrument, language, message }: { instrument: Instrument; language: Language; message: Messages }) {
  const { calculationDate, historyStatus } = instrument
  if (!calculationDate) return null
  const older = instrument.freshness === 'stale' || instrument.freshness === 'unverified'
  const date = older
    ? new Intl.DateTimeFormat(language, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(calculationDate))
    : calculationDate
  const label = instrument.priceBasis === 'nav' ? message.latestValuation : message.latestPrice
  return <small className="history-date">
    {older && <span>{label} · </span>}
    <time dateTime={calculationDate} title={calculationDate}>{date}</time>
    {historyStatus === 'refreshing' && <span className="update-status">{message.refreshing}</span>}
    {historyStatus === 'failed' && <span className="update-status">{message.refreshFailed}</span>}
  </small>
}

function Missing({ message }: { message: Messages }) {
  return <span title={message.missingData} aria-label={message.missingData}>—</span>
}

function UserMenu({ message, theme, language, onTheme, onLanguage, provider, onConfigure, onRemove, onSetup, onInvalidate }: {
  message: Messages; theme: Theme; language: Language
  onTheme: (theme: Theme) => void; onLanguage: (language: Language) => void
  provider: EulerpoolSearch | null; onConfigure?: (key: string) => Promise<void>; onRemove?: () => Promise<void>; onSetup?: () => void; onInvalidate: () => void
}) {
  const menu = useRef<HTMLDetailsElement>(null)
  const [open, setOpen] = useState(false)
  const [changing, setChanging] = useState(false)
  const [cacheError, setCacheError] = useState(false)
  const [pending, setPending] = useState(false)

  useEffect(() => {
    if (!provider?.revision) return
    const revision = provider.revision
    let generation: string | undefined
    const subscription = liveQuery(() => historyDatabase.permissions.get(revision)).subscribe({
      next: version => {
        if (generation && version && version.generation !== generation) {
          provider.resetMemory()
          onInvalidate()
        }
        generation = version?.generation
      },
      error: () => setCacheError(true),
    })
    return () => subscription.unsubscribe()
  }, [provider, onInvalidate])

  async function updateCache(operation: () => Promise<void>) {
    setPending(true)
    setCacheError(false)
    try { await operation() }
    catch { setCacheError(true) }
    finally { setPending(false) }
  }

  useEffect(() => {
    function closeOutside(event: PointerEvent) {
      if (!menu.current?.contains(event.target as Node)) menu.current?.removeAttribute('open')
    }
    document.addEventListener('pointerdown', closeOutside)
    return () => document.removeEventListener('pointerdown', closeOutside)
  }, [])

  return <details className="user-menu" ref={menu} onToggle={event => {
    setOpen(event.currentTarget.open)
    if (!event.currentTarget.open) setChanging(false)
  }} onKeyDown={event => {
    if (event.key === 'Escape') {
      menu.current?.removeAttribute('open')
      menu.current?.querySelector('summary')?.focus()
    }
  }}>
    <summary className="icon-button user-button" aria-label={message.userMenu} title={message.userMenu}>
      <span className="user-icon" aria-hidden="true" />
    </summary>
    <div className="user-popover">
      <div className="preferences">
        <Preferences message={message} theme={theme} language={language} onTheme={onTheme} onLanguage={onLanguage} />
      </div>
      <div className="provider-settings">
        <div className="provider-heading">
          <strong>{provider ? message.provider : message.fixture}</strong>
          {provider && <span>{provider.connectionError ? message.connectionUnavailable : message.connected}</span>}
        </div>
        {provider ? <>
          {open && <QuotaPanel quota={provider.quota} message={message} language={language} />}
          {changing && onConfigure ? <KeyForm message={message} onConfigure={onConfigure} onCancel={() => setChanging(false)} /> : <>
            {onConfigure && <button className="reset-button" onClick={() => setChanging(true)}>{message.changeKey}</button>}
            <button className="reset-button" disabled={pending} onClick={() => void updateCache(() => provider.clear())}>{message.clearCache}</button>
            {onRemove && open && <RemoveKey message={message} onRemove={onRemove} />}
          </>}
          {cacheError && <p role="alert">{message.cacheError}</p>}
        </> : onSetup && <button className="reset-button" onClick={onSetup}>{message.configureKey}</button>}
      </div>
    </div>
  </details>
}

function FilterMenu({ options, onChange, message, mode }: { options: ListOptions; onChange: (options: ListOptions) => void; message: Messages; mode: Mode }) {
  const menu = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    function closeOutside(event: PointerEvent) {
      if (!menu.current?.contains(event.target as Node)) menu.current?.removeAttribute('open')
    }
    document.addEventListener('pointerdown', closeOutside)
    return () => document.removeEventListener('pointerdown', closeOutside)
  }, [])

  function applyFilter(next: ListOptions, active: boolean) {
    onChange(next)
    if (active) track('filter_applied', mode)
  }

  function checks<K extends 'collections' | 'trends' | 'signals'>(key: K, values: ListOptions[K]) {
    return values.map(value => {
      const current = options[key] as string[]
      return <label key={value}><input type="checkbox" checked={current.includes(value)} onChange={() => {
        const selected = current.includes(value) ? current.filter(item => item !== value) : [...current, value]
        applyFilter({ ...options, [key]: selected }, selected.length < values.length)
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
        <label><input type="checkbox" checked={options.unknownTrend} onChange={event => applyFilter({ ...options, unknownTrend: event.target.checked }, !event.target.checked)} />{message.missingData}</label></fieldset>
      <fieldset><legend>{message.signal}</legend>{checks('signals', signals)}
        <label><input type="checkbox" checked={options.unknownSignal} onChange={event => applyFilter({ ...options, unknownSignal: event.target.checked }, !event.target.checked)} />{message.missingData}</label></fieldset>
      <label className="sort-label">{message.sort}
        <select value={options.sort} onChange={event => onChange({ ...options, sort: event.target.value as Sort, direction: ['name', 'ticker'].includes(event.target.value) ? 'asc' : 'desc' })}>
          {(['name', 'ticker', 'difference', 'trend', 'signal'] as const).map(sort => <option key={sort} value={sort}>{message[sort]}</option>)}
        </select>
      </label>
      <label className="sort-label">{message.direction}<select value={options.direction} onChange={event => onChange({ ...options, direction: event.target.value as ListOptions['direction'] })}>
        <option value="asc">{message.asc}</option><option value="desc">{message.desc}</option>
      </select></label>
      <button className="reset-button" onClick={() => onChange(defaultOptions)}>{message.reset}</button>
    </div>
  </details>
}

function InstrumentList({ instruments, selected, options, onOptions, onSelect, message, language, demo, loading, historyLoading, error, onRetry, onDiscover }: {
  instruments: Instrument[]; selected: string | null; options: ListOptions; onOptions: (options: ListOptions) => void
  onSelect: (ticker: string, origin: HTMLButtonElement) => void; message: Messages; language: Language; demo: boolean
  loading: boolean; historyLoading: boolean; error: boolean; onRetry: () => void; onDiscover: () => void
}) {
  const rows = visibleInstruments(instruments, options, language)
  const periods = [10, 50, 200] as const
  const saved = instruments.some(instrument => instrument.collections.length)
  const smaNumber = new Intl.NumberFormat(language, { maximumFractionDigits: 2, minimumFractionDigits: 2 })
  const number = new Intl.NumberFormat(language, { style: 'percent', signDisplay: 'always', minimumFractionDigits: 1, maximumFractionDigits: 1 })
  return <>
    <div className="panel-heading">
      <h2>{message.myInstruments} <span className="instrument-count">{rows.length}</span>{demo && <span className="instrument-count">{message.demo}</span>}</h2>
      <FilterMenu options={options} onChange={onOptions} message={message} mode={demo ? 'demo' : 'connected'} />
    </div>
    <div className="list-scroll">
      <div className="instrument-table" role="table" aria-label={message.myInstruments}>
        <div className="table-heading instrument-grid" role="row">
          <span role="columnheader" className="identity-column">{message.instrument}</span>
          {periods.map(period => <span role="columnheader" className={`sma-column sma-${period}`} key={period}>vs SMA {period}</span>)}
          <span role="columnheader" className="trend-column">{message.trend}</span><span role="columnheader" className="signal-column">{message.signal}</span>
        </div>
        {rows.map(instrument => <div role="row" className={'instrument-row instrument-grid' + (selected === instrument.id ? ' selected-row' : '')} key={instrument.id}>
          <div role="cell" className="identity-column"><button className="instrument-select" aria-pressed={selected === instrument.id}
            onClick={event => onSelect(instrument.id, event.currentTarget)}>
            <span className="instrument-ticker">
              <strong>{instrument.ticker}</strong>
              {instrument.collections.map(collection => <span className={`membership ${collection}`} key={collection}>{message[collection]}</span>)}
            </span>
            {instrument.name && <span className="instrument-name">{instrument.name}</span>}
            <span className="instrument-meta">{[isShareClass(instrument.id) ? message.nav : instrument.exchange ?? instrument.mic, instrument.source, instrument.currency, instrument.type && message[instrument.type]].filter(Boolean).join(' · ')}</span>
            {isShareClass(instrument.id) && instrument.price !== undefined && <span className="instrument-meta">{smaNumber.format(instrument.price)} {instrument.currency} · {instrument.calculationDate}</span>}
            <HistoryWarning instrument={instrument} message={message} />
          </button></div>
          {periods.map(period => {
            const difference = period === 10 ? instrument.difference10 : period === 50 ? instrument.difference : instrument.difference200
            return <span role="cell" className={`sma-column sma-${period}`} key={period}>
              <span className={'difference' + ((difference ?? 0) > 0 ? ' positive' : (difference ?? 0) < 0 ? ' negative' : '')}>{difference === undefined ? <Missing message={message} /> : number.format(difference / 100)}</span>
            </span>
          })}
          <div role="cell" className="list-trend trend-column" title={instrument.calculationDate && ([10, 50, 200] as const).map(period => {
            const value = instrument[`sma${period}`]
            return `SMA ${period}: ${value === undefined ? message.missingData : smaNumber.format(value)}`
          }).join(" / ")}>
            <TrendLabel instrument={instrument} message={message} />
            <HistoryDate instrument={instrument} language={language} message={message} />
          </div>
          <span role="cell" className="signal-column"><SignalLabel instrument={instrument} message={message} /></span>
        </div>)}
      </div>
      {historyLoading && <p className="no-results" role="status">{message.historyLoading}</p>}
      {loading ? <p className="empty-state" role="status">{message.listLoading}</p> : error ? <div className="empty-state" role="alert"><p>{message.listError}</p><button className="reset-button" onClick={onRetry}>{message.retry}</button></div> : rows.length === 0 && <div className="empty-state"><h3>{saved ? message.filteredEmpty : message.empty}</h3>
        {saved ? <button className="reset-button" onClick={() => onOptions(defaultOptions)}>{message.reset}</button> : <><p>{message.emptyHint}</p><button className="reset-button" onClick={onDiscover}>{message.search}</button></>}
      </div>}
    </div>
  </>
}

function InstrumentDetail({ instrument, message, theme, language, expanded, onExpand, onClose, onCollection, backRef, saving, saveError, loading, error, onRetry, illustrative }: {
  instrument: Instrument; message: Messages; theme: Theme; language: Language; expanded: boolean
  onExpand: () => void; onClose: () => void; onCollection: (collection: Collection) => void
  backRef: React.RefObject<HTMLButtonElement | null>
  saving: boolean; saveError: boolean
  loading: boolean; error?: unknown; onRetry: () => void; illustrative: boolean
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
        <div className="summary-identity">
          <div>
            <h2>{[instrument.ticker, ...(instrument.aliases ?? [])].join(" / ")}</h2>
            <p>{instrument.name}</p>
            <small>{[isShareClass(instrument.id) ? message.nav : instrument.exchange ?? instrument.mic,
              instrument.source, instrument.currency, instrument.type && message[instrument.type],
              instrument.requiredPlan && `${message.plan}: ${instrument.requiredPlan}`].filter(Boolean).join(' · ')}</small>
            {instrument.isin && <small className="isin">ISIN {instrument.isin}</small>}
          </div>
          <div className="quote">{quote}{change !== undefined && <small className={change >= 0 ? 'positive' : 'negative'}>{new Intl.NumberFormat(language, { style: 'percent', signDisplay: 'always', maximumFractionDigits: 2 }).format(change)} {message.dailyChange}</small>}
            <HistoryDate instrument={instrument} language={language} message={message} />
            <HistoryWarning instrument={instrument} message={message} />
          </div></div>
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
      {loading ? <p role="status" className="no-results">{message.historyLoading}</p> : instrument.history ? <>
        <PriceChart history={instrument.history} missingSessions={instrument.missingSessions} metrics={instrument} theme={theme} message={message} language={language} illustrative={illustrative} source={instrument.source} nav={instrument.priceBasis === 'nav'} />
        {!illustrative && <p className="signal-rules">
          {instrument.priceBasis === 'nav' && message.navCoverage}
          {instrument.priceBasis === 'providerQuote' && message.quoteCoverage}
          {instrument.priceBasis === 'splitAndDividendAdjusted' && message.adjustedCoverage}
          {instrument.priceBasis === 'raw' && message.rawCoverage}
          {(!instrument.priceBasis || instrument.priceBasis === 'splitAdjusted') && message.historyCoverage}
          {' '}{instrument.sourceUrl && <a href={instrument.sourceUrl} target="_blank" rel="noopener noreferrer">{message.originalSource}</a>}
        </p>}
      </> : !error && <p className="no-results">{message.noHistory}</p>}
      {Boolean(error) && <div role="alert" className="no-results">
        <p>{!instrument.history && isShareClass(instrument.id) && error instanceof Error && error.message === 'unavailable' ? message.navUnavailable : errorText(error, message)}</p>
        <button className="reset-button" onClick={onRetry}>{message.retry}</button>
      </div>}
      {instrument.freshness !== 'stale' && instrument.freshness !== 'unverified' &&
        <p className="signal-rules">{instrument.strategy?.sessionDate && `${instrument.strategy.sessionDate} · `}{message[instrument.strategy?.rule ?? "signalPending"]}</p>}
    </div>
  </>
}

export function App({ initialLanguage, initialTheme, demo = false, initialDemo = demoInstruments, initialProvider: provider = null, onConfigure, onRemove, onSetup, onLanguageChange, onThemeChange, onReconnect }: {
  onReconnect?: () => void
  initialLanguage: Language; initialTheme: Theme; demo?: boolean; initialDemo?: Instrument[]; initialProvider?: EulerpoolSearch | null
  onConfigure?: (key: string) => Promise<void>; onRemove?: () => Promise<void>; onSetup?: () => void
  onLanguageChange?: (language: Language) => void; onThemeChange?: (theme: Theme) => void
}) {
  const [language, setLanguage] = useState(initialLanguage)
  const [theme, setTheme] = useState(initialTheme)
  const [discovered, setInstruments] = useState<Instrument[]>(demo ? initialDemo : [])
  const [saved, setSaved] = useState<SavedInstrument[]>([])
  const [listStatus, setListStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [listAttempt, setListAttempt] = useState(0)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState(false)
  const [searchVersion, setSearchVersion] = useState(0)
  const [options, setOptions] = useState(defaultOptions)
  const [selected, setSelected] = useState<string | null>(null)
  const [detailTicker, setDetailTicker] = useState<string | null>(null)
  const [expanded, setExpanded] = useState(false)
  const origin = useRef<HTMLButtonElement | null>(null)
  const backRef = useRef<HTMLButtonElement>(null)
  const searchRef = useRef<HTMLDivElement>(null)
  const restoreFocus = useRef(false)
  const metadataAttempts = useRef(new Set<string>())
  const message = messages[language]
  const mode = demo ? 'demo' : 'connected'
  const savedIds = useMemo(() => saved.map(item => item.id), [saved])
  const queue = useHistoryQueue(provider, savedIds, selected, searchVersion)
  const results = queue.results
  const baseInstruments = demo ? discovered : [
    ...saved.map(item => {
      const reference = fixtureListings.find(instrument => instrument.id === item.id)
      const listing = discovered.find(example => example.id === item.id)
      const instrument = {
        ...(!isShareClass(item.id) && listingIdentity(item.id).type ? listingIdentity(item.id) : undefined),
        ...listing,
        ...item,
        isin: item.isin ?? listing?.isin ?? shareClassIsin(item.id) ?? reference?.isin,
        source: item.source === 'Eulerpool' ? item.source : undefined,
      }
      return { ...instrument, name: instrument.name ?? reference?.name, exchange: instrument.exchange ?? reference?.exchange,
        currency: instrument.currency ?? reference?.currency, type: instrument.type ?? reference?.type }
    }),
    ...discovered.filter(item => !saved.some(instrument => instrument.id === item.id)),
  ]
  const instruments = baseInstruments.map(instrument => {
    const result = results[instrument.id]
    const history = result?.history
    if (!history) return instrument
    const metrics = calculateTrend(history.prices, history.missingSessions)
    let historyStatus: Instrument['historyStatus']
    if (result.refreshing) historyStatus = 'refreshing'
    else if (history.refreshError || provider?.connectionError) historyStatus = 'failed'
    return {
      ...instrument, currency: history.currency, source: history.source, sourceUrl: history.sourceUrl,
      priceBasis: history.priceBasis, historyStatus, history: history.prices, missingSessions: history.missingSessions,
      ...metrics, freshness: history.freshness, strategy: history.freshness === 'current' ? calculateSignal(metrics) : undefined,
    }
  })
  const detail = instruments.find(instrument => instrument.id === detailTicker)
  const currentResponse = selected ? results[selected] : undefined
  function retrySelected() { if (selected) queue.retry(selected) }

  useEffect(() => {
    if (demo) return
    setListStatus('loading')
    const subscription = liveQuery(() => collectionDatabase.instruments.toArray()).subscribe({
      next: items => { setSaved(items); setListStatus('ready') },
      error: () => setListStatus('error'),
    })
    return () => subscription.unsubscribe()
  }, [demo, listAttempt])

  useEffect(() => { metadataAttempts.current.clear() }, [provider])
  useEffect(() => {
    if (demo || listStatus !== 'ready') return
    const controller = new AbortController()
    const attempted = metadataAttempts.current
    async function restoreNames() {
      const references: InstrumentMetadata[] = []
      for (const item of saved.filter(item => !item.name)) {
        const known = fixtureListings.find(reference => reference.id === item.id)
        if (known?.name) { references.push(known); continue }
        if (!provider || attempted.has(item.id)) continue
        attempted.add(item.id)
        try {
          const reference = await provider.resolveInstrument(item.id, controller.signal)
          if (reference?.name) references.push(reference)
        } catch {
          if (controller.signal.aborted) { attempted.delete(item.id); return }
        }
      }
      if (!controller.signal.aborted && references.length) await restoreSavedMetadata(references)
    }
    void restoreNames().catch(() => { /* Keep saved membership available if metadata storage fails. */ })
    return () => controller.abort()
  }, [demo, listStatus, provider, saved])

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
    if (ticker !== selected) track('chart_opened', mode)
    const instrument = baseInstruments.find(item => item.id === ticker)
    if (!demo && instrument) setInstruments(current => current.some(item => item.id === ticker) ? current : [...current, { ...instrument, collections: [] }])
    setSaveError(false)
    restoreFocus.current = false
    origin.current = button ?? null
    setSelected(ticker)
    setDetailTicker(ticker)
  }

  function selectResult(metadata: InstrumentMetadata) {
    if (!demo && metadata.isin && saved.some(item => item.id === metadata.id && !item.isin)) {
      void restoreSavedMetadata([metadata]).catch(() => { /* Keep the selected metadata in memory. */ })
    }
    setInstruments(current => {
      const existing = current.find(item => item.id === metadata.id)
      if (!provider && existing) return current
      const next = { ...metadata, collections: existing?.collections ?? [] }
      return existing ? current.map(item => item.id === metadata.id ? next : item) : [...current, next]
    })
    select(metadata.id)
  }

  const clearProviderData = useCallback(() => {
    setSearchVersion(value => value + 1)
    setInstruments(current => current.flatMap(item => {
      const fixture = demo ? demoInstruments.find(example => example.id === item.id) : undefined
      if (fixture && !provider) return [{ ...fixture, collections: item.collections }]
      if (fixture) return [{ id: fixture.id, ticker: fixture.ticker, mic: fixture.mic, name: fixture.name,
        exchange: fixture.exchange, currency: fixture.currency, type: fixture.type, collections: item.collections }]
      return item.collections.length ? [{ id: item.id, ticker: item.ticker, mic: item.mic, collections: item.collections }] : []
    }))
    close()
  }, [provider, demo])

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
      try {
        if (await toggleMembership(detail, collection)) track('instrument_added', mode)
      }
      catch { setSaveError(true) }
      finally { setSaving(false) }
      return
    }
    if (!detail.collections.includes(collection)) track('instrument_added', mode)
    setInstruments(current => current.map(instrument => instrument.id !== detailTicker ? instrument : {
      ...instrument,
      collections: instrument.collections.includes(collection)
        ? instrument.collections.filter(item => item !== collection) : [...instrument.collections, collection],
    }))
  }

  return <main data-theme={theme} className="app">
    <header className="app-header">
      <div className="brand">
        {provider ? <h1><button type="button" className="brand-refresh" onClick={queue.refreshAll}
          disabled={queue.busy || (!demo && listStatus !== 'ready')} aria-busy={queue.busy} aria-label={message.refreshPrices} title={message.refreshPrices}>
          <img src="./monkey.svg" alt="" className="brand-mark" />
          <span>trmonkey<span className="brand-subtitle" role="status">{queue.busy ? message.refreshing : message.tagline}</span></span>
        </button></h1> : <>
          <img src="./monkey.svg" alt="" className="brand-mark" />
          <div><h1>trmonkey</h1><p>{message.tagline}</p></div>
        </>}
      </div>
      <div className="header-search" ref={searchRef}><Search key={searchVersion} instruments={instruments} source={provider ?? fixtureSearch} message={message} onSelect={selectResult} mode={mode} /></div>
      <div className="settings">
        <UserMenu message={message} theme={theme} language={language} onTheme={next => {
          setTheme(next)
          saveTheme(next)
          onThemeChange?.(next)
        }} onLanguage={next => { setLanguage(next); onLanguageChange?.(next) }} provider={provider} onConfigure={onConfigure} onRemove={onRemove} onSetup={onSetup} onInvalidate={clearProviderData} />
      </div>
    </header>
    {provider?.connectionError && <div className="demo-notice" role="alert">
      <span>{provider.connectionError.code === 'rateLimited' ? message.quotaConnection : errorText(provider.connectionError, message)}</span>
      <button className="reset-button" onClick={onReconnect}>{message.retry}</button>
    </div>}
    {demo && onSetup && <div className="demo-notice" role="status"><span>{message.demoWarning}</span><button className="reset-button" onClick={onSetup}>{message.configureKey}</button></div>}
    <div className={'workspace' + (selected ? ' has-detail' : '') + (expanded ? ' expanded' : '')}>
      <section className="panel list-panel" aria-label={message.myInstruments}>
        <InstrumentList instruments={instruments} selected={detailTicker} options={options} onOptions={setOptions} onSelect={select} message={message} language={language} demo={demo && !provider}
          historyLoading={queue.loading} loading={!demo && listStatus === 'loading'} error={!demo && listStatus === 'error'} onRetry={() => setListAttempt(value => value + 1)} onDiscover={() => searchRef.current?.querySelector('input')?.focus()} />
      </section>
      <section className="panel detail-panel" inert={!selected} aria-hidden={!selected}>
        {detail && <InstrumentDetail key={detail.id} instrument={detail} message={message} language={language} theme={theme} expanded={expanded}
          loading={Boolean(provider && !currentResponse)} error={currentResponse?.error ?? (provider?.connectionError || currentResponse?.refreshing ? undefined : currentResponse?.history?.refreshError)} onRetry={retrySelected} illustrative={demo && !provider}
          onExpand={() => setExpanded(value => !value)} onClose={close} onCollection={toggleCollection} backRef={backRef} saving={saving || (!demo && listStatus !== 'ready')} saveError={saveError} />}
      </section>
    </div>
    <footer className="app-footer">
      <About message={message} />
      {provider && <a className="attribution" href="https://eulerpool.com/" target="_blank" rel="noopener noreferrer">{message.attribution}</a>}
    </footer>
  </main>
}
