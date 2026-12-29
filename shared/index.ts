/**
 * Binary index (little-endian, like Workers and the platforms the pipeline runs on):
 *   "RSNF" · u32 version · u32 updatedAt (s) · u32 n4 · u32 n6
 *   starts4[n4] · ends4[n4] · starts6[4·n6] · ends6[4·n6]   (u32, high word first)
 *   masks4[n4] · masks6[n6]                                  (u8)
 * Segments are disjoint and sorted.
 */
import type { Ip } from './ip.ts'

/** Categories the pipeline builds from external sources. */
export const SOURCE_CATEGORIES = ['tor', 'proxy', 'vpn', 'hosting'] as const
/** Categories that come from community reports. */
export const REPORT_CATEGORIES = ['bot', 'spam'] as const
export const CATEGORIES = [...SOURCE_CATEGORIES, ...REPORT_CATEGORIES] as const // order defines the bit
export type SourceCategory = (typeof SOURCE_CATEGORIES)[number]
export type ReportCategory = (typeof REPORT_CATEGORIES)[number]
export type Category = (typeof CATEGORIES)[number]
export type Index = { updatedAt: Date; lookup(ip: Ip): Category[] }

const MAGIC = 0x464e5352 // "RSNF"
const VERSION = 1
const HEADER = 20

const words = (v: 4 | 6, n: bigint): number[] =>
  v === 4 ? [Number(n)] : [96n, 64n, 32n, 0n].map((shift) => Number((n >> shift) & 0xffffffffn))

export function encodeIndex(segments: { v: 4 | 6; start: bigint; end: bigint; mask: number }[], updatedAt: Date): Uint8Array {
  const v4 = segments.filter((s) => s.v === 4)
  const v6 = segments.filter((s) => s.v === 6)
  const u32 = Uint32Array.from([
    MAGIC, VERSION, Math.floor(updatedAt.getTime() / 1000), v4.length, v6.length,
    ...v4.map((s) => Number(s.start)),
    ...v4.map((s) => Number(s.end)),
  ])
  const tail = Uint32Array.from([...v6.flatMap((s) => words(6, s.start)), ...v6.flatMap((s) => words(6, s.end))])
  const out = new Uint8Array(u32.byteLength + tail.byteLength + segments.length)
  out.set(new Uint8Array(u32.buffer))
  out.set(new Uint8Array(tail.buffer), u32.byteLength)
  out.set([...v4, ...v6].map((s) => s.mask), u32.byteLength + tail.byteLength)
  return out
}

/** Position of the segment holding the IP, or -1. Each address takes `key.length` words. */
function find(starts: Uint32Array, ends: Uint32Array, key: number[]): number {
  const width = key.length
  const compare = (table: Uint32Array, i: number) => {
    for (let w = 0; w < width; w++) {
      const diff = table[i * width + w]! - key[w]!
      if (diff !== 0) return diff
    }
    return 0
  }
  let low = 0
  let high = starts.length / width
  while (low < high) {
    const middle = (low + high) >>> 1
    if (compare(starts, middle) <= 0) low = middle + 1
    else high = middle
  }
  return low > 0 && compare(ends, low - 1) >= 0 ? low - 1 : -1
}

export function decodeIndex(buf: ArrayBuffer): Index {
  if (buf.byteLength < HEADER) throw new Error('truncated index')
  const [magic, version, updated, n4, n6] = new Uint32Array(buf, 0, 5) as unknown as [number, number, number, number, number]
  if (magic !== MAGIC || version !== VERSION) throw new Error('unknown index format')
  if (buf.byteLength !== HEADER + n4 * 9 + n6 * 33) throw new Error('truncated index')

  let offset = HEADER
  const column = (length: number) => {
    const view = new Uint32Array(buf, offset, length)
    offset += length * 4
    return view
  }
  const starts4 = column(n4)
  const ends4 = column(n4)
  const starts6 = column(n6 * 4)
  const ends6 = column(n6 * 4)
  const masks4 = new Uint8Array(buf, offset, n4)
  const masks6 = new Uint8Array(buf, offset + n4, n6)

  return {
    updatedAt: new Date(updated * 1000),
    lookup({ v, n }) {
      const i = v === 4 ? find(starts4, ends4, words(4, n)) : find(starts6, ends6, words(6, n))
      const mask = i < 0 ? 0 : (v === 4 ? masks4 : masks6)[i]!
      return CATEGORIES.filter((_, bit) => mask & (1 << bit))
    },
  }
}
