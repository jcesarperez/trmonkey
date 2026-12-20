import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import './styles.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App initialLanguage={navigator.language.toLowerCase().startsWith('es') ? 'es' : 'en'} />
  </StrictMode>,
)
