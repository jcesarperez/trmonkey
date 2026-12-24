import { useEffect, useRef, useState } from 'react'
import { ColorType, createChart, LineSeries, type IChartApi, type Time } from 'lightweight-charts'
import type { DailyPrice } from './marketData'
import { movingAverage, type TrendMetrics } from './trendMetrics'
import type { Language, Messages } from './messages'
import type { Theme } from './theme'

const averages = [
  { title: 'SMA 10', color: '#d8a44b', sessions: 10, metric: 'sma10' },
  { title: 'SMA 50', color: '#62a9db', sessions: 50, metric: 'sma50' },
  { title: 'SMA 200', color: '#a18cdd', sessions: 200, metric: 'sma200' },
] as const

const ranges = [
  { label: 'range10', days: 10 },
  { label: 'range50', days: 50 },
  { label: 'range200', days: 200 },
  { label: 'rangeYear', days: 252 },
  { label: 'rangeMax', days: Infinity },
] as const

const rangeKey = 'trmonkey-chart-range'

function getInitialRange() {
  try {
    const saved = localStorage.getItem(rangeKey)
    const option = ranges.find(range => range.label === saved)
    if (option) return option.days
  } catch {
    // Storage may be unavailable in private browsing contexts.
  }
  return 252
}

function applyRange(chart: IChartApi | null, days: number, length: number) {
  const timeScale = chart?.timeScale()
  if (!timeScale) return
  if (days >= length) timeScale.fitContent()
  else timeScale.setVisibleLogicalRange({ from: length - days, to: length - 1 })
}

export function PriceChart({ history, missingSessions, metrics, theme, message, language, illustrative, nav, source }: { history: DailyPrice[]; missingSessions?: string[]; metrics: TrendMetrics; theme: Theme; message: Messages; language: Language; illustrative: boolean; nav?: boolean; source?: string }) {
  const container = useRef<HTMLDivElement>(null)
  const chartRef = useRef<IChartApi | null>(null)
  const [range, setRange] = useState<number>(getInitialRange)
  const number = new Intl.NumberFormat(language, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  useEffect(() => {
    if (!container.current) return
    const dark = theme === 'dark'
    const chart = createChart(container.current, {
      autoSize: true,
      localization: {
        locale: language,
        priceFormatter: (price: number) => new Intl.NumberFormat(language, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(price),
      },
      layout: { background: { type: ColorType.Solid, color: dark ? '#172429' : '#ffffff' }, textColor: dark ? '#a4b7b6' : '#617371', attributionLogo: true },
      grid: { vertLines: { color: dark ? '#223237' : '#edf1ef' }, horzLines: { color: dark ? '#34464a' : '#e5ece9' } },
      rightPriceScale: { borderVisible: false },
      timeScale: { borderVisible: false, lockVisibleTimeRangeOnResize: true },
      handleScroll: true,
    })
    const price = chart.addSeries(LineSeries, { color: dark ? '#a7e7c2' : '#17634b', lineWidth: 2, priceLineVisible: false })
    price.setData(history.map(point => ({ time: point.sessionDate as Time, value: point.close })))
    for (const average of averages) {
      const series = chart.addSeries(LineSeries, { color: average.color, lineWidth: 1, priceLineVisible: false, lastValueVisible: false })
      series.setData(movingAverage(history, average.sessions, missingSessions).map((value, index) => value === undefined ? { time: history[index].sessionDate as Time } : { time: history[index].sessionDate as Time, value }))
    }
    chartRef.current = chart
    return () => {
      chartRef.current = null
      chart.remove()
    }
  }, [history, missingSessions, theme, language])

  useEffect(() => {
    applyRange(chartRef.current, range, history.length)
  }, [range, history, missingSessions, theme, language])

  return <section className="chart-section" aria-label={message.chart}>
    <div className="chart-heading"><h3>{message.chart}</h3><span>{illustrative ? message.demo : source ?? 'Eulerpool'}</span></div>
    <div className="chart-ranges" role="group" aria-label={message.chartRange}>
      {ranges.map(option => <button key={option.label} aria-pressed={range === option.days} onClick={() => {
        try { localStorage.setItem(rangeKey, option.label) } catch { /* The chart still works without storage. */ }
        if (range === option.days) applyRange(chartRef.current, range, history.length)
        else setRange(option.days)
      }}>
        {message[option.label]}
      </button>)}
    </div>
    <div ref={container} className="price-chart" />
    <div className="chart-legend">
      <span><i className="price-key" />{nav ? message.nav : message.price}</span>
      {averages.map(average => <span key={average.title}><i style={{ backgroundColor: average.color }} />{average.title} {metrics[average.metric] === undefined ? <span aria-label={message.missingData}>—</span> : number.format(metrics[average.metric]!)}</span>)}
    </div>
  </section>
}
