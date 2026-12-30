// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { act, StrictMode } from 'react'
import * as analytics from './analytics'
import { createRoot } from 'react-dom/client'
import { expect, test, vi } from 'vitest'
import { App } from './App'
import { ConnectionApp } from './ConnectionApp'
import { collectionDatabase, toggleMembership } from './collections'
import { EulerpoolSearch } from './instrumentSearch'
import { MarketDataError, type DailyHistoryRequest } from './marketData'
import { demoInstruments } from './instruments'
import { messages } from './messages'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
vi.mock('./PriceChart', () => ({ PriceChart: ({ history }: { history: typeof prices }) => <span className="chart-date">{history.at(-1)?.sessionDate}</span> }))

const prices = demoInstruments[0].history
function history(request: DailyHistoryRequest, nav = false) {
  return { instrumentId: request.instrumentId, source: 'Eulerpool', currency: 'USD', priceBasis: nav ? 'nav' as const : 'splitAdjusted' as const, throughSessionDate: request.throughSessionDate, fetchedAt: new Date().toISOString(), prices }
}

async function until(assertion: () => void) {
  for (let count = 0; count < 100; count++) {
    try { assertion(); return } catch { /* IndexedDB notifications update asynchronously. */ }
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 10)) })
  }
  assertion()
}

test('the welcome demo shows examples and keeps changes out of saved collections', async () => {
  const track = vi.spyOn(analytics, 'track')
  await collectionDatabase.instruments.clear()
  await toggleMembership(demoInstruments[0], 'portfolio')
  const container = document.createElement('div')
  const root = createRoot(container)
  try {
    await act(async () => root.render(<StrictMode><ConnectionApp initialLanguage="en" initialTheme="light" /></StrictMode>))
    await until(() => expect(container.textContent).toContain(messages.en.exploreDemo))
    await act(async () => container.querySelector<HTMLButtonElement>('.demo-choice button')!.click())
    expect(container.textContent).toContain(messages.en.demoWarning)
    expect(container.querySelectorAll('.instrument-row').length).toBeGreaterThan(1)
    const row = [...container.querySelectorAll('.instrument-row')].find(item => item.textContent?.includes('NVDA'))
    await act(async () => row!.querySelector('button')!.click())
    expect(container.querySelector('.summary-identity .isin')?.textContent).toBe('ISIN US67066G1040')
    const portfolio = container.querySelector<HTMLButtonElement>('.collection-button')!
    await act(async () => portfolio.click())
    expect(portfolio.getAttribute('aria-pressed')).toBe('false')
    await act(async () => portfolio.click())
    await act(async () => row!.querySelector('button')!.click())
    const filter = container.querySelector<HTMLDetailsElement>('.filter-menu')!
    await act(async () => filter.querySelector('summary')!.click())
    for (const group of filter.querySelectorAll('fieldset')) {
      await act(async () => group.querySelector('input')!.click())
    }
    await act(async () => filter.querySelector('input')!.click())
    await act(async () => filter.querySelector('button')!.click())
    expect(track.mock.calls).toEqual([
      ['demo_started'], ['chart_opened', 'demo'], ['instrument_added', 'demo'],
      ['filter_applied', 'demo'], ['filter_applied', 'demo'], ['filter_applied', 'demo'],
    ])
    expect((await collectionDatabase.instruments.get(demoInstruments[0].id))?.collections).toEqual(['portfolio'])
  } finally {
    track.mockRestore()
    await act(async () => root.unmount())
    await collectionDatabase.instruments.clear()
  }
})

