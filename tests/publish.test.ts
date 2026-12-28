import { beforeEach, describe, expect, test, vi } from 'vitest'
import { publishReports } from '../server/publish.ts'
import { saveReport, type Db } from '../server/reports.ts'
import { decodeIndex } from '../shared/index.ts'
import { parseIp } from '../shared/ip.ts'
import { testDb } from './d1.ts'

const rule = { windowHours: 24, minReporters: 1, minTotal: 1 }
const now = new Date('2026-12-28T12:00:00Z')
const V6 = '2001:db8:1:2::' // only the storage key matters here

let db: Db
let stored: Map<string, { value: unknown; ttl: number }>
const kv = { put: vi.fn(async (key: string, value: unknown, options: { expirationTtl: number }) => void stored.set(key, { value, ttl: options.expirationTtl })) }

beforeEach(async () => {
  db = testDb()
  stored = new Map()
  kv.put.mockClear()
  await db.prepare('INSERT INTO accounts (id, created_at) VALUES (1, 0)').bind().run()
})

const report = (ip: string, category: 'bot' | 'spam' = 'bot') => saveReport(db, { ip, category, accountId: 1, network: 'n', now })
const publish = (allow: [4 | 6, string, string][] = []) => publishReports({ db, kv, loadAllow: async () => allow, rule, now })
const lookup = (ip: string) => decodeIndex(new Uint8Array(stored.get('reports.bin')!.value as Uint8Array).buffer).lookup(parseIp(ip)!)
const text = (key: string) => stored.get(key)!.value as string
const num = (ip: string) => `${parseIp(ip)!.n}`

describe('publishReports', () => {
  test('writes the index and lists, expiring in an hour', async () => {
    await report('203.0.114.7')
    await report('203.0.114.7', 'spam')
    await report(V6)
    await publish()
    expect([...stored.keys()].sort()).toEqual(['bot.txt', 'reports.bin', 'spam.txt'])
    expect([...stored.values()].every((v) => v.ttl === 3600)).toBe(true)
    expect(lookup('203.0.114.7')).toEqual(['bot', 'spam'])
    expect(lookup('2001:db8:1:2:ffff:ffff:ffff:ffff')).toEqual(['bot'])
    expect(lookup('2001:db8:1:3::')).toEqual([])
    expect(text('bot.txt')).toMatch(/^# relaysniff · bot\n# 2026-12-28T12:00:00\.000Z\n# CC BY 4\.0/)
    expect(text('bot.txt')).toContain('\n203.0.114.7/32\n2001:db8:1:2::/64\n')
    expect(text('spam.txt')).not.toContain('/64')
  })

  test('with nothing listed it still writes all three', async () => {
    await publish()
    expect(lookup('203.0.114.7')).toEqual([])
    expect(text('bot.txt').trim().split('\n')).toHaveLength(3)
  })

  test('the allowlist wins, even when it covers one address of a /64', async () => {
    await report('203.0.114.7')
    await report(V6)
    await publish([[4, num('203.0.114.0'), num('203.0.114.255')], [6, num('2001:db8:1:2::9'), num('2001:db8:1:2::9')]])
    expect(lookup('203.0.114.7')).toEqual([])
    expect(lookup('2001:db8:1:2::1')).toEqual([])
    expect(text('bot.txt')).not.toContain('/64')
  })

  test('publishes nothing without the allowlist', async () => {
    await report('203.0.114.7')
    await expect(publishReports({ db, kv, loadAllow: async () => { throw new Error('gone') }, rule, now })).rejects.toThrow('gone')
    expect(kv.put).not.toHaveBeenCalled()
  })
})
