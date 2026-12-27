import { useEffect, useRef, useState } from 'react'
import { liveQuery } from 'dexie'
import { CredentialStorageError, readCredential, replaceCredential, type Credential } from './credentials'
import { EulerpoolSearch } from './instrumentSearch'
import { MarketDataError } from './marketData'
import { hasCachedHistory } from './historyCache'
import { track } from './analytics'

type Connection = { revision: string; provider?: EulerpoolSearch; error?: unknown }

export function useConnection() {
  const [stored, setStored] = useState<Credential | null>()
  const [readError, setReadError] = useState(false)
  const [connection, setConnection] = useState<Connection>()
  const [notice, setNotice] = useState<unknown>()
  const [readAttempt, setReadAttempt] = useState(0)
  const [attempt, setAttempt] = useState(0)
  const validated = useRef<{ revision: string; provider: EulerpoolSearch } | undefined>(undefined)
  const configuring = useRef(false)
  const revision = stored?.revision

  useEffect(() => {
    setReadError(false)
    const subscription = liveQuery(readCredential).subscribe({
      next: value => setStored(value ?? null),
      error: () => { setStored(undefined); setReadError(true) },
    })
    return () => subscription.unsubscribe()
  }, [readAttempt])

  useEffect(() => () => { validated.current?.provider.disconnect() }, [])

  useEffect(() => {
    if (!stored) return
    const record = stored
    let active = true
    const ready = validated.current?.revision === record.revision ? validated.current.provider : undefined
    if (!ready) validated.current?.provider.disconnect()
    validated.current = undefined
    const provider = ready ?? new EulerpoolSearch(record.key, record.revision)

    async function invalidate(error: unknown) {
      if (!active) return
      provider.disconnect()
      setNotice(error)
      setConnection({ revision: record.revision, error })
      try { await replaceCredential(record.revision) }
      catch { if (active) setConnection({ revision: record.revision, error: new CredentialStorageError() }) }
    }

    provider.onAuthenticationFailure = () => {
      if (!active) return
      // An instrument endpoint can reject a request even when the account key
      // remains valid. Revalidate the account before deleting the credential.
      provider.onAuthenticationFailure = undefined
      setConnection(undefined)
      setAttempt(value => value + 1)
    }
    async function restore() {
      const cached = !ready && await hasCachedHistory(record.revision).catch(() => false)
      if (!active) return
      try {
        if (!ready) {
          const validation = provider.validate()
          // The saved account can show its own retained prices while validation runs.
          if (cached) setConnection({ revision: record.revision, provider })
          await validation
        }
        if (active) { setNotice(undefined); setConnection({ revision: record.revision, provider }) }
      } catch (error) {
        if (!active) return
        if (error instanceof MarketDataError && error.code === 'authentication') {
          await invalidate(error)
        } else if (error instanceof MarketDataError && (error.code === 'rateLimited' || (cached && error.code === 'network'))) {
          provider.connectionError = error
          setConnection({ revision: record.revision, provider, error })
        } else {
          provider.disconnect()
          setConnection({ revision: record.revision, error })
        }
      }
    }
    void restore()
    return () => { active = false; provider.disconnect() }
  }, [revision, attempt])

  async function configure(key: string) {
    if (configuring.current) throw new CredentialStorageError()
    configuring.current = true
    const record: Credential = { id: 'eulerpool', revision: crypto.randomUUID(), key }
    const provider = new EulerpoolSearch(key, record.revision)
    try {
      await provider.validate()
      validated.current = { revision: record.revision, provider }
      try {
        if (!await replaceCredential(revision, record)) throw new CredentialStorageError()
        track('connection_succeeded')
      } catch {
        validated.current = undefined
        throw new CredentialStorageError()
      }
    } catch (error) {
      provider.disconnect()
      throw error
    } finally { configuring.current = false }
  }

  async function remove() {
    if (!revision) return
    try {
      if (!await replaceCredential(revision)) throw new CredentialStorageError()
      setNotice(undefined)
    } catch { throw new CredentialStorageError() }
  }

  const current = connection?.revision === revision ? connection : undefined
  return {
    stored: Boolean(stored), revision, loading: !readError && (stored === undefined || Boolean(stored && !current)),
    provider: current?.provider, error: readError ? new CredentialStorageError() : current?.error ?? (!stored ? notice : undefined),
    configure, remove, retry: () => {
      if (readError) setReadAttempt(value => value + 1)
      else if (stored) { setConnection(undefined); setAttempt(value => value + 1) }
      else setNotice(undefined)
    },
  }
}
