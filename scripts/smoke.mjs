#!/usr/bin/env node
// Checks the built Worker: what unit tests cannot see (Vike, assets, bindings).
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { preview } from 'vite'

process.chdir(new URL('..', import.meta.url).pathname)

const tor = readFileSync('public/lists/v1/tor.txt', 'utf8').split('\n').find((line) => line && !line.startsWith('#')).split('/')[0]
const url = 'http://localhost:4173'

// Five accounts and five anonymous networks report one address: exactly the listing rule.
const reported = '203.0.114.7'
// Seed the database of the environment that was built: each one binds its own.
const { targetEnvironment } = JSON.parse(readFileSync('dist/server/wrangler.json', 'utf8'))
const environment = targetEnvironment ? ['--env', targetEnvironment] : []
const wrangler = (...args) =>
  execFileSync('pnpm', ['exec', 'wrangler', 'd1', ...args, '--local', '--config', 'wrangler.jsonc', ...environment], { stdio: 'pipe' })
wrangler('migrations', 'apply', 'DB')
const now = Math.floor(Date.now() / 1000)
const seed = [1, 2, 3, 4, 5].flatMap((i) => [
  `INSERT OR IGNORE INTO accounts (id, created_at) VALUES (${i}, ${now})`,
  `INSERT OR REPLACE INTO reports VALUES ('${reported}', 'bot', 'a:${i}', ${i}, 'token${i}', ${now})`,
  `INSERT OR REPLACE INTO reports VALUES ('${reported}', 'bot', 'n:anon${i}', NULL, 'anon${i}', ${now})`,
])
wrangler('execute', 'DB', '--command', seed.join('; '))

const server = await preview({ preview: { port: 4173, strictPort: true } })

/** Looks for `expected`, ignoring case, in the status line, headers and body. */
async function check(name, expected, path, { body, follow } = {}) {
  const response = await fetch(url + path, {
    ...(body && { method: 'POST', body: JSON.stringify(body) }),
    redirect: follow ? 'follow' : 'manual',
    signal: AbortSignal.timeout(30_000),
  })
  const headers = [...response.headers].map(([key, value]) => `${key}: ${value}`)
  const text = [`${response.status} ${response.statusText}`, ...headers, '', await response.text()].join('\n')
  if (!text.toLowerCase().includes(expected.toLowerCase())) {
    console.error(`FAIL ${name}\n${text.split('\n').slice(0, 20).join('\n')}`)
    throw new Error('smoke test failed')
  }
  console.log(`ok   ${name}`)
}

try {
  await check('scheduled handler', '"outcome":"ok"', '/cdn-cgi/local/scheduled?format=json')
  await check('reported IP', '"categories":["bot"]', '/api/v1/check', { body: { ip: reported } })
  await check('reported list', `${reported}/32`, '/lists/v1/bot.txt')
  await check('listed Tor IP', '"categories":["tor"', '/api/v1/check', { body: { ip: tor } })
  await check('private IP', '"listed":false', '/api/v1/check', { body: { ip: '192.168.1.1' } })
  await check('invalid IP', 'invalid_ip', '/api/v1/check', { body: { ip: 'nope' } })
  await check('GET not allowed', '405 Method Not Allowed', '/api/v1/check')
  await check('unknown route', '404 Not Found', '/no-existe')
  await check('home', '200 OK', '/')
  await check('docs', '200 OK', '/docs', { follow: true })
  await check('home in English', 'Who is really behind that IP?', '/')
  await check('home in Spanish', '¿Quién está detrás de esa IP?', '/es/')
  await check('Spanish docs', 'lang="es"', '/es/docs/')
  await check('brand page', '/brand/logo-horizontal.svg', '/brand', { follow: true })
  await check('brand page in Spanish', 'lang="es"', '/es/brand/')
  await check('Open Graph image', '/og-es.png"', '/es/')
  await check('brand asset', 'image/png', '/og.png')
  await check('list with CORS', 'Access-Control-Allow-Origin: *', '/lists/v1/tor.txt')
} catch (error) {
  // Closing the preview exits with 0 and would hide the failure from CI.
  console.error(error)
  process.exit(1)
} finally {
  await server.close()
}
