import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { App } from './App'
import { defaultOptions, demoInstruments, visibleInstruments } from './instruments'

test('renders the English list-first shell', () => {
  const markup = renderToStaticMarkup(<App initialLanguage="en" initialTheme="light" />)
  expect(markup).toContain('Your trend radar')
  expect(markup).toContain('My instruments')
  expect(markup).toContain('vs SMA 50')
  expect(markup).toContain('Portfolio · Watchlist')
  expect(markup).toContain('class="difference positive"')
  expect(markup).toContain('class="difference negative"')
  expect(markup).not.toContain('has-detail')
})

test('renders the Spanish shell and localized accessibility labels', () => {
  const markup = renderToStaticMarkup(<App initialLanguage="es" initialTheme="dark" />)
  expect(markup).toContain('Tu radar de tendencias')
  expect(markup).toContain('Mis instrumentos')
  expect(markup).toContain('Buscar instrumentos')
  expect(markup).toContain('Filtros y orden')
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
  expect(all.filter(instrument => instrument.ticker === 'NVDA')).toHaveLength(1)
  const filtered = visibleInstruments(demoInstruments, { ...defaultOptions, collections: ['portfolio'], sort: 'difference' })
  expect(filtered.every(instrument => instrument.collections.includes('portfolio'))).toBe(true)
  expect(filtered.map(instrument => instrument.difference)).toEqual(filtered.map(instrument => instrument.difference).sort((a, b) => b - a))
})
