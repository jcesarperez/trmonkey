import Dexie, { type Table } from 'dexie'
import { MarketDataError, listingIdentity, normalizeCurrency, type DailyHistory, type DailyHistoryRequest, type InstrumentMetadata, type MarketDataSource } from './marketData'
import { normalizeHistory } from './history'
import { demoInstruments } from './instruments'

export type InstrumentSearch = Pick<MarketDataSource, 'search'>

export const fixtureListings: InstrumentMetadata[] = demoInstruments.map(({ id, ticker, mic, name, exchange, currency, type, isin }) =>
  ({ id, ticker, mic, name, exchange, currency, type, isin }))

export const fixtureSearch: InstrumentSearch = {
  async search(query, signal) {
    signal?.throwIfAborted()
    const normalized = query.trim().toLowerCase()
    return fixtureListings.filter(item =>
      [item.ticker, item.name, item.id, item.isin].some(value => value?.toLowerCase().includes(normalized)),
    )
  },
}

const supportedMics = new Set(['XNAS', 'XNGS', 'XNMS', 'XNCM', 'XNYS', 'ARCX'])

function field(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}

export function normalizeListings(data: unknown): InstrumentMetadata[] {
  if (!Array.isArray(data)) throw new MarketDataError('invalidResponse')
  const listings = new Map<string, InstrumentMetadata>()
  for (const row of data) {
    if (!row || typeof row !== 'object') continue
    const ticker = field(row.symbol)?.toUpperCase()
    const mic = field(row.mic_code)?.toUpperCase()
    const currency = normalizeCurrency(row.currency)
    const country = field(row.country)
    const kind = field(row.instrument_type)?.toLowerCase()
    const type = kind === 'etf' ? 'etf' : kind === 'mutual fund' ? 'mutualFund' : kind === 'common stock' ? 'stock' : undefined
    if (!ticker || ticker.includes(':') || !mic || !/^[A-Z0-9]{4}$/.test(mic) || mic === 'XXXX' || (field(row.currency) && !currency)) continue
    const legacy = supportedMics.has(mic) && (!currency || currency === 'USD') && (!country || ['united states', 'us'].includes(country.toLowerCase())) && type !== 'mutualFund'
    if (legacy ? (kind && !type) : (!currency || (type !== 'etf' && type !== 'mutualFund'))) continue
    const id = legacy ? `${mic}:${ticker}` : `${mic}:${ticker}:${type}:${currency}`
    if (!listings.has(id)) listings.set(id, {
      id, ticker, mic, currency, name: field(row.instrument_name), exchange: field(row.exchange), type,
      country, timezone: field(row.exchange_timezone), isin: field(row.isin)?.toUpperCase(), requiredPlan: field(row.access?.plan),
    })
  }
  return [...listings.values()]
}

interface Budget {
  id: string
  minute: number
  day: number
  minuteCount: number
  dayCount: number
  pausedUntil: number
}

class QuotaDatabase extends Dexie {
  budgets!: Table<Budget, string>
  settings!: Table<{ id: string; salt: string }, string>
  constructor() {
    super('trmonkey-provider-quota')
    this.version(1).stores({ budgets: 'id', settings: 'id' })
  }
}

async function accountScope(key: string) {
  const db = new QuotaDatabase()
  const salt = await db.transaction('rw', db.settings, async () => {
    const previous = await db.settings.get('salt')
    if (previous) return previous.salt
    const salt = crypto.randomUUID()
    await db.settings.put({ id: 'salt', salt })
    return salt
  })
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + key))
  return { db, id: Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('') }
}

function providerError(status: number, retryAfter?: number): MarketDataError {
  if (status === 401) return new MarketDataError('authentication')
  if (status === 403) return new MarketDataError('notEntitled')
  if (status === 429) return new MarketDataError('rateLimited', retryAfter)
  if (status === 404 || status === 400) return new MarketDataError('unavailable')
  return new MarketDataError(status >= 500 ? 'network' : 'invalidResponse')
}

export class TwelveDataSearch implements MarketDataSource {
  onAuthenticationFailure?: () => void
  private scope: ReturnType<typeof accountScope>
  private cache = new Map<string, { results: InstrumentMetadata[]; expires: number }>()
  private inFlight = new Map<string, { request: Promise<InstrumentMetadata[]>; signal?: AbortSignal }>()
  private controller = new AbortController()
  private histories = new Map<string, { history: DailyHistory; sessions: number }>()

  constructor(private key: string) {
    this.scope = accountScope(key)
  }

  clear() {
    this.cache.clear()
    this.histories.clear()
    this.controller.abort()
    this.controller = new AbortController()
    this.inFlight.clear()
  }

  disconnect() {
    this.clear()
    this.key = ''
    void this.scope.then(({ db }) => db.close(), () => {})
  }

