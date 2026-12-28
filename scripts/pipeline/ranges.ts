import { SOURCE_CATEGORIES, type SourceCategory } from '../../shared/index.ts'
import { formatIp, parseIp, SPECIAL_V4_CIDRS, SPECIAL_V6_CIDRS } from '../../shared/ip.ts'

/** Address range, both ends included. */
export type Range = { v: 4 | 6; start: bigint; end: bigint }
export type Segment = Range & { mask: number }

const bitsOf = (v: 4 | 6) => (v === 4 ? 32 : 128)

export function parseCidr(s: string): Range | null {
  const [address, prefix, ...rest] = s.split('/')
  const ip = parseIp(address!)
  if (!ip || rest.length > 0) return null
  if (prefix === undefined) return { v: ip.v, start: ip.n, end: ip.n }
  if (!/^\d{1,3}$/.test(prefix) || Number(prefix) > bitsOf(ip.v)) return null
  const size = 1n << BigInt(bitsOf(ip.v) - Number(prefix))
  if (ip.n % size !== 0n) return null
  return { v: ip.v, start: ip.n, end: ip.n + size - 1n }
}

/** Addresses covered by a set of non-overlapping ranges, per family. */
export const coverage = (ranges: Range[], v: 4 | 6): number =>
  Number(ranges.reduce((total, r) => (r.v === v ? total + r.end - r.start + 1n : total), 0n))

const byStart = (a: Range, b: Range) => a.v - b.v || (a.start < b.start ? -1 : a.start > b.start ? 1 : 0)

export function merge(ranges: Range[]): Range[] {
  const out: Range[] = []
  for (const range of [...ranges].sort(byStart)) {
    const last = out.at(-1)
    if (last && last.v === range.v && range.start <= last.end + 1n) {
      if (range.end > last.end) last.end = range.end
    } else out.push({ v: range.v, start: range.start, end: range.end })
  }
  return out
}

export function subtract(ranges: Range[], remove: Range[]): Range[] {
  const holes = merge(remove)
  return merge(ranges).flatMap((range) => {
    const out: Range[] = []
    let start = range.start
    for (const hole of holes) {
      if (hole.v !== range.v || hole.end < start || hole.start > range.end) continue
      if (hole.start > start) out.push({ v: range.v, start, end: hole.start - 1n })
      start = hole.end + 1n
    }
    if (start <= range.end) out.push({ v: range.v, start, end: range.end })
    return out
  })
}

/** Turns the per-category lists into disjoint segments carrying a category mask. */
export function flatten(byCategory: Record<SourceCategory, Range[]>): Segment[] {
  const out: Segment[] = []
  for (const v of [4, 6] as const) {
    const flips = new Map<bigint, number>()
    SOURCE_CATEGORIES.forEach((category, bit) => {
      for (const range of merge(byCategory[category])) {
        if (range.v !== v) continue
        for (const point of [range.start, range.end + 1n]) flips.set(point, (flips.get(point) ?? 0) ^ (1 << bit))
      }
    })
    const points = [...flips.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
    let mask = 0
    let start = 0n
    for (const point of points) {
      const next = mask ^ flips.get(point)!
      if (next === mask) continue
      if (mask) out.push({ v, start, end: point - 1n, mask })
      mask = next
      start = point
    }
  }
  return out
}

/** Space that is not routable on the internet: never published. */
export const SPECIAL: Range[] = [...SPECIAL_V4_CIDRS, ...SPECIAL_V6_CIDRS].map((cidr) => parseCidr(cidr)!)

export function toCidrs({ v, start, end }: Range): string[] {
  const bits = bitsOf(v)
  const out: string[] = []
  while (start <= end) {
    let host = 0
    // Grow the block while it stays aligned and within the end
    while (host < bits) {
      const size = 1n << BigInt(host + 1)
      if (start % size !== 0n || start + size - 1n > end) break
      host++
    }
    out.push(`${formatIp({ v, n: start })}/${bits - host}`)
    start += 1n << BigInt(host)
  }
  return out
}
