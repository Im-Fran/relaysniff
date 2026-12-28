export type Ip = { v: 4 | 6; n: bigint }

const V4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/

function parseV4(s: string): bigint | null {
  const m = V4.exec(s)
  if (!m) return null
  let n = 0
  for (let i = 1; i <= 4; i++) {
    const part = m[i]!
    // Some systems read a leading zero as octal: rejected.
    if ((part.length > 1 && part[0] === '0') || Number(part) > 255) return null
    n = n * 256 + Number(part)
  }
  return BigInt(n)
}

function parseV6(s: string): bigint | null {
  const sides = s.split('::')
  if (sides.length > 2) return null
  const groups = sides.map((side) => (side === '' ? [] : side.split(':')))
  const tail = groups.at(-1)!
  // IPv4 embedded in the last 32 bits
  if (tail.at(-1)?.includes('.')) {
    const v4 = parseV4(tail.pop()!)
    if (v4 === null) return null
    tail.push((v4 >> 16n).toString(16), (v4 & 0xffffn).toString(16))
  }
  const count = groups.reduce((total, g) => total + g.length, 0)
  if (sides.length === 2 ? count > 7 : count !== 8) return null
  if (sides.length === 2) groups[0]!.push(...Array<string>(8 - count).fill('0'))
  let n = 0n
  for (const group of groups.flat()) {
    if (!/^[0-9a-f]{1,4}$/i.test(group)) return null
    n = (n << 16n) | BigInt(`0x${group}`)
  }
  return n
}

export function parseIp(input: string): Ip | null {
  if (input.length > 45) return null
  if (!input.includes(':')) {
    const n = parseV4(input)
    return n === null ? null : { v: 4, n }
  }
  const n = parseV6(input)
  if (n === null) return null
  return n >> 32n === 0xffffn ? { v: 4, n: n & 0xffffffffn } : { v: 6, n }
}

export function formatIp({ v, n }: Ip): string {
  if (v === 4) return [24n, 16n, 8n, 0n].map((shift) => (n >> shift) & 255n).join('.')
  const groups = Array.from({ length: 8 }, (_, i) => ((n >> BigInt(112 - i * 16)) & 0xffffn).toString(16))
  // RFC 5952: compress the longest run of zeros (first one on a tie, at least two)
  let start = -1
  let length = 1
  for (let i = 0; i < 8; i++) {
    let j = i
    while (j < 8 && groups[j] === '0') j++
    if (j - i > length) [start, length] = [i, j - i]
  }
  if (start < 0) return groups.join(':')
  return `${groups.slice(0, start).join(':')}::${groups.slice(start + length).join(':')}`
}

// Ranges that are not routable on the internet
export const SPECIAL_V4_CIDRS = [
  '0.0.0.0/8', '10.0.0.0/8', '100.64.0.0/10', '127.0.0.0/8', '169.254.0.0/16', '172.16.0.0/12', '192.0.0.0/24',
  '192.0.2.0/24', '192.168.0.0/16', '198.18.0.0/15', '198.51.100.0/24', '203.0.113.0/24', '224.0.0.0/3',
]
// In IPv6 only global unicast (2000::/3) is public, minus the documentation range
export const SPECIAL_V6_CIDRS = ['::/3', '4000::/2', '8000::/1', '2001:db8::/32']

const SPECIAL_V4_BITS = SPECIAL_V4_CIDRS.map((cidr) => {
  const [base, prefix] = cidr.split('/')
  const shift = BigInt(32 - Number(prefix))
  return { shift, high: parseV4(base!)! >> shift }
})

export function isPublic({ v, n }: Ip): boolean {
  if (v === 4) return !SPECIAL_V4_BITS.some(({ shift, high }) => n >> shift === high)
  return n >> 125n === 1n && n >> 96n !== 0x20010db8n
}
