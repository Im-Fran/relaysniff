/** Community reports in D1. Times are unix seconds. */
import type { ReportCategory } from '../shared/index.ts'
import { formatIp, type Ip } from '../shared/ip.ts'

type Statement = { run(): Promise<unknown>; first<T>(): Promise<T | null>; all<T>(): Promise<{ results: T[] }> }
export type Db = { prepare(sql: string): { bind(...values: unknown[]): Statement } }
export type Rule = { windowHours: number; minReporters: number; minTotal: number }

const KEEP_DAYS = 7
const seconds = (date: Date) => Math.floor(date.getTime() / 1000)

/** IPv6 bots rotate addresses inside their /64, so that is what gets reported and listed. */
export const reportKey = ({ v, n }: Ip): string => formatIp({ v, n: v === 4 ? n : (n >> 64n) << 64n })

const hex = (buffer: ArrayBuffer) => Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, '0')).join('')
const bytes = (text: string) => new TextEncoder().encode(text)

export const sha256 = async (text: string) => hex(await crypto.subtle.digest('SHA-256', bytes(text)))

export async function hmac(secret: string, text: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', bytes(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return hex(await crypto.subtle.sign('HMAC', key, bytes(text)))
}

export async function accountForToken(db: Db, token: string): Promise<number | null> {
  const row = await db
    .prepare('SELECT a.id FROM tokens t JOIN accounts a ON a.id = t.account_id WHERE t.hash = ? AND a.banned = 0')
    .bind(await sha256(token))
    .first<{ id: number }>()
  return row?.id ?? null
}

export async function saveReport(
  db: Db,
  { ip, category, accountId, network, now }: { ip: string; category: ReportCategory; accountId: number | null; network: string; now: Date },
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO reports (ip, category, reporter, account_id, network, reported_at) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (ip, category, reporter) DO UPDATE SET network = excluded.network, reported_at = excluded.reported_at`,
    )
    .bind(ip, category, accountId === null ? `n:${network}` : `a:${accountId}`, accountId, network, seconds(now))
    .run()
}

/**
 * Token reporters are the smaller of distinct accounts and distinct networks. Anonymous networks add to them
 * but never list alone, and a network already used by an account does not count twice.
 */
export async function listedReports(db: Db, rule: Rule, now: Date): Promise<{ ip: string; category: ReportCategory }[]> {
  const { results } = await db
    .prepare(
      `WITH recent AS (
         SELECT r.ip, r.category, r.account_id, r.network
         FROM reports r LEFT JOIN accounts a ON a.id = r.account_id
         WHERE r.reported_at > ?1 AND COALESCE(a.banned, 0) = 0
       ),
       accounts_seen AS (SELECT ip, category, COUNT(DISTINCT account_id) AS n FROM recent GROUP BY ip, category),
       networks AS (
         SELECT ip, category, SUM(token) AS token, SUM(1 - token) AS anonymous
         FROM (SELECT ip, category, MAX(account_id IS NOT NULL) AS token FROM recent GROUP BY ip, category, network)
         GROUP BY ip, category
       )
       SELECT ip, category FROM accounts_seen JOIN networks USING (ip, category)
       WHERE MIN(n, token) >= ?2 AND MIN(n, token) + anonymous >= ?3`,
    )
    .bind(seconds(now) - rule.windowHours * 3600, rule.minReporters, rule.minTotal)
    .all<{ ip: string; category: ReportCategory }>()
  return results
}

export async function deleteOldReports(db: Db, now: Date): Promise<void> {
  await db.prepare('DELETE FROM reports WHERE reported_at <= ?').bind(seconds(now) - KEEP_DAYS * 86_400).run()
}
