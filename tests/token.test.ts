import { describe, expect, test } from 'vitest'
import { newToken } from '../scripts/create-token.ts'
import { accountForToken } from '../server/reports.ts'
import { testDb } from './d1.ts'

const now = new Date('2026-12-28T12:00:00Z')

describe('manual tokens', () => {
  test('each one is a new reporter that the API accepts', async () => {
    const db = testDb()
    const first = newToken("Fran's server", now)
    const second = newToken('other', now)
    expect(first.token).toMatch(/^rs_[A-Za-z0-9_-]{43}$/)
    expect(first.sql).not.toContain(first.token)
    db.exec(first.sql)
    db.exec(second.sql)
    const ids = [await accountForToken(db, first.token), await accountForToken(db, second.token)]
    expect(new Set(ids).size).toBe(2)
    expect(ids).not.toContain(null)
  })

  test('refuses names that could break the command', () => {
    for (const name of ['', 'a"b', '$(id)', 'x'.repeat(65)]) expect(() => newToken(name, now), name).toThrow(/name/)
  })
})
