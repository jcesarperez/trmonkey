import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { App } from './App'

test('renders the English greeting', () => {
  expect(renderToStaticMarkup(<App initialLanguage="en" initialTheme="light" />)).toContain('Hello, TRMonkey')
})

test('renders the Spanish greeting', () => {
  expect(renderToStaticMarkup(<App initialLanguage="es" initialTheme="dark" />)).toContain('Hola, TRMonkey')
})

test('renders the selected theme and translated options', () => {
  const markup = renderToStaticMarkup(<App initialLanguage="es" initialTheme="dark" />)

  expect(markup).toContain('data-theme="dark"')
  expect(markup).toContain('value="dark" selected="">Oscuro')
  expect(markup).toContain('Claro')
})
