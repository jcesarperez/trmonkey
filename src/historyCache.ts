import Dexie, { type Table } from 'dexie'
import { freshness, historyTarget, validSession } from './history'
import { isShareClass, listingIdentity, usesEquityCandles, MarketDataError, type DailyHistory, type DailyHistoryRequest, type RefreshAttempt } from './marketData'

const historyRetention = 7 * 86400000
export const maximumHistories = 100

export interface Snapshot {
  history: DailyHistory
  sessions: number
  checkedShortEod?: boolean
  checkedEquityCandles?: boolean
  attempt?: RefreshAttempt
}

const retryDelays = [60 * 60000, 4 * 60 * 60000]

export function refreshAttempt(request: DailyHistoryRequest, previous?: RefreshAttempt, error?: MarketDataError) {
  const target = request.throughSessionDate
  const attemptedAt = Date.now()
  if (request.retry && !error && previous?.target === target && previous.nextAt !== null && previous.nextAt > attemptedAt) {
    return { ...previous, attemptedAt }
  }
  const completed = previous?.target === target ? previous.count : 0
  const count = completed + (error?.code === 'rateLimited' ? 0 : 1)
  const delay = retryDelays[count - 1]
  // Session labels are exchange-local dates. The final retry must not be used
  // up overnight before the provider's next morning publication window.
  const morning = Date.parse(target + 'T07:00:00Z') + 86400000
  const nextAt = error?.code === 'rateLimited' ? attemptedAt + (error.retryAfter ?? 60) * 1000
    : delay && !error && request.expectedDate !== null
      ? Math.max(attemptedAt + delay, count === 2 ? morning : 0) : null
  return { target, attemptedAt, count, nextAt, error: error?.code }
}

interface StoredSnapshot extends Snapshot {
  account: string
  scope: string
  instrumentId: string
  fetchedAt: string
}

interface CacheGeneration {
  account: string
  generation: string
}

class HistoryDatabase extends Dexie {
  histories!: Table<StoredSnapshot, [string, string]>
  // Keep the existing table name for browsers that already have stored histories.
  permissions!: Table<CacheGeneration, string>

  constructor() {
    super('trmonkey-eulerpool-history')
    this.version(1).stores({ histories: '[account+instrumentId], account, fetchedAt', permissions: 'account' })
  }
}

export const historyDatabase = new HistoryDatabase()
const { histories, permissions: generations } = historyDatabase

function validDate(date: string) {
  return typeof date === 'string' && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date
}

export function retained(history: DailyHistory, now = Date.now()) {
  const age = now - Date.parse(history.fetchedAt)
  return age >= 0 && age < historyRetention
}

export function canRetainHistory(error: unknown): error is MarketDataError {
  return error instanceof MarketDataError && ['network', 'rateLimited', 'invalidResponse', 'unavailable'].includes(error.code)
}

export function validSnapshot(snapshot: Snapshot, request: Pick<DailyHistoryRequest, 'instrumentId' | 'throughSessionDate'>) {
  const { history, sessions } = snapshot
  const { instrumentId, throughSessionDate } = request
  if (!retained(history) || history.source !== 'Eulerpool' || history.instrumentId !== instrumentId ||
    !validDate(history.throughSessionDate) || !Number.isInteger(sessions) || sessions <= 0 ||
    !Array.isArray(history.prices) || !history.prices.length || history.prices.length > sessions) return false
  // A legacy ceiling may include closed days beyond today's completed session.
  if (history.throughSessionDate > throughSessionDate && historyTarget(new Date(), instrumentId).throughSessionDate !== throughSessionDate) return false
  const { type, currency } = listingIdentity(instrumentId)
  const nav = isShareClass(instrumentId)
  if (history.currency !== (nav ? instrumentId.split(':')[2] : currency)) return false
  const validBasis = nav ? history.priceBasis === 'nav' :
    ['splitAdjusted', 'splitAndDividendAdjusted', 'raw'].includes(history.priceBasis) ||
    (type === 'etf' && history.priceBasis === 'providerQuote')
  if (!validBasis) return false
  return history.prices.every((price, index, prices) =>
    price && Number.isFinite(price.close) && price.close > 0 && validDate(price.sessionDate) &&
    price.sessionDate <= history.throughSessionDate && (!index || price.sessionDate > prices[index - 1].sessionDate)) &&
    history.prices.some(price => price.sessionDate <= throughSessionDate && validSession(instrumentId, price.sessionDate))
}

