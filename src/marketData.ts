export const minimumSearchLength = 3

export type InstrumentId = string
export const isShareClass = (id: InstrumentId) => id.startsWith('NAV:')
export const shareClassIsin = (id: InstrumentId) => isShareClass(id) ? id.split(':')[1] : undefined

export type InstrumentType = 'stock' | 'etf' | 'mutualFund'

/** Identity and reference data for a market listing or NAV share class. */
export interface InstrumentMetadata {
  id: InstrumentId
  ticker: string
  aliases?: string[]
  mic: string
  name?: string
  exchange?: string
  currency?: string
  type?: InstrumentType
  isin?: string
  country?: string
  timezone?: string
  source?: string
  sourceUrl?: string
  requiredPlan?: string
}

/** A completed trading session or reported share-class valuation date. */
export interface DailyPrice {
  sessionDate: string // YYYY-MM-DD
  close: number
  open?: number
  high?: number
  low?: number
  volume?: number
}

export type PriceBasis = 'splitAdjusted' | 'splitAndDividendAdjusted' | 'raw' | 'nav' | 'providerQuote'

export interface RefreshAttempt {
  target: string
  attemptedAt: number
  count: number
  nextAt: number | null
  error?: MarketDataErrorCode
}

export interface DailyHistory {
  instrumentId: InstrumentId
  source: string
  sourceUrl?: string
  currency: string
  priceBasis: PriceBasis
  fetchedAt: string // UTC ISO-8601 timestamp
  /** Inclusive requested date bound in the exchange calendar. */
  throughSessionDate: string
  /** Unique valid observations in chronological order. May be shorter than requested. */
  prices: DailyPrice[]
  /** Missing sessions verified against a trading calendar, when available. */
  missingSessions?: string[]
  stale?: boolean
  freshness?: 'current' | 'stale' | 'unverified'
  attempt?: RefreshAttempt
  /** A failed refresh left a usable, delayed series. */
  refreshError?: MarketDataError
}

export interface DailyHistoryRequest {
  /** null means the ceiling is conservative and the latest session cannot be verified. */
  expectedDate?: string | null
  retry?: boolean
  instrumentId: InstrumentId
  sessions: number
  /** Inclusive upper bound in the exchange calendar (YYYY-MM-DD). */
  throughSessionDate: string
}

export type MarketDataErrorCode =
  | 'authentication'
  | 'notEntitled'
  | 'rateLimited'
  | 'unavailable'
  | 'network'
  | 'invalidResponse'

export class MarketDataError extends Error {
  constructor(
    readonly code: MarketDataErrorCode,
    readonly retryAfter?: number, // Seconds, when known.
  ) {
    super(code)
    this.name = 'MarketDataError'
  }
}

/** Fetch reference data and daily history independently of the UI or storage. */
export interface MarketDataSource {
  search(query: string, signal?: AbortSignal): Promise<InstrumentMetadata[]>
  cachedHistories?(requests: DailyHistoryRequest[]): Promise<Array<DailyHistory & { needsRefresh?: boolean }>>
  dailyHistory(request: DailyHistoryRequest, signal?: AbortSignal): Promise<DailyHistory>
}

// Expanded identities include the type and quoted currency. Legacy US IDs stay intact.
export function listingIdentity(id: InstrumentId) {
  const [mic, ticker, type, currency] = id.split(':')
  return { mic, ticker, type: type as InstrumentType | undefined, currency: currency ?? 'USD' }
}

export function usesEquityCandles(id: InstrumentId) {
  const { mic, currency, type } = listingIdentity(id)
  return currency === 'USD' && type !== 'mutualFund' && ['XNAS', 'XNGS', 'XNMS', 'XNCM', 'XNYS', 'ARCX'].includes(mic)
}

export function normalizeCurrency(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const code = value.trim()
  if (code === 'GBp' || code === 'GBX') return 'GBX'
  return /^[A-Z]{3}$/.test(code.toUpperCase()) ? code.toUpperCase() : undefined
}
