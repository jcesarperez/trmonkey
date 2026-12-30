import { accountScope, EulerpoolQuota } from './eulerpoolQuota'
import { MarketDataError, minimumSearchLength, listingIdentity, normalizeCurrency, isShareClass, usesEquityCandles, type DailyHistory, type DailyHistoryRequest, type DailyPrice, type InstrumentMetadata, type MarketDataSource, type PriceBasis } from './marketData'
import { demoInstruments } from './instruments'
import { canRetainHistory, historyCoverage, historyDatabase, maximumHistories, readSnapshots, refreshAttempt, resetHistoryCache, saveSnapshot, validSnapshot, type Snapshot } from './historyCache'
import { freshness, historyTarget, validSession } from './history'

export type InstrumentSearch = Pick<MarketDataSource, 'search'>
export function listingMetadata({ id, ticker, mic, name, exchange, currency, type, isin, aliases, source }: InstrumentMetadata): InstrumentMetadata {
  return { id, ticker, mic, name, exchange, currency, type, isin, aliases, source }
}

export const fixtureListings = demoInstruments.map(listingMetadata)

const usMarkets = new Set(['XNGS', 'XNYS', 'ARCX'])

export function rankListings(listings: InstrumentMetadata[], query: string, savedIds: Set<string>) {
  const term = query.trim().toUpperCase()
  function relevance(item: InstrumentMetadata) {
    if ([item.isin, item.ticker, ...(item.aliases ?? [])].some(value => value?.toUpperCase() === term)) return 0
    const name = item.name?.toUpperCase()
    if (name === term) return 1
    if (name?.startsWith(term + ' ')) return 2
    if (name?.startsWith(term)) return 3
    return 4
  }
  function marketPreference(item: InstrumentMetadata) {
    if (item.isin === term && term.startsWith('US') && usMarkets.has(item.mic)) return 0
    if (savedIds.has(item.id)) return 1
    return usMarkets.has(item.mic) ? 2 : 3
  }
  return [...listings].sort((a, b) => relevance(a) - relevance(b) || marketPreference(a) - marketPreference(b))
}

function searchTerms(query: string) {
  return query.trim().toLowerCase().split(/\s+/)
}

export function matchingListings(listings: InstrumentMetadata[], query: string) {
  const terms = searchTerms(query)
  return listings.filter(item => {
    const type = item.type === 'mutualFund' ? 'mutual fund fondo' : item.type === 'stock' ? 'stock acción' : item.type
    const fields = [item.ticker, ...(item.aliases ?? []), item.name, item.id, item.isin, item.exchange, item.mic, item.currency, type]
    return terms.every(term => fields.some(value => value?.toLowerCase().includes(term)))
  })
}

export const fixtureSearch: InstrumentSearch = {
  async search(query, signal) {
    signal?.throwIfAborted()
    return matchingListings(fixtureListings, query)
  },
}

const exchanges: Record<string, { mic: string; name: string; suffix?: string }> = {
  NASDAQ: { mic: 'XNGS', name: 'NASDAQ' }, NYSE: { mic: 'XNYS', name: 'NYSE' }, ARCA: { mic: 'ARCX', name: 'NYSE Arca' },
  XETRA: { mic: 'XETR', name: 'Xetra', suffix: '.DE' }, F: { mic: 'XFRA', name: 'Frankfurt', suffix: '.F' },
  LSE: { mic: 'XLON', name: 'London Stock Exchange', suffix: '.L' }, SW: { mic: 'XSWX', name: 'SIX', suffix: '.SW' },
  AS: { mic: 'XAMS', name: 'Euronext Amsterdam', suffix: '.AS' }, MI: { mic: 'XMIL', name: 'Borsa Italiana', suffix: '.MI' },
  PA: { mic: 'XPAR', name: 'Euronext Paris', suffix: '.PA' }, MC: { mic: 'XMAD', name: 'Madrid', suffix: '.MC' },
  MU: { mic: 'XMUN', name: 'Munich', suffix: '.MU' }, DU: { mic: 'XDUS', name: 'Dusseldorf', suffix: '.DU' },
  ST: { mic: 'XSTO', name: 'Stockholm', suffix: '.ST' }, BR: { mic: 'XBRU', name: 'Brussels', suffix: '.BR' },
}
const nasdaqMics = new Set(['XNAS', 'XNGS', 'XNMS', 'XNCM'])
const isinPattern = /^[A-Z]{2}[A-Z0-9]{9}\d$/

