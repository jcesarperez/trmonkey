import type { InstrumentMetadata } from './marketData'

export type Collection = 'portfolio' | 'watchlist'
export type Trend = 'strongBullish' | 'bullish' | 'neutral' | 'bearish' | 'strongBearish'
export type Signal = 'buy' | 'hold' | 'sell'

export interface Instrument extends InstrumentMetadata {
  price?: number
  difference?: number
  trend?: Trend
  signal?: Signal
  collections: Collection[]
}

export type DemoInstrument = Instrument & Required<Pick<Instrument, 'price' | 'difference' | 'trend' | 'signal' | 'currency'>>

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

export const demoInstruments: DemoInstrument[] = examples.map(([ticker, name, exchange, price, difference, trend, signal, collections]) => ({
  id: (exchange === 'NASDAQ' ? 'XNGS' : exchange === 'NYSE' ? 'XNYS' : 'ARCX') + ':' + ticker,
  mic: exchange === 'NASDAQ' ? 'XNGS' : exchange === 'NYSE' ? 'XNYS' : 'ARCX',
  ticker, name, exchange, price, difference, trend, signal, collections,
  currency: 'USD',
  type: ['SPY', 'QQQ', 'VTI', 'GLD'].includes(ticker) ? 'etf' : 'stock',
}))

export type Sort = 'default' | 'ticker' | 'difference' | 'trend' | 'signal'
export interface ListOptions {
  collections: Collection[]
  trends: Trend[]
  signals: Signal[]
  sort: Sort
}

export const defaultOptions: ListOptions = {
  collections: ['portfolio', 'watchlist'],
  trends: [...trends],
  signals: [...signals],
  sort: 'default',
}

export function visibleInstruments<T extends Instrument>(instruments: T[], options: ListOptions) {
  const result = instruments.filter(instrument =>
    instrument.collections.some(collection => options.collections.includes(collection)) &&
    (instrument.trend ? options.trends.includes(instrument.trend) : options.trends.length === trends.length) &&
    (instrument.signal ? options.signals.includes(instrument.signal) : options.signals.length === signals.length),
  )
  switch (options.sort) {
    case 'ticker': return result.sort((a, b) => a.ticker.localeCompare(b.ticker))
    case 'difference': return result.sort((a, b) => (b.difference ?? -Infinity) - (a.difference ?? -Infinity))
    case 'trend': return result.sort((a, b) => (a.trend ? trends.indexOf(a.trend) : trends.length) - (b.trend ? trends.indexOf(b.trend) : trends.length))
    case 'signal': return result.sort((a, b) => (a.signal ? signals.indexOf(a.signal) : signals.length) - (b.signal ? signals.indexOf(b.signal) : signals.length))
    default: return result
  }
}
