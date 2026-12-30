import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { ConnectionApp } from './ConnectionApp'
import { startAnalytics } from './analytics'
import { demoInstruments, type Instrument } from './instruments'
import type { Language } from './messages'
import { applyTheme, getInitialTheme } from './theme'
import './styles.css'

startAnalytics()
const initialTheme = getInitialTheme()
applyTheme(initialTheme)
let initialLanguage: Language = navigator.language.toLowerCase().startsWith('es') ? 'es' : 'en'
try {
  const savedLanguage = localStorage.getItem('trmonkey-language')
  if (savedLanguage === 'en' || savedLanguage === 'es') initialLanguage = savedLanguage
} catch { /* The browser language is still available. */ }
const preview = import.meta.env.DEV ? new URLSearchParams(location.search).get('demo') : null
const historyPreview = preview === 'history' ? demoInstruments.flatMap((instrument): Instrument[] => {
  const historical = { ...instrument, strategy: undefined, freshness: 'stale' as const }
  if (instrument.priceBasis === 'nav') return [{ ...historical, freshness: 'unverified' }]
  if (instrument.ticker === 'XNAS') return [historical]
  if (instrument.ticker === 'AAPL') return [{ ...historical, historyStatus: 'refreshing' }]
  if (instrument.ticker === 'NVDA') return [{ ...historical, historyStatus: 'failed' }]
  return []
}) : undefined

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {preview !== null ? <App initialLanguage={initialLanguage} initialTheme={initialTheme} demo initialDemo={historyPreview} /> : <ConnectionApp initialLanguage={initialLanguage} initialTheme={initialTheme} />}
  </StrictMode>,
)
