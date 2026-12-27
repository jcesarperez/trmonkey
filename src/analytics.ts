export type Mode = 'demo' | 'connected'
type Action = 'search_completed' | 'instrument_added' | 'chart_opened' | 'filter_applied'
type Event = { name: 'demo_started' | 'connection_succeeded' } | { name: Action; data: { mode: Mode } }
type Page = { website: string; hostname: string; url: string; title: string; referrer: string }

declare global {
  interface Window {
    umami?: { track: (payload: Page & { screen: string; language: string } & Partial<Event>) => Promise<void> }
  }
}

let send: ((event?: Event) => void) | undefined

export function track(name: 'demo_started' | 'connection_succeeded'): void
export function track(name: Action, mode: Mode): void
export function track(name: Action | 'demo_started' | 'connection_succeeded', mode?: Mode) {
  if (name === 'demo_started' || name === 'connection_succeeded') send?.({ name })
  else if (mode) send?.({ name, data: { mode } })
}

export function startAnalytics() {
  const website = import.meta.env.VITE_UMAMI_WEBSITE_ID?.trim()
  if (send || !import.meta.env.PROD || import.meta.env.MODE !== 'production' || !website) return
  if (location.origin !== 'https://jcesarperez.github.io' || !['/trmonkey/', '/trmonkey/index.html'].includes(location.pathname)) return

  const script = document.createElement('script')
  script.src = 'https://cloud.umami.is/script.js'
  script.dataset.websiteId = website
  script.dataset.autoTrack = 'false'
  script.referrerPolicy = 'no-referrer'

  // Keep early actions in memory only until the script loads or fails.
  const ready = new Promise<void>(resolve => {
    script.onload = script.onerror = () => resolve()
    document.head.append(script)
  })
  send = event => {
    void ready.then(() => window.umami?.track({
      website, hostname: location.hostname, url: '/trmonkey/', title: 'TRMonkey', referrer: '',
      screen: `${screen.width}x${screen.height}`, language: navigator.language,
      ...event,
    })).catch(() => { /* Analytics must never interrupt the app. */ })
  }
  send()
}
