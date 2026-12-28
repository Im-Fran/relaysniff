import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { beforeEach, describe, expect, test } from 'vitest'
import { decodeIndex } from '../shared/index.ts'
import { parseIp } from '../shared/ip.ts'
import { fileURLToPath } from 'node:url'
import { build, readOverrides } from '../scripts/pipeline/build.ts'
import type { SourceName } from '../scripts/pipeline/sources.ts'

const v4 = (n: number) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.')
const many = <T>(count: number, make: (i: number) => T) => Array.from({ length: count }, (_, i) => make(i))

const csv = [
  'ip_version,start_ip,end_ip,asn,as_org,category,network_role,bad_asn,vpn_provider,mobile_carrier,enterprise_gw,cdn,hosting_extra,vpn_range,datacenter_range,core_verdict,core_sources',
  ...many(31000, (i) => `4,${v4(0x20000000 + i * 4)},${v4(0x20000000 + i * 4 + 1)},1,x,hosting,stub,0,0,0,0,0,0,0,0,hosting,asn_category`),
  ...many(1200, (i) => `4,${v4(0x30000000 + i * 4)},${v4(0x30000000 + i * 4 + 1)},1,x,hosting,stub,0,0,0,0,0,0,1,0,vpn,x4b_vpn`),
  '',
].join('\n')
const gz = gzipSync(csv)
const torList = many(600, (i) => v4(0x40000000 + i * 2)).join('\n')
const proxies = many(300, (i) => ({ exit_ip: v4(0x50000000 + i * 2) }))

let torDown = false
let buildId = '2026-12-28T11:00:00Z'
let manifestSha: string | undefined
const fakeFetch = (async (input: string | URL | Request) => {
  const url = String(input)
  if (url.endsWith('SHA256SUMS')) return new Response(`${createHash('sha256').update(gz).digest('hex')}  openasn.csv.gz\n`)
  if (url.endsWith('manifest.json')) {
    const sha256 = manifestSha ?? createHash('sha256').update(gz).digest('hex')
    return Response.json({ build_id: buildId, files: [{ name: 'openasn.csv.gz', sha256 }] })
  }
  if (url.endsWith('openasn.csv.gz')) return new Response(gz)
  if (url.includes('torbulkexitlist')) return torDown ? new Response('no', { status: 503 }) : new Response(torList)
  if (url.includes('onionoo')) return Response.json({ relays_published: '2026-12-28 10:00:00', relays: [] })
  if (url.endsWith('proxies.json')) return Response.json(proxies)
  throw new Error(`URL inesperada: ${url}`)
}) as typeof fetch

let stateDir: string
let outDir: string
let overridesDir: string
const run = (now = '2026-12-28T12:00:00Z', accept: SourceName[] = []) =>
  build({ fetch: fakeFetch, now: new Date(now), stateDir, outDir, overridesDir, accept })
const read = (path: string) => readFileSync(join(outDir, path), 'utf8')
const lookup = (ip: string) => decodeIndex(new Uint8Array(readFileSync(join(outDir, 'data/index.bin'))).buffer).lookup(parseIp(ip)!)

beforeEach(() => {
  torDown = false
  buildId = '2026-12-28T11:00:00Z'
  manifestSha = undefined
  const root = mkdtempSync(join(tmpdir(), 'relaysniff-'))
  stateDir = join(root, 'state')
  outDir = join(root, 'public')
  overridesDir = join(root, 'overrides')
  mkdirSync(overridesDir)
  writeFileSync(join(overridesDir, 'allow.txt'), '# empty\n')
  writeFileSync(join(overridesDir, 'add.txt'), '')
})

