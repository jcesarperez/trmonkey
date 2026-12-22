import { useEffect, useRef, useState } from 'react'
import { applyTheme, saveTheme, type Theme } from './theme'
import { demoInstruments, defaultOptions, visibleInstruments, trends, signals, type Instrument, type Collection, type ListOptions, type Sort } from './instruments'
import { messages, type Language, type Messages } from './messages'
import { PriceChart } from './PriceChart'
import { Search, errorText } from './Search'
import { fixtureSearch, TwelveDataSearch } from './instrumentSearch'
import type { InstrumentMetadata } from './marketData'
import type { DemoInstrument } from './instruments'

export type { Language } from './messages'

function Membership({ instrument, message }: { instrument: Instrument; message: Messages }) {
  return <span className="membership">{instrument.collections.map(collection => message[collection]).join(' · ')}</span>
}

function TrendLabel({ instrument, message }: { instrument: Instrument; message: Messages }) {
  if (!instrument.trend) return <span>—</span>
  return <span className="trend-label"><i className={'trend-dot ' + instrument.trend} />{message[instrument.trend]}</span>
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
      <fieldset><legend>{message.trend}</legend>{checks('trends', trends)}</fieldset>
      <fieldset><legend>{message.signal}</legend>{checks('signals', signals)}</fieldset>
      <label className="sort-label">{message.sort}
        <select value={options.sort} onChange={event => onChange({ ...options, sort: event.target.value as Sort })}>
          {(['default', 'ticker', 'difference', 'trend', 'signal'] as const).map(sort => <option key={sort} value={sort}>{message[sort]}</option>)}
        </select>
      </label>
      <button className="reset-button" onClick={() => onChange(defaultOptions)}>{message.reset}</button>
    </div>
  </details>
}

function InstrumentList({ instruments, selected, options, onOptions, onSelect, message, language, demo }: {
  instruments: Instrument[]; selected: string | null; options: ListOptions; onOptions: (options: ListOptions) => void
  onSelect: (ticker: string, origin: HTMLButtonElement) => void; message: Messages; language: Language; demo: boolean
}) {
  const rows = visibleInstruments(instruments, options)
  const saved = instruments.some(instrument => instrument.collections.length)
  const number = new Intl.NumberFormat(language, { signDisplay: 'always', minimumFractionDigits: 1, maximumFractionDigits: 1 })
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
            <strong>{instrument.ticker}</strong><span className="instrument-name">{instrument.name}</span>
            <Membership instrument={instrument} message={message} />
          </button></div>
          <span role="cell" className={'difference' + ((instrument.difference ?? 0) > 0 ? ' positive' : (instrument.difference ?? 0) < 0 ? ' negative' : '')}>{instrument.difference === undefined ? '—' : number.format(instrument.difference) + '%'}</span>
          <span role="cell"><TrendLabel instrument={instrument} message={message} /></span>
          <span role="cell"><span className="signal-label">{instrument.signal ? message[instrument.signal] : '—'}</span></span>
        </div>)}
      </div>
      {rows.length === 0 && <div className="empty-state"><h3>{saved ? message.filteredEmpty : message.empty}</h3>
        {saved ? <button className="reset-button" onClick={() => onOptions(defaultOptions)}>{message.reset}</button> : <p>{message.emptyHint}</p>}
      </div>}
    </div>
  </>
}

function InstrumentDetail({ instrument, message, theme, language, expanded, onExpand, onClose, onCollection, backRef }: {
  instrument: Instrument; message: Messages; theme: Theme; language: Language; expanded: boolean
  onExpand: () => void; onClose: () => void; onCollection: (collection: Collection) => void
  backRef: React.RefObject<HTMLButtonElement | null>
}) {
  const quote = instrument.price !== undefined && instrument.currency ? new Intl.NumberFormat(language, { style: 'currency', currency: instrument.currency }).format(instrument.price) : '—'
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
        <div className="summary-identity"><div><h2>{instrument.ticker}</h2><p>{instrument.name}</p><small>{[instrument.exchange ?? instrument.mic, instrument.currency, instrument.type && message[instrument.type]].filter(Boolean).join(' · ')}</small></div>
          <div className="quote">{quote}</div></div>
        <div className="summary-bottom">
          <div className="summary-status"><div><small>{message.trend}</small><TrendLabel instrument={instrument} message={message} /></div>
            <div><small>{message.signal}</small><span className="signal-label">{instrument.signal ? message[instrument.signal] : '—'}</span></div></div>
          <div className="collection-actions">
            {(['portfolio', 'watchlist'] as const).map(collection => {
              const included = instrument.collections.includes(collection)
              return <button key={collection} aria-pressed={included} aria-label={(included ? message.remove : message.add) + ' ' + message[collection]}
                className={included ? 'collection-button included' : 'collection-button'} onClick={() => onCollection(collection)}>
                <span aria-hidden="true">{included ? '✓' : '+'}</span> {message[collection]}
              </button>
            })}
          </div>
        </div>
      </section>
      {instrument.price !== undefined ? <PriceChart instrument={instrument as DemoInstrument} theme={theme} message={message} language={language} /> : <p className="no-results">{message.noHistory}</p>}
      <p className="signal-rules">{message.rules}</p>
    </div>
  </>
}

export function App({ initialLanguage, initialTheme }: { initialLanguage: Language; initialTheme: Theme }) {
  const [language, setLanguage] = useState(initialLanguage)
  const [theme, setTheme] = useState(initialTheme)
  const [instruments, setInstruments] = useState<Instrument[]>(demoInstruments)
  const [provider, setProvider] = useState<TwelveDataSearch | null>(null)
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
  const detail = instruments.find(instrument => instrument.id === detailTicker)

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
    restoreFocus.current = false
    origin.current = button ?? null
    setSelected(ticker)
    setDetailTicker(ticker)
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
    setSearchVersion(value => value + 1)
    setInstruments(current => current.flatMap(item => {
      const fixture = demoInstruments.find(example => example.id === item.id)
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

  function toggleCollection(collection: Collection) {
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
        <InstrumentList instruments={instruments} selected={selected} options={options} onOptions={setOptions} onSelect={select} message={message} language={language} demo={!provider} />
      </section>
      <section className="panel detail-panel" inert={!selected} aria-hidden={!selected}>
        {detail && <InstrumentDetail instrument={detail} message={message} language={language} theme={theme} expanded={expanded}
          onExpand={() => setExpanded(value => !value)} onClose={close} onCollection={toggleCollection} backRef={backRef} />}
      </section>
    </div>
  </main>
}
