import { listingIdentity } from './marketData'

export function eligibleHistoryDate(now = new Date(), instrumentId?: string): string {
  const expanded = instrumentId && listingIdentity(instrumentId).type
  // Request the last completed calendar date for global listings and reported NAVs.
  if (expanded || instrumentId?.startsWith('NAV:')) return new Date(now.getTime() - 86400000).toISOString().slice(0, 10)
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(now)
  const part = (type: string) => Number(parts.find(item => item.type === type)?.value)
  return new Date(Date.UTC(part('year'), part('month') - 1, part('day') - (part('hour') < 6 ? 2 : 1))).toISOString().slice(0, 10)
}
