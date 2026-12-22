import type { DailyPrice, InstrumentMetadata } from './marketData'
import { distanceFromSma50 } from './trendMetrics'

export type Collection = 'portfolio' | 'watchlist'
export type Trend = 'strongBullish' | 'bullish' | 'neutral' | 'bearish' | 'strongBearish'
export type Signal = 'buy' | 'hold' | 'sell'

export interface Instrument extends InstrumentMetadata {
  price?: number
  difference?: number
  trend?: Trend
  signal?: Signal
  history?: DailyPrice[]
  collections: Collection[]
}

export type DemoInstrument = Instrument & Required<Pick<Instrument, 'price' | 'difference' | 'trend' | 'signal' | 'currency' | 'history'>>

export const trends: Trend[] = ['strongBullish', 'bullish', 'neutral', 'bearish', 'strongBearish']
export const signals: Signal[] = ['buy', 'hold', 'sell']

// Demonstration values for the shell. These are illustrative, not market observations.
const examples: [string, string, string, number, number, Trend, Signal, Collection[]][] = [
  ['NVDA', 'NVIDIA', 'NASDAQ', 142.36, 12.8, 'strongBullish', 'buy', ['portfolio', 'watchlist']],
  ['AAPL', 'Apple', 'NASDAQ', 229.84, 5.2, 'bullish', 'hold', ['portfolio']],
  ['MSFT', 'Microsoft', 'NASDAQ', 418.71, 3.8, 'bullish', 'hold', ['portfolio']],
  ['AMZN', 'Amazon', 'NASDAQ', 187.62, 2.4, 'bullish', 'hold', ['watchlist']],
  ['GOOGL', 'Alphabet', 'NASDAQ', 176.53, 0.6, 'neutral', 'hold', ['watchlist']],
  ['META', 'Meta Platforms', 'NASDAQ', 587.39, 8.1, 'strongBullish', 'buy', ['portfolio']],
  ['TSLA', 'Tesla', 'NASDAQ', 248.50, -6.3, 'bearish', 'sell', ['watchlist']],
  ['AMD', 'Advanced Micro Devices', 'NASDAQ', 156.82, -11.2, 'strongBearish', 'sell', ['watchlist']],
  ['SPY', 'SPDR S&P 500 ETF', 'NYSE Arca', 578.24, 4.1, 'bullish', 'hold', ['portfolio']],
  ['QQQ', 'Invesco QQQ Trust', 'NASDAQ', 493.18, 5.7, 'bullish', 'hold', ['portfolio']],
  ['JPM', 'JPMorgan Chase', 'NYSE', 219.34, 3.4, 'bullish', 'hold', ['watchlist']],
  ['V', 'Visa', 'NYSE', 281.17, 1.8, 'bullish', 'hold', ['portfolio']],
  ['KO', 'Coca-Cola', 'NYSE', 68.12, -0.5, 'neutral', 'hold', ['watchlist']],
  ['DIS', 'Walt Disney', 'NYSE', 96.71, -3.2, 'bearish', 'hold', ['watchlist']],
  ['NFLX', 'Netflix', 'NASDAQ', 711.29, 9.6, 'strongBullish', 'buy', ['watchlist']],
  ['COST', 'Costco', 'NASDAQ', 891.36, 4.5, 'bullish', 'hold', ['watchlist']],
  ['PEP', 'PepsiCo', 'NASDAQ', 174.83, -1.6, 'bearish', 'hold', ['portfolio']],
  ['WMT', 'Walmart', 'NYSE', 80.91, 6.7, 'strongBullish', 'buy', ['watchlist']],
  ['INTC', 'Intel', 'NASDAQ', 23.41, -9.8, 'strongBearish', 'sell', ['watchlist']],
  ['ADBE', 'Adobe', 'NASDAQ', 503.84, -2.8, 'bearish', 'hold', ['watchlist']],
  ['CRM', 'Salesforce', 'NYSE', 288.56, 1.2, 'neutral', 'hold', ['watchlist']],
  ['VTI', 'Vanguard Total Stock Market ETF', 'NYSE Arca', 284.19, 3.7, 'bullish', 'hold', []],
  ['GLD', 'SPDR Gold Shares', 'NYSE Arca', 246.95, 4.9, 'bullish', 'hold', []],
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
    return { sessionDate, close: base * (1 + fluctuation) }
  })
}

export const demoInstruments: DemoInstrument[] = examples.map(([ticker, name, exchange, price, difference, trend, signal, collections]) => {
  const history = demoHistory(price, difference)
  return {
    id: (exchange === 'NASDAQ' ? 'XNGS' : exchange === 'NYSE' ? 'XNYS' : 'ARCX') + ':' + ticker,
    mic: exchange === 'NASDAQ' ? 'XNGS' : exchange === 'NYSE' ? 'XNYS' : 'ARCX',
    ticker, name, exchange, price, difference: distanceFromSma50(history)!, trend, signal, collections, history,
    currency: 'USD',
    type: ['SPY', 'QQQ', 'VTI', 'GLD'].includes(ticker) ? 'etf' : 'stock',
  }
})

export type Sort = 'default' | 'name' | 'difference' | 'trend' | 'signal'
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
  sort: 'default',
  direction: 'desc',
  unknownTrend: true,
  unknownSignal: true,
}

export function visibleInstruments<T extends Instrument>(instruments: T[], options: ListOptions, language = 'en') {
  const result = instruments.filter(instrument =>
    instrument.collections.some(collection => options.collections.includes(collection)) &&
    (instrument.trend ? options.trends.includes(instrument.trend) : options.unknownTrend) &&
    (instrument.signal ? options.signals.includes(instrument.signal) : options.unknownSignal),
  )
  const direction = options.direction === 'asc' ? 1 : -1
  function compare(a: number | undefined, b: number | undefined) {
    if (a === undefined) return b === undefined ? 0 : 1
    if (b === undefined) return -1
    return direction * (a - b)
  }
  switch (options.sort) {
    case 'name': return result.sort((a, b) => direction * (a.name ?? a.ticker).localeCompare(b.name ?? b.ticker, language))
    case 'difference': return result.sort((a, b) => compare(a.difference, b.difference))
    case 'trend': return result.sort((a, b) => compare(a.trend ? -trends.indexOf(a.trend) : undefined, b.trend ? -trends.indexOf(b.trend) : undefined))
    case 'signal': return result.sort((a, b) => compare(a.signal ? -signals.indexOf(a.signal) : undefined, b.signal ? -signals.indexOf(b.signal) : undefined))
    default: return result
  }
}