function field(value: unknown): string | undefined { return typeof value === 'string' && value.trim() ? value.trim() : undefined }
function rows(data: unknown): Record<string, unknown>[] {
  if (!Array.isArray(data)) throw new MarketDataError('invalidResponse')
  return data
}

export function normalizeListings(data: unknown): InstrumentMetadata[] {
  const listings = new Map<string, InstrumentMetadata>()
  for (const row of rows(data)) {
    if (!row || row.delisted === true) continue
    const ticker = field(row.code)?.toUpperCase()
    const currency = normalizeCurrency(row.currency)
    const isin = field(row.isin)?.toUpperCase()
    const kind = field(row.type)?.toUpperCase()
    const type = kind === 'ETF' ? 'etf' : kind === 'FUND' || kind === 'MUTUAL FUND' ? 'mutualFund' : ['COMMON STOCK', 'STOCK', 'EQUITY'].includes(kind ?? '') ? 'stock' : undefined
    if (!ticker || ticker.includes(':') || !currency || !type) continue
    if (type === 'mutualFund') {
      if (!isin || !isinPattern.test(isin)) continue
      const id = `NAV:${isin}:${currency}`
      listings.set(id, { id, ticker, mic: '', currency, isin, type, name: field(row.name), source: 'Eulerpool' })
      continue
    }
    let exchangeCode = field(row.exchange)?.toUpperCase() ?? ''
    const venue = field(row.venue)?.toUpperCase()
    if (exchangeCode === 'US') {
      if (venue && (/NASDAQ|^NMS$|^NGS$|^NCM$|^XNAS$|^XNGS$|^XNMS$|^XNCM$/.test(venue))) exchangeCode = 'NASDAQ'
      else if (venue && /ARCA|ARCX/.test(venue)) exchangeCode = 'ARCA'
      else if (venue && /NYSE|XNYS/.test(venue)) exchangeCode = 'NYSE'
    }
    const exchange = exchanges[exchangeCode]
    if (!exchange) continue
    const mic = exchange.mic
    const legacy = usMarkets.has(mic) && currency === 'USD'
    const id = legacy ? `${mic}:${ticker}` : `${mic}:${ticker}:${type}:${currency}`
    listings.set(id, { id, ticker, mic, currency, isin, type, name: field(row.name), exchange: exchange.name, source: 'Eulerpool' })
  }
  return [...listings.values()]
}

function date(value: unknown): string | undefined {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value) return undefined
  return value
}
function price(value: unknown): number | undefined { return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined }

function completeHistory(request: DailyHistoryRequest, currency: string, basis: PriceBasis, observations: DailyPrice[]): DailyHistory {
  const unique = new Map<string, DailyPrice>()
  for (const row of observations) {
    if (row.sessionDate > request.throughSessionDate || !validSession(request.instrumentId, row.sessionDate)) continue
    if (unique.has(row.sessionDate) && unique.get(row.sessionDate)?.close !== row.close) throw new MarketDataError('invalidResponse')
    unique.set(row.sessionDate, row)
  }
  const prices = [...unique.values()].sort((a, b) => a.sessionDate.localeCompare(b.sessionDate)).slice(-request.sessions)
  if (!prices.length) throw new MarketDataError('unavailable')
  const status = freshness(request, prices.at(-1)!.sessionDate)
  return { instrumentId: request.instrumentId, currency, source: 'Eulerpool', priceBasis: basis, prices,
    throughSessionDate: request.throughSessionDate, fetchedAt: new Date().toISOString(), freshness: status, stale: status === 'stale' }
}

