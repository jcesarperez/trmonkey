import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { App } from './App'

test('renders the TRMonkey greeting', () => {
  expect(renderToStaticMarkup(<App />)).toContain('Hola, TRMonkey')
})