test('counts only visible search responses, chart selections and committed additions in connected mode', async () => {
  const track = vi.spyOn(analytics, 'track')
  const provider = new EulerpoolSearch('fixture-key')
  const listing = { id: 'XNGS:AAPL', ticker: 'AAPL', mic: 'XNGS', name: 'Apple' }
  const search = vi.spyOn(provider, 'search')
  const daily = vi.spyOn(provider, 'dailyHistory').mockImplementation(async request => history(request))
  const container = document.createElement('div')
  const root = createRoot(container)
  let finish!: (results: typeof listing[]) => void
  search.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    .mockRejectedValueOnce(new MarketDataError('network'))
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([listing])
  try {
    await collectionDatabase.instruments.clear()
    await act(async () => root.render(<StrictMode><App initialLanguage="es" initialTheme="dark" initialProvider={provider} /></StrictMode>))
    const input = container.querySelector<HTMLInputElement>('.search input')!
    const query = (value: string) => act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value)
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await query('first')
    await until(() => expect(search).toHaveBeenCalledOnce())
    await query('second')
    await act(async () => finish([listing]))
    await until(() => expect(container.textContent).toContain(messages.es.retry))
    expect(track).not.toHaveBeenCalled()
    await query('empty')
    await until(() => expect(container.textContent).toContain(messages.es.noResults))
    await query('apple')
    await until(() => expect(container.querySelector('[role=option]')).not.toBeNull())
    await act(async () => container.querySelector<HTMLButtonElement>('[role=option]')!.click())
    await until(() => expect(container.querySelector('.chart-date')).not.toBeNull())
    const buttons = container.querySelectorAll<HTMLButtonElement>('.collection-button')
    const save = vi.spyOn(collectionDatabase.instruments, 'put').mockRejectedValueOnce(new Error('offline'))
    await act(async () => buttons[0].click())
    await until(() => expect(container.textContent).toContain(messages.es.saveError))
    save.mockRestore()
    for (const button of buttons) {
      await act(async () => button.click())
      await until(() => expect(button.getAttribute('aria-pressed')).toBe('true'))
    }
    await act(async () => buttons[0].click())
    await until(() => expect(buttons[0].getAttribute('aria-pressed')).toBe('false'))
    expect(track.mock.calls).toEqual([
      ['search_completed', 'connected'], ['search_completed', 'connected'], ['chart_opened', 'connected'],
      ['instrument_added', 'connected'], ['instrument_added', 'connected'],
    ])
    expect(search).toHaveBeenCalledTimes(4)
    expect(daily).toHaveBeenCalledOnce()
  } finally {
    await act(async () => root.unmount())
    provider.disconnect()
    vi.restoreAllMocks()
    await collectionDatabase.instruments.clear()
  }
})

test('loads saved listing and NAV metrics before detail is opened, continuing past an unavailable listing', async () => {
  await collectionDatabase.instruments.clear()
  await toggleMembership({ id: 'XNGS:AAPL', ticker: 'AAPL', mic: 'XNGS' }, 'portfolio')
  await toggleMembership({ id: 'XNGS:NVDA', ticker: 'NVDA', mic: 'XNGS' }, 'watchlist')
  const nav = { id: 'NAV:IE00B53SZB19:USD', ticker: 'CNDX', mic: '', currency: 'USD' }
  await toggleMembership(nav, 'portfolio')
  await toggleMembership(nav, 'watchlist')
  const listingHistory = vi.spyOn(EulerpoolSearch.prototype, 'dailyHistory').mockImplementation(async request => {
    if (request.instrumentId === 'XNGS:AAPL') throw new MarketDataError('unavailable')
    return history(request, request.instrumentId.startsWith('NAV:'))
  })
  const provider = Object.create(EulerpoolSearch.prototype) as EulerpoolSearch
  const container = document.createElement('div')
  const root = createRoot(container)
  try {
    await act(async () => root.render(<App initialLanguage="en" initialTheme="light" initialProvider={provider} />))
    const row = (ticker: string) => [...container.querySelectorAll('.instrument-row')].find(item => item.textContent?.includes(ticker))
    await until(() => {
      expect(row('NVDA')?.querySelector('.difference')?.textContent).toContain('%')
      expect(row('CNDX')?.querySelector('.difference')?.textContent).toContain('%')
      expect(row('CNDX')?.querySelector('.signal-label')?.textContent).toBe('—')
      expect(row('CNDX')?.textContent).toContain(messages.en.unverified)
      expect(row('AAPL')?.querySelector('.difference')?.textContent).toBe('—')
    })
    expect(listingHistory).toHaveBeenCalledTimes(3)
    expect(row('NVDA')?.querySelector('.instrument-name')?.textContent).toBe('NVIDIA')
    expect(row('AAPL')?.querySelector('.instrument-name')?.textContent).toBe('Apple')
    expect(row('NVDA')?.querySelectorAll('.difference')).toHaveLength(3)
    expect((await collectionDatabase.instruments.get('XNGS:AAPL'))?.name).toBe('Apple')
    expect((await collectionDatabase.instruments.get('XNGS:NVDA'))?.name).toBe('NVIDIA')
    expect(container.querySelector('.workspace')?.classList.contains('has-detail')).toBe(false)
    await act(async () => row('CNDX')?.querySelector('button')?.click())
    expect(container.querySelector('.summary-identity .isin')?.textContent).toBe('ISIN IE00B53SZB19')
    expect(container.querySelector('.workspace')?.classList.contains('has-detail')).toBe(true)
    expect(listingHistory).toHaveBeenCalledTimes(3)
  } finally {
    await act(async () => root.unmount())
    listingHistory.mockRestore()
    await collectionDatabase.instruments.clear()
  }
})

