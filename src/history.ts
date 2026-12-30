import { isShareClass, listingIdentity, type DailyHistoryRequest } from './marketData'

const us = new Set(['XNAS', 'XNGS', 'XNMS', 'XNCM', 'XNYS', 'ARCX'])
const zones: Record<string, string> = {
  XETR: 'Europe/Berlin', XFRA: 'Europe/Berlin', XMUN: 'Europe/Berlin', XDUS: 'Europe/Berlin',
  XLON: 'Europe/London', XSWX: 'Europe/Zurich', XAMS: 'Europe/Amsterdam', XMIL: 'Europe/Rome',
  XPAR: 'Europe/Paris', XMAD: 'Europe/Madrid', XSTO: 'Europe/Stockholm', XBRU: 'Europe/Brussels',
}

// Annual exceptions to weekday trading. Dates are exchange-local session labels.
const usHolidays = new Set([
  '2024-01-01', '2024-01-15', '2024-02-19', '2024-03-29', '2024-05-27', '2024-06-19', '2024-07-04', '2024-09-02', '2024-11-28', '2024-12-25',
  '2025-01-01', '2025-01-09', '2025-01-20', '2025-02-17', '2025-04-18', '2025-05-26', '2025-06-19', '2025-07-04', '2025-09-01', '2025-11-27', '2025-12-25',
  '2026-01-01', '2026-01-19', '2026-02-16', '2026-04-03', '2026-05-25', '2026-06-19', '2026-07-03', '2026-09-07', '2026-11-26', '2026-12-25',
  '2027-01-01', '2027-01-18', '2027-02-15', '2027-03-26', '2027-05-31', '2027-06-18', '2027-07-05', '2027-09-06', '2027-11-25', '2027-12-24',
])
const usEarlyCloses = new Set([
  '2024-07-03', '2024-11-29', '2024-12-24', '2025-07-03', '2025-11-28', '2025-12-24',
  '2026-11-27', '2026-12-24', '2027-11-26',
])
const germanHolidays = new Set([
  '2024-03-29', '2024-04-01', '2025-04-18', '2025-04-21', '2026-04-03', '2026-04-06', '2027-03-26', '2027-03-29',
])
const germanEarlyCloses = new Set([
  '2024-05-09', '2024-05-20', '2024-05-30', '2024-10-03', '2025-05-29', '2025-06-09', '2025-06-19', '2025-10-03',
  '2026-05-14', '2026-05-25', '2026-06-04', '2027-05-06', '2027-05-17', '2027-05-27',
])

// A share class needs its own dealing dates and publication deadlines, including holidays.
export interface NavSchedule {
  timeZone: string
  validThrough: string
  valuations: { date: string; publishedBy: string }[]
}
const navSchedules: Record<string, NavSchedule> = {}

function previousDate(date: string) {
  const day = new Date(date)
  day.setUTCDate(day.getUTCDate() - 1)
  return day.toISOString().slice(0, 10)
}

function localTime(now: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(now)
  const part = (type: string) => parts.find(item => item.type === type)!.value
  return { date: [part('year'), part('month'), part('day')].join('-'), time: part('hour') + ':' + part('minute') }
}

// undefined means unknown, null means closed. Use the regular Xetra session, excluding retail extensions.
function closeTime(mic: string, date: string): string | null | undefined {
  const german = mic === 'XETR' || mic === 'XFRA'
  if ((!german && !us.has(mic)) || date < '2024-01-01' || date > '2027-12-31') return
  const weekday = new Date(date).getUTCDay()
  if (weekday === 0 || weekday === 6) return null
  if (!german) {
    if (usHolidays.has(date)) return null
    return usEarlyCloses.has(date) ? '13:00' : '16:00'
  }
  if (germanHolidays.has(date) || ['01-01', '05-01', '12-24', '12-25', '12-26', '12-31'].includes(date.slice(5))) return null
  if (date === '2027-12-30') return // Await the final-session circular.
  if (date.endsWith('-12-30')) {
    if (mic === 'XFRA') return '14:00'
    return date === '2026-12-30' ? '14:10' : '14:15'
  }
  if (mic === 'XETR') return '17:30'
  return germanEarlyCloses.has(date) ? '20:00' : '22:00'
}

export function historyTarget(now: Date, instrumentId: string, schedules = navSchedules) {
  const { mic } = listingIdentity(instrumentId)
  const schedule = isShareClass(instrumentId) ? schedules[instrumentId] : undefined
  const zone = schedule?.timeZone ?? (us.has(mic) ? 'America/New_York' : zones[mic] ?? 'UTC')
  const { date, time } = localTime(now, zone)
  const fallback = { throughSessionDate: previousDate(date), expectedDate: null }
  if (isShareClass(instrumentId)) {
    if (!schedule || date > schedule.validThrough) return fallback
    const due = schedule.valuations.findLast(item => Date.parse(item.publishedBy) <= now.getTime())
    if (!due) return fallback
    return { throughSessionDate: due.date, expectedDate: due.date }
  }
  let session = date
  while (true) {
    const close = closeTime(mic, session)
    if (close === undefined) return fallback
    if (close && (session !== date || time >= close)) return { throughSessionDate: session, expectedDate: session }
    session = previousDate(session)
  }
}

export function eligibleHistoryDate(now = new Date(), instrumentId = 'XNGS:') {
  return historyTarget(now, instrumentId).throughSessionDate
}

export function validSession(instrumentId: string, date: string) {
  if (isShareClass(instrumentId)) {
    const valuations = navSchedules[instrumentId]?.valuations
    if (!valuations?.length || date < valuations[0].date || date > valuations.at(-1)!.date) return true
    return valuations.some(item => item.date === date)
  }
  return closeTime(listingIdentity(instrumentId).mic, date) !== null
}

export function freshness(request: DailyHistoryRequest, lastValidDate: string): 'current' | 'stale' | 'unverified' {
  const { instrumentId, throughSessionDate } = request
  const expectedDate = request.expectedDate === undefined && !isShareClass(instrumentId) && closeTime(listingIdentity(instrumentId).mic, throughSessionDate)
    ? throughSessionDate : request.expectedDate
  if (!expectedDate) return 'unverified'
  return lastValidDate === expectedDate ? 'current' : 'stale'
}
