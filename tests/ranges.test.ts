import { describe, expect, test } from 'vitest'
import { flatten, merge, parseCidr, subtract, toCidrs } from '../scripts/pipeline/ranges.ts'

const r = (s: string) => parseCidr(s)!

describe('ranges', () => {
  test('parses CIDR and rejects host bits or bad prefixes', () => {
    expect(r('1.0.0.0/24')).toEqual({ v: 4, start: 0x01000000n, end: 0x010000ffn })
    expect(r('1.0.0.5')).toEqual({ v: 4, start: 0x01000005n, end: 0x01000005n })
    for (const bad of ['1.0.0.1/24', '1.0.0.0/33', '1.0.0.0/', '1.0.0.0/8/8', '1.0.0.0/-1', '2001:db8::/129', 'x/8'])
      expect(parseCidr(bad), bad).toBeNull()
  })

  test('merges adjacent and overlapping ranges, per family', () => {
    expect(merge([r('1.0.0.128/25'), r('1.0.0.0/25'), r('1.0.0.7'), r('2001:db8::/32')]))
      .toEqual([r('1.0.0.0/24'), r('2001:db8::/32')])
  })

  test('subtracting one address splits the range', () => {
    expect(subtract([r('1.0.0.0/24')], [r('1.0.0.10')]).flatMap(toCidrs)).toEqual([
      '1.0.0.0/29', '1.0.0.8/31', '1.0.0.11/32', '1.0.0.12/30', '1.0.0.16/28', '1.0.0.32/27', '1.0.0.64/26', '1.0.0.128/25',
    ])
  })

  test('flattens categories into disjoint sorted segments', () => {
    const segments = flatten({ tor: [r('1.0.0.5')], proxy: [], vpn: [], hosting: [r('1.0.0.0/24')] })
    expect(segments.map((s) => s.mask)).toEqual([8, 9, 8])
    expect(segments.map((s) => [s.start, s.end])).toEqual([
      [0x01000000n, 0x01000004n], [0x01000005n, 0x01000005n], [0x01000006n, 0x010000ffn],
    ])
  })
})
