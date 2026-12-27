// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import * as credentialStorage from './credentials'
import { readCredential, replaceCredential, CredentialStorageError } from './credentials'
import { MarketDataError } from './marketData'
import { useConnection } from './useConnection'
import { toggleMembership, collectionDatabase } from './collections'
import * as historyCache from './historyCache'
import * as analytics from './analytics'

const validation = vi.hoisted(() => ({ failures: new Map<string, unknown>(), calls: [] as string[], pending: undefined as Promise<void> | undefined }))
vi.mock('./instrumentSearch', () => ({
  EulerpoolSearch: class {
    onAuthenticationFailure?: () => void
    disconnect = vi.fn()
    constructor(readonly key: string) {}
    async validate() {
      validation.calls.push(this.key)
      await validation.pending
      if (validation.failures.has(this.key)) throw validation.failures.get(this.key)
    }
  },
}))

const roots = new Set<Root>()
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

async function mountConnection() {
  const root = createRoot(document.createElement('div'))
  roots.add(root)
  let current!: ReturnType<typeof useConnection>
  function Harness() { current = useConnection(); return null }
  await act(async () => root.render(<Harness />))
  return {
    get current() { return current },
    async unmount() { await act(async () => root.unmount()); roots.delete(root) },
  }
}

async function until(assertion: () => void) {
  for (let count = 0; count < 100; count++) {
    try { assertion(); return } catch { /* IndexedDB notifications update asynchronously. */ }
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 10)) })
  }
  assertion()
}

beforeEach(async () => {
  validation.calls.length = 0
  validation.failures.clear()
  validation.pending = undefined
  const prior = await readCredential()
  await replaceCredential(prior?.revision)
  await collectionDatabase.instruments.clear()
})

afterEach(async () => {
  vi.restoreAllMocks()
  for (const root of roots) await act(async () => root.unmount())
  roots.clear()
})

test('validates, saves, reconnects on reload and synchronizes across subscribers', async () => {
  const track = vi.spyOn(analytics, 'track')
  const first = await mountConnection()
  await until(() => expect(first.current.loading).toBe(false))
  expect(first.current.provider).toBeUndefined()
  await act(async () => first.current.configure('fixture-valid'))
  await until(() => expect(first.current.provider).toBeDefined())
  expect((await readCredential())?.key).toBe('fixture-valid')
  expect(validation.calls).toEqual(['fixture-valid'])
  await first.unmount()

  const reloaded = await mountConnection()
  const secondary = await mountConnection()
  await until(() => {
    expect(reloaded.current.provider).toBeDefined()
    expect(secondary.current.provider).toBeDefined()
  })
  expect(validation.calls).toEqual(['fixture-valid', 'fixture-valid', 'fixture-valid'])
  expect(track.mock.calls).toEqual([['connection_succeeded']])
  await toggleMembership({ id: 'XNGS:AAPL', ticker: 'AAPL', mic: 'XNGS' }, 'watchlist')
  const oldProvider = reloaded.current.provider!
  await act(async () => reloaded.current.remove())
  await until(() => {
    expect(reloaded.current.stored).toBe(false)
    expect(secondary.current.stored).toBe(false)
    expect(oldProvider.disconnect).toHaveBeenCalled()
  })
  expect(await readCredential()).toBeUndefined()
  expect(await collectionDatabase.instruments.get('XNGS:AAPL')).toMatchObject({ collections: ['watchlist'] })
})

test('invalid replacement preserves the previous key; valid replacement disconnects old provider', async () => {
  const app = await mountConnection()
  await until(() => expect(app.current.loading).toBe(false))
  await act(async () => app.current.configure('fixture-valid'))
  await until(() => expect(app.current.provider).toBeDefined())
  const old = app.current.provider!
  validation.failures.set('fixture-invalid', new MarketDataError('authentication'))
  await act(async () => { await expect(app.current.configure('fixture-invalid')).rejects.toMatchObject({ code: 'authentication' }) })
  expect(app.current.provider).toBe(old)
  expect((await readCredential())?.key).toBe('fixture-valid')
  await act(async () => app.current.configure('fixture-replacement'))
  await until(() => {
    expect(app.current.provider).toBeDefined()
    expect(app.current.provider).not.toBe(old)
    expect(old.disconnect).toHaveBeenCalled()
  })
  expect((await readCredential())?.key).toBe('fixture-replacement')
})

