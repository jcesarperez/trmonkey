import { MarketDataError, listingIdentity, normalizeCurrency, type DailyHistory, type DailyHistoryRequest, type DailyPrice } from './marketData'

export function eligibleHistoryDate(now = new Date(), instrumentId?: string): string {
  const expanded = instrumentId && listingIdentity(instrumentId).type
  // Allow extra publication time for global listings and daily NAVs, even without calendar metadata.
  if (expanded) return new Date(now.getTime() - 2 * 86400000).toISOString().slice(0, 10)
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(now)
  const part = (type: string) => Number(parts.find(item => item.type === type)?.value)
  return new Date(Date.UTC(part('year'), part('month') - 1, part('day') - (part('hour') < 6 ? 2 : 1))).toISOString().slice(0, 10)
}

export function normalizeHistory(data: unknown, request: DailyHistoryRequest): DailyHistory {
  const response = data as { meta?: Record<string, unknown>; values?: Record<string, unknown>[] }
  const { mic, ticker, type, currency } = listingIdentity(request.instrumentId)
  const meta = response?.meta
  if (!meta || meta.symbol !== ticker || meta.mic_code !== mic || normalizeCurrency(meta.currency) !== currency || (type && meta.type !== (type === 'mutualFund' ? 'Mutual Fund' : 'ETF')) || meta.interval !== '1day' || !Array.isArray(response.values)) {
    throw new MarketDataError('invalidResponse')
  }
  const observations = new Map<string, DailyPrice>()
  for (const row of response.values) {
    const date = row?.datetime
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date) throw new MarketDataError('invalidResponse')
    if (date > request.throughSessionDate) continue
    const close = typeof row.close === 'string' || typeof row.close === 'number' ? Number(row.close) : NaN
    if (!Number.isFinite(close) || close <= 0 || (observations.has(date) && observations.get(date)?.close !== close)) throw new MarketDataError('invalidResponse')
    observations.set(date, { sessionDate: date, close })
  }
  const prices = [...observations.values()].sort((a, b) => a.sessionDate.localeCompare(b.sessionDate)).slice(-request.sessions)
  if (!prices.length) throw new MarketDataError('unavailable')
  return { instrumentId: request.instrumentId, source: 'Twelve Data', currency, priceBasis: type === 'mutualFund' ? 'nav' : 'splitAdjusted', fetchedAt: new Date().toISOString(), throughSessionDate: request.throughSessionDate, prices }
}
