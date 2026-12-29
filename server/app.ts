import vike from '@vikejs/hono'
import { Hono } from 'hono'
import { env } from 'cloudflare:workers'
import { cacheFor, cacheValue, createApi } from './api.ts'
import { decodeIndex, type Index } from '../shared/index.ts'

// The index is cached per isolate. Every data update is a new deployment.
async function fetchIndex(): Promise<Index> {
  // The binding ignores the host, but `vite dev` answers 403 to hosts it does not know.
  const response = await env.ASSETS.fetch('http://localhost/data/index.bin')
  if (!response.ok) throw new Error('index unavailable')
  return decodeIndex(await response.arrayBuffer())
}

/** Null until the cron has run for the first time. */
async function fetchReports(): Promise<Index | null> {
  const buffer = await env.REPORTS.get('reports.bin', 'arrayBuffer')
  return buffer && decodeIndex(buffer)
}

const allows = (limiter: typeof env.API_LIMITER) => async (key: string) => (await limiter.limit({ key })).success

// `vike(app)` must be registered before any route.
const app = new Hono()
vike(app)
app.route('/', createApi({
  loadIndex: cacheValue(fetchIndex),
  limit: allows(env.API_LIMITER),
  reports: {
    db: env.DB,
    secret: env.REPORT_HMAC_SECRET,
    limitCaller: allows(env.REPORT_CALLER_LIMITER),
    limitAccount: allows(env.REPORT_LIMITER),
    now: () => new Date(),
  },
  loadReports: cacheFor(fetchReports, 60_000),
  loadList: (category) => env.REPORTS.get(`${category}.txt`, 'text'),
}))

export { app }
