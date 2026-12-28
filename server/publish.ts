/** The reports cron: D1 rows become the index and lists the check reads from KV. */
import { CATEGORIES, encodeIndex, REPORT_CATEGORIES } from '../shared/index.ts'
import { parseIp } from '../shared/ip.ts'
import { SITE_URL } from '../shared/site.ts'
import { deleteOldReports, listedReports, type Db, type Rule } from './reports.ts'

export type Kv = { put(key: string, value: Uint8Array | string, options: { expirationTtl: number }): Promise<void> }
export type Allow = [4 | 6, string, string][]

/** A stopped cron must not leave old reports listed for ever. */
const EXPIRY = { expirationTtl: 3600 }

export async function publishReports(deps: { db: Db; kv: Kv; loadAllow: () => Promise<Allow>; rule: Rule; now: Date }): Promise<void> {
  const { db, kv, rule, now } = deps
  const allow = (await deps.loadAllow()).map(([v, start, end]) => ({ v, start: BigInt(start), end: BigInt(end) }))

  const segments = new Map<string, { v: 4 | 6; start: bigint; end: bigint; mask: number }>()
  for (const { ip, category } of await listedReports(db, rule, now)) {
    const { v, n: start } = parseIp(ip)!
    // An IPv6 entry is its whole /64.
    const end = v === 4 ? start : start + (1n << 64n) - 1n
    if (allow.some((a) => a.v === v && a.start <= end && a.end >= start)) continue
    const segment = segments.get(ip) ?? { v, start, end, mask: 0 }
    segment.mask |= 1 << CATEGORIES.indexOf(category)
    segments.set(ip, segment)
  }
  const sorted = [...segments].sort(([, a], [, b]) => a.v - b.v || (a.start < b.start ? -1 : 1))

  await kv.put('reports.bin', encodeIndex(sorted.map(([, s]) => s), now), EXPIRY)
  for (const category of REPORT_CATEGORIES) {
    const bit = 1 << CATEGORIES.indexOf(category)
    const header = `# relaysniff · ${category}\n# ${now.toISOString()}\n# CC BY 4.0, attribution: ${SITE_URL}/lists/v1/NOTICE.txt\n`
    const lines = sorted.filter(([, s]) => s.mask & bit).map(([ip, s]) => `${ip}/${s.v === 4 ? 32 : 64}\n`)
    await kv.put(`${category}.txt`, header + lines.join(''), EXPIRY)
  }

  await deleteOldReports(db, now)
}
