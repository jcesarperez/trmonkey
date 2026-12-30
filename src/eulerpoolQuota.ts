import Dexie, { liveQuery, type Table } from 'dexie'
import { MarketDataError } from './marketData'

const dayMs = 86400000
const dailyLimit = 100
const monthlyLimit = 1000

interface Report { used: number; reservation: number }

interface Budget {
  id: string
  day: number
  month: string
  dayCount: number
  monthCount: number
  pausedUntil: number
  confirmedDay?: Report
  confirmedMonth?: Report
}

class QuotaDatabase extends Dexie {
  budgets!: Table<Budget, string>
  settings!: Table<{ id: string; salt: string }, string>
  constructor() {
    super('trmonkey-provider-quota')
    this.version(1).stores({ budgets: 'id', settings: 'id' })
  }
}

export async function accountScope(key: string) {
  const db = new QuotaDatabase()
  const salt = await db.transaction('rw', db.settings, async () => {
    const previous = await db.settings.get('salt')
    if (previous) return previous.salt
    const salt = crypto.randomUUID()
    await db.settings.put({ id: 'salt', salt })
    return salt
  })
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + 'Eulerpool:' + key))
  return { db, id: Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('') }
}

function currentBudget(id: string, previous?: Budget): Budget {
  const now = new Date()
  const day = Math.floor(now.getTime() / dayMs)
  const month = now.toISOString().slice(0, 7)
  const sameDay = previous?.day === day
  const sameMonth = previous?.month === month
  return {
    id, day, month, pausedUntil: previous?.pausedUntil ?? 0,
    dayCount: sameDay ? previous.dayCount : 0,
    monthCount: sameMonth ? previous.monthCount : 0,
    confirmedDay: sameDay ? previous.confirmedDay : undefined,
    confirmedMonth: sameMonth ? previous.confirmedMonth : undefined,
  }
}

function usage(count: number, confirmed: Report | undefined, limit: number, reset: number) {
  const used = Math.min(confirmed ? confirmed.used + count - confirmed.reservation : count, limit)
  return { used, limit, remaining: limit - used, reset, estimated: confirmed?.reservation !== count }
}

function snapshot(budget: Budget) {
  const start = new Date(budget.day * dayMs)
  const daily = usage(budget.dayCount, budget.confirmedDay, dailyLimit, (budget.day + 1) * dayMs)
  const monthly = usage(budget.monthCount, budget.confirmedMonth, monthlyLimit, Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1))
  const retryAt = Math.max(budget.pausedUntil, daily.remaining ? 0 : daily.reset, monthly.remaining ? 0 : monthly.reset)
  return { daily, monthly, retryAt: retryAt > Date.now() ? retryAt : 0 }
}

export type QuotaUsage = ReturnType<typeof snapshot>

function reportedUsage(headers: Headers, suffix: string, limit: number) {
  const remaining = headers.get('X-RateLimit-Remaining' + suffix)
  const reportedLimit = headers.get('X-RateLimit-Limit' + suffix)
  if (reportedLimit !== null && Number(reportedLimit) !== limit) return
  if (remaining && /^\d+$/.test(remaining) && Number(remaining) <= limit) return limit - Number(remaining)
}

function retryTime(headers: Headers, now: number, daily: boolean, monthly: boolean) {
  const retry = headers.get('Retry-After')
  const retryAt = retry && /^\d+$/.test(retry) ? now + Number(retry) * 1000 : Date.parse(retry ?? '')
  function resetTime(name: string) {
    const reset = headers.get(name)
    if (!reset) return 0
    const timestamp = /^\d+$/.test(reset) ? Number(reset) * (reset.length <= 10 ? 1000 : 1) : Date.parse(reset)
    return timestamp > now ? timestamp : 0
  }
  return Math.max(retryAt > now ? retryAt : 0,
    daily ? resetTime('X-RateLimit-Reset-Day') : 0,
    monthly || !daily ? resetTime('X-RateLimit-Reset') : 0)
}

export class EulerpoolQuota {
  constructor(private scope: ReturnType<typeof accountScope>) {}

  close() { void this.scope.then(({ db }) => db.close(), () => {}) }

  observe(onChange: (usage: QuotaUsage) => void, onError: () => void) {
    let timer: ReturnType<typeof setTimeout>
    let latest: Budget
    function refresh() {
      clearTimeout(timer)
      const value = snapshot(currentBudget(latest.id, latest))
      onChange(value)
      const next = Math.min(value.daily.reset, value.retryAt || Infinity)
      timer = setTimeout(refresh, Math.max(0, next - Date.now()))
    }
    let active = true
    let subscription: { unsubscribe(): void } | undefined
    void this.scope.then(({ db, id }) => {
      if (!active) return
      subscription = liveQuery(() => db.budgets.get(id)).subscribe({
        next: budget => { latest = currentBudget(id, budget); refresh() },
        error: onError,
      })
    }, onError)
    return () => {
      active = false
      subscription?.unsubscribe()
      clearTimeout(timer)
    }
  }

  async reserve() {
    const { db, id } = await this.scope
    return db.transaction('rw', db.budgets, async () => {
      const budget = currentBudget(id, await db.budgets.get(id))
      const { retryAt } = snapshot(budget)
      if (retryAt) throw new MarketDataError('rateLimited', Math.ceil((retryAt - Date.now()) / 1000))
      budget.dayCount++
      budget.monthCount++
      await db.budgets.put(budget)
      return budget
    })
  }

  async record(reservation: Budget, response: Response, code?: string) {
    const daily = code === 'daily_quota_exceeded' ? dailyLimit : reportedUsage(response.headers, '-Day', dailyLimit)
    const monthly = code === 'monthly_quota_exceeded' ? monthlyLimit : reportedUsage(response.headers, '', monthlyLimit)
    if (daily === undefined && monthly === undefined && response.status !== 429) return
    const { db, id } = await this.scope
    const retryAt = await db.transaction('rw', db.budgets, async () => {
      const budget = currentBudget(id, await db.budgets.get(id))
      // Preserve later reservations when requests overlap across tabs.
      if (daily !== undefined && reservation.day === budget.day && reservation.dayCount > (budget.confirmedDay?.reservation ?? 0)) {
        budget.confirmedDay = { used: daily, reservation: reservation.dayCount }
      }
      if (monthly !== undefined && reservation.month === budget.month && reservation.monthCount > (budget.confirmedMonth?.reservation ?? 0)) {
        budget.confirmedMonth = { used: monthly, reservation: reservation.monthCount }
      }
      if (response.status === 429) {
        const now = Date.now()
        const retry = retryTime(response.headers, now, daily === dailyLimit, monthly === monthlyLimit)
        const fallback = snapshot(budget).retryAt || now + 60000
        budget.pausedUntil = Math.max(budget.pausedUntil, retry || fallback)
      }
      await db.budgets.put(budget)
      return snapshot(budget).retryAt
    })
    if (response.status === 429) throw new MarketDataError('rateLimited', Math.max(1, Math.ceil((retryAt - Date.now()) / 1000)))
  }
}
