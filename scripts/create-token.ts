/** Creates a report token by hand: `node scripts/create-token.ts "<name>"`. Each token is a new reporter. */
import { createHash, randomBytes } from 'node:crypto'

export function newToken(name: string, now: Date): { token: string; sql: string } {
  // The name travels inside a quoted shell argument.
  if (!/^[\w .@'-]{1,64}$/.test(name)) throw new Error('invalid name: use 1 to 64 letters, digits, spaces or . @ \' _ -')
  const token = `rs_${randomBytes(32).toString('base64url')}`
  const hash = createHash('sha256').update(token).digest('hex')
  const at = Math.floor(now.getTime() / 1000)
  const sql =
    `INSERT INTO accounts (created_at) VALUES (${at}); ` +
    `INSERT INTO tokens (hash, account_id, name, created_at) VALUES ('${hash}', last_insert_rowid(), '${name.replaceAll("'", "''")}', ${at});`
  return { token, sql }
}

if (import.meta.main) {
  const { token, sql } = newToken(process.argv[2] ?? '', new Date())
  console.log(`Token (shown only now): ${token}\n\nRegister it (add --env dev for development, or use --local):\n`)
  console.log(`pnpm exec wrangler d1 execute DB --remote --config wrangler.jsonc --command "${sql}"`)
}
