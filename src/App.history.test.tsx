// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, test, vi } from 'vitest'
import { App } from './App'
import { collectionDatabase, toggleMembership } from './collections'
import { EulerpoolSearch } from './instrumentSearch'
import { MarketDataError, type DailyHistoryRequest } from './marketData'
import { demoInstruments } from './instruments'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
vi.mock('./PriceChart', () => ({ PriceChart: () => null }))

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
      expect(row('CNDX')?.querySelector('.signal-label')?.textContent).not.toContain('—')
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
    expect(container.querySelector('.workspace')?.classList.contains('has-detail')).toBe(true)
    expect(listingHistory).toHaveBeenCalledTimes(3)
  } finally {
    await act(async () => root.unmount())
    listingHistory.mockRestore()
    await collectionDatabase.instruments.clear()
  }
})
