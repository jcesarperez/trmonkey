import { useEffect, useRef, useState } from 'react'
import { ColorType, createChart, LineSeries, type IChartApi, type Time } from 'lightweight-charts'
import type { DemoInstrument } from './instruments'
import type { Language, Messages } from './messages'
import type { Theme } from './theme'

const averages = [
  { title: 'SMA 10', color: '#d8a44b', offset: 0.025 },
  { title: 'SMA 50', color: '#62a9db', offset: 0.09 },
  { title: 'SMA 200', color: '#a18cdd', offset: 0.19 },
]

const historyLength = 730
const ranges = [
  { label: 'range10', days: 10 },
  { label: 'range50', days: 50 },
  { label: 'range200', days: 200 },
  { label: 'rangeYear', days: 365 },
  { label: 'rangeMax', days: historyLength },
] as const

function applyRange(chart: IChartApi | null, days: number) {
  const timeScale = chart?.timeScale()
  if (!timeScale) return
  if (days === historyLength) timeScale.fitContent()
  else timeScale.setVisibleLogicalRange({ from: historyLength - days, to: historyLength - 1 })
}

export function PriceChart({ instrument, theme, message, language }: { instrument: DemoInstrument; theme: Theme; message: Messages; language: Language }) {
  const container = useRef<HTMLDivElement>(null)
  const chartRef = useRef<IChartApi | null>(null)
  const [range, setRange] = useState<number>(365)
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
    // Two years of deterministic daily demonstration history.
    const fluctuation = (index: number) => Math.sin(index * 0.19) * 0.025 + Math.sin(index * 1.8) * 0.009
    const finalFluctuation = fluctuation(historyLength - 1)
    const points = Array.from({ length: historyLength }, (_, index) => {
      const progress = index / (historyLength - 1)
      const direction = instrument.difference < 0 ? -1 : 1
      const base = instrument.price * (1 - direction * 0.28 * (1 - progress))
      return {
        time: (Date.UTC(2024, 0, index + 1) / 1000) as Time,
        base,
        price: base * (1 + fluctuation(index) - finalFluctuation * progress),
      }
    })
    const price = chart.addSeries(LineSeries, { color: dark ? '#a7e7c2' : '#17634b', lineWidth: 2, priceLineVisible: false })
    price.setData(points.map(point => ({ time: point.time, value: point.price })))
    for (const average of averages) {
      const series = chart.addSeries(LineSeries, { color: average.color, lineWidth: 1, priceLineVisible: false, lastValueVisible: false })
      const direction = instrument.difference < 0 ? -1 : 1
      series.setData(points.map((point, index) => ({ time: point.time, value: point.base * (1 - direction * average.offset + Math.sin(index * 0.06) * 0.01) })))
    }
    chartRef.current = chart
    return () => {
      chartRef.current = null
      chart.remove()
    }
  }, [instrument.ticker, instrument.price, instrument.difference, theme, language])

  useEffect(() => {
    applyRange(chartRef.current, range)
  }, [range, instrument.ticker, instrument.price, instrument.difference, theme, language])

  return <section className="chart-section" aria-label={message.chart}>
    <div className="chart-heading"><h3>{message.chart}</h3><span>{message.demo}</span></div>
    <div className="chart-ranges" role="group" aria-label={message.chartRange}>
      {ranges.map(option => <button key={option.label} aria-pressed={range === option.days} onClick={() => {
        if (range === option.days) applyRange(chartRef.current, range)
        else setRange(option.days)
      }}>
        {message[option.label]}
      </button>)}
    </div>
    <div ref={container} className="price-chart" />
    <div className="chart-legend">
      <span><i className="price-key" />{message.price}</span>
      {averages.map(average => <span key={average.title}><i style={{ backgroundColor: average.color }} />{average.title}</span>)}
    </div>
  </section>
}
