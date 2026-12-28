import vike from '@vikejs/hono'
import { Hono } from 'hono'
import { env } from 'cloudflare:workers'
import type { Server } from 'vike/types'
import { cacheValue, createApi } from '../lib/api.ts'
import { decodeIndex, type Index } from '../lib/index.ts'

// The index is cached per isolate. Every data update is a new deployment.
async function fetchIndex(): Promise<Index> {
  // The binding ignores the host, but `vite dev` answers 403 to hosts it does not know.
  const response = await env.ASSETS.fetch('http://localhost/data/index.bin')
  if (!response.ok) throw new Error('index unavailable')
  return decodeIndex(await response.arrayBuffer())
}

// `vike(app)` must be registered before any route.
const app = new Hono()
vike(app)
app.route('/', createApi({
  loadIndex: cacheValue(fetchIndex),
  limit: async (key) => (await env.API_LIMITER.limit({ key })).success,
}))

export default { fetch: app.fetch } satisfies Server
