import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { applyTheme, saveTheme, type Theme } from './theme'
import { demoInstruments, defaultOptions, visibleInstruments, trends, signals, type Instrument, type Collection, type ListOptions, type Sort } from './instruments'
import { messages, type Language, type Messages } from './messages'
import { PriceChart } from './PriceChart'

export type { Language } from './messages'

function Membership({ instrument, message }: { instrument: Instrument; message: Messages }) {
  return <span className="membership">{instrument.collections.map(collection => message[collection]).join(' · ')}</span>
}

function TrendLabel({ instrument, message }: { instrument: Instrument; message: Messages }) {
  return <span className="trend-label"><i className={'trend-dot ' + instrument.trend} />{message[instrument.trend]}</span>
}

function UserMenu({ message, theme, language, onTheme, onLanguage }: {
  message: Messages; theme: Theme; language: Language
  onTheme: (theme: Theme) => void; onLanguage: (language: Language) => void
}) {
  const menu = useRef<HTMLDetailsElement>(null)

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
    </div>
  </details>
}

function Search({ instruments, message, onSelect }: { instruments: Instrument[]; message: Messages; onSelect: (ticker: string) => void }) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const results = instruments.filter(instrument =>
    (instrument.ticker + ' ' + instrument.name).toLowerCase().includes(query.trim().toLowerCase()),
  ).slice(0, 8)
  const shown = open && query.trim().length > 0

  function select(ticker: string) {
    onSelect(ticker)
    setQuery('')
    setOpen(false)
    setActive(-1)
  }

  function handleKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') {
      setOpen(false)
      return
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      setOpen(true)
      setActive(index => event.key === 'ArrowDown' ? Math.min(index + 1, results.length - 1) : Math.max(index - 1, 0))
    } else if (event.key === 'Enter' && shown && results[active >= 0 ? active : 0]) {
      event.preventDefault()
      select(results[active >= 0 ? active : 0].ticker)
    }
  }

  return <div className="search" onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
  }}>
    <span className="search-icon" aria-hidden="true" />
    <input role="combobox" aria-label={message.search} aria-expanded={shown} aria-controls="search-results"
      aria-autocomplete="list" aria-activedescendant={shown && active >= 0 ? 'result-' + results[active]?.ticker : undefined}
      placeholder={message.searchPlaceholder} value={query} onFocus={() => setOpen(true)}
      onChange={event => { setQuery(event.target.value); setOpen(true); setActive(-1) }} onKeyDown={handleKey} />
    {shown && <div className="search-dropdown" id="search-results" role="listbox" aria-label={message.search}>
      {results.length === 0 && <p className="no-results">{message.noResults}</p>}
      {results.map((instrument, index) => <button key={instrument.ticker} id={'result-' + instrument.ticker} role="option"
        aria-selected={index === active} className={index === active ? 'active-result' : ''} onClick={() => select(instrument.ticker)}>
        <span className="search-identity"><strong>{instrument.ticker}</strong><span>{instrument.name}</span></span>
        <span className="search-meta">{instrument.exchange} · {instrument.currency} · {message[instrument.type]}<Membership instrument={instrument} message={message} /></span>
      </button>)}
    </div>}
  </div>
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

