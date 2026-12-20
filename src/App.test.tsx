import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { App } from './App'

test('renders the English greeting', () => {
  expect(renderToStaticMarkup(<App initialLanguage="en" />)).toContain('Hello, TRMonkey')
})

test('renders the Spanish greeting', () => {
  expect(renderToStaticMarkup(<App initialLanguage="es" />)).toContain('Hola, TRMonkey')
})
