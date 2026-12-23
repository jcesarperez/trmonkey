import { useState } from 'react'
import { CredentialStorageError } from './credentials'
import { errorText } from './Search'
import type { Language, Messages } from './messages'
import type { Theme } from './theme'

export function connectionErrorText(error: unknown, message: Messages) {
  return error instanceof CredentialStorageError ? message.credentialStorageError : errorText(error, message)
}

export function Preferences({ message, theme, language, onTheme, onLanguage }: {
  message: Messages; theme: Theme; language: Language; onTheme: (theme: Theme) => void; onLanguage: (language: Language) => void
}) {
  return <>
    <label>{message.theme}<select value={theme} onChange={event => onTheme(event.target.value as Theme)}>
      <option value="light">{message.light}</option><option value="dark">{message.dark}</option>
    </select></label>
    <label>{message.language}<select value={language} onChange={event => onLanguage(event.target.value as Language)}>
      <option value="en" lang="en">English</option><option value="es" lang="es">Español</option>
    </select></label>
  </>
}

export function KeyForm({ message, onConfigure, onCancel }: {
  message: Messages; onConfigure: (key: string) => Promise<void>; onCancel?: () => void
}) {
  const [key, setKey] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<unknown>()
  async function connect() {
    if (!key.trim() || pending) return
    setPending(true)
    setError(undefined)
    try { await onConfigure(key.trim()); setKey('') }
    catch (error) { setError(error) }
    finally { setPending(false) }
  }
  return <form className="key-form" onSubmit={event => { event.preventDefault(); void connect() }}>
    <label htmlFor="api-key">{message.apiKey}</label>
    <input id="api-key" type="password" autoComplete="off" spellCheck={false} value={key} onChange={event => setKey(event.target.value)} disabled={pending} />
    <button className="primary-button" disabled={pending || !key.trim()}>{pending ? message.connecting : message.connect}</button>
    {onCancel && <button type="button" className="reset-button" disabled={pending} onClick={onCancel}>{message.cancel}</button>}
    {Boolean(error) && <p role="alert">{connectionErrorText(error, message)}</p>}
    <p className="key-hint">{message.keyHint}</p>
  </form>
}

export function RemoveKey({ message, onRemove }: { message: Messages; onRemove: () => Promise<void> }) {
  const [confirm, setConfirm] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<unknown>()
  async function remove() {
    setPending(true)
    setError(undefined)
    try { await onRemove(); setConfirm(false) }
    catch (error) { setError(error) }
    finally { setPending(false) }
  }
  return confirm ? <div className="remove-key">
    <p>{message.removeKeyConfirm}</p>
    <button className="reset-button" disabled={pending} onClick={() => void remove()}>{message.removeKey}</button>
    <button className="reset-button" disabled={pending} onClick={() => { setConfirm(false); setError(undefined) }}>{message.cancel}</button>
    {Boolean(error) && <p role="alert">{connectionErrorText(error, message)}</p>}
  </div> : <button className="reset-button" onClick={() => setConfirm(true)}>{message.removeKey}</button>
}