test('retains the saved credential on transient failure and removes it when confirmed revoked', async () => {
  await replaceCredential(undefined, { id: 'eulerpool', revision: 'fixture-revision', key: 'fixture-saved' })
  validation.failures.set('fixture-saved', new MarketDataError('network'))
  const app = await mountConnection()
  await until(() => expect(app.current.error).toMatchObject({ code: 'network' }))
  expect(app.current.provider).toBeUndefined()
  expect((await readCredential())?.key).toBe('fixture-saved')
  validation.failures.set('fixture-saved', new MarketDataError('rateLimited', 60))
  await act(async () => app.current.retry())
  await until(() => expect(app.current.error).toMatchObject({ code: 'rateLimited' }))
  expect(app.current.provider?.connectionError).toMatchObject({ code: 'rateLimited' })
  expect(app.current.stored).toBe(true)
  expect((await readCredential())?.key).toBe('fixture-saved')
  validation.failures.delete('fixture-saved')
  await act(async () => app.current.retry())
  await until(() => expect(app.current.provider).toBeDefined())
  validation.failures.set('fixture-saved', new MarketDataError('authentication'))
  await act(async () => app.current.provider?.onAuthenticationFailure?.())
  await until(() => expect(app.current.stored).toBe(false))
  expect(app.current.error).toMatchObject({ code: 'authentication' })
  expect(await readCredential()).toBeUndefined()
})

test('a stale revision cannot delete or replace another tab’s newer key', async () => {
  const first = { id: 'eulerpool' as const, revision: 'first', key: 'fixture-first' }
  const next = { id: 'eulerpool' as const, revision: 'next', key: 'fixture-next' }
  expect(await replaceCredential(undefined, first)).toBe(true)
  expect(await replaceCredential(first.revision, next)).toBe(true)
  expect(await replaceCredential(first.revision)).toBe(false)
  expect(await replaceCredential(first.revision, first)).toBe(false)
  expect(await readCredential()).toEqual(next)
})

test('allows cached startup during validation and keeps the saved account available on a transient failure', async () => {
  const revision = 'cached'
  await replaceCredential(undefined, { id: 'eulerpool', revision, key: 'fixture-saved' })
  vi.spyOn(historyCache, 'hasCachedHistory').mockResolvedValue(true)
  let release!: () => void
  validation.pending = new Promise<void>(resolve => { release = resolve })
  validation.failures.set('fixture-saved', new MarketDataError('rateLimited', 60))
  const app = await mountConnection()
  await until(() => expect(app.current.provider).toBeDefined())
  expect(app.current.error).toBeUndefined()
  await act(async () => release())
  await until(() => expect(app.current.provider?.connectionError).toMatchObject({ code: 'rateLimited' }))
  expect(app.current.stored).toBe(true)
})


test('does not connect with an invalid first key or when persistence fails, and allows retry', async () => {
  const track = vi.spyOn(analytics, 'track')
  const app = await mountConnection()
  await until(() => expect(app.current.loading).toBe(false))
  validation.failures.set('fixture-invalid', new MarketDataError('authentication'))
  await act(async () => { await expect(app.current.configure('fixture-invalid')).rejects.toMatchObject({ code: 'authentication' }) })
  expect(await readCredential()).toBeUndefined()
  const write = vi.spyOn(credentialStorage, 'replaceCredential').mockRejectedValueOnce(new Error('storage unavailable'))
  try {
    await act(async () => { await expect(app.current.configure('fixture-valid')).rejects.toBeInstanceOf(CredentialStorageError) })
    expect(app.current.provider).toBeUndefined()
    expect(await readCredential()).toBeUndefined()
  } finally { write.mockRestore() }
  expect(track).not.toHaveBeenCalled()
  await act(async () => app.current.configure('fixture-valid'))
  await until(() => expect(app.current.provider).toBeDefined())
})
