import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { cacheValue, createApi, rateKey } from '../server/api.ts'
import { decodeIndex, encodeIndex } from '../shared/index.ts'
import { flatten, parseCidr } from '../scripts/pipeline/ranges.ts'

const r = (s: string) => parseCidr(s)!
const index = decodeIndex(
  encodeIndex(flatten({ tor: [r('185.220.101.1'), r('10.0.0.1')], proxy: [], vpn: [], hosting: [r('185.220.101.0/24')] }), new Date('2026-12-28T12:00:00Z'))
    .buffer as ArrayBuffer,
)
const api = createApi({ loadIndex: async () => index, limit: async () => true })
const post = (body: string, app = api) => app.request('/api/v1/check', { method: 'POST', body })

const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => vi.spyOn(console, m))
afterEach(() => {
  for (const spy of spies) expect(spy).not.toHaveBeenCalled()
})

describe('POST /api/v1/check', () => {
  test('answers with the categories and normalized IP', async () => {
    const response = await post('{"ip":"::ffff:185.220.101.1"}')
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(response.headers.get('access-control-allow-origin')).toBe('*')
    expect(await response.json()).toEqual({
      ip: '185.220.101.1', listed: true, categories: ['tor', 'hosting'], data_updated_at: '2026-12-28T12:00:00.000Z',
    })
  })

  test('unlisted and private addresses are not listed', async () => {
    for (const ip of ['8.8.8.8', '10.0.0.1', '2606:4700::1'])
      expect(await (await post(JSON.stringify({ ip }))).json()).toMatchObject({ listed: false, categories: [] })
  })

  test('rejects bad bodies without failing', async () => {
    for (const body of ['{"ip":1}', '{"ip":"010.0.0.1"}', '{}', '[]', 'null', 'no-json', '', `{"ip":"${'1'.repeat(1_000_000)}"}`]) {
      const response = await post(body)
      expect(response.status, body.slice(0, 20)).toBe(400)
      expect(await response.json()).toMatchObject({ error: { code: 'invalid_ip', message: expect.stringMatching(/^Send a JSON body/) } })
    }
  })

  test('limits, without looking at the body', async () => {
    const response = await post('x', createApi({ loadIndex: async () => index, limit: async () => false }))
    expect(response.status).toBe(429)
    expect(response.headers.get('retry-after')).toBe('60')
    expect(await response.json()).toMatchObject({ error: { code: 'rate_limited' } })
  })

  test('answers 503 when the data or the limiter fail', async () => {
    const boom = async (): Promise<never> => { throw new Error('boom') }
    for (const app of [createApi({ loadIndex: boom, limit: async () => true }), createApi({ loadIndex: async () => index, limit: boom })]) {
      const response = await post('{"ip":"8.8.8.8"}', app)
      expect(response.status).toBe(503)
      expect(await response.json()).toMatchObject({ error: { code: 'data_unavailable' } })
    }
  })

  test('handles other methods', async () => {
    const preflight = await api.request('/api/v1/check', { method: 'OPTIONS', headers: { Origin: 'https://x.test', 'Access-Control-Request-Method': 'POST' } })
    expect(preflight.status).toBe(204)
    expect(preflight.headers.get('access-control-allow-origin')).toBe('*')
    expect((await api.request('/api/v1/check?ip=8.8.8.8')).status).toBe(405)
    expect((await api.request('/api/v2/check')).status).toBe(404)
  })
})

describe('index cache', () => {
  test('recovers when the request that started the load was cancelled', async () => {
    let calls = 0
    // The first load never ends, as in workerd when its request is cancelled.
    const load = cacheValue(() => (++calls === 1 ? new Promise<string>(() => {}) : Promise.resolve('index')))
    void load()
    await expect(load()).resolves.toBe('index')
    await expect(load()).resolves.toBe('index')
    expect(calls).toBe(2)
  }, 1000)
})

describe('configuration', () => {
  test('only the API route runs the Worker', () => {
    const { assets } = JSON.parse(readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8'))
    expect(assets.run_worker_first).toEqual(['/api/v1/check'])
    expect(assets.not_found_handling).toBe('404-page')
  })

  test('groups IPv6 callers by /64', () => {
    expect(rateKey('2001:db8:1:2:3::4')).toBe(rateKey('2001:db8:1:2:ffff::1'))
    expect(rateKey('2001:db8:1:3::1')).not.toBe(rateKey('2001:db8:1:2::1'))
    expect(rateKey('1.2.3.4')).toBe('1.2.3.4')
    expect(rateKey(undefined)).toBe('unknown')
  })

  test('the Worker keeps no logs and cannot be reached around the WAF', () => {
    const config = JSON.parse(readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8'))
    expect(config.observability.enabled).toBe(false)
    expect(config.workers_dev).toBe(false)
    expect(config.preview_urls).toBe(false)
    expect(config.limits.cpu_ms).toBe(50)
  })
})