export function normalizeEquityCandles(data: unknown, request: DailyHistoryRequest, currency: string) {
  const observations: DailyPrice[] = []
  for (const row of rows(data)) {
    if (!row || typeof row.final !== 'boolean') throw new MarketDataError('invalidResponse')
    if (!row.final) continue
    const sessionDate = date(row.date), close = price(row.close)
    if (normalizeCurrency(row.currency) !== currency || !sessionDate || close === undefined) throw new MarketDataError('invalidResponse')
    observations.push({ sessionDate, close })
  }
  // The equity candles close already accounts for splits, not dividends.
  return completeHistory(request, currency, 'splitAdjusted', observations)
}

export function normalizeStockHistory(data: unknown, splits: unknown, request: DailyHistoryRequest, symbol: string, currency: string) {
  const prices = rows(data).filter(row => {
    const sessionDate = date(row.date)
    return !sessionDate || (sessionDate <= request.throughSessionDate && validSession(request.instrumentId, sessionDate))
  })
  // Use one price basis for the entire series when corporate actions are unavailable.
  const adjusted = splits === undefined && prices.every(row => price(row.adjusted_close) !== undefined)
  const basis = splits !== undefined ? 'splitAdjusted' : adjusted ? 'splitAndDividendAdjusted' : 'raw'
  const events = splits === undefined ? [] : rows(splits).map(row => {
    const sessionDate = date(row.execution_date), factor = price(row.factor)
    if (row.symbol !== symbol || normalizeCurrency(row.currency) !== currency || !sessionDate || !factor) throw new MarketDataError('invalidResponse')
    return { sessionDate, factor }
  })
  const observations = prices.map(row => {
    const sessionDate = date(row.date), close = price(adjusted ? row.adjusted_close : row.close)
    if (row.symbol !== symbol || normalizeCurrency(row.currency) !== currency || !sessionDate || close === undefined) throw new MarketDataError('invalidResponse')
    const adjustment = events.filter(event => event.sessionDate > sessionDate && event.sessionDate <= request.throughSessionDate).reduce((factor, event) => factor * event.factor, 1)
    return { sessionDate, close: close / adjustment }
  })
  return completeHistory(request, currency, basis, observations)
}

/** Global EOD identifies the actual exchange and ticker; the currency comes from that listing. */
export function normalizeEodHistory(data: unknown, splits: unknown, request: DailyHistoryRequest, exchange: string, ticker: string, symbol: string, currency: string) {
  const observations = rows(data).map(row => {
    if (row.exchange !== exchange || row.code !== ticker || (row.currency !== undefined && normalizeCurrency(row.currency) !== currency)) throw new MarketDataError('invalidResponse')
    return { symbol, currency, date: row.date, close: row.close, adjusted_close: row.adjusted_close }
  })
  return normalizeStockHistory(observations, splits, request, symbol, currency)
}

export function normalizeEtfQuotes(data: unknown, request: DailyHistoryRequest, currency: string) {
  if (!Array.isArray(data)) throw new MarketDataError('invalidResponse')
  // The quote endpoint occasionally returns multiple timestamps for one day.
  // Use the last timestamp; conflicting prices at that same timestamp are ambiguous.
  const daily = new Map<string, { timestamp: number; close: number; ambiguous: boolean }>()
  for (const row of data) {
    if (!Array.isArray(row) || typeof row[0] !== 'number' || !Number.isFinite(row[0]) || !price(row[1])) throw new MarketDataError('invalidResponse')
    const timestamp = new Date(row[0])
    if (!Number.isFinite(timestamp.getTime())) throw new MarketDataError('invalidResponse')
    const sessionDate = timestamp.toISOString().slice(0, 10)
    const previous = daily.get(sessionDate)
    if (!previous || previous.timestamp < row[0]) {
      daily.set(sessionDate, { timestamp: row[0], close: row[1], ambiguous: false })
    } else if (previous.timestamp === row[0] && previous.close !== row[1]) {
      previous.ambiguous = true
    }
  }
  const observations = [...daily.entries()]
    .filter(([, quote]) => !quote.ambiguous)
    .map(([sessionDate, quote]) => ({ sessionDate, close: quote.close }))
  return completeHistory(request, currency, 'providerQuote', observations)
}

