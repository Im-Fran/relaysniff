import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gunzipSync } from 'node:zlib'
import { SOURCE_CATEGORIES, encodeIndex } from '../../shared/index.ts'
import { SITE_URL } from '../../shared/site.ts'
import { coverage, flatten, merge, parseCidr, SPECIAL, subtract, toCidrs, type Range } from './ranges.ts'
import { parseOpenAsn, parseProxies, parseTor, validate, type Previous, type ProxyHistory, type SourceName } from './sources.ts'

const OPENASN = 'https://github.com/openasn/openasn/releases/download/latest'
const TOR_LIST = 'https://check.torproject.org/torbulkexitlist'
const ONIONOO = 'https://onionoo.torproject.org/details?flag=exit&fields=exit_addresses,or_addresses'
const PROXIES = 'https://raw.githubusercontent.com/monosans/proxy-list/main/proxies.json'

// Age of the upstream data beyond which it counts as outdated
const MAX_AGE_HOURS: Record<SourceName, number> = { tor: 24, proxy: 48, vpn: 72, hosting: 72 }

type State = Partial<Record<SourceName, { updated_at: string; hash?: string } & Previous>>
type Loaded = { ranges: Range[]; updatedAt: string; hash?: string }

const CLOCK_SKEW = 3_600_000

/** Date declared by the source; without it we cannot claim how recent the data is. */
function sourceDate(value: unknown, now: Date): string {
  const text = typeof value === 'string' ? value.replace(' ', 'T') : ''
  const time = Date.parse(/(Z|[+-]\d\d:\d\d)$/.test(text) ? text : `${text}Z`)
  if (Number.isNaN(time)) throw new Error('the source does not state its date')
  // A future date would never expire.
  if (time > now.getTime() + CLOCK_SKEW) throw new Error('the source declares a future date')
  return new Date(time).toISOString()
}