  private async reserve() {
    const { db, id } = await this.scope
    await db.transaction('rw', db.budgets, async () => {
      const now = Date.now()
      const minute = Math.floor(now / 60000)
      const day = Math.floor(now / 86400000)
      const prior = await db.budgets.get(id)
      const minuteCount = prior?.minute === minute ? prior.minuteCount : 0
      const dayCount = prior?.day === day ? prior.dayCount : 0
      const pausedUntil = prior?.pausedUntil ?? 0
      const next = dayCount >= 800 ? (day + 1) * 86400000 :
        Math.max(pausedUntil, minuteCount >= 8 ? (minute + 1) * 60000 : now)
      if (next > now) throw new MarketDataError('rateLimited', Math.ceil((next - now) / 1000))
      await db.budgets.put({ id, minute, day, minuteCount: minuteCount + 1, dayCount: dayCount + 1, pausedUntil })
    })
  }

  private async request(path: string, signal: AbortSignal) {
    try {
      signal.throwIfAborted()
      await this.reserve()
      signal.throwIfAborted()
      const response = await fetch('https://api.twelvedata.com/' + path, {
        headers: { Authorization: 'apikey ' + this.key }, credentials: 'omit', cache: 'no-store',
        signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
      })
      const data = await response.json().catch(() => null)
      if (!response.ok || data?.status === 'error') {
        const status = response.ok ? Number(data.code) : response.status
        const delay = Number(response.headers.get('Retry-After')) || Math.ceil((60000 - Date.now() % 60000) / 1000)
        if (status === 429) {
          const { db, id } = await this.scope
          const daily = /daily|per day/i.test(String(data?.message ?? ''))
          const pause = daily ? (Math.floor(Date.now() / 86400000) + 1) * 86400000 : Date.now() + delay * 1000
          await db.budgets.update(id, { pausedUntil: pause })
          throw new MarketDataError('rateLimited', Math.ceil((pause - Date.now()) / 1000))
        }
        if (status === 401 && path !== 'api_usage') this.onAuthenticationFailure?.()
        throw providerError(status)
      }
      if (!data || typeof data !== 'object') throw new MarketDataError('invalidResponse')
      return data
    } catch (error) {
      signal.throwIfAborted()
      if (error instanceof MarketDataError) throw error
      throw new MarketDataError('network')
    }
  }

  async validate() {
    await this.request('api_usage', this.controller.signal)
  }

  async dailyHistory(request: DailyHistoryRequest, signal?: AbortSignal): Promise<DailyHistory> {
    signal?.throwIfAborted()
    const generation = this.controller.signal
    const combined = AbortSignal.any([generation, ...(signal ? [signal] : [])])
    const cached = this.histories.get(request.instrumentId)
    const retained = cached && Date.now() - Date.parse(cached.history.fetchedAt) < 7 * 86400000 ? cached : undefined
    if (retained && retained.history.throughSessionDate === request.throughSessionDate && retained.sessions >= request.sessions) {
      return { ...retained.history, prices: retained.history.prices.slice(-request.sessions) }
    }
    const { mic, ticker: symbol, type } = listingIdentity(request.instrumentId)
    try {
      // Twelve Data's daily end_date is exclusive. Normalize to the inclusive contract below.
      const endDate = new Date(Date.parse(request.throughSessionDate) + 86400000).toISOString().slice(0, 10)
      const data = await this.request('time_series?' + new URLSearchParams({ symbol, mic_code: mic, interval: '1day', adjust: type === 'mutualFund' ? 'none' : 'splits', ...(type ? { type: type === 'mutualFund' ? 'Mutual Fund' : 'ETF' } : {}), outputsize: String(request.sessions), end_date: endDate }), combined)
      const history = normalizeHistory(data, request)
      combined.throwIfAborted()
      this.histories.set(request.instrumentId, { history, sessions: request.sessions })
      return history
    } catch (error) {
      combined.throwIfAborted()
      if (error instanceof MarketDataError && ['authentication', 'notEntitled', 'unavailable'].includes(error.code)) this.histories.delete(request.instrumentId)
      else if (retained) return { ...retained.history, prices: retained.history.prices.slice(-request.sessions), stale: true }
      throw error
    }
  }

  async search(query: string, signal?: AbortSignal) {
    signal?.throwIfAborted()
    const normalized = query.trim().toLowerCase()
    if (normalized.length < 2) return []
    const cached = this.cache.get(normalized)
    if (cached && cached.expires > Date.now()) {
      this.cache.delete(normalized)
      this.cache.set(normalized, cached)
      return cached.results
    }
    const existing = this.inFlight.get(normalized)
    if (existing && !existing.signal?.aborted) return existing.request
    const generation = this.controller.signal
    const request = this.request('symbol_search?' + new URLSearchParams({ symbol: /^[a-z]{2}[a-z0-9]{9}[0-9]$/i.test(query.trim()) ? query.trim().toUpperCase() : query.trim(), show_plan: 'true', outputsize: '120' }), AbortSignal.any([generation, ...(signal ? [signal] : [])]))
      .then(data => {
        const results = normalizeListings(data.data)
        generation.throwIfAborted()
        signal?.throwIfAborted()
        this.cache.delete(normalized)
        this.cache.set(normalized, { results, expires: Date.now() + (results.length ? 900000 : 120000) })
        if (this.cache.size > 50) this.cache.delete(this.cache.keys().next().value!)
        return results
      })
      .finally(() => { if (this.inFlight.get(normalized)?.request === request) this.inFlight.delete(normalized) })
    this.inFlight.set(normalized, { request, signal })
    return request
  }
}