export function normalizeChartHistory(data: unknown, request: DailyHistoryRequest, currency: string) {
  const chart = data as { t?: unknown[]; c?: unknown[]; currency?: unknown }
  if (!Array.isArray(chart?.t) || !Array.isArray(chart.c) || chart.t.length !== chart.c.length || normalizeCurrency(chart.currency) !== currency) throw new MarketDataError('invalidResponse')
  const quotes = chart.t.map((timestamp, index) => {
    if (typeof timestamp !== 'number' || !Number.isFinite(timestamp)) throw new MarketDataError('invalidResponse')
    return [timestamp * 1000, chart.c![index]]
  })
  return normalizeEtfQuotes(quotes, request, currency)
}

export function normalizeFundHistory(data: unknown, request: DailyHistoryRequest, isin: string, currency: string) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new MarketDataError('invalidResponse')
  const fund = data as Record<string, unknown>
  // The new endpoint supplies share-class identity and currency in the envelope.
  // Validate both before using any NAV, rather than looking up separate metadata.
  if (fund.isin !== isin || normalizeCurrency(fund.currency) !== currency) throw new MarketDataError('invalidResponse')
  return completeHistory(request, currency, 'nav', rows(fund.navs).map(row => {
    if (!row) throw new MarketDataError('invalidResponse')
    const sessionDate = date(row.date), close = price(row.nav)
    if (!sessionDate || close === undefined) throw new MarketDataError('invalidResponse')
    return { sessionDate, close }
  }))
}

export class EulerpoolSearch implements MarketDataSource {
  onAuthenticationFailure?: () => void
  connectionError?: MarketDataError
  private validation?: Promise<unknown>
  private scope: ReturnType<typeof accountScope>
  readonly quota: EulerpoolQuota
  private controller = new AbortController()
  private cache = new Map<string, { data: unknown; expires: number }>()
  private histories = new Map<string, Snapshot>()
  private pending = new Map<string, Promise<DailyHistory>>()
  private metadata = new Map<string, InstrumentMetadata>()
  private actionsUnavailable = false
  constructor(private key: string, readonly revision?: string) {
    this.scope = accountScope(key)
    this.quota = new EulerpoolQuota(this.scope)
  }

  resetMemory() {
    this.controller.abort()
    this.controller = new AbortController()
    this.cache.clear()
    this.histories.clear()
    this.pending.clear()
    this.metadata.clear()
    this.actionsUnavailable = false
  }

  async clear() {
    if (this.revision) await resetHistoryCache(this.revision)
    this.resetMemory()
  }

  disconnect() { this.resetMemory(); this.key = ''; this.quota.close() }

