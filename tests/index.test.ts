import { describe, expect, test } from 'vitest'
import { parseIp } from '../shared/ip.ts'
import { decodeIndex, encodeIndex } from '../shared/index.ts'
import { flatten, parseCidr } from '../scripts/pipeline/ranges.ts'

const r = (s: string) => parseCidr(s)!
const updatedAt = new Date('2026-12-28T12:00:00Z')
const bytes = encodeIndex(
  flatten({ tor: [r('1.0.0.5')], proxy: [], vpn: [r('2606:4700:0:1::/64')], hosting: [r('1.0.0.0/24'), r('2606:4700::/32'), r('255.255.255.255')] }),
  updatedAt,
)
const index = decodeIndex(bytes.buffer as ArrayBuffer)
const look = (s: string) => index.lookup(parseIp(s)!)

describe('index', () => {
  test('keeps the update date', () => {
    expect(index.updatedAt).toEqual(updatedAt)
  })

  test('finds both ends of each range and nothing outside', () => {
    expect(look('1.0.0.0')).toEqual(['hosting'])
    expect(look('1.0.0.255')).toEqual(['hosting'])
    expect(look('1.0.0.5')).toEqual(['tor', 'hosting'])
    expect(look('0.255.255.255')).toEqual([])
    expect(look('1.0.1.0')).toEqual([])
    expect(look('255.255.255.255')).toEqual(['hosting'])
    expect(look('2606:4700::')).toEqual(['hosting'])
    expect(look('2606:4700:ffff:ffff:ffff:ffff:ffff:ffff')).toEqual(['hosting'])
    expect(look('2606:4700:0:1::5')).toEqual(['vpn', 'hosting'])
    expect(look('2606:46ff:ffff:ffff:ffff:ffff:ffff:ffff')).toEqual([])
    expect(look('2606:4701::')).toEqual([])
  })

  test('works when empty', () => {
    const empty = decodeIndex(encodeIndex([], updatedAt).buffer as ArrayBuffer)
    expect(empty.lookup(parseIp('1.2.3.4')!)).toEqual([])
    expect(empty.lookup(parseIp('::1')!)).toEqual([])
  })

  test('refuses a corrupt buffer', () => {
    expect(() => decodeIndex(new ArrayBuffer(0))).toThrow()
    expect(() => decodeIndex(bytes.slice(0, -1).buffer as ArrayBuffer)).toThrow()
    const wrongMagic = bytes.slice()
    wrongMagic[0] = 0
    expect(() => decodeIndex(wrongMagic.buffer as ArrayBuffer)).toThrow()
  })
})

describe('report categories', () => {
  test('use the bits after the source categories', () => {
    const bytes = encodeIndex([{ v: 4, start: 1n, end: 1n, mask: 0b110001 }], new Date('2026-12-28T12:00:00Z'))
    expect(decodeIndex(bytes.buffer as ArrayBuffer).lookup({ v: 4, n: 1n })).toEqual(['tor', 'bot', 'spam'])
  })
})
