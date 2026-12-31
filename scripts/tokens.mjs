/** TUI to manage report tokens in D1: `node scripts/tokens.mjs` (or `pnpm tokens`). */
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { emitKeypressEvents } from 'node:readline'
import { createInterface } from 'node:readline/promises'
import { newToken } from './create-token.ts'

/** `run` takes SQL and returns its rows. Names are validated by `newToken` before they reach any query. */
export function store(run, now = () => new Date()) {
  const checked = (name) => newToken(name, now())
  const quoted = (text) => `'${text.replaceAll("'", "''")}'`
  return {
    list: () =>
      run('SELECT t.hash, t.account_id, t.name, t.created_at, a.banned FROM tokens t JOIN accounts a ON a.id = t.account_id ORDER BY t.created_at, t.account_id'),
    async create(name) {
      const { token, sql } = checked(name)
      await run(sql)
      return token
    },
    /** New secret for the same account, so its reports and weight stay. The old one stops working at once. */
    async reset({ hash, name }) {
      const { token } = checked('reset')
      await run(`UPDATE tokens SET hash = '${createHash('sha256').update(token).digest('hex')}' WHERE hash = ${quoted(hash)}`)
      return token
    },
    async rename({ hash }, name) {
      checked(name)
      await run(`UPDATE tokens SET name = ${quoted(name)} WHERE hash = ${quoted(hash)}`)
    },
    /** Banning is per account: it also removes its weight from the lists. */
    ban: ({ account_id }, banned) => run(`UPDATE accounts SET banned = ${banned ? 1 : 0} WHERE id = ${Number(account_id)}`),
  }
}

const targets = {
  'Local': ['--local'],
  'Desarrollo (remota)': ['--remote', '--env', 'dev'],
  'Producción (remota)': ['--remote'],
}

function wrangler(flags) {
  return (sql) => {
    const args = ['exec', 'wrangler', 'd1', 'execute', 'DB', ...flags, '--config', 'wrangler.jsonc', '--json', '--yes', '--command', sql]
    try {
      const out = execFileSync('pnpm', args, { cwd: new URL('..', import.meta.url), encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
      return JSON.parse(out).at(-1).results
    } catch (error) {
      // Wrangler reports failures on either stream; the default message would only echo the command.
      throw new Error(`${error.stdout ?? ''}${error.stderr ?? ''}`.trim() || error.message)
    }
  }
}

/** Arrow-key menu. Resolves to the chosen index, or null on Esc / q. */
function select(title, options) {
  let index = 0
  const draw = () => {
    console.clear()
    console.log(`${title}\n`)
    options.forEach((option, i) => console.log(i === index ? `\x1b[7m> ${option} \x1b[0m` : `  ${option}`))
    console.log('\n↑/↓ moverse · Enter elegir · Esc volver')
  }
  return new Promise((done) => {
    const onKey = (_, key) => {
      if (key.ctrl && key.name === 'c') process.exit(130)
      if (key.name === 'up' || key.name === 'k') index = (index + options.length - 1) % options.length
      else if (key.name === 'down' || key.name === 'j') index = (index + 1) % options.length
      else if (key.name === 'return' || key.name === 'escape' || key.name === 'q') {
        process.stdin.off('keypress', onKey)
        process.stdin.setRawMode(false)
        process.stdin.pause()
        return done(key.name === 'return' ? index : null)
      }
      draw()
    }
    emitKeypressEvents(process.stdin)
    process.stdin.setRawMode(true)
    process.stdin.on('keypress', onKey)
    process.stdin.resume()
    draw()
  })
}

async function ask(question) {
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  rl.on('SIGINT', () => process.exit(130))
  try {
    return (await rl.question(question)).trim()
  } finally {
    rl.close()
  }
}

const confirm = async (question) => (await ask(`${question} [s/N] `)).toLowerCase() === 's'
const pause = () => ask('\nEnter para continuar…')
const showToken = async (token) => {
  console.log(`\nToken (solo se muestra ahora):\n\n  ${token}`)
  await pause()
}

/** Returns after an action, on Esc, or throws; the caller reloads the list each time. */
async function manage(tokens, row) {
  const actions = ['Restablecer (nuevo secreto)', 'Cambiar nombre', row.banned ? 'Desbloquear cuenta' : 'Bloquear cuenta']
  const action = await select(`${row.name} · cuenta ${row.account_id}`, actions)
  if (action === 0 && (await confirm(`El token actual de "${row.name}" dejará de funcionar. ¿Continuar?`))) {
    await showToken(await tokens.reset(row))
  } else if (action === 1) {
    const name = await ask(`Nuevo nombre (vacío cancela): `)
    if (name) await tokens.rename(row, name)
  } else if (action === 2 && (await confirm(`¿${actions[2]} ${row.account_id}?`))) {
    await tokens.ban(row, !row.banned)
  }
}

async function main() {
  if (!process.stdin.isTTY) throw new Error('necesita una terminal interactiva')
  const names = Object.keys(targets)
  const chosen = await select('¿Qué base de datos?', names)
  if (chosen === null) return
  const tokens = store(wrangler(targets[names[chosen]]))

  for (;;) {
    console.log('\nCargando…')
    const rows = await tokens.list()
    const lines = rows.map((row) => {
      const date = new Date(row.created_at * 1000).toISOString().slice(0, 10)
      return `${row.name.padEnd(32)} cuenta ${row.account_id}  ${date}${row.banned ? '  [bloqueada]' : ''}`
    })
    const picked = await select(`Tokens · ${names[chosen]}`, ['+ Crear token', ...lines, 'Salir'])
    if (picked === null || picked === rows.length + 1) return
    try {
      if (picked === 0) {
        const name = await ask('Nombre (vacío cancela): ')
        if (name) await showToken(await tokens.create(name))
      } else await manage(tokens, rows[picked - 1])
    } catch (error) {
      console.error(`\n${error.message}`)
      await pause()
    }
  }
}

if (import.meta.main) {
  main().catch((error) => {
    console.error(error.message)
    process.exit(1)
  })
}
