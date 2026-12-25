import { useEffect, useState } from 'react'
import type { EulerpoolQuota, QuotaUsage } from './eulerpoolQuota'
import type { Language, Messages } from './messages'

export function QuotaPanel({ quota, language, message }: { quota: EulerpoolQuota; language: Language; message: Messages }) {
  const [usage, setUsage] = useState<QuotaUsage | null>()
  useEffect(() => quota.observe(setUsage, () => setUsage(null)), [quota])

  if (usage === undefined) return <p role="status">{message.loadingQuota}</p>
  if (!usage) return <p role="alert">{message.quotaError}</p>

  const date = new Intl.DateTimeFormat(language, { timeZone: 'UTC', day: 'numeric', month: 'short' })
  const time = new Intl.DateTimeFormat(language, { timeZone: 'UTC', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
  const format = (value: number) => value.toLocaleString(language)

  function period(label: string, value: QuotaUsage['daily']) {
    return <div className="quota-period">
      <div className="quota-row">
        <strong>{label}</strong>
        <span>{format(value.used)} / {format(value.limit)} {message.used}</span>
      </div>
      <meter aria-label={label} value={value.used} max={value.limit} />
      <div className="quota-row">
        <span>{format(value.remaining)} {message.remaining}</span>
        <span>{message.quotaReset} {date.format(value.reset)}</span>
      </div>
      <small>{value.estimated ? message.estimatedUsage : message.reportedUsage}</small>
    </div>
  }

  return <section className="quota" aria-label={message.freeQuota}>
    <div className="quota-row"><strong>{message.freeQuota}</strong><span>UTC</span></div>
    {period(message.daily, usage.daily)}
    {period(message.monthly, usage.monthly)}
    {usage.retryAt > 0 && <p role="status" className="quota-warning">
      {message.quotaPaused} {date.format(usage.retryAt)} · {time.format(usage.retryAt)} UTC
    </p>}
  </section>
}