test.each([
  { language: 'es', valuation: 'Última valoración · 18 oct 2024', price: 'Último precio · 18 oct 2024' },
  { language: 'en', valuation: 'Latest valuation · Oct 18, 2024', price: 'Latest price · Oct 18, 2024' },
] as const)('labels the last available valuation and price in $language', async ({ language, valuation, price }) => {
  const nav = { id: 'NAV:IE00B53SZB19:USD', ticker: 'CNDX', mic: '', currency: 'USD', name: 'Fund' }
  await collectionDatabase.instruments.clear()
  await toggleMembership(nav, 'portfolio')
  await toggleMembership({ id: 'XNGS:AAPL', ticker: 'AAPL', mic: 'XNGS', name: 'Apple' }, 'portfolio')
  const provider = new EulerpoolSearch('fixture-key')
  vi.spyOn(provider, 'dailyHistory').mockImplementation(async request => ({
    ...history(request, request.instrumentId === nav.id), stale: true,
  }))
  const container = document.createElement('div')
  const root = createRoot(container)
  try {
    await act(async () => root.render(<App initialLanguage={language} initialTheme="light" initialProvider={provider} />))
    await until(() => {
      expect(container.querySelector('.instrument-table')?.textContent).toContain(valuation)
      expect(container.querySelector('.instrument-table')?.textContent).toContain(price)
    })
    const fund = [...container.querySelectorAll('.instrument-row')].find(row => row.textContent?.includes(nav.ticker))!
    await act(async () => fund.querySelector('button')!.click())
    expect(container.querySelector('.quote')?.textContent).toContain(valuation)
    expect(container.querySelector('.quote time')?.getAttribute('datetime')).toBe(prices.at(-1)?.sessionDate)
  } finally {
    await act(async () => root.unmount())
    provider.disconnect()
    await collectionDatabase.instruments.clear()
  }
})

