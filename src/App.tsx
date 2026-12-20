import { useEffect, useState } from 'react'

export type Language = 'en' | 'es'

const messages = {
  en: { greeting: 'Hello, TRMonkey', language: 'Language' },
  es: { greeting: 'Hola, TRMonkey', language: 'Idioma' },
}

export function App({ initialLanguage }: { initialLanguage: Language }) {
  const [language, setLanguage] = useState(initialLanguage)
  const message = messages[language]

  useEffect(() => {
    document.documentElement.lang = language
  }, [language])

  return (
    <main className="relative min-h-screen grid place-items-center bg-[#14251e] p-8 text-white">
      <label className="absolute top-6 right-6 flex items-center gap-2 text-sm">
        {message.language}
        <select
          className="rounded border border-white/40 bg-[#14251e] px-2 py-1"
          value={language}
          onChange={(event) => setLanguage(event.target.value as Language)}
        >
          <option value="en" lang="en">English</option>
          <option value="es" lang="es">Español</option>
        </select>
      </label>
      <h1 className="text-center text-4xl font-semibold">{message.greeting}</h1>
    </main>
  )
}