  private async request(path: string, signal?: AbortSignal, validation = false, ttl = 0): Promise<unknown> {
    const combined = AbortSignal.any([this.controller.signal, ...(signal ? [signal] : [])])
    combined.throwIfAborted()
    if (!validation && this.validation) await this.validation
    combined.throwIfAborted()
    if (this.connectionError) throw this.connectionError
    const cached = this.cache.get(path)
    if (cached && cached.expires > Date.now()) return cached.data
    try {
      const reservation = await this.quota.reserve()
      combined.throwIfAborted()
      const response = await fetch('https://api.eulerpool.com/api/1/' + path, { headers: { Authorization: 'Bearer ' + this.key, Accept: 'application/json' }, credentials: 'omit', cache: 'no-store', signal: AbortSignal.any([combined, AbortSignal.timeout(20000)]) })
      const data = await response.json().catch(() => null)
      await this.quota.record(reservation, response, data?.code)
      if (!response.ok) {
        if (response.status === 403 && path.startsWith('market/global/splits?') &&
          data?.code === 'addon_required' && data.addon === 'actions') {
          this.actionsUnavailable = true
          return undefined
        }
        if (response.status === 401) { if (!validation) this.onAuthenticationFailure?.(); throw new MarketDataError('authentication') }
        throw new MarketDataError(response.status === 403 ? 'notEntitled' : response.status === 404 || response.status === 400 ? 'unavailable' : response.status >= 500 ? 'network' : 'invalidResponse')
      }
      if (!data || typeof data !== 'object') throw new MarketDataError('invalidResponse')
      if (ttl > 0) { this.cache.set(path, { data, expires: Date.now() + ttl }); if (this.cache.size > 80) this.cache.delete(this.cache.keys().next().value!) }
      return data
    } catch (error) { combined.throwIfAborted(); if (error instanceof MarketDataError) throw error; throw new MarketDataError('network') }
  }
  async validate() {
    this.validation = this.request('equity/search?q=AAPL', undefined, true, 60000)
    try { await this.validation }
    finally { this.validation = undefined }
  }

  private async lookup(params: URLSearchParams, signal?: AbortSignal) {
    const results = normalizeListings(await this.request('market/global/tickers?' + params, signal, false, 900000))
    for (const item of results) this.metadata.set(item.id, item)
    return results
  }
  private async searchByIsin(isin: string, signal?: AbortSignal) {
    const results = (await this.lookup(new URLSearchParams({ isin, limit: '100' }), signal))
      .filter(item => !item.isin || item.isin === isin)
      .map(item => ({ ...item, isin }))
    if (!isin.startsWith('US') || results.some(item => usMarkets.has(item.mic))) return results

    try {
      const listing = await this.findUsListing(isin, signal)
      return listing ? [listing, ...results] : results
    } catch (error) {
      if (results.length && error instanceof MarketDataError && error.code !== 'authentication') return results
      throw error
    }
  }

  private async findUsListing(isin: string, signal?: AbortSignal) {
    // The global catalog can omit the US listing in an ISIN search. Resolve the
    // ticker separately and verify the venue and currency before offering it.
    const response = await this.request('equity/search?q=' + isin, signal, false, 900000) as { results?: unknown }
    if (!Array.isArray(response?.results)) return
    const code = rows(response.results)
      .filter(row => field(row?.isin)?.toUpperCase() === isin)
      .map(row => field(row.ticker)?.toUpperCase())
      .find(ticker => ticker && /^[A-Z0-9-]+$/.test(ticker))
    if (!code) return
    const candidates = await this.lookup(new URLSearchParams({ code, exchange: 'US', limit: '100' }), signal)
    const listing = candidates.find(item => item.ticker === code && usMarkets.has(item.mic) &&
      item.currency === 'USD' && (!item.isin || item.isin === isin))
    return listing && { ...listing, isin }
  }

