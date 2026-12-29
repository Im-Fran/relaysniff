/** The part of D1 the Worker uses, over SQLite in memory, with the real migrations. */
import { readdirSync, readFileSync } from 'node:fs'
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import type { Db } from '../server/reports.ts'

export function testDb(): Db & { exec(sql: string): void } {
  const db = new DatabaseSync(':memory:')
  const dir = new URL('../migrations/', import.meta.url)
  for (const file of readdirSync(dir).sort()) db.exec(readFileSync(new URL(file, dir), 'utf8'))
  return {
    exec: (sql) => db.exec(sql),
    prepare: (sql) => ({
      bind: (...values) => {
        const statement = db.prepare(sql)
        const args = values as SQLInputValue[]
        return {
          run: async () => statement.run(...args),
          first: async <T>() => (statement.get(...args) ?? null) as T | null,
          all: async <T>() => ({ results: statement.all(...args) as T[] }),
        }
      },
    }),
  }
}