export async function build(opts: {
  fetch: typeof fetch
  now: Date
  stateDir: string
  outDir: string
  overridesDir: string
  /** Fuentes cuyo cambio brusco se acepta como nueva referencia. */
  accept?: SourceName[]
}): Promise<{ failed: { source: SourceName; reason: string }[]; stale: SourceName[] }> {
  const { now, stateDir, outDir, overridesDir } = opts
  const overrides = readOverrides(overridesDir)

  const download = async (url: string) => {
    const response = await opts.fetch(url, { headers: { 'User-Agent': 'relaysniff-pipeline' }, signal: AbortSignal.timeout(60_000) })
    if (!response.ok) throw new Error(`HTTP ${response.status} en ${url}`)
    return response
  }
  const readState = <T>(file: string, fallback: T): T =>
    existsSync(join(stateDir, file)) ? (JSON.parse(readFileSync(join(stateDir, file), 'utf8')) as T) : fallback

  const state = readState<State>('state.json', {})
  let history = readState<ProxyHistory>('proxy-history.json', {})

  let openAsnData: Promise<ReturnType<typeof parseOpenAsn> & { updatedAt: string }> | undefined
  const openAsn = () =>
    (openAsnData ??= (async () => {
      const sums = await (await download(`${OPENASN}/SHA256SUMS`)).text()
      const gz = Buffer.from(await (await download(`${OPENASN}/openasn.csv.gz`)).arrayBuffer())
      const expected = /^([0-9a-f]{64})\s+openasn\.csv\.gz$/m.exec(sums)?.[1]
      const actual = createHash('sha256').update(gz).digest('hex')
      if (expected !== actual) throw new Error('OpenASN SHA256 mismatch')
      const manifest = (await (await download(`${OPENASN}/manifest.json`)).json()) as { build_id?: unknown; files?: { name?: string; sha256?: string }[] }
      // The date only counts if the manifest describes this very file.
      if (manifest.files?.find((file) => file.name === 'openasn.csv.gz')?.sha256 !== actual) throw new Error('the OpenASN manifest does not match the data')
      return { ...parseOpenAsn(gunzipSync(gz).toString('utf8')), updatedAt: sourceDate(manifest.build_id, now) }
    })())

  const loaders: Record<SourceName, () => Promise<Loaded>> = {
    tor: async () => {
      const list = await (await download(TOR_LIST)).text()
      const onionoo = (await (await download(ONIONOO)).json()) as { relays_published?: unknown }
      return { ranges: parseTor(list, onionoo), updatedAt: sourceDate(onionoo.relays_published, now) }
    },
    proxy: async () => {
      const text = await (await download(PROXIES)).text()
      // The file carries no date: use the first time this content was seen.
      const hash = createHash('sha256').update(text).digest('hex')
      const updatedAt = state.proxy?.hash === hash ? state.proxy.updated_at : now.toISOString()
      const result = parseProxies(JSON.parse(text), history, Math.floor(now.getTime() / 1000), Math.floor(Date.parse(updatedAt) / 1000))
      history = result.history
      return { ranges: result.ranges, updatedAt, hash }
    },
    vpn: async () => {
      const { vpn, updatedAt } = await openAsn()
      return { ranges: vpn, updatedAt }
    },
    hosting: async () => {
      const { hosting, updatedAt } = await openAsn()
      return { ranges: hosting, updatedAt }
    },
  }

  const failed: { source: SourceName; reason: string }[] = []
  const data = {} as Record<SourceName, Range[]>
  const fresh = new Set<SourceName>()
  for (const source of SOURCE_CATEGORIES) {
    const previousHistory = history
    try {
      const { ranges, updatedAt, hash } = await loaders[source]()
      const rejected = validate(source, ranges, opts.accept?.includes(source) ? null : (state[source] ?? null))
      if (rejected) throw new Error(rejected)
      data[source] = ranges
      state[source] = { updated_at: updatedAt, hash, count: ranges.length, coverage4: coverage(ranges, 4), coverage6: coverage(ranges, 6) }
      fresh.add(source)
    } catch (error) {
      history = previousHistory
      const reason = error instanceof Error ? error.message : String(error)
      const file = join(stateDir, `${source}.txt`)
      // With no previous copy nothing is published: an empty category would be a lie.
      if (!state[source] || !existsSync(file)) throw new Error(`${source}: ${reason} (and there is no previous version)`)
      data[source] = readRanges(file)
      failed.push({ source, reason })
    }
  }

  mkdirSync(stateDir, { recursive: true })
  for (const source of fresh) writeFileSync(join(stateDir, `${source}.txt`), `${data[source].flatMap(toCidrs).join('\n')}\n`)
  // The `data` branch is public: attributions travel with the data.
  copyFileSync(fileURLToPath(new URL('notice.txt', import.meta.url)), join(stateDir, 'NOTICE.txt'))
  writeFileSync(join(stateDir, 'state.json'), `${JSON.stringify(state, null, 2)}\n`)
  writeFileSync(join(stateDir, 'proxy-history.json'), `${JSON.stringify(history, null, 1)}\n`)

  const final = {} as Record<SourceName, Range[]>
  for (const source of SOURCE_CATEGORIES) final[source] = subtract(merge([...data[source], ...overrides.add[source]]), [...overrides.allow, ...SPECIAL])

  const lists = join(outDir, 'lists/v1')
  mkdirSync(lists, { recursive: true })
  mkdirSync(join(outDir, 'data'), { recursive: true })
  const categories: Record<string, { updated_at: string; ranges: number; stale: boolean }> = {}
  const stale: SourceName[] = []
  for (const source of SOURCE_CATEGORIES) {
    const updated_at = state[source]!.updated_at
    const outdated = now.getTime() - Date.parse(updated_at) > MAX_AGE_HOURS[source] * 3_600_000
    if (outdated) stale.push(source)
    categories[source] = { updated_at, ranges: final[source].length, stale: outdated || !fresh.has(source) }
    const header = `# relaysniff · ${source}\n# ${updated_at}\n# CC BY 4.0, attribution: ${SITE_URL}/lists/v1/NOTICE.txt\n`
    writeFileSync(join(lists, `${source}.txt`), `${header}${final[source].flatMap(toCidrs).join('\n')}\n`)
  }
  writeFileSync(join(lists, 'meta.json'), `${JSON.stringify({ updated_at: now.toISOString(), license: 'CC-BY-4.0', categories }, null, 2)}\n`)
  copyFileSync(fileURLToPath(new URL('notice.txt', import.meta.url)), join(lists, 'NOTICE.txt'))
  // The API reports the date of the oldest category, so it never looks fresher than it is.
  const oldest = new Date(Math.min(...SOURCE_CATEGORIES.map((c) => Date.parse(state[c]!.updated_at))))
  writeFileSync(join(outDir, 'data/index.bin'), encodeIndex(flatten(final), oldest))
  // The reports cron must never list an allowed address.
  const allow = merge(overrides.allow).map((r) => [r.v, `${r.start}`, `${r.end}`])
  writeFileSync(join(outDir, 'data/allow.json'), JSON.stringify(allow))

  return { failed, stale }
}

function lines(file: string): string[] {
  return readFileSync(file, 'utf8').split('\n').map((line) => line.replace(/#.*/, '').trim()).filter(Boolean)
}

function readRanges(file: string): Range[] {
  return lines(file).map((line) => {
    const range = parseCidr(line)
    if (!range) throw new Error(`invalid line in ${file}: ${line}`)
    return range
  })
}

export function readOverrides(dir: string) {
  const add: Record<SourceName, Range[]> = { tor: [], proxy: [], vpn: [], hosting: [] }
  for (const line of lines(join(dir, 'add.txt'))) {
    const [category, cidr, ...rest] = line.split(/\s+/)
    const range = parseCidr(cidr ?? '')
    if (!SOURCE_CATEGORIES.includes(category as SourceName) || !range || rest.length > 0) throw new Error(`invalid line in add.txt: ${line}`)
    add[category as SourceName].push(range)
  }
  return { add, allow: readRanges(join(dir, 'allow.txt')) }
}

if (import.meta.main) {
  const root = fileURLToPath(new URL('../..', import.meta.url))
  const result = await build({
    fetch,
    now: new Date(),
    stateDir: join(root, 'data'),
    outDir: join(root, 'public'),
    overridesDir: join(root, 'overrides'),
    accept: (process.env.ACCEPT_SOURCE ?? '').split(',').filter(Boolean) as SourceName[],
  })
  console.log(JSON.stringify(result))
}