describe('build', () => {
  test('writes lists, metadata, notice and index', async () => {
    expect(await run()).toEqual({ failed: [], stale: [] })
    expect(read('lists/v1/tor.txt')).toContain('\n64.0.0.0/32\n')
    expect(read('lists/v1/tor.txt')).toMatch(/^# relaysniff · tor\n# 2026-12-28T10:00:00/)
    expect(read('lists/v1/NOTICE.txt')).toContain('RouteViews')
    const meta = JSON.parse(read('lists/v1/meta.json'))
    expect(meta.categories.tor).toEqual({ updated_at: '2026-12-28T10:00:00.000Z', ranges: 600, stale: false })
    expect(lookup('64.0.0.0')).toEqual(['tor'])
    expect(lookup('48.0.0.0')).toEqual(['vpn'])
    expect(lookup('32.0.0.1')).toEqual(['hosting'])
  }, 30_000)

  test('keeps the last good version of a failing source', async () => {
    await run()
    torDown = true
    const result = await run('2026-12-28T15:00:00Z')
    expect(result.failed.map((f) => f.source)).toEqual(['tor'])
    const meta = JSON.parse(read('lists/v1/meta.json'))
    expect(meta.categories.tor).toEqual({ updated_at: '2026-12-28T10:00:00.000Z', ranges: 600, stale: true })
    expect(meta.categories.vpn.stale).toBe(false)
    expect(lookup('64.0.0.0')).toEqual(['tor'])
    // The API sees the date of the oldest category
    expect(decodeIndex(new Uint8Array(readFileSync(join(outDir, 'data/index.bin'))).buffer).updatedAt.toISOString()).toBe('2026-12-28T10:00:00.000Z')
  }, 60_000)

  test('publishes nothing when a source fails and has no previous version', async () => {
    torDown = true
    await expect(run()).rejects.toThrow(/tor/)
    expect(existsSync(outDir)).toBe(false)
    expect(existsSync(stateDir)).toBe(false)
  }, 30_000)

  test('applies overrides', async () => {
    writeFileSync(join(overridesDir, 'allow.txt'), '64.0.0.0/31  # false positive\n')
    writeFileSync(join(overridesDir, 'add.txt'), 'vpn 64.1.0.0/24 # missing network\nvpn 192.168.0.0/16\n')
    await run()
    expect(lookup('64.0.0.0')).toEqual([])
    expect(read('lists/v1/tor.txt')).not.toContain('\n64.0.0.0/32\n')
    expect(lookup('64.1.0.9')).toEqual(['vpn'])
    expect(read('lists/v1/vpn.txt')).not.toContain('192.168.')
    expect(JSON.parse(read('data/allow.json'))).toEqual([[4, '1073741824', '1073741825']])
  }, 30_000)

  test('aborts on an invalid override line', async () => {
    writeFileSync(join(overridesDir, 'add.txt'), 'vpns 1.0.0.0/24\n')
    await expect(run()).rejects.toThrow(/add\.txt/)
    // Report categories are never added by hand.
    writeFileSync(join(overridesDir, 'add.txt'), 'bot 1.0.0.0/24\n')
    await expect(run()).rejects.toThrow(/add\.txt/)
  }, 30_000)

  test('reports upstream data that stopped being updated', async () => {
    buildId = '2026-12-20T11:00:00Z'
    expect(await run()).toEqual({ failed: [], stale: ['vpn', 'hosting'] })
    const meta = JSON.parse(read('lists/v1/meta.json'))
    expect(meta.categories.hosting).toMatchObject({ updated_at: '2026-12-20T11:00:00.000Z', stale: true })
  }, 30_000)

  test('refuses a source date in the future, which would never look stale', async () => {
    await run()
    buildId = '2099-01-01T00:00:00Z'
    const result = await run()
    expect(result.failed.map((f) => f.source)).toEqual(['vpn', 'hosting'])
    expect(JSON.parse(read('lists/v1/meta.json')).categories.vpn.updated_at).toBe('2026-12-28T11:00:00.000Z')
  }, 60_000)

  test('refuses a manifest that describes other data', async () => {
    await run()
    manifestSha = '0'.repeat(64)
    expect((await run()).failed.map((f) => f.source)).toEqual(['vpn', 'hosting'])
  }, 60_000)

  test('does not move the proxy date while the feed is unchanged', async () => {
    await run()
    await run('2026-12-28T15:00:00Z')
    expect(JSON.parse(read('lists/v1/meta.json')).categories.proxy.updated_at).toBe('2026-12-28T12:00:00.000Z')
  }, 60_000)

  test('keeps the attribution next to the mirrored data', async () => {
    await run()
    expect(readFileSync(join(stateDir, 'NOTICE.txt'), 'utf8')).toContain('RouteViews')
    expect(read('lists/v1/tor.txt')).toContain('https://relaysniff.franciscosolis.cl/lists/v1/NOTICE.txt')
  }, 30_000)

  test('accepts a new baseline only when asked to', async () => {
    await run()
    const stateFile = join(stateDir, 'state.json')
    const state = JSON.parse(readFileSync(stateFile, 'utf8'))
    state.tor.count = 5000
    writeFileSync(stateFile, JSON.stringify(state))
    expect((await run()).failed.map((f) => f.source)).toEqual(['tor'])
    expect((await run('2026-12-28T12:00:00Z', ['tor'])).failed).toEqual([])
  }, 90_000)
})

describe('repository overrides', () => {
  // The deployment takes these from `dev`, so a bad line must be caught in the pull request.
  test('parse', () => {
    expect(() => readOverrides(fileURLToPath(new URL('../overrides', import.meta.url)))).not.toThrow()
  })
})