export function historyCoverage(entry: Snapshot | { history: DailyHistory; needsRefresh?: boolean }, request: DailyHistoryRequest, now = Date.now()): { history: DailyHistory; needsRefresh: boolean } {
  const { history } = entry
  const prices = history.prices.filter(price => price.sessionDate <= request.throughSessionDate &&
    validSession(request.instrumentId, price.sessionDate)).slice(-request.sessions)
  const status = freshness(request, prices.at(-1)?.sessionDate ?? '')
  const previous = 'sessions' in entry ? entry.attempt : history.attempt
  // An exhausted schedule from the legacy feed must not block the new endpoint.
  const legacyAttempt = 'sessions' in entry && status === 'stale' && usesEquityCandles(request.instrumentId) &&
    !entry.checkedEquityCandles && previous?.error !== 'rateLimited'
  const attempt = !legacyAttempt && previous?.target === request.throughSessionDate ? previous : undefined
  // A published NAV may arrive after the initial daily check. A manual refresh
  // must be allowed to query it again, even if the request ceiling is unchanged.
  const manualNav = Boolean(request.retry && isShareClass(request.instrumentId))
  let needsRefresh = manualNav || status === 'stale' || (status === 'unverified' && history.throughSessionDate !== request.throughSessionDate)
  if ('sessions' in entry) {
    // Older adapters discarded short EOD responses for newly listed stocks.
    const uncheckedShortEod = !entry.checkedShortEod && history.stale && history.priceBasis === 'splitAdjusted' && prices.length < 200
    needsRefresh ||= entry.sessions < request.sessions || Boolean(uncheckedShortEod)
  } else {
    needsRefresh ||= Boolean(entry.needsRefresh)
  }
  if (attempt?.error) needsRefresh = true
  if (attempt && needsRefresh) {
    needsRefresh = (attempt.nextAt !== null && now >= attempt.nextAt) ||
      Boolean(request.retry && attempt.error !== 'rateLimited' && (manualNav || status === 'stale' || attempt.error))
  }
  const refreshError = attempt?.error ? new MarketDataError(attempt.error) : history.refreshError
  return {
    history: { ...history, prices, freshness: status, stale: status === 'stale', attempt, refreshError },
    needsRefresh,
  }
}

async function prune() {
  await histories.where('fetchedAt').belowOrEqual(new Date(Date.now() - historyRetention).toISOString()).delete()
}

export async function hasCachedHistory(account: string) {
  const record = await histories.where('account').equals(account).filter(item => retained(item.history)).first()
  return Boolean(record)
}

export async function readSnapshots(account: string, scope: string, requests: DailyHistoryRequest[]) {
  return historyDatabase.transaction('rw', histories, generations, async () => {
    await prune()
    let version = await generations.get(account)
    if (!version) {
      version = { account, generation: crypto.randomUUID() }
      await generations.put(version)
    }
    const records = await histories.bulkGet(requests.map(({ instrumentId }) => [account, instrumentId]))
    const snapshots = records.filter((record, index): record is StoredSnapshot =>
      Boolean(record && record.scope === scope && record.fetchedAt === record.history?.fetchedAt && record.sessions <= 500 && validSnapshot(record, requests[index])))
    return { version, snapshots, scope }
  })
}

export async function saveSnapshot(version: CacheGeneration, scope: string, snapshot: Snapshot) {
  const { account, generation } = version
  const { instrumentId, fetchedAt, prices } = snapshot.history
  if (snapshot.sessions > 500 || prices.length > 500 || !validSnapshot(snapshot, snapshot.history)) return
  await historyDatabase.transaction('rw', histories, generations, async () => {
    // A clear or credential change can finish while an HTTP request is in flight.
    if ((await generations.get(account))?.generation !== generation) return
    await prune()
    const previous = await histories.get([account, instrumentId])
    if (previous?.scope === scope && previous.history.throughSessionDate > snapshot.history.throughSessionDate) return
    await histories.put({ account, scope, instrumentId, fetchedAt, ...snapshot })
    const excess = await histories.count() - maximumHistories
    if (excess > 0) await histories.orderBy('fetchedAt').limit(excess).delete()
  })
}

export async function resetHistoryCache(account: string, removed = false) {
  return historyDatabase.transaction('rw', histories, generations, async () => {
    await histories.where('account').equals(account).delete()
    if (removed) await generations.delete(account)
    else await generations.put({ account, generation: crypto.randomUUID() })
  })
}
