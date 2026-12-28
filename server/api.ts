/** Public API. The checked IP is never logged: no `console.*` allowed here. */
import { Hono, type Context } from 'hono'
import { cors } from 'hono/cors'
import type { Index } from '../shared/index.ts'
import { formatIp, isPublic, parseIp } from '../shared/ip.ts'

const MAX_BODY = 256

/** Caches the value, never the promise: in workerd, a cancelled request's promise never settles. */
export function cacheValue<T>(load: () => Promise<T>): () => Promise<T> {
  let value: T | undefined
  return async () => (value ??= await load())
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

const fail = (c: Context, status: 400 | 404 | 405 | 429 | 503, code: string, message: string) =>
  c.json({ error: { code, message } }, status)

export function createApi(deps: { loadIndex: () => Promise<Index>; limit: (key: string) => Promise<boolean> }) {
  const app = new Hono()

  app.use('/api/*', cors({ origin: '*', allowMethods: ['POST', 'OPTIONS'], allowHeaders: ['Content-Type'], exposeHeaders: ['Retry-After'] }))

  app.post('/api/v1/check', async (c) => {
    if (!(await deps.limit(rateKey(c.req.header('cf-connecting-ip'))))) {
      c.header('Retry-After', '60')
      return fail(c, 429, 'rate_limited', 'Too many requests. Download the lists if you need more volume.')
    }
    let ip: unknown
    try {
      ip = (JSON.parse((await readBody(c.req.raw)) ?? '') as { ip?: unknown } | null)?.ip
    } catch {
      ip = undefined
    }
    const parsed = typeof ip === 'string' ? parseIp(ip) : null
    if (!parsed) return fail(c, 400, 'invalid_ip', 'Send a JSON body like {"ip":"203.0.113.7"} with a valid IPv4 or IPv6 address.')

    const index = await deps.loadIndex()
    const categories = isPublic(parsed) ? index.lookup(parsed) : []
    c.header('Cache-Control', 'no-store')
    return c.json({ ip: formatIp(parsed), listed: categories.length > 0, categories, data_updated_at: index.updatedAt.toISOString() })
  })

  app.all('/api/v1/check', (c) => {
    c.header('Allow', 'POST, OPTIONS')
    return fail(c, 405, 'method_not_allowed', 'Use POST.')
  })
  app.all('/api/*', (c) => fail(c, 404, 'not_found', 'No such route.'))

  // The error is not logged: it could contain request data.
  app.onError((_error, c) => fail(c, 503, 'data_unavailable', 'The service is unavailable, try again later.'))

  return app
}