  async search(query: string, signal?: AbortSignal) {
    const normalized = query.trim().toUpperCase()
    if (normalized.length < minimumSearchLength) return []
    if (isinPattern.test(normalized)) return this.searchByIsin(normalized, signal)
    const terms = searchTerms(query)
    if (terms.length > 1) {
      // Fetch one candidate set, then match the remaining terms across listing fields.
      const isin = terms.find(term => isinPattern.test(term.toUpperCase()))
      const keywords = terms.filter(term => !/^(eur|usd|gbp|gbx|chf|jpy|cad|aud|etf|fund|fondo|ucits)$/.test(term))
      const name = (keywords.length ? keywords : terms).reduce((a, b) => a.length >= b.length ? a : b)
      const params = new URLSearchParams({ limit: '100' })
      if (isin) params.set('isin', isin.toUpperCase())
      else if (keywords.length === 1 && /^[a-z0-9-]{1,6}$/.test(name)) params.set('code', name.toUpperCase())
      else params.set('name', name)
      let results = await this.lookup(params, signal)
      if (params.has('code') && !results.length) {
        results = await this.lookup(new URLSearchParams({ name, limit: '100' }), signal)
      }
      return matchingListings(results, query)
    }
    const ticker = normalized.split('.')[0]
    if (/^[A-Z0-9-]+$/.test(ticker)) {
      const results = await this.lookup(new URLSearchParams({ code: ticker, limit: '100' }), signal)
      if (results.length) return normalized.includes('.') ? results.filter(item => Object.values(exchanges).some(exchange => exchange.mic === item.mic && normalized === item.ticker + exchange.suffix)) : results
    }
    return this.lookup(new URLSearchParams({ name: query.trim(), limit: '100' }), signal)
  }

  async resolveInstrument(id: string, signal?: AbortSignal): Promise<InstrumentMetadata | undefined> {
    const cached = this.metadata.get(id)
    if (cached?.name) return cached
    if (isShareClass(id)) {
      const [, isin] = id.split(':')
      return (await this.lookup(new URLSearchParams({ isin, limit: '100' }), signal)).find(item => item.id === id)
    }
    const { mic, ticker, currency } = listingIdentity(id)
    const code = nasdaqMics.has(mic) ? 'US' : ['XNYS', 'ARCX'].includes(mic) ? 'US' : Object.keys(exchanges).find(key => exchanges[key].mic === mic)
    if (!code) return undefined
    const matches = await this.lookup(new URLSearchParams({ code: ticker, exchange: code, limit: '100' }), signal)
    const match = matches.find(item => item.id === id || (nasdaqMics.has(mic) && nasdaqMics.has(item.mic) && item.ticker === ticker && item.currency === currency))
    return match && { ...match, id, mic }
  }

  private async readCache(requests: DailyHistoryRequest[]) {
    if (!this.revision) return
    try {
      const { id } = await this.scope
      return await readSnapshots(this.revision, id, requests)
    } catch { /* History storage is optional. Continue with memory and the normal quota checks. */ }
  }

  async cachedHistories(requests: DailyHistoryRequest[]): Promise<Array<DailyHistory & { needsRefresh?: boolean }>> {
    const stored = await this.readCache(requests)
    return requests.flatMap(request => {
      const snapshot = stored?.snapshots.find(item => item.instrumentId === request.instrumentId)
      if (!snapshot) return []
      const { history, needsRefresh } = historyCoverage(snapshot, request)
      if (this.connectionError) return [{ ...history, refreshError: this.connectionError }]
      return [needsRefresh ? { ...history, needsRefresh } : history]
    })
  }

  async dailyHistory(request: DailyHistoryRequest, signal?: AbortSignal): Promise<DailyHistory> {
    const target = historyTarget(new Date(), request.instrumentId)
    if (request.throughSessionDate >= target.throughSessionDate) request = { ...request, ...target }
    const combined = AbortSignal.any([this.controller.signal, ...(signal ? [signal] : [])])
    combined.throwIfAborted()
    const key = JSON.stringify([request.instrumentId, request.sessions, request.throughSessionDate])
    const pending = this.pending.get(key)
    if (pending) return pending
    const load = () => this.loadHistory(request, combined)
    const locks = globalThis.navigator?.locks
    const task = this.revision && locks
      ? locks.request(JSON.stringify(['Eulerpool', this.revision, request.instrumentId]), { signal: combined }, load)
      : load()
    this.pending.set(key, task)
    try { return await task }
    finally { if (this.pending.get(key) === task) this.pending.delete(key) }
  }

