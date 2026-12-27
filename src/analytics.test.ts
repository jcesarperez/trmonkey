// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

const website = '00000000-0000-4000-8000-000000000000'
const origin = 'https://jcesarperez.github.io'
let script: HTMLScriptElement | undefined
const send = vi.fn()

beforeEach(() => {
  vi.resetModules()
  vi.stubEnv('MODE', 'production')
  vi.stubEnv('PROD', true)
  vi.stubEnv('VITE_UMAMI_WEBSITE_ID', website)
  vi.stubGlobal('location', new URL(origin + '/trmonkey/?key=private#holdings'))
  script = undefined
  vi.spyOn(document.head, 'append').mockImplementation(node => {
    if (node instanceof HTMLScriptElement) script = node
  })
  window.umami = { track: send }
})

afterEach(() => {
  delete window.umami
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  send.mockReset()
})

test.each([
  ['development', 'development', website, origin + '/trmonkey/'],
  ['tests', 'test', website, origin + '/trmonkey/'],
  ['missing ID', 'production', ' ', origin + '/trmonkey/'],
  ['preview', 'production', website, 'http://localhost:4173/trmonkey/'],
  ['another project', 'production', website, origin + '/other/'],
])('disables analytics for %s', async (_, mode, id, url) => {
  vi.stubEnv('MODE', mode)
  vi.stubEnv('VITE_UMAMI_WEBSITE_ID', id)
  vi.stubGlobal('location', new URL(url))
  const { startAnalytics, track } = await import('./analytics')
  startAnalytics()
  track('demo_started')
  expect(script).toBeUndefined()
  expect(send).not.toHaveBeenCalled()
})

test('sends one clean pageview and only allowed event properties, including early actions', async () => {
  const { startAnalytics, track } = await import('./analytics')
  startAnalytics()
  startAnalytics()
  track('demo_started')
  expect(send).not.toHaveBeenCalled()
  expect(document.head.append).toHaveBeenCalledOnce()
  expect(script?.src).toBe('https://cloud.umami.is/script.js')
  expect(script?.dataset.autoTrack).toBe('false')
  expect(script?.dataset.websiteId).toBe(website)
  expect(script?.referrerPolicy).toBe('no-referrer')
  script!.dispatchEvent(new Event('load'))
  track('connection_succeeded')
  track('search_completed', 'connected')
  track('chart_opened', 'demo')
  await Promise.resolve()
  const page = {
    website, hostname: 'jcesarperez.github.io', url: '/trmonkey/', referrer: '', title: 'TRMonkey',
    screen: `${screen.width}x${screen.height}`, language: navigator.language,
  }
  expect(send.mock.calls).toEqual([
    [page],
    [{ ...page, name: 'demo_started' }],
    [{ ...page, name: 'connection_succeeded' }],
    [{ ...page, name: 'search_completed', data: { mode: 'connected' } }],
    [{ ...page, name: 'chart_opened', data: { mode: 'demo' } }],
  ])
})

test('handles a blocked tracker and rejected or throwing sends', async () => {
  const { startAnalytics, track } = await import('./analytics')
  startAnalytics()
  delete window.umami
  script!.dispatchEvent(new Event('error'))
  await Promise.resolve()
  expect(send).not.toHaveBeenCalled()
  window.umami = { track: send }
  send.mockRejectedValueOnce(new Error('offline')).mockImplementationOnce(() => { throw new Error('blocked') })
  track('demo_started')
  track('chart_opened', 'demo')
  await Promise.resolve()
  expect(send).toHaveBeenCalledTimes(2)
})
