import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { cacheFor, cacheValue, createApi, rateKey } from '../server/api.ts'
import { decodeIndex, encodeIndex } from '../shared/index.ts'
import { sha256, type Db } from '../server/reports.ts'
import { testDb } from './d1.ts'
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

describe('POST /api/v1/reports', () => {
  const body = '{"ip":"203.0.114.7","category":"bot"}'

  async function setup(over: Partial<NonNullable<Parameters<typeof createApi>[0]['reports']>> = {}) {
    const db = testDb()
    await db.prepare('INSERT INTO accounts (id, created_at, banned) VALUES (1, 0, 0), (2, 0, 1)').bind().run()
    for (const [token, id] of [['rs_good', 1], ['rs_banned', 2]] as const)
      await db.prepare('INSERT INTO tokens (hash, account_id, name, created_at) VALUES (?, ?, ?, 0)').bind(await sha256(token), id, 't').run()
    const calls: string[] = []
    const app = createApi({
      loadIndex: async () => index,
      limit: async () => true,
      reports: {
        db, secret: 'secret', now: () => new Date('2026-12-28T12:00:00Z'),
        limitCaller: async () => true,
        limitAccount: async (key) => { calls.push(key); return true },
        ...over,
      },
    })
    const send = (payload = body, token: string | null = 'rs_good') =>
      app.request('/api/v1/reports', {
        method: 'POST', body: payload,
        headers: { 'cf-connecting-ip': '198.18.5.5', ...(token && { Authorization: `Bearer ${token}` }) },
      })
    const rows = async () => (await db.prepare('SELECT ip, category, reporter, network FROM reports').bind().all<Record<string, string>>()).results
    return { app, send, rows, calls }
  }
  const expectError = async (response: Response, status: number, code: string) => {
    expect(response.status).toBe(status)
    expect(await response.json()).toMatchObject({ error: { code } })
  }

  test('stores the report of a token holder, limited per account', async () => {
    const { send, rows, calls } = await setup()
    const response = await send()
    expect(response.status).toBe(202)
    expect(await response.json()).toEqual({ accepted: true })
    expect(calls).toEqual(['a:1'])
    const [row] = await rows()
    expect(row).toMatchObject({ ip: '203.0.114.7', category: 'bot', reporter: 'a:1' })
    expect(row!.network).toMatch(/^[0-9a-f]{64}$/)
  })

  test('an IPv4-mapped address is the IPv4 address', async () => {
    const { send, rows } = await setup()
    await send('{"ip":"::ffff:203.0.114.7","category":"spam"}')
    expect((await rows())[0]).toMatchObject({ ip: '203.0.114.7' })
  })

  test('rejects missing, unknown and banned tokens without spending the account limit', async () => {
    const { send, calls, rows } = await setup()
    for (const token of [null, 'nope', 'rs_banned']) await expectError(await send(body, token), 401, 'invalid_token')
    expect(calls).toEqual([])
    expect(await rows()).toEqual([])
  })

  test('rejects addresses that are not public and unknown categories', async () => {
    const { send } = await setup()
    for (const ip of ['10.0.0.1', 'x']) await expectError(await send(JSON.stringify({ ip, category: 'bot' })), 400, 'invalid_ip')
    await expectError(await send('no-json'), 400, 'invalid_ip')
    await expectError(await send('{"ip":"203.0.114.7","category":"vpn"}'), 400, 'invalid_category')
  })

  test('limits by caller and by account', async () => {
    for (const over of [{ limitCaller: async () => false }, { limitAccount: async () => false }]) {
      const response = await (await setup(over)).send()
      expect(response.headers.get('retry-after')).toBe('60')
      await expectError(response, 429, 'rate_limited')
    }
  })

  test('answers 503 without storage or without the secret', async () => {
    const broken: Db = { prepare: () => { throw new Error('down') } }
    for (const over of [{ db: broken }, { secret: undefined }]) await expectError(await (await setup(over)).send(), 503, 'reports_unavailable')
  })

  test('only takes POST', async () => {
    const { app } = await setup()
    await expectError(await app.request('/api/v1/reports'), 405, 'method_not_allowed')
  })
})

describe('reported IPs', () => {
  const reports = decodeIndex(
    encodeIndex(['185.220.101.9', '203.0.114.7'].map((ip) => ({ v: 4 as const, start: r(ip).start, end: r(ip).start, mask: 1 << 4 })).sort((a, b) => Number(a.start - b.start)), new Date())
      .buffer as ArrayBuffer,
  )
  const make = (over: Partial<Parameters<typeof createApi>[0]>) => createApi({ loadIndex: async () => index, limit: async () => true, ...over })
  const check = async (app: ReturnType<typeof make>, ip: string) => (await post(JSON.stringify({ ip }), app)).json()

  test('are added to the check, keeping the date of the base data', async () => {
    const app = make({ loadReports: async () => reports })
    expect(await check(app, '185.220.101.9')).toMatchObject({ categories: ['hosting', 'bot'], data_updated_at: '2026-12-28T12:00:00.000Z' })
    expect(await check(app, '203.0.114.7')).toMatchObject({ listed: true, categories: ['bot'] })
  })

  test('never make the check fail', async () => {
    for (const loadReports of [async () => null, async (): Promise<never> => { throw new Error('corrupt') }])
      expect(await check(make({ loadReports }), '185.220.101.9')).toMatchObject({ categories: ['hosting'] })
  })

  test('are served as lists', async () => {
    const response = await make({ loadList: async (category) => `# ${category}\n` }).request('/lists/v1/spam.txt')
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toMatch(/^text\/plain/)
    expect(response.headers.get('access-control-allow-origin')).toBe('*')
    expect(await response.text()).toBe('# spam\n')
    expect((await make({ loadList: async () => null }).request('/lists/v1/bot.txt')).status).toBe(503)
  })

  test('are rate limited and read from storage once per period', async () => {
    let reads = 0
    const app = make({ loadList: async () => (reads++, '# list\n') })
    await app.request('/lists/v1/bot.txt')
    await app.request('/lists/v1/bot.txt')
    expect(reads).toBe(1)
    const limited = await make({ limit: async () => false, loadList: async () => '' }).request('/lists/v1/bot.txt')
    expect(limited.status).toBe(429)
    expect(limited.headers.get('retry-after')).toBe('60')
  })

  test('are cached for a while, including their absence', async () => {
    let time = 0
    let calls = 0
    const load = cacheFor(async () => (calls++, null), 60_000, () => time)
    await load()
    time = 59_999
    await load()
    expect(calls).toBe(1)
    time = 60_000
    await load()
    expect(calls).toBe(2)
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
    expect(assets.run_worker_first).toEqual(['/api/v1/check', '/api/v1/reports', '/lists/v1/bot.txt', '/lists/v1/spam.txt'])
    expect(assets.not_found_handling).toBe('404-page')
  })

  test('each environment has its own reports storage and limiters', () => {
    const config = JSON.parse(readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8'))
    const ids = (c: typeof config) => [c.d1_databases[0].database_id, c.kv_namespaces[0].id, ...c.ratelimits.map((l: { namespace_id: string }) => l.namespace_id)]
    expect(new Set([...ids(config), ...ids(config.env.dev)]).size).toBe(10)
    expect(config.env.dev.vars).toEqual(config.vars)
    expect(config.triggers).toEqual({ crons: ['*/5 * * * *'] })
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