  private async loadHistory(request: DailyHistoryRequest, signal: AbortSignal) {
    const { instrumentId, sessions } = request
    const stored = await this.readCache([request])
    signal.throwIfAborted()
    const memory = this.histories.get(instrumentId)
    const snapshot = stored?.snapshots[0] ?? (memory && validSnapshot(memory, request) ? memory : undefined)
    const cached = snapshot && historyCoverage(snapshot, request)
    if (cached && !cached.needsRefresh) return cached.history
    if (this.connectionError) {
      if (cached) return { ...cached.history, attempt: undefined, refreshError: this.connectionError }
      throw this.connectionError
    }
    let fresh: Snapshot
    try {
      const history = await this.fetchHistory(request, signal)
      signal.throwIfAborted()
      const regressed = cached && cached.history.prices.at(-1)!.sessionDate > history.prices.at(-1)!.sessionDate
      fresh = regressed ? snapshot! : { history, sessions, checkedShortEod: true }
      if (regressed || history.stale) fresh = { ...fresh, attempt: refreshAttempt(request, cached?.history.attempt) }
    } catch (error) {
      signal.throwIfAborted()
      if (error instanceof MarketDataError && ['authentication', 'notEntitled'].includes(error.code)) {
        this.histories.delete(instrumentId)
        if (this.revision) await historyDatabase.histories.delete([this.revision, instrumentId]).catch(() => {})
      }
      if (snapshot && cached && validSnapshot(snapshot, request) && canRetainHistory(error)) {
        fresh = { ...snapshot, attempt: refreshAttempt(request, cached.history.attempt, error) }
      } else throw error
    }
    if (usesEquityCandles(instrumentId)) fresh = { ...fresh, checkedEquityCandles: true }
    this.histories.set(instrumentId, fresh)
    if (this.histories.size > maximumHistories) this.histories.delete(this.histories.keys().next().value!)
    if (stored) {
      try { await saveSnapshot(stored.version, stored.scope, fresh) }
      catch { /* Keep the successful response in memory if IndexedDB is full. */ }
    }
    signal.throwIfAborted()
    return historyCoverage(fresh, request).history
  }

