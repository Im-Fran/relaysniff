import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { parseCidr, toCidrs, type Range } from '../scripts/pipeline/ranges.ts'
import { parseOpenAsn, parseProxies, parseTor, validate } from '../scripts/pipeline/sources.ts'

const fixture = (name: string) => readFileSync(new URL(`fixtures/${name}`, import.meta.url), 'utf8')
const cidrs = (ranges: Range[]) => ranges.flatMap(toCidrs)
const singles = (count: number) => Array.from({ length: count }, (_, i): Range => ({ v: 4, start: BigInt(0x01000000 + i * 2), end: BigInt(0x01000000 + i * 2) }))

describe('OpenASN', () => {
  test('takes hosting and vpn, merged, public only, even with commas in names', () => {
    const { hosting, vpn } = parseOpenAsn(fixture('openasn.csv'))
    expect(cidrs(hosting)).toEqual(['1.0.0.0/23', '2606:4700::/32'])
    expect(cidrs(vpn)).toEqual(['2.0.0.0/25'])
  })

  test('rejects error pages, renamed columns and truncated files', () => {
    const csv = fixture('openasn.csv')
    expect(() => parseOpenAsn('<!DOCTYPE html><html>502</html>\n')).toThrow()
    expect(() => parseOpenAsn(csv.replace('core_verdict', 'verdict'))).toThrow()
    expect(() => parseOpenAsn(csv.slice(0, -30))).toThrow()
    expect(() => parseOpenAsn(`${csv}4,3.0.0.0,3.0\n`)).toThrow()
  })
})

describe('Tor', () => {
  test('joins the bulk list with Onionoo, including IPv6', () => {
    expect(cidrs(parseTor(fixture('tor-bulk.txt'), JSON.parse(fixture('onionoo.json'))))).toEqual([
      '185.220.101.1/32', '185.220.101.2/32', '204.8.96.141/32', '2620:7:6003::141/128',
    ].sort((a, b) => Number(a.includes(':')) - Number(b.includes(':')) || (parseCidr(a)!.start < parseCidr(b)!.start ? -1 : 1)))
  })

  test('rejects unexpected formats', () => {
    expect(() => parseTor('<html>', { relays: [] })).toThrow()
    expect(() => parseTor('1.2.3.4\n', {})).toThrow()
  })
})

describe('proxies', () => {
  test('uses exit IPs and remembers them for seven days', () => {
    const day = 86400
    const now = 100 * day
    const history = { '9.9.9.9': now - 6 * day, '8.8.4.4': now - 8 * day }
    const result = parseProxies(JSON.parse(fixture('proxies.json')), history, now)
    expect(cidrs(result.ranges)).toEqual(['5.5.5.9/32', '9.9.9.9/32', '46.242.19.30/32'])
    expect(result.history).toEqual({ '9.9.9.9': now - 6 * day, '46.242.19.30': now, '5.5.5.9': now })
    expect(() => parseProxies({ message: 'rate limited' }, {}, now)).toThrow()
    // An unchanged file does not renew its addresses' date
    expect(parseProxies(JSON.parse(fixture('proxies.json')), {}, now, now - 6 * day).history['5.5.5.9']).toBe(now - 6 * day)
  })
})

describe('validate', () => {
  const before = { count: 600, coverage4: 600, coverage6: 0 }

  test('accepts a plausible source', () => {
    expect(validate('tor', singles(600), before)).toBeNull()
  })

  test('rejects too few entries, sudden changes and absurd prefixes', () => {
    expect(validate('tor', singles(10), null)).toMatch(/minimum/)
    expect(validate('tor', singles(600), { count: 1200, coverage4: 1200, coverage6: 0 })).toMatch(/change/)
    expect(validate('tor', [...singles(600), parseCidr('16.0.0.0/6')!], null)).toMatch(/too wide/)
    expect(validate('tor', [...singles(600), parseCidr('2600::/12')!], null)).toMatch(/too wide/)
  })

  test('rejects a feed that swallows address space with few ranges', () => {
    // Roughly the same count, many more addresses than last time
    expect(validate('tor', [...singles(600), parseCidr('16.0.0.0/22')!], before)).toMatch(/change/)
    // Absolute cap, even without a previous version
    expect(validate('tor', [...singles(600), parseCidr('16.0.0.0/9')!], null)).toMatch(/coverage/)
    expect(validate('proxy', [...singles(600), parseCidr('2600::/48')!], null)).toMatch(/coverage/)
  })

  test('rejects hosting or vpn data that claims residential addresses', () => {
    for (const canary of ['73.0.0.0/16', '201.214.0.0/16', '2601::/24'])
      expect(validate('vpn', [...singles(1200), parseCidr(canary)!], null), canary).toMatch(/canary/)
    // An open proxy can run on a residential connection
    expect(validate('proxy', [...singles(600), parseCidr('73.0.0.1')!], null)).toBeNull()
  })

  test('rejects a feed that loses its IPv6', () => {
    const previous = { count: 1200, coverage4: 1200, coverage6: 2 ** 80 }
    expect(validate('vpn', singles(1200), previous)).toMatch(/IPv6/)
  })

  test('proxies may vary freely', () => {
    expect(validate('proxy', singles(600), { count: 2000, coverage4: 2000, coverage6: 0 })).toBeNull()
  })
})

describe('special address space', () => {
  test('is trimmed out of ranges whose ends are public', () => {
    const header = fixture('openasn.csv').split('\n')[0]
    const row = (v: number, from: string, to: string) => `${v},${from},${to},1,x,hosting,stub,0,0,0,0,0,0,0,0,hosting,asn_category`
    const { hosting } = parseOpenAsn(`${header}\n${row(4, '9.255.255.0', '11.0.0.255')}\n${row(6, '2001:db7::', '2001:db9::')}\n`)
    expect(cidrs(hosting.filter((r) => r.v === 4))).toEqual(['9.255.255.0/24', '11.0.0.0/24'])
    expect(hosting.filter((r) => r.v === 6).some((r) => toCidrs(r).includes('2001:db8::/32'))).toBe(false)
    expect(hosting.filter((r) => r.v === 6)).toHaveLength(2)
  })
})
