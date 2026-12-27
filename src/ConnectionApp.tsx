import { useEffect, useState } from 'react'
import { App } from './App'
import { CredentialStorageError } from './credentials'
import { KeyForm, Preferences, RemoveKey, connectionErrorText } from './CredentialControls'
import { messages, type Language } from './messages'
import { applyTheme, saveTheme, type Theme } from './theme'
import { useConnection } from './useConnection'
import { track } from './analytics'

export function ConnectionApp({ initialLanguage, initialTheme }: { initialLanguage: Language; initialTheme: Theme }) {
  const [language, setLanguage] = useState(initialLanguage)
  const [theme, setTheme] = useState(initialTheme)
  const [demo, setDemo] = useState(false)
  const [changing, setChanging] = useState(false)
  const connection = useConnection()
  const message = messages[language]

  function changeLanguage(next: Language) {
    setLanguage(next)
    try { localStorage.setItem('trmonkey-language', next) } catch { /* Language remains available in memory. */ }
  }
  function changeTheme(next: Theme) { setTheme(next); saveTheme(next) }
  useEffect(() => { applyTheme(theme) }, [theme])
  useEffect(() => { document.documentElement.lang = language }, [language])
  useEffect(() => { if (connection.stored) { setDemo(false); setChanging(false) } }, [connection.revision])

  if (connection.provider || (demo && !connection.stored && !connection.loading)) {
    return <App key={connection.revision ?? 'demo'} initialLanguage={language} initialTheme={theme}
      initialProvider={connection.provider} demo={demo && !connection.provider} onSetup={() => setDemo(false)}
      onConfigure={connection.configure} onRemove={connection.remove} onLanguageChange={changeLanguage} onThemeChange={changeTheme}
      onReconnect={connection.retry} />
  }

  const welcome = !connection.loading && !connection.stored
  return <main className="welcome-page" data-theme={theme}>
    <header className="welcome-header">
      <div className="brand"><img src="./monkey.svg" alt="" className="brand-mark" /><div><h1>trmonkey</h1><p>{message.tagline}</p></div></div>
      <div className="settings welcome-settings"><Preferences message={message} theme={theme} language={language} onTheme={changeTheme} onLanguage={changeLanguage} /></div>
    </header>
    <div className={welcome ? 'welcome-layout' : 'welcome-layout connection-only'}>
      {welcome && <section className="welcome-intro" aria-labelledby="welcome-intro-title">
        <h2 id="welcome-intro-title">{message.welcomeTitle}</h2>
        <p>{message.welcomeIntro}</p>
        <div className="welcome-benefits">
          <div><h3>{message.freeTitle}</h3><p>{message.freeDescription}</p></div>
          <div><h3>{message.ownDataTitle}</h3><p>{message.ownDataDescription}</p></div>
        </div>
      </section>}
      <section className="welcome-card" aria-labelledby="welcome-title">
        {connection.loading ? <><h2 id="welcome-title">{message.connecting}</h2><p role="status">{message.checkingKey}</p></> : connection.stored ? <>
          <h2 id="welcome-title">{message.connectionUnavailable}</h2>
          {Boolean(connection.error) && <p role="alert" className="connection-error">{connectionErrorText(connection.error, message)}</p>}
          <button className="primary-button" onClick={connection.retry}>{message.retry}</button>
          {changing ? <KeyForm message={message} onConfigure={connection.configure} onCancel={() => setChanging(false)} /> : <button className="reset-button" onClick={() => setChanging(true)}>{message.changeKey}</button>}
          <RemoveKey message={message} onRemove={connection.remove} />
        </> : <>
          <h2 id="welcome-title">{message.setupTitle}</h2>
          <p>{message.setupIntro}</p>
          {Boolean(connection.error) && <div role="alert" className="connection-error"><p>{connectionErrorText(connection.error, message)}</p>{connection.error instanceof CredentialStorageError && <button className="reset-button" onClick={connection.retry}>{message.retry}</button>}</div>}
          <ol className="welcome-steps">
            <li><div><h3>{message.createAccount}</h3><p>{message.createAccountHint}</p><a href="https://eulerpool.com/developers/register" target="_blank" rel="noopener noreferrer">{message.openEulerpool} ↗</a></div></li>
            <li><div><h3>{message.copyKey}</h3><p>{message.copyKeyHint}</p><a href="https://eulerpool.com/developers/dashboard" target="_blank" rel="noopener noreferrer">{message.openApiKey} ↗</a></div></li>
            <li><div><h3>{message.configureKey}</h3><KeyForm message={message} onConfigure={connection.configure} /></div></li>
          </ol>
          <div className="demo-choice"><button className="reset-button" onClick={() => {
            setDemo(true)
            track('demo_started')
          }}>{message.exploreDemo}</button><p>{message.demoWarning}</p></div>
        </>}
      </section>
    </div>
  </main>
}
