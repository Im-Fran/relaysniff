/** Public API. The checked IP is never logged: no `console.*` allowed here. */
import { Hono, type Context } from 'hono'
import { cors } from 'hono/cors'
import { REPORT_CATEGORIES, type Index, type ReportCategory } from '../shared/index.ts'
import { formatIp, isPublic, parseIp } from '../shared/ip.ts'
import { accountForToken, hmac, reportKey, saveReport, type Db } from './reports.ts'

const MAX_BODY = 256

/** Caches the value, never the promise: in workerd, a cancelled request's promise never settles. */
export function cacheValue<T>(load: () => Promise<T>): () => Promise<T> {
  let value: T | undefined
  return async () => (value ??= await load())
}

/** Like `cacheValue`, but loads again once the value is older than `ms`. */
export function cacheFor<T>(load: () => Promise<T>, ms: number, clock: () => number = Date.now): () => Promise<T> {
  let cached: { value: T; at: number } | undefined
  return async () => {
    if (cached && clock() - cached.at < ms) return cached.value
    cached = { value: await load(), at: clock() }
    return cached.value
  }
}

export function rateKey(ip: string | undefined): string {
  const parsed = parseIp(ip ?? '')
  if (!parsed) return 'unknown'
  // An IPv6 client usually has a whole /64 to itself.
  return parsed.v === 4 ? formatIp(parsed) : `6:${(parsed.n >> 64n).toString(16)}`
}

/** The body as text, or null when it exceeds the limit. */
async function readBody(request: Request): Promise<string | null> {
  const reader = request.body?.getReader()
  const decoder = new TextDecoder()
  let text = ''
  let size = 0
  while (reader) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > MAX_BODY) {
      await reader.cancel()
      return null
    }
    text += decoder.decode(value, { stream: true })
  }
  return text
}

/** The body as a JSON object; empty when it is too long or not an object. */
async function readJson(request: Request): Promise<Record<string, unknown>> {
  try {
    const value = JSON.parse((await readBody(request)) ?? '') as unknown
    return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

const fail = (c: Context, status: 400 | 401 | 404 | 405 | 429 | 503, code: string, message: string) =>
  c.json({ error: { code, message } }, status)

export type Reports = {
  db: Db
  /** Keys the hash of reporter networks. Without it nothing is stored. */
  secret: string | undefined
  /** Runs before the token lookup, so bad tokens cannot hammer the database. */
  limitCaller: (key: string) => Promise<boolean>
  limitAccount: (key: string) => Promise<boolean>
  now: () => Date
}

export function createApi(deps: {
  loadIndex: () => Promise<Index>
  limit: (key: string) => Promise<boolean>
  reports?: Reports
  loadReports?: () => Promise<Index | null>
  loadList?: (category: ReportCategory) => Promise<string | null>
}) {
  const app = new Hono()

  app.use('/api/*', cors({ origin: '*', allowMethods: ['POST', 'OPTIONS'], allowHeaders: ['Content-Type'], exposeHeaders: ['Retry-After'] }))

  app.post('/api/v1/check', async (c) => {
    if (!(await deps.limit(rateKey(c.req.header('cf-connecting-ip'))))) {
      c.header('Retry-After', '60')
      return fail(c, 429, 'rate_limited', 'Too many requests. Download the lists if you need more volume.')
    }
    const { ip } = await readJson(c.req.raw)
    const parsed = typeof ip === 'string' ? parseIp(ip) : null
    if (!parsed) return fail(c, 400, 'invalid_ip', 'Send a JSON body like {"ip":"203.0.113.7"} with a valid IPv4 or IPv6 address.')

    const index = await deps.loadIndex()
    // Reports only add: without them the check still answers.
    const reported = await deps.loadReports?.().catch(() => null)
    const categories = isPublic(parsed) ? [...index.lookup(parsed), ...(reported?.lookup(parsed) ?? [])] : []
    c.header('Cache-Control', 'no-store')
    return c.json({ ip: formatIp(parsed), listed: categories.length > 0, categories, data_updated_at: index.updatedAt.toISOString() })
  })

  app.all('/api/v1/check', (c) => {
    c.header('Allow', 'POST, OPTIONS')
    return fail(c, 405, 'method_not_allowed', 'Use POST.')
  })
  for (const category of REPORT_CATEGORIES) {
    // Unlike the static lists, these run the Worker: limited, and read from KV once a minute.
    const load = cacheFor(async () => (await deps.loadList?.(category)) ?? null, 60_000)
    app.get(`/lists/v1/${category}.txt`, async (c) => {
      // `public/_headers` does not reach Worker responses.
      c.header('Access-Control-Allow-Origin', '*')
      c.header('X-Content-Type-Options', 'nosniff')
      if (!(await deps.limit(rateKey(c.req.header('cf-connecting-ip'))))) {
        c.header('Retry-After', '60')
        return fail(c, 429, 'rate_limited', 'Too many requests. The list changes every 5 minutes at most.')
      }
      const list = await load().catch(() => null)
      if (list == null) return fail(c, 503, 'reports_unavailable', 'Reports are unavailable, try again later.')
      c.header('Cache-Control', 'public, max-age=60')
      return c.text(list)
    })
  }

  app.post('/api/v1/reports', async (c) => {
    const unavailable = () => fail(c, 503, 'reports_unavailable', 'Reports are unavailable, try again later.')
    const limited = () => {
      c.header('Retry-After', '60')
      return fail(c, 429, 'rate_limited', 'Too many reports. The limit is 60 per minute per account.')
    }
    try {
      const { reports } = deps
      if (!reports?.secret) return unavailable()
      const caller = rateKey(c.req.header('cf-connecting-ip'))
      if (!(await reports.limitCaller(caller))) return limited()

      const token = /^Bearer (\S+)$/.exec(c.req.header('authorization') ?? '')?.[1]
      const accountId = token ? await accountForToken(reports.db, token) : null
      if (accountId === null) return fail(c, 401, 'invalid_token', 'Send a valid token as "Authorization: Bearer <token>".')
      if (!(await reports.limitAccount(`a:${accountId}`))) return limited()

      const { ip, category } = await readJson(c.req.raw)
      const parsed = typeof ip === 'string' ? parseIp(ip) : null
      if (!parsed || !isPublic(parsed)) return fail(c, 400, 'invalid_ip', 'Send a public IPv4 or IPv6 address.')
      if (!REPORT_CATEGORIES.includes(category as ReportCategory)) return fail(c, 400, 'invalid_category', 'Use "bot" or "spam".')

      await saveReport(reports.db, {
        ip: reportKey(parsed),
        category: category as ReportCategory,
        accountId,
        network: await hmac(reports.secret, caller),
        now: reports.now(),
      })
      return c.json({ accepted: true }, 202)
    } catch {
      return unavailable()
    }
  })
  app.all('/api/v1/reports', (c) => {
    c.header('Allow', 'POST, OPTIONS')
    return fail(c, 405, 'method_not_allowed', 'Use POST.')
  })
  app.all('/api/*', (c) => fail(c, 404, 'not_found', 'No such route.'))

  // The error is not logged: it could contain request data.
  app.onError((_error, c) => fail(c, 503, 'data_unavailable', 'The service is unavailable, try again later.'))

  return app
}
