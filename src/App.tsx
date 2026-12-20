import { useEffect, useState } from 'react'
import { applyTheme, saveTheme, type Theme } from './theme'

export type Language = 'en' | 'es'

const messages = {
  en: { greeting: 'Hello, TRMonkey', language: 'Language', theme: 'Theme', light: 'Light', dark: 'Dark' },
  es: { greeting: 'Hola, TRMonkey', language: 'Idioma', theme: 'Tema', light: 'Claro', dark: 'Oscuro' },
}

export function App({ initialLanguage, initialTheme }: { initialLanguage: Language; initialTheme: Theme }) {
  const [language, setLanguage] = useState(initialLanguage)
  const [theme, setTheme] = useState(initialTheme)
  const message = messages[language]

  useEffect(() => {
    document.documentElement.lang = language
  }, [language])

  useEffect(() => {
    applyTheme(theme)
  }, [theme])

  return (
    <main data-theme={theme} className="relative min-h-screen grid place-items-center bg-[var(--surface)] p-8 text-[var(--foreground)]">
      <header className="absolute top-6 right-6 flex flex-wrap justify-end gap-4 text-sm">
        <label className="flex items-center gap-2">
          {message.language}
          <select
            className="rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-1"
            value={language}
            onChange={(event) => setLanguage(event.target.value as Language)}
          >
            <option value="en" lang="en">English</option>
            <option value="es" lang="es">Español</option>
          </select>
        </label>
        <label className="flex items-center gap-2">
          {message.theme}
          <select
            className="rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-1"
            value={theme}
            onChange={(event) => {
              const nextTheme = event.target.value as Theme
              setTheme(nextTheme)
              saveTheme(nextTheme)
            }}
          >
            <option value="light">{message.light}</option>
            <option value="dark">{message.dark}</option>
          </select>
        </label>
      </header>
      <h1 className="text-center text-4xl font-semibold">{message.greeting}</h1>
    </main>
  )
}
