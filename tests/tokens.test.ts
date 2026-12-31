import { expect, test } from 'vitest'
// @ts-expect-error plain .mjs script without types
import { store } from '../scripts/tokens.mjs'
import { accountForToken } from '../server/reports.ts'
import { testDb } from './d1.ts'

test('create, reset, rename and ban keep the account and only the latest secret', async () => {
  const db = testDb()
  const tokens = store(async (sql: string) => (sql.startsWith('SELECT') ? (await db.prepare(sql).bind().all()).results : db.exec(sql)))

  const first = await tokens.create("Fran's server")
  const id = await accountForToken(db, first)
  const [row] = await tokens.list()
  const second = await tokens.reset(row)
  expect(await accountForToken(db, first)).toBeNull()
  expect(await accountForToken(db, second)).toBe(id)

  const [reset] = await tokens.list()
  await tokens.rename(reset, "Fran's laptop")
  await expect(tokens.rename(reset, 'a"b')).rejects.toThrow(/name/)
  await tokens.ban(reset, true)
  expect(await accountForToken(db, second)).toBeNull()
  expect(await tokens.list()).toMatchObject([{ name: "Fran's laptop", account_id: id, banned: 1 }])
})