  private async fetchHistory(request: DailyHistoryRequest, signal: AbortSignal): Promise<DailyHistory> {
    const from = new Date(Date.parse(request.throughSessionDate) - Math.ceil(request.sessions * 1.8) * 86400000).toISOString().slice(0, 10)
    const params = new URLSearchParams({ from, to: request.throughSessionDate, limit: String(Math.max(request.sessions + 50, 550)) })
    let history: DailyHistory
    if (isShareClass(request.instrumentId)) {
      const [, isin, currency] = request.instrumentId.split(':')
      history = normalizeFundHistory(await this.request(`mutual-fund/nav/${encodeURIComponent(isin)}?${params}`, signal), request, isin, currency)
    } else {
      const { mic, ticker, type, currency } = listingIdentity(request.instrumentId)
      if (usesEquityCandles(request.instrumentId)) {
        const query = new URLSearchParams({ from, to: request.throughSessionDate })
        return normalizeEquityCandles(await this.request(`equity/candles/${encodeURIComponent(ticker)}?${query}`, signal), request, currency)
      }
      const code = nasdaqMics.has(mic) ? 'NASDAQ' : Object.keys(exchanges).find(key => exchanges[key].mic === mic)
      if (!code) throw new MarketDataError('unavailable')
      const symbol = `${code}:${ticker}`
      if (type === 'mutualFund') throw new MarketDataError('unavailable')
      const splitPath = 'market/global/splits?' + new URLSearchParams({ symbol, from, to: request.throughSessionDate, limit: '100' })
      const getSplits = () => this.actionsUnavailable ? undefined : this.request(splitPath, signal, false, 86400000)
      const europeanEtf = type === 'etf' && Boolean(exchanges[code].suffix)
      const requiresCurrency = currency === 'GBP' || currency === 'GBX'
      if (europeanEtf) {
        const metadata = this.metadata.get(request.instrumentId) ?? (await this.lookup(new URLSearchParams({ code: ticker, exchange: code, limit: '100' }), signal)).find(item => item.id === request.instrumentId)
        if (!metadata || metadata.currency !== currency || metadata.mic !== mic) throw new MarketDataError('unavailable')
      }
      // The separate global EOD feed can be newer than the global prices or ETF quote feeds.
      // A recent IPO can have fewer than 200 sessions even with complete coverage.
      // Check the chart for additional depth before accepting a short ETF series.
      const eodExchange = ['NASDAQ', 'NYSE', 'ARCA'].includes(code) ? 'US' : code
      const minimum = Math.min(200, request.sessions)
      let preferred: DailyHistory | undefined
      if (!requiresCurrency) {
        try {
          const eod = await this.request(`market/global/eod/${encodeURIComponent(eodExchange)}/${encodeURIComponent(ticker)}?${params}`, signal)
          if (rows(eod).length) {
            const splits = await getSplits()
            preferred = normalizeEodHistory(eod, splits, request, eodExchange, ticker, symbol, currency)
          }
        } catch (error) {
          signal?.throwIfAborted()
          if (!(error instanceof MarketDataError) || !['unavailable', 'invalidResponse', 'notEntitled'].includes(error.code)) throw error
        }
      }
      if (europeanEtf && (!preferred || preferred.prices.length < minimum || preferred.stale)) {
        try {
          const chartQuery = new URLSearchParams({ resolution: 'D', from: String(Date.parse(from) / 1000), to: String((Date.parse(request.throughSessionDate) + 86400000) / 1000 - 1) })
          const chart = normalizeChartHistory(await this.request(`charting/ohlcv/${encodeURIComponent(ticker + exchanges[code].suffix)}?${chartQuery}`, signal), request, currency)
          if (!preferred || chart.prices.at(-1)!.sessionDate > preferred.prices.at(-1)!.sessionDate ||
            (chart.prices.at(-1)!.sessionDate === preferred.prices.at(-1)!.sessionDate && chart.prices.length > preferred.prices.length)) preferred = chart
        } catch (error) {
          signal?.throwIfAborted()
          if (!(error instanceof MarketDataError) || !['unavailable', 'invalidResponse', 'notEntitled'].includes(error.code)) throw error
        }
      }
      if (preferred && !preferred.stale && (preferred.prices.length >= minimum ||
        (!europeanEtf && preferred.prices.at(-1)?.sessionDate === request.throughSessionDate))) {
        history = preferred
      } else {
        try {
          let fallback: DailyHistory
          if (europeanEtf && !requiresCurrency) {
            const query = new URLSearchParams({ startdate: String(Date.parse(from)), enddate: String(Date.parse(request.throughSessionDate) + 86400000 - 1) })
            fallback = normalizeEtfQuotes(await this.request(`etf/quotes/${encodeURIComponent(ticker + exchanges[code].suffix)}?${query}`, signal), request, currency)
          } else {
            const data = await this.request(`market/global/prices/${encodeURIComponent(symbol)}?${params}`, signal)
            if (!rows(data).length) throw new MarketDataError('unavailable')
            const splits = await getSplits()
            fallback = normalizeStockHistory(data, splits, request, symbol, currency)
          }
          history = fallback
          if (preferred) {
            const latest = preferred.prices.at(-1)!.sessionDate
            const other = fallback.prices.at(-1)!.sessionDate
            if (latest > other || (latest === other && preferred.prices.length >= Math.min(minimum, fallback.prices.length))) history = preferred
          }
        } catch (error) {
          signal?.throwIfAborted()
          if (!preferred || !(error instanceof MarketDataError) || !['unavailable', 'invalidResponse', 'notEntitled'].includes(error.code)) throw error
          history = preferred
        }
      }
    }
    return history
  }
}
