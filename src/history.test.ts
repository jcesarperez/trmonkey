import { expect, test } from 'vitest'
import { eligibleHistoryDate, normalizeHistory } from './history'

const request = { instrumentId: 'XNGS:AAPL', sessions: 500, throughSessionDate: '2026-12-22' }
const meta = { symbol: 'AAPL', mic_code: 'XNGS', currency: 'USD', interval: '1day' }

test('normalizes completed sessions without inserting missing dates', () => {
  const history = normalizeHistory({ meta, values: [
    { datetime: '2026-12-23', close: '150' },
    { datetime: '2026-12-22', close: '140' },
    { datetime: '2026-12-18', close: '130' },
  ] }, request)
  expect(history.prices).toEqual([{ sessionDate: '2026-12-18', close: 130 }, { sessionDate: '2026-12-22', close: 140 }])
  expect(history.priceBasis).toBe('splitAdjusted')
})

test('rejects mismatched listings and conflicting or invalid closes', () => {
  const values = [{ datetime: '2026-12-22', close: '140' }]
  expect(() => normalizeHistory({ meta: { ...meta, symbol: 'MSFT' }, values }, request)).toThrow('invalidResponse')
  expect(() => normalizeHistory({ meta, values: [...values, { datetime: '2026-12-22', close: '141' }] }, request)).toThrow('invalidResponse')
  expect(() => normalizeHistory({ meta, values: [{ datetime: '2026-12-22', close: '0' }] }, request)).toThrow('invalidResponse')
})

test('advances the eligible history date at 06:00 New York time', () => {
  expect(eligibleHistoryDate(new Date('2026-12-23T10:59:00Z'))).toBe('2026-12-21')
  expect(eligibleHistoryDate(new Date('2026-12-23T11:00:00Z'))).toBe('2026-12-22')
})
