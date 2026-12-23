import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { ConnectionApp } from './ConnectionApp'
import type { Language } from './messages'
import { applyTheme, getInitialTheme } from './theme'
import './styles.css'

const initialTheme = getInitialTheme()
applyTheme(initialTheme)
let initialLanguage: Language = navigator.language.toLowerCase().startsWith('es') ? 'es' : 'en'
try {
  const savedLanguage = localStorage.getItem('trmonkey-language')
  if (savedLanguage === 'en' || savedLanguage === 'es') initialLanguage = savedLanguage
} catch { /* The browser language is still available. */ }
const preview = import.meta.env.DEV && new URLSearchParams(location.search).has('demo')

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {preview ? <App initialLanguage={initialLanguage} initialTheme={initialTheme} demo /> : <ConnectionApp initialLanguage={initialLanguage} initialTheme={initialTheme} />}
  </StrictMode>,
)