test('restores the signal in detail and the filtered list when the late close arrives', async () => {
  await collectionDatabase.instruments.clear()
  await toggleMembership({ id: 'XNGS:AAPL', ticker: 'AAPL', mic: 'XNGS', name: 'Apple' }, 'portfolio')
  const provider = new EulerpoolSearch('fixture-key')
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
  vi.setSystemTime(new Date('2026-12-29T08:00Z'))
  const daily = vi.spyOn(provider, 'dailyHistory').mockImplementation(async request => ({
    ...history(request),
    prices: [...prices.slice(-250), { sessionDate: '2026-12-24', close: 155 }],
    attempt: { target: request.throughSessionDate, count: 1, attemptedAt: Date.now(), nextAt: Date.now() + 3600000 },
  }))
  const container = document.createElement('div')
  const root = createRoot(container)
  try {
    await act(async () => root.render(<App initialLanguage="en" initialTheme="light" initialProvider={provider} />))
    await until(() => expect(container.querySelector('.instrument-row')?.textContent).toContain(messages.en.stale))
    await act(async () => container.querySelector<HTMLButtonElement>('.instrument-row button')!.click())
    const detail = container.querySelector('.detail-panel')!
    expect(detail.textContent).toContain(messages.en.stale)
    expect(detail.textContent).not.toContain(messages.en.alignedBuy)
    expect(detail.querySelector('.signal-label')?.textContent).toBe('—')
    const filters = container.querySelector('.filter-menu')!
    await act(async () => filters.querySelector('summary')!.click())
    await act(async () => filters.querySelector<HTMLInputElement>('fieldset:last-of-type label:last-child input')!.click())
    expect(container.querySelector('.instrument-row')).toBeNull()
    daily.mockImplementation(async request => ({
      ...history(request), prices: [...prices.slice(-250), { sessionDate: request.throughSessionDate, close: 160 }],
    }))
    await act(async () => { vi.advanceTimersByTime(3600000) })
    await until(() => expect(container.querySelector('.instrument-row .signal-label')?.textContent).toBe(messages.en.buy))
    expect(detail.querySelector('.signal-label')?.textContent).toBe(messages.en.buy)
    expect(detail.textContent).toContain(messages.en.alignedBuy)
    expect(detail.textContent).not.toContain(messages.en.stale)
    expect(daily).toHaveBeenCalledTimes(2)
  } finally {
    await act(async () => root.unmount())
    vi.useRealTimers()
    provider.disconnect()
    await collectionDatabase.instruments.clear()
  }
})

test.each(['es', 'en'] as const)('refreshes fund NAVs and outdated listings from the logo in $language', async language => {
  await collectionDatabase.instruments.clear()
  const staleId = 'XNGS:AAPL'
  const navId = 'NAV:IE00BYX5NX33:EUR'
  await toggleMembership({ id: staleId, ticker: 'AAPL', mic: 'XNGS', name: 'Apple' }, 'portfolio')
  await toggleMembership({ id: 'XNGS:NVDA', ticker: 'NVDA', mic: 'XNGS', name: 'NVIDIA' }, 'watchlist')
  await toggleMembership({ id: navId, ticker: 'FUND', mic: '', name: 'Example fund', type: 'mutualFund', currency: 'EUR' }, 'watchlist')
  const provider = new EulerpoolSearch('fixture-key')
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-30T07:45Z'))
  vi.spyOn(provider, 'cachedHistories').mockImplementation(async requests => requests.map(request => ({
    ...history(request, request.instrumentId === navId), currency: request.instrumentId === navId ? 'EUR' : 'USD',
    prices: [{ sessionDate: [staleId, navId].includes(request.instrumentId) ? '2026-12-24' : request.throughSessionDate, close: 150 }],
    attempt: request.instrumentId === staleId ? { target: request.throughSessionDate, count: 3, attemptedAt: Date.now(), nextAt: null } : undefined,
  })))
  let finish!: () => void
  const daily = vi.spyOn(provider, 'dailyHistory').mockImplementation(request => new Promise(resolve => {
    finish = () => resolve({ ...history(request, request.instrumentId === navId), currency: request.instrumentId === navId ? 'EUR' : 'USD',
      prices: [{ sessionDate: request.instrumentId === navId ? '2026-12-28' : request.throughSessionDate, close: 151 }] })
  }))
  const container = document.createElement('div')
  const root = createRoot(container)
  try {
    await act(async () => root.render(<App initialLanguage={language} initialTheme="light" initialProvider={provider} />))
    const logo = container.querySelector<HTMLButtonElement>('.brand-refresh')!
    await until(() => expect(logo.disabled).toBe(false))
    expect(logo.getAttribute('aria-label')).toBe(messages[language].refreshPrices)
    expect(daily).not.toHaveBeenCalled()
    await act(async () => logo.click())
    await until(() => expect(daily).toHaveBeenCalledOnce())
    expect(daily.mock.calls[0][0]).toMatchObject({ throughSessionDate: '2026-12-29', retry: true })
    expect(logo.getAttribute('aria-busy')).toBe('true')
    expect(logo.textContent).toContain(messages[language].refreshing)
    await act(async () => finish())
    await until(() => expect(daily).toHaveBeenCalledTimes(2))
    expect(daily.mock.calls[1][0]).toMatchObject({ throughSessionDate: '2026-12-29', retry: true })
    expect(daily.mock.calls.map(([request]) => request.instrumentId).sort()).toEqual([navId, staleId].sort())
    await act(async () => finish())
    await until(() => expect(logo.disabled).toBe(false))
    await act(async () => logo.click())
    await until(() => expect(daily).toHaveBeenCalledTimes(3))
    expect(daily.mock.calls[2][0]).toMatchObject({ instrumentId: navId, retry: true })
    await act(async () => finish())
    await until(() => expect(logo.disabled).toBe(false))
  } finally {
    await act(async () => root.unmount())
    vi.useRealTimers()
    vi.restoreAllMocks()
    provider.disconnect()
    await collectionDatabase.instruments.clear()
  }
})

