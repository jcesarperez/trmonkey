import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { applyTheme, getInitialTheme } from './theme'
import './styles.css'

const initialTheme = getInitialTheme()
applyTheme(initialTheme)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App initialLanguage={navigator.language.toLowerCase().startsWith('es') ? 'es' : 'en'} initialTheme={initialTheme} />
  </StrictMode>,
)