function InstrumentList({ instruments, selected, options, onOptions, onSelect, message, language }: {
  instruments: Instrument[]; selected: string | null; options: ListOptions; onOptions: (options: ListOptions) => void
  onSelect: (ticker: string, origin: HTMLButtonElement) => void; message: Messages; language: Language
}) {
  const rows = visibleInstruments(instruments, options)
  const saved = instruments.some(instrument => instrument.collections.length)
  const number = new Intl.NumberFormat(language, { signDisplay: 'always', minimumFractionDigits: 1, maximumFractionDigits: 1 })
  return <>
    <div className="panel-heading">
      <h2>{message.myInstruments} <span className="instrument-count">{rows.length}</span></h2>
      <FilterMenu options={options} onChange={onOptions} message={message} />
    </div>
    <div className="list-scroll">
      <div className="instrument-table" role="table" aria-label={message.myInstruments}>
        <div className="table-heading instrument-grid" role="row">
          <span role="columnheader">{message.instrument}</span><span role="columnheader">{message.difference}</span>
          <span role="columnheader">{message.trend}</span><span role="columnheader">{message.signal}</span>
        </div>
        {rows.map(instrument => <div role="row" className={'instrument-row instrument-grid' + (selected === instrument.ticker ? ' selected-row' : '')} key={instrument.ticker}>
          <div role="cell"><button className="instrument-select" aria-pressed={selected === instrument.ticker}
            onClick={event => onSelect(instrument.ticker, event.currentTarget)}>
            <strong>{instrument.ticker}</strong><span className="instrument-name">{instrument.name}</span>
            <Membership instrument={instrument} message={message} />
          </button></div>
          <span role="cell" className={'difference' + (instrument.difference > 0 ? ' positive' : instrument.difference < 0 ? ' negative' : '')}>{number.format(instrument.difference)}%</span>
          <span role="cell"><TrendLabel instrument={instrument} message={message} /></span>
          <span role="cell"><span className="signal-label">{message[instrument.signal]}</span></span>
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
  const quote = new Intl.NumberFormat(language, { style: 'currency', currency: instrument.currency }).format(instrument.price)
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
        <div className="summary-identity"><div><h2>{instrument.ticker}</h2><p>{instrument.name}</p><small>{instrument.exchange} · {instrument.currency} · {message[instrument.type]}</small></div>
          <div className="quote">{quote}</div></div>
        <div className="summary-bottom">
          <div className="summary-status"><div><small>{message.trend}</small><TrendLabel instrument={instrument} message={message} /></div>
            <div><small>{message.signal}</small><span className="signal-label">{message[instrument.signal]}</span></div></div>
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
      <PriceChart instrument={instrument} theme={theme} message={message} language={language} />
      <p className="signal-rules">{message.rules}</p>
    </div>
  </>
}

export function App({ initialLanguage, initialTheme }: { initialLanguage: Language; initialTheme: Theme }) {
  const [language, setLanguage] = useState(initialLanguage)
  const [theme, setTheme] = useState(initialTheme)
  const [instruments, setInstruments] = useState(demoInstruments)
  const [options, setOptions] = useState(defaultOptions)
  const [selected, setSelected] = useState<string | null>(null)
  const [detailTicker, setDetailTicker] = useState<string | null>(null)
  const [expanded, setExpanded] = useState(false)
  const origin = useRef<HTMLButtonElement | null>(null)
  const backRef = useRef<HTMLButtonElement>(null)
  const searchRef = useRef<HTMLDivElement>(null)
  const restoreFocus = useRef(false)
  const message = messages[language]
  const detail = instruments.find(instrument => instrument.ticker === detailTicker)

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

  function close() {
    restoreFocus.current = true
    setSelected(null)
    setExpanded(false)
  }

  function toggleCollection(collection: Collection) {
    setInstruments(current => current.map(instrument => instrument.ticker !== detailTicker ? instrument : {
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
      <div className="header-search" ref={searchRef}><Search instruments={instruments} message={message} onSelect={select} /></div>
      <div className="settings">
        <UserMenu message={message} theme={theme} language={language} onTheme={next => {
          setTheme(next)
          saveTheme(next)
        }} onLanguage={setLanguage} />
      </div>
    </header>
    <div className={'workspace' + (selected ? ' has-detail' : '') + (expanded ? ' expanded' : '')}>
      <section className="panel list-panel" aria-label={message.myInstruments}>
        <InstrumentList instruments={instruments} selected={selected} options={options} onOptions={setOptions} onSelect={select} message={message} language={language} />
      </section>
      <section className="panel detail-panel" inert={!selected} aria-hidden={!selected}>
        {detail && <InstrumentDetail instrument={detail} message={message} language={language} theme={theme} expanded={expanded}
          onExpand={() => setExpanded(value => !value)} onClose={close} onCollection={toggleCollection} backRef={backRef} />}
      </section>
    </div>
  </main>
}
