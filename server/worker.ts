/** Worker entry. `vike:server` only takes Vike's default export, so `scheduled` has to be added here. */
import { env } from 'cloudflare:workers'
import server from 'vike:server'
import { publishReports, type Allow } from './publish.ts'

async function loadAllow(): Promise<Allow> {
  // Same made-up host as the index: the binding ignores it.
  const response = await env.ASSETS.fetch('http://localhost/data/allow.json')
  if (!response.ok) throw new Error('allowlist unavailable')
  return response.json()
}

export default {
  fetch: server.fetch,
  scheduled: () =>
    publishReports({
      db: env.DB,
      kv: env.REPORTS,
      loadAllow,
      rule: { windowHours: env.REPORT_WINDOW_HOURS, minReporters: env.REPORT_MIN_REPORTERS, minTotal: env.REPORT_MIN_TOTAL },
      now: new Date(),
    }),
}
