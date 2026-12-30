import type { DailyHistory, DailyPrice, InstrumentMetadata, PriceBasis } from './marketData'
import { calculateTrend, type Trend, type TrendMetrics } from './trendMetrics'
import { calculateSignal, type Signal, type StrategyResult } from './strategy'

export type { Trend } from './trendMetrics'

export type Collection = 'portfolio' | 'watchlist'
export type { Signal } from './strategy'

export interface Instrument extends InstrumentMetadata, TrendMetrics {
  priceBasis?: PriceBasis
  historyStatus?: 'refreshing' | 'failed'
  freshness?: DailyHistory['freshness']
  strategy?: StrategyResult
  history?: DailyPrice[]
  missingSessions?: string[]
  collections: Collection[]
}

export type DemoInstrument = Instrument & Required<Pick<Instrument, 'price' | 'difference' | 'strategy' | 'currency' | 'history'>>

export const trends: Trend[] = ['strongBullish', 'bullish', 'neutral', 'bearish', 'strongBearish']
export const signals: Signal[] = ['buy', 'hold', 'sell']

// Demonstration values for the shell. These are illustrative, not market observations.
const examples: [string, string, string, number, number, Collection[]][] = [
  ['NVDA', 'NVIDIA', 'NASDAQ', 142.36, 12.8, ['portfolio', 'watchlist']],
  ['AAPL', 'Apple', 'NASDAQ', 229.84, 5.2, ['portfolio']],
  ['MSFT', 'Microsoft', 'NASDAQ', 418.71, 3.8, ['portfolio']],
  ['AMZN', 'Amazon', 'NASDAQ', 187.62, 2.4, ['watchlist']],
  ['GOOGL', 'Alphabet', 'NASDAQ', 176.53, 0.6, ['watchlist']],
  ['META', 'Meta Platforms', 'NASDAQ', 587.39, 8.1, ['portfolio']],
  ['TSLA', 'Tesla', 'NASDAQ', 248.50, -6.3, ['watchlist']],
  ['AMD', 'Advanced Micro Devices', 'NASDAQ', 156.82, -11.2, ['watchlist']],
  ['SPY', 'SPDR S&P 500 ETF', 'NYSE Arca', 578.24, 4.1, ['portfolio']],
  ['QQQ', 'Invesco QQQ Trust', 'NASDAQ', 493.18, 5.7, ['portfolio']],
  ['JPM', 'JPMorgan Chase', 'NYSE', 219.34, 3.4, ['watchlist']],
  ['V', 'Visa', 'NYSE', 281.17, 1.8, ['portfolio']],
  ['KO', 'Coca-Cola', 'NYSE', 68.12, -0.5, ['watchlist']],
  ['DIS', 'Walt Disney', 'NYSE', 96.71, -3.2, ['watchlist']],
  ['NFLX', 'Netflix', 'NASDAQ', 711.29, 9.6, ['watchlist']],
  ['COST', 'Costco', 'NASDAQ', 891.36, 4.5, ['watchlist']],
  ['PEP', 'PepsiCo', 'NASDAQ', 174.83, -1.6, ['portfolio']],
  ['WMT', 'Walmart', 'NYSE', 80.91, 6.7, ['watchlist']],
  ['INTC', 'Intel', 'NASDAQ', 23.41, -9.8, ['watchlist']],
  ['ADBE', 'Adobe', 'NASDAQ', 503.84, -2.8, ['watchlist']],
  ['CRM', 'Salesforce', 'NYSE', 288.56, 1.2, ['watchlist']],
  ['VTI', 'Vanguard Total Stock Market ETF', 'NYSE Arca', 284.19, 3.7, []],
  ['GLD', 'SPDR Gold Shares', 'NYSE Arca', 246.95, 4.9, []],
]

function demoHistory(price: number, difference: number): DailyPrice[] {
  const dates: string[] = []
  for (let day = 0; dates.length < 730; day++) {
    const date = new Date(Date.UTC(2022, 0, day + 1))
    if (date.getUTCDay() !== 0 && date.getUTCDay() !== 6) dates.push(date.toISOString().slice(0, 10))
  }
  return dates.map((sessionDate, index) => {
    const progress = index / (dates.length - 1)
    const base = price * (1 + difference / 2500) ** (index - dates.length + 1)
    const fluctuation = (Math.sin(index * 0.19) - Math.sin((dates.length - 1) * 0.19) * progress) * 0.001
    // Include reversals and flat periods so the demo exercises all five trend levels.
    const remaining = dates.length - 1 - index
    if (Math.abs(difference) < 1.5 && remaining < 200) return { sessionDate, close: price }
    const reversal = Math.abs(difference) >= 1.5 && Math.abs(difference) < 6 && remaining > 0 && remaining < 10
    return { sessionDate, close: base * (1 + fluctuation + (reversal ? Math.sign(difference) * 0.02 : 0)) }
  })
}

