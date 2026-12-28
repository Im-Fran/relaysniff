import { describe, expect, test } from 'vitest'
import { formatIp, isPublic, parseIp } from '../shared/ip.ts'

describe('ip', () => {
  test('parses v4, mapped v4 and v6', () => {
    expect(parseIp('1.2.3.4')).toEqual({ v: 4, n: 0x01020304n })
    expect(parseIp('::ffff:1.2.3.4')).toEqual({ v: 4, n: 0x01020304n })
    expect(parseIp('2001:db8::1')).toEqual({ v: 6, n: 0x20010db8000000000000000000000001n })
  })

  test('rejects ambiguous or malformed input', () => {
    for (const bad of ['', '1.2.3', '256.1.1.1', '010.0.0.1', ' 1.2.3.4', '1.2.3.4 ', '[::1]', 'fe80::1%en0', '1:::2', '1::2::3', '12345::', '1:2:3:4:5:6:7', '1:2:3:4:5:6:7:8:9', '1:2:3:4::5:6:7:8', ':1::', '1.2.3.4::', 'x'.repeat(10000)])
      expect(parseIp(bad), bad.slice(0, 20)).toBeNull()
  })

  test('formats canonically (RFC 5952)', () => {
    const canon = (s: string) => formatIp(parseIp(s)!)
    expect(canon('2001:0DB8:0:0:0:0:0:1')).toBe('2001:db8::1')
    expect(canon('1:0:0:2:0:0:0:3')).toBe('1:0:0:2::3')
    expect(canon('1:0:2:3:4:5:6:7')).toBe('1:0:2:3:4:5:6:7')
    expect(canon('::')).toBe('::')
    expect(canon('::ffff:8.8.8.8')).toBe('8.8.8.8')
  })

  test('knows special ranges', () => {
    for (const p of ['0.0.0.1', '10.0.0.1', '127.0.0.1', '100.64.0.1', '172.16.0.1', '192.168.1.1', '169.254.1.1', '198.18.0.1', '203.0.113.1', '224.0.0.1', '255.255.255.255', '::', '::1', 'fc00::1', 'fe80::1', 'ff02::1', '2001:db8::1'])
      expect(isPublic(parseIp(p)!), p).toBe(false)
    for (const p of ['8.8.8.8', '100.128.0.1', '172.32.0.1', '2606:4700::1111'])
      expect(isPublic(parseIp(p)!), p).toBe(true)
  })
})
