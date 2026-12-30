import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { App } from './App'
import { defaultOptions, demoInstruments, visibleInstruments, trends, type Instrument } from './instruments'
import { calculateTrend, distanceFromSma50, movingAverage } from './trendMetrics'
import { messages } from './messages'

test('renders the English list-first shell', () => {
  const markup = renderToStaticMarkup(<App initialLanguage="en" initialTheme="light" demo />)
  expect(markup).toContain('Your trend radar')
  expect(markup).toContain('My instruments')
  const headers = [...markup.matchAll(/role="columnheader"[^>]*>([^<]+)<\/span>/g)].map(match => match[1])
  expect(headers).toEqual(['Instrument', 'vs SMA 10', 'vs SMA 50', 'vs SMA 200', 'Trend', 'Signal'])
  expect(markup).toContain('<span class="membership portfolio">Portfolio</span><span class="membership watchlist">Watchlist</span>')
  expect(markup).toContain('class="difference positive"')
  expect(markup).toContain('class="difference negative"')
  expect(markup).not.toContain('has-detail')
})

test('real workspace starts without illustrative instruments', () => {
  const markup = renderToStaticMarkup(<App initialLanguage="en" initialTheme="light" />)
  expect(markup).toContain('Loading saved instruments')
  expect(markup).not.toContain('NVDA')
  expect(markup).not.toContain('Illustrative data')
})

test('renders the Spanish shell and localized accessibility labels', () => {
  const markup = renderToStaticMarkup(<App initialLanguage="es" initialTheme="dark" demo />)
  expect(markup).toContain('Tu radar de tendencias')
  expect(markup).toContain('Mis instrumentos')
  expect(markup).toContain('Buscar instrumentos')
  expect(markup).toContain('Filtros y orden')
  expect(markup).toContain('<span class="membership portfolio">Cartera</span><span class="membership watchlist">Seguimiento</span>')
})

test.each(['en', 'es'] as const)('explains refresh and unavailable signals in About (%s)', language => {
  const markup = renderToStaticMarkup(<App initialLanguage={language} initialTheme="light" demo />)
  expect(markup).toContain(messages[language].aboutRefresh)
  expect(markup).toContain(messages[language].aboutSma)
  expect(markup).toContain(messages[language].aboutMissing)
})

test('renders the selected theme and translated options', () => {
  const markup = renderToStaticMarkup(<App initialLanguage="es" initialTheme="dark" />)
  expect(markup).toContain('data-theme="dark"')
  expect(markup).toContain('class="user-menu"')
  expect(markup).toContain('aria-label="Menú de usuario"')
  expect(markup).toContain('value="dark" selected="">Oscuro')
  expect(markup).toContain('Claro')
})

test('filters and sorts the unified illustrative list without duplicating instruments', () => {
  const all = visibleInstruments(demoInstruments, defaultOptions)
  expect(all.length).toBeGreaterThanOrEqual(20)
  expect(new Set(all.map(instrument => instrument.trend))).toEqual(new Set(trends))
  expect(all.filter(instrument => instrument.ticker === 'NVDA')).toHaveLength(1)
  const sample = all.filter(item => ['AAPL', 'ADBE', 'XNAS'].includes(item.ticker))
  expect(sample.map(item => item.ticker)).toEqual(['AAPL', 'ADBE', 'XNAS'])
  expect(visibleInstruments(sample, { ...defaultOptions, sort: 'name' }).map(item => item.ticker)).toEqual(['ADBE', 'AAPL', 'XNAS'])
  const filtered = visibleInstruments(demoInstruments, { ...defaultOptions, collections: ['portfolio'], sort: 'difference', direction: 'desc' })
  expect(filtered.every(instrument => instrument.collections.includes('portfolio'))).toBe(true)
  expect(filtered.map(instrument => instrument.difference)).toEqual(filtered.map(instrument => instrument.difference).sort((a, b) => b - a))
})

test('sorts distance and trend both ways, leaving missing values last', () => {
  const missing: Instrument = { id: 'XNYS:NEW', ticker: 'NEW', mic: 'XNYS', collections: ['portfolio' as const] }
  const instruments = [...demoInstruments, missing]
  const ascending = visibleInstruments(instruments, { ...defaultOptions, sort: 'difference', direction: 'asc' })
  expect(ascending[0].ticker).toBe('AMD')
  expect(ascending.at(-1)?.id).toBe(missing.id)
  const descending = visibleInstruments(instruments, { ...defaultOptions, sort: 'trend', direction: 'desc' })
  expect(descending[0].ticker).toBe('NVDA')
  const reversed = visibleInstruments(instruments, { ...defaultOptions, sort: 'trend', direction: 'asc' })
  expect(reversed[0].trend).toBe('strongBearish')
  expect(reversed.at(-1)?.id).toBe(missing.id)
  expect(visibleInstruments(instruments, { ...defaultOptions, unknownTrend: false })).not.toContain(missing)
})

test('calculates the distance from the same 50-session series displayed by the chart', () => {
  const history = demoInstruments[0].history
  const sma = history.slice(-50).reduce((sum, session) => sum + session.close, 0) / 50
  expect(movingAverage(history, 50).at(-1)).toBeCloseTo(sma)
  expect(distanceFromSma50(history)).toBeCloseTo(100 * (history.at(-1)!.close / sma - 1))
  const metrics = calculateTrend(history)
  expect(metrics.difference10).toBeCloseTo(100 * (history.at(-1)!.close / movingAverage(history, 10).at(-1)! - 1))
  expect(metrics.difference200).toBeCloseTo(100 * (history.at(-1)!.close / movingAverage(history, 200).at(-1)! - 1))
  expect(calculateTrend(history.slice(-49)).difference10).toBeDefined()
  expect(calculateTrend(history.slice(-49)).difference200).toBeUndefined()
  expect(distanceFromSma50(history.slice(-49))).toBeUndefined()
  expect(distanceFromSma50([...history.slice(-49), { ...history.at(-1)!, close: 0 }])).toBeUndefined()
})

test('filters and sorts calculated signals, keeping unavailable signals last', () => {
  const missing: Instrument = { id: 'XNYS:NEW', ticker: 'NEW', mic: 'XNYS', collections: ['portfolio'] }
  const instruments = [...demoInstruments, missing]
  const bought = visibleInstruments(instruments, { ...defaultOptions, signals: ['buy'], unknownSignal: false })
  expect(bought.length).toBeGreaterThan(0)
  expect(bought.every(instrument => instrument.strategy?.signal === 'buy')).toBe(true)
  for (const direction of ['asc', 'desc'] as const) {
    const sorted = visibleInstruments(instruments, { ...defaultOptions, sort: 'signal', direction })
    expect(sorted[0].strategy?.signal).toBe(direction === 'asc' ? 'sell' : 'buy')
    expect(sorted.at(-1)).toBe(missing)
  }
  expect(visibleInstruments(instruments, { ...defaultOptions, signals: [] })).toEqual([missing])
})
