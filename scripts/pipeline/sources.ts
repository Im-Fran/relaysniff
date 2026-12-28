import { isPublic, parseIp } from '../../shared/ip.ts'
import type { SourceCategory } from '../../shared/index.ts'
import { coverage, merge, parseCidr, SPECIAL, subtract, type Range } from './ranges.ts'

export type SourceName = SourceCategory
export type ProxyHistory = Record<string, number>

const PROXY_TTL = 7 * 86400

/** Merges ranges and trims anything that is not public space, even in the middle of a range. */
const clean = (ranges: Range[]) => subtract(ranges, SPECIAL)

function address(s: unknown): Range | null {
  const range = typeof s === 'string' && !s.includes('/') ? parseCidr(s) : null
  return range && isPublic({ v: range.v, n: range.start }) ? range : null
}

const VERDICTS = new Set(['business', 'education', 'enterprise_gateway', 'government', 'hosting', 'mobile', 'residential_isp', 'unknown', 'vpn'])

export function parseOpenAsn(csv: string): { hosting: Range[]; vpn: Range[] } {
  const lines = csv.split('\n')
  const header = lines[0]!.trim().split(',')
  if (header.slice(0, 3).join() !== 'ip_version,start_ip,end_ip' || header.at(-2) !== 'core_verdict') throw new Error('unexpected columns')
  if (lines.pop() !== '') throw new Error('truncated file')
  const out: { hosting: Range[]; vpn: Range[] } = { hosting: [], vpn: [] }
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i]!.trimEnd()
    const [, from, to] = line.split(',', 3)
    // Counted from the end because `as_org` may contain commas.
    const verdict = line.slice(0, line.lastIndexOf(',')).split(',').at(-1)!
    const start = parseIp(from ?? '')
    const end = parseIp(to ?? '')
    if (!start || !end || start.v !== end.v || start.n > end.n || !VERDICTS.has(verdict)) throw new Error(`invalid line ${i + 1}`)
    if (verdict !== 'hosting' && verdict !== 'vpn') continue
    out[verdict].push({ v: start.v, start: start.n, end: end.n })
  }
  return { hosting: clean(out.hosting), vpn: clean(out.vpn) }
}

export function parseTor(bulk: string, onionoo: unknown): Range[] {
  const relays = (onionoo as { relays?: unknown } | null)?.relays
  if (!Array.isArray(relays)) throw new Error('unexpected Onionoo response')
  const listed = bulk.split('\n').map((line) => line.trim()).filter((line) => line !== '' && !line.startsWith('#'))
  if (!listed.every((line) => parseIp(line))) throw new Error('unexpected Tor exit list')
  const fromRelays = (relays as { exit_addresses?: string[]; or_addresses?: string[] }[]).flatMap((relay) => [
    ...(relay.exit_addresses ?? []),
    // `or_addresses` comes as "1.2.3.4:443" or "[2001:db8::1]:443"
    ...(relay.exit_addresses ? (relay.or_addresses ?? []).map((a) => a.slice(0, a.lastIndexOf(':')).replace(/^\[|\]$/g, '')) : []),
  ])
  return merge([...listed, ...fromRelays].flatMap((s) => address(s) ?? []))
}

/** `seenAt` is the file's date: if it has not changed, its addresses are not renewed. */
export function parseProxies(json: unknown, history: ProxyHistory, now: number, seenAt = now): { ranges: Range[]; history: ProxyHistory } {
  if (!Array.isArray(json)) throw new Error('unexpected proxy list')
  const seen: ProxyHistory = Object.fromEntries(Object.entries(history).filter(([, at]) => now - at <= PROXY_TTL))
  let current = 0
  for (const entry of json as { exit_ip?: unknown }[]) {
    if (!address(entry?.exit_ip)) continue
    if (now - seenAt <= PROXY_TTL) seen[entry.exit_ip as string] = seenAt
    current++
  }
  if (current === 0) throw new Error('proxy list has no addresses')
  return { ranges: merge(Object.keys(seen).flatMap((ip) => address(ip) ?? [])), history: seen }
}

export type Previous = { count: number; coverage4: number; coverage6: number }

const MINIMUM: Record<SourceName, number> = { tor: 500, proxy: 200, vpn: 1000, hosting: 30000 }
const MAX_CHANGE = { count: 0.3, coverage: 0.5 }
const MAX_SIZE = { 4: 1n << 25n, 6: 1n << 112n } // /7 and /16
// Absolute address caps per category. Measured 2026-12-28: hosting covers ~13% of IPv4 and vpn ~0.08%.
const MAX_COVERAGE: Record<SourceName, { 4: number; 6: number }> = {
  tor: { 4: 2 ** 32 * 0.001, 6: 2 ** 70 },
  proxy: { 4: 2 ** 32 * 0.001, 6: 2 ** 70 },
  vpn: { 4: 2 ** 32 * 0.02, 6: 2 ** 112 },
  hosting: { 4: 2 ** 32 * 0.3, 6: 2 ** 116 },
}

// Addresses of large residential ISPs that should never show up as hosting or VPN.
// Tor and open proxies are exempt: they can run on a residential connection.
const CANARIES = ['73.0.0.1', '99.100.1.1', '91.0.0.1', '86.128.1.1', '201.214.1.1', '190.160.1.1', '2601::1', '2003::1', '2800:300::1'].map(
  (ip) => parseCidr(ip)!,
)

const changed = (now: number, before: number, max: number) => before > 0 && Math.abs(now - before) / before > max

export function validate(name: SourceName, ranges: Range[], previous: Previous | null): string | null {
  if (ranges.length < MINIMUM[name]) return `${ranges.length} ranges, below the minimum of ${MINIMUM[name]}`
  if (ranges.some((r) => r.end - r.start + 1n > MAX_SIZE[r.v])) return 'contains a range that is too wide'
  if (([4, 6] as const).some((v) => coverage(ranges, v) > MAX_COVERAGE[name][v])) return 'address coverage above the cap'
  if ((name === 'vpn' || name === 'hosting') && CANARIES.some((c) => ranges.some((r) => r.v === c.v && r.start <= c.start && c.start <= r.end)))
    return 'includes a residential canary address'
  // Open proxies fluctuate a lot by nature.
  if (name === 'proxy' || !previous) return null
  if (changed(ranges.length, previous.count, MAX_CHANGE.count)) return `sudden change: from ${previous.count} to ${ranges.length} ranges`
  if (changed(coverage(ranges, 4), previous.coverage4, MAX_CHANGE.coverage)) return 'sudden change in covered IPv4 addresses'
  if (changed(coverage(ranges, 6), previous.coverage6, MAX_CHANGE.coverage)) return 'sudden change in covered IPv6 addresses'
  return null
}