test.each(['es', 'en'] as const)('shows updating and failure in $language while keeping the cached chart', async language => {
  await collectionDatabase.instruments.clear()
  await toggleMembership({ id: 'XNGS:AAPL', ticker: 'AAPL', mic: 'XNGS', name: 'Apple' }, 'portfolio')
  await toggleMembership({ id: 'XNGS:NVDA', ticker: 'NVDA', mic: 'XNGS', name: 'NVIDIA' }, 'watchlist')
  const provider = new EulerpoolSearch('fixture-key', 'fixture-revision')
  const cached = vi.spyOn(provider, 'cachedHistories').mockImplementation(async requests =>
    requests.map(request => ({ ...history(request), throughSessionDate: prices.at(-1)!.sessionDate, stale: true })))
  let finish!: () => void
  const loading = vi.spyOn(provider, 'dailyHistory').mockImplementation(request => new Promise(resolve => {
    finish = () => resolve({ ...history(request), stale: true, refreshError: new MarketDataError('rateLimited', 60) })
  }))
  const container = document.createElement('div')
  const root = createRoot(container)
  try {
    const message = messages[language]
    await act(async () => root.render(<App initialLanguage={language} initialTheme="dark" initialProvider={provider} />))
    await until(() => {
      expect(container.querySelectorAll('.instrument-row .update-status')).toHaveLength(2)
      expect(loading).toHaveBeenCalledOnce()
    })
    const row = container.querySelector('.instrument-row')!
    expect(row.querySelector('time')?.getAttribute('datetime')).toBe(prices.at(-1)!.sessionDate)
    expect(row.textContent).toContain(message.stale)
    expect(row.querySelector('.signal-label')?.textContent).toBe('—')
    expect(row.textContent).toContain(message.refreshing)
    await act(async () => row.querySelector('button')?.click())
    expect(container.querySelector('.chart-date')?.textContent).toBe(prices.at(-1)!.sessionDate)
    expect(container.querySelector('.quote')?.textContent).toContain(message.refreshing)
    expect(container.querySelector('.signal-label')?.textContent).toBe(container.querySelector('.detail-panel .signal-label')?.textContent)
    await act(async () => finish())
    expect(container.querySelector('.chart-date')?.textContent).toBe(prices.at(-1)!.sessionDate)
    expect(row.textContent).toContain(message.refreshFailed)
    expect(container.querySelector('.quote')?.textContent).toContain(message.refreshFailed)
    expect(container.querySelector('.detail-panel')?.textContent).toContain(message.rateLimited)
    expect(loading).toHaveBeenCalledOnce()
  } finally {
    await act(async () => root.unmount())
    provider.disconnect()
    cached.mockRestore()
    loading.mockRestore()
    await collectionDatabase.instruments.clear()
  }
})
