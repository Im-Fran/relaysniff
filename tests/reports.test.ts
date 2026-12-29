import { beforeEach, describe, expect, test } from 'vitest'
import { accountForToken, deleteOldReports, listedReports, reportKey, saveReport, sha256, type Db } from '../server/reports.ts'
import type { ReportCategory } from '../shared/index.ts'
import { formatIp, parseIp } from '../shared/ip.ts'
import { testDb } from './d1.ts'

const rule = { windowHours: 24, minReporters: 5, minTotal: 10 }
const now = new Date('2026-12-28T12:00:00Z')
const ago = (hours: number) => new Date(now.getTime() - hours * 3_600_000)
const IP = '203.0.114.7'

let db: Db
beforeEach(() => {
  db = testDb()
})

const account = (id: number, banned = 0) =>
  db.prepare('INSERT OR IGNORE INTO accounts (id, created_at, banned) VALUES (?, 0, ?)').bind(id, banned).run()

type Extra = { category?: ReportCategory; network?: string; at?: Date; banned?: number }

async function fromAccount(id: number, extra: Extra = {}) {
  await account(id, extra.banned)
  await saveReport(db, { ip: IP, category: extra.category ?? 'bot', accountId: id, network: extra.network ?? `acc${id}`, now: extra.at ?? now })
}
const anonymous = (network: string, category: ReportCategory = 'bot') =>
  saveReport(db, { ip: IP, category, accountId: null, network, now })

const accounts = async (n: number, extra: Extra = {}) => {
  for (let i = 1; i <= n; i++) await fromAccount(i, extra)
}
const anonymouses = async (n: number, category?: ReportCategory) => {
  for (let i = 1; i <= n; i++) await anonymous(`anon${i}`, category)
}
const listed = () => listedReports(db, rule, now)
const bot = [{ ip: IP, category: 'bot' }]

describe('listing rule', () => {
  test('lists with enough reporters', async () => {
    await accounts(5)
    await anonymouses(5)
    expect(await listed()).toEqual(bot)
  })

  test('one short of the total', async () => {
    await accounts(5)
    await anonymouses(4)
    expect(await listed()).toEqual([])
  })

  test('anonymous reports never list alone', async () => {
    await anonymouses(50)
    expect(await listed()).toEqual([])
  })

  test('accounts on one network count once', async () => {
    await accounts(10, { network: 'same' })
    expect(await listed()).toEqual([])
  })

  test('one account repeating counts once', async () => {
    await accounts(4)
    for (let i = 0; i < 20; i++) await fromAccount(1, { network: `moving${i}` })
    await anonymouses(20)
    expect(await listed()).toEqual([])
  })

  test("an account's network is not also anonymous", async () => {
    await accounts(5)
    for (let i = 1; i <= 5; i++) await anonymous(`acc${i}`)
    expect(await listed()).toEqual([])
  })

  test('banned accounts do not count', async () => {
    await accounts(4)
    await fromAccount(5, { banned: 1 })
    await anonymouses(5)
    expect(await listed()).toEqual([])
  })

  test('a report 24 hours old has expired', async () => {
    await accounts(4)
    await fromAccount(5, { at: ago(24) })
    await anonymouses(5)
    expect(await listed()).toEqual([])
  })

  test('categories are counted apart', async () => {
    await accounts(5, { category: 'bot' })
    await anonymouses(5, 'spam')
    expect(await listed()).toEqual([])
  })
})

describe('reports storage', () => {
  test('IPv6 is reported by /64', () => {
    expect(formatIp({ v: 6, n: parseIp(reportKey(parseIp('2001:db8:1:2:3::4')!))!.n })).toBe('2001:db8:1:2::')
    expect(reportKey(parseIp(IP)!)).toBe(IP)
  })

  test('only known tokens of accounts in good standing', async () => {
    const add = async (token: string, id: number, banned = 0) => {
      await account(id, banned)
      await db.prepare('INSERT INTO tokens (hash, account_id, name, created_at) VALUES (?, ?, ?, 0)').bind(await sha256(token), id, 't').run()
    }
    await add('rs_good', 1)
    await add('rs_banned', 2, 1)
    expect(await accountForToken(db, 'rs_good')).toBe(1)
    expect(await accountForToken(db, 'rs_banned')).toBeNull()
    expect(await accountForToken(db, 'rs_unknown')).toBeNull()
  })

  test('forgets reports after 7 days', async () => {
    await fromAccount(1, { at: ago(6 * 24) })
    await fromAccount(2, { at: ago(8 * 24) })
    await deleteOldReports(db, now)
    const { results } = await db.prepare('SELECT account_id AS id FROM reports').bind().all<{ id: number }>()
    expect(results).toEqual([{ id: 1 }])
  })
})
