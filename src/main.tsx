import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles.css'

function App() {
  return (
    <main className="min-h-screen grid place-items-center bg-[#14251e] p-8 text-white">
      <h1 className="text-center text-4xl font-semibold">Hola, TRMonkey</h1>
    </main>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