export const demoInstruments: DemoInstrument[] = examples.map(([ticker, name, exchange, price, difference, collections]) => {
  const history = demoHistory(price, difference)
  const metrics = calculateTrend(history)
  return {
    id: (exchange === 'NASDAQ' ? 'XNGS' : exchange === 'NYSE' ? 'XNYS' : 'ARCX') + ':' + ticker,
    mic: exchange === 'NASDAQ' ? 'XNGS' : exchange === 'NYSE' ? 'XNYS' : 'ARCX',
    ticker, name, exchange, ...metrics, price, difference: metrics.difference!, strategy: calculateSignal(metrics), collections, history,
    currency: 'USD',
    isin: ticker === 'NVDA' ? 'US67066G1040' : undefined,
    type: ['SPY', 'QQQ', 'VTI', 'GLD'].includes(ticker) ? 'etf' : 'stock',
  }
})

// Representative expanded listings, with synthetic histories for local UI review only.
for (const metadata of [
  { id: 'XETR:XNAS:etf:EUR', ticker: 'XNAS', mic: 'XETR', name: 'Xtrackers NASDAQ 100 UCITS ETF 1C', exchange: 'Xetra', currency: 'EUR', isin: 'IE00BMFKG444', type: 'etf' as const, priceBasis: 'splitAdjusted' as const },
  { id: 'XAMS:CNDX:etf:EUR', ticker: 'CNDX', mic: 'XAMS', name: 'iShares NASDAQ 100 UCITS ETF USD (Acc)', exchange: 'Euronext Amsterdam', currency: 'EUR', isin: 'IE00B53SZB19', type: 'etf' as const, priceBasis: 'splitAdjusted' as const },
  { id: 'XFRA:0P0001CLDK:mutualFund:EUR', ticker: '0P0001CLDK', mic: 'XFRA', name: 'Fidelity MSCI World Index Fund EUR P Acc', exchange: 'Frankfurt', currency: 'EUR', type: 'mutualFund' as const, priceBasis: 'nav' as const },
]) {
  const history = demoHistory(metadata.type === 'etf' ? 1450 : 14.5, 2.5)
  const metrics = calculateTrend(history)
  demoInstruments.push({ ...metadata, ...metrics, history, price: metrics.price!, difference: metrics.difference!, strategy: calculateSignal(metrics), collections: ['watchlist'] })
}

export type Sort = 'ticker' | 'name' | 'difference' | 'trend' | 'signal'
export interface ListOptions {
  collections: Collection[]
  trends: Trend[]
  signals: Signal[]
  sort: Sort
  direction: 'asc' | 'desc'
  unknownTrend: boolean
  unknownSignal: boolean
}

export const defaultOptions: ListOptions = {
  collections: ['portfolio', 'watchlist'],
  trends: [...trends],
  signals: [...signals],
  sort: 'ticker',
  direction: 'asc',
  unknownTrend: true,
  unknownSignal: true,
}

export function visibleInstruments<T extends Instrument>(instruments: T[], options: ListOptions, language = 'en') {
  const result = instruments.filter(instrument =>
    instrument.collections.some(collection => options.collections.includes(collection)) &&
    (instrument.trend ? options.trends.includes(instrument.trend) : options.unknownTrend) &&
    (instrument.strategy?.signal ? options.signals.includes(instrument.strategy.signal) : options.unknownSignal),
  )
  const direction = options.direction === 'asc' ? 1 : -1
  function compare(a: number | undefined, b: number | undefined) {
    if (a === undefined) return b === undefined ? 0 : 1
    if (b === undefined) return -1
    return direction * (a - b)
  }
  switch (options.sort) {
    case 'ticker':
    case 'name': {
      const collator = new Intl.Collator(language, { sensitivity: 'base', numeric: true })
      const label = (item: Instrument) => options.sort === 'name' ? item.name || item.ticker : item.ticker
      return result.sort((a, b) => direction * collator.compare(label(a), label(b)) ||
        collator.compare(a.ticker, b.ticker) || a.id.localeCompare(b.id))
    }
    case 'difference': return result.sort((a, b) => compare(a.difference, b.difference))
    case 'trend': return result.sort((a, b) => compare(a.trend ? -trends.indexOf(a.trend) : undefined, b.trend ? -trends.indexOf(b.trend) : undefined))
    case 'signal': return result.sort((a, b) => compare(a.strategy?.signal ? -signals.indexOf(a.strategy.signal) : undefined, b.strategy?.signal ? -signals.indexOf(b.strategy.signal) : undefined))
  }
}
