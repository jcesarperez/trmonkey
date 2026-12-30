// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { App } from './App'
import { EulerpoolSearch } from './instrumentSearch'
import type { QuotaUsage } from './eulerpoolQuota'

const cleanups: (() => void)[] = []
const now = Date.parse('2026-12-30T23:59:58Z')
const fetchMock = vi.fn()

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
  vi.setSystemTime(now)
  vi.stubGlobal('fetch', fetchMock)
  fetchMock.mockReset().mockImplementation(() => Response.json([]))
})

afterEach(() => {
  for (const cleanup of cleanups.splice(0).reverse()) cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function account(key: string) {
  const provider = new EulerpoolSearch(key)
  cleanups.push(() => provider.disconnect())
  return provider
}

function watch(provider: EulerpoolSearch) {
  let latest: QuotaUsage | undefined
  cleanups.push(provider.quota.observe(value => { latest = value }, () => { throw new Error('Quota unavailable') }))
  return () => latest
}

async function until(assertion: () => void) {
  for (let attempt = 0; attempt < 100; attempt++) {
    try { assertion(); return } catch { /* Wait for IndexedDB notifications. */ }
    await vi.advanceTimersByTimeAsync(1)
  }
  assertion()
}

test('updates other tabs on reservation and uses the reported account totals without another request', async () => {
  const first = account('shared')
  const other = account('shared')
  const usage = watch(other)
  const response = Promise.withResolvers<Response>()
  fetchMock.mockReturnValueOnce(response.promise)
  const validation = first.validate()
  await until(() => expect(usage()?.daily).toMatchObject({ used: 1, remaining: 99, estimated: true }))
  response.resolve(Response.json([], { headers: { 'X-RateLimit-Remaining-Day': '75', 'X-RateLimit-Remaining': '650' } }))
  await validation
  await until(() => expect(usage()).toMatchObject({
    daily: { used: 25, limit: 100, remaining: 75, estimated: false },
    monthly: { used: 350, limit: 1000, remaining: 650, estimated: false },
  }))
  await first.validate()
  expect(fetchMock).toHaveBeenCalledTimes(1)
  await other.validate()
  await until(() => expect(usage()?.monthly).toMatchObject({ used: 351, estimated: true }))
})

test('rolls over at UTC midnight without a request, retaining the month until January', async () => {
  const provider = account('rollover')
  const usage = watch(provider)
  await provider.validate()
  await until(() => expect(usage()?.daily.used).toBe(1))
  await vi.advanceTimersByTimeAsync(2000)
  expect(usage()).toMatchObject({
    daily: { used: 0, reset: Date.parse('2027-01-01T00:00:00Z') },
    monthly: { used: 1, reset: Date.parse('2027-01-01T00:00:00Z') },
  })
  await vi.advanceTimersByTimeAsync(86400000)
  expect(usage()?.monthly).toMatchObject({ used: 0, remaining: 1000, reset: Date.parse('2027-02-01T00:00:00Z') })
  expect(fetchMock).toHaveBeenCalledTimes(1)
})

test('shares the 429 pause and clears it when Retry-After expires', async () => {
  const first = account('paused')
  const other = account('paused')
  const usage = watch(other)
  fetchMock.mockResolvedValueOnce(Response.json({}, { status: 429, headers: { 'Retry-After': '90' } }))
  await expect(first.validate()).rejects.toMatchObject({ code: 'rateLimited', retryAfter: 90 })
  await until(() => expect(usage()?.retryAt).toBe(now + 90000))
  await expect(other.validate()).rejects.toMatchObject({ code: 'rateLimited' })
  expect(fetchMock).toHaveBeenCalledTimes(1)
  await vi.advanceTimersByTimeAsync(90000)
  expect(usage()?.retryAt).toBe(0)
  await other.validate()
  expect(fetchMock).toHaveBeenCalledTimes(2)
})

test('waits for the latest applicable reset before a history request', async () => {
  const provider = account('combined-blocks')
  const reset = Date.parse('2027-01-01T00:02Z')
  fetchMock.mockResolvedValueOnce(Response.json({}, { status: 429, headers: {
    'Retry-After': '60', 'X-RateLimit-Remaining-Day': '0', 'X-RateLimit-Remaining': '0',
    'X-RateLimit-Reset': String(reset / 1000),
  } }))
  const request = { instrumentId: 'XNYS:A', sessions: 500, throughSessionDate: '2026-12-30' }
  await expect(provider.dailyHistory(request)).rejects.toMatchObject({ code: 'rateLimited' })
  await vi.advanceTimersByTimeAsync(reset - now - 1)
  await expect(account('combined-blocks').dailyHistory(request)).rejects.toMatchObject({ code: 'rateLimited' })
  expect(fetchMock).toHaveBeenCalledOnce()
  await vi.advanceTimersByTimeAsync(1)
  fetchMock.mockResolvedValueOnce(Response.json([{ currency: 'USD', final: true, date: request.throughSessionDate, close: 1 }]))
  expect((await provider.dailyHistory(request)).freshness).toBe('current')
  expect(fetchMock).toHaveBeenCalledTimes(2)
})

test('uses the daily quota error when the browser cannot read usage headers', async () => {
  const provider = account('daily-error')
  const usage = watch(provider)
  fetchMock.mockResolvedValueOnce(Response.json({ code: 'daily_quota_exceeded' }, { status: 429 }))
  await expect(provider.validate()).rejects.toMatchObject({ code: 'rateLimited', retryAfter: 2 })
  await until(() => expect(usage()).toMatchObject({
    daily: { remaining: 0, estimated: false },
    monthly: { used: 1, estimated: true },
    retryAt: Date.parse('2026-12-31T00:00:00Z'),
  }))
  await vi.advanceTimersByTimeAsync(2000)
  expect(usage()?.retryAt).toBe(0)
})

test('preserves later reservations and ignores a late response from an earlier request', async () => {
  const first = account('overlap')
  const second = account('overlap')
  const usage = watch(first)
  const response = Promise.withResolvers<Response>()
  fetchMock.mockReturnValueOnce(response.promise)
  const pending = first.validate()
  await until(() => expect(usage()?.daily.used).toBe(1))
  fetchMock.mockResolvedValueOnce(Response.json([], { headers: { 'X-RateLimit-Remaining-Day': '80' } }))
  await second.validate()
  response.resolve(Response.json([], { headers: { 'X-RateLimit-Remaining-Day': '81' } }))
  await pending
  await until(() => expect(usage()).toMatchObject({
    daily: { used: 20, estimated: false },
    monthly: { used: 2, estimated: true },
  }))
})

test.each([
  ['X-RateLimit-Remaining-Day', '2026-12-31T00:00:00Z'],
  ['X-RateLimit-Remaining', '2027-01-01T00:00:00Z'],
])('blocks at the reported limit for %s until the corresponding reset', async (header, reset) => {
  const provider = account(header)
  const usage = watch(provider)
  fetchMock.mockResolvedValueOnce(Response.json([], { headers: { [header]: '0' } }))
  await provider.validate()
  await until(() => expect(usage()?.retryAt).toBe(Date.parse(reset)))
  await expect(provider.search('ABC')).rejects.toMatchObject({ code: 'rateLimited' })
  expect(fetchMock).toHaveBeenCalledTimes(1)
})

test('switches accounts in the menu without exposing credentials or showing the previous totals', async () => {
  const first = account('first-secret')
  const second = account('second-secret')
  await first.validate()
  const container = document.createElement('div')
  const root = createRoot(container)
  const render = (provider: EulerpoolSearch, language: 'en' | 'es') => act(async () => {
    root.render(<App key={language} initialProvider={provider} initialLanguage={language} initialTheme={language === 'en' ? 'light' : 'dark'} />)
  })
  const open = () => act(async () => {
    const menu = container.querySelector<HTMLDetailsElement>('.user-menu')!
    menu.open = true
    menu.dispatchEvent(new Event('toggle'))
  })
  try {
    await render(first, 'en')
    await open()
    await act(async () => { await vi.advanceTimersByTimeAsync(100) })
    expect(container.querySelector('.quota')?.textContent).toContain('99 left')
    await render(second, 'es')
    await open()
    await act(async () => { await vi.advanceTimersByTimeAsync(100) })
    expect(container.querySelector('.quota')?.textContent).toContain('100 disponibles')
    expect(container.querySelector('.quota')?.textContent).toContain('Estimación')
    expect(container.innerHTML).not.toMatch(/secret|[a-f0-9]{64}/)
    expect(container.querySelector('.attribution')?.closest('.user-menu')).toBeNull()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  } finally { await act(async () => root.unmount()) }
})
