export type InstrumentId = string
export type InstrumentType = 'stock' | 'etf'

/** Identity and reference data for an individual market listing. */
export interface InstrumentMetadata {
  id: InstrumentId
  ticker: string
  mic: string
  name?: string
  exchange?: string
  currency?: string
  type?: InstrumentType
}

/** A completed trading session, dated in the listing's exchange calendar. */
export interface DailyPrice {
  sessionDate: string // YYYY-MM-DD
  close: number
  open?: number
  high?: number
  low?: number
  volume?: number
}

export type PriceBasis = 'splitAdjusted' | 'splitAndDividendAdjusted' | 'raw'

export interface DailyHistory {
  instrumentId: InstrumentId
  source: string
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
}

export interface DailyHistoryRequest {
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
  dailyHistory(request: DailyHistoryRequest, signal?: AbortSignal): Promise<DailyHistory>
}
