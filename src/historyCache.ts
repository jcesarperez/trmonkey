import Dexie, { type Table } from 'dexie'
import { isShareClass, listingIdentity, MarketDataError, type DailyHistory, type DailyHistoryRequest } from './marketData'

const historyRetention = 7 * 86400000
export const maximumHistories = 100

export interface Snapshot {
  history: DailyHistory
  sessions: number
  checkedShortEod?: boolean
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
    !validDate(history.throughSessionDate) || history.throughSessionDate > throughSessionDate || !Number.isInteger(sessions) || sessions <= 0 ||
    !Array.isArray(history.prices) || !history.prices.length || history.prices.length > sessions) return false
  const { type, currency } = listingIdentity(instrumentId)
  const nav = isShareClass(instrumentId)
  if (history.currency !== (nav ? instrumentId.split(':')[2] : currency)) return false
  const validBasis = nav ? history.priceBasis === 'nav' :
    ['splitAdjusted', 'splitAndDividendAdjusted', 'raw'].includes(history.priceBasis) ||
    (type === 'etf' && history.priceBasis === 'providerQuote')
  if (!validBasis) return false
  return history.prices.every((price, index, prices) =>
    price && Number.isFinite(price.close) && price.close > 0 && validDate(price.sessionDate) &&
    price.sessionDate <= history.throughSessionDate && (!index || price.sessionDate > prices[index - 1].sessionDate))
}

export function historyCoverage(entry: Snapshot | { history: DailyHistory; needsRefresh?: boolean }, request: DailyHistoryRequest) {
  const { history } = entry
  let needsRefresh = history.throughSessionDate !== request.throughSessionDate
  if ('sessions' in entry) {
    // Older adapters discarded short EOD responses for newly listed stocks.
    const uncheckedShortEod = !entry.checkedShortEod && history.stale && history.priceBasis === 'splitAdjusted' && history.prices.length < 200
    needsRefresh ||= entry.sessions < request.sessions || Boolean(uncheckedShortEod)
  } else {
    // The provider has already assessed the snapshot's depth and short history.
    needsRefresh ||= Boolean(entry.needsRefresh)
  }
  const prices = history.prices.length > request.sessions ? history.prices.slice(-request.sessions) : history.prices
  return { history: { ...history, prices, stale: history.stale || needsRefresh }, needsRefresh }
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
    await histories.put({ account, scope, instrumentId, fetchedAt, history: snapshot.history, sessions: snapshot.sessions, checkedShortEod: snapshot.checkedShortEod })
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
