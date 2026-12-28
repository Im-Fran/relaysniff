# Community Reports, Stage 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Token holders report IPs, a cron turns enough independent reports into the `bot` and `spam` categories, and the check API and downloads serve them.

**Architecture:** Reports are stored in D1. Every 5 minutes a `scheduled` handler writes `reports.bin`, `bot.txt` and `spam.txt` to KV. `/api/v1/check` answers with the union of the static `index.bin` and `reports.bin`.

**Tech Stack:** Cloudflare Workers, D1, KV, rate limiting binding, Hono 5, Vike, Vitest, `node:sqlite` in tests. No new dependencies.

**Spec:** [2026-12-28-reports-design.md](../specs/2026-12-28-reports-design.md)

Stages 2 (GitHub sign-in and `/account`) and 3 (anonymous form with Turnstile) get their own plans. In stage 1, tokens are created by hand, and the schema and listing rule already handle anonymous reports.

## Global Constraints

- Node 24 or newer, pnpm, no new dependencies.
- Listing rule, as Worker variables: `REPORT_WINDOW_HOURS=24`, `REPORT_MIN_REPORTERS=5`, `REPORT_MIN_TOTAL=10`.
- 60 reports per minute per account.
- Cron `*/5 * * * *`. KV values expire after 3600 s. The check caches `reports.bin` for 60 s. Reports older than 7 days are deleted.
- IPv6 is reported and listed per /64.
- Tokens are `rs_` plus 32 random bytes (base64url). Only their SHA-256 is stored.
- Reporter networks are stored only as an HMAC (`REPORT_HMAC_SECRET`).
- No `console.*` in `server/`. `observability.enabled` stays `false`. `limits.cpu_ms` stays 50.
- The check never fails because of the reports system.
- Comments, docs and Conventional Commit messages in English. UI text in English and Spanish.
- After each task: `pnpm test && pnpm typecheck` pass before committing.
- Branch: `im-fran/feat/reports-api`, created from the branch holding this plan.

## Review Focus

1. A report for `::ffff:203.0.114.7` counts as the IPv4 address (Task 4).
2. A report exactly 24 hours old no longer counts (Task 3).
3. If the allowlist cannot be read, the cron publishes nothing instead of listing an allowed address (Task 5).
4. A corrupt `reports.bin` in KV leaves the check answering with base categories (Task 5).
5. A missing `REPORT_HMAC_SECRET` answers `503`, never stores an unhashed network (Task 4).

Not testable here: the cron shares the 50 ms CPU cap. Read its CPU time in the dashboard after the first deploy.

## File Structure

| File | Responsibility |
|---|---|
| `server/worker.ts` (new) | Worker entry: Vike `fetch` plus `scheduled` |
| `server/reports.ts` (new) | D1 access: tokens, saving, listing rule, cleanup |
| `server/publish.ts` (new) | Cron work: rows → `reports.bin` and lists → KV |
| `server/api.ts` | Adds the report route, the union in the check and the two list routes |
| `server/app.ts` | Wires bindings |
| `migrations/0001_reports.sql` (new) | Schema |
| `tests/d1.ts` (new) | D1-shaped adapter over `node:sqlite` |

---

### Task 1: Worker entry with a scheduled handler

This goes first because it is the one unknown. `vike:server` takes its default export from Vike's catch-all entry, so a `scheduled` method in `+server.ts` is ignored.

**Files:** Create `server/worker.ts`. Modify `wrangler.jsonc`, `server/env.d.ts`, `scripts/smoke.mjs`.

**Interfaces:** Produces the default export `{ fetch, scheduled(controller, env, ctx) }`.

- [ ] **Step 1:** Add to `scripts/smoke.mjs` a check named `scheduled handler` that requests `/cdn-cgi/local/scheduled?format=json` and expects `ok`. If the installed Vite plugin answers 404, use `/cdn-cgi/handler/scheduled`.
- [ ] **Step 2:** `pnpm data && pnpm build && pnpm smoke`. Expected: that check fails.
- [ ] **Step 3:** Create `server/worker.ts` that imports the default of `vike:server` and re-exports `fetch`, with an empty `scheduled`. Declare the `vike:server` module in `server/env.d.ts`. In `wrangler.jsonc` set `"main": "server/worker.ts"` and `"triggers": { "crons": ["*/5 * * * *"] }` (also under `env.dev`).
- [ ] **Step 4:** `pnpm build && pnpm smoke`. Expected: every check passes, including the page checks.
- [ ] **Step 5:** `CLOUDFLARE_ENV=dev pnpm build` succeeds. Commit `feat: add a worker entry with a scheduled handler`.

**If step 4 cannot pass:** stop and ask. The fallback in the spec (a second Worker) changes Tasks 5 and 6.

### Task 2: `bot` and `spam` categories

**Files:** Modify `shared/index.ts`, `shared/i18n.ts`, `scripts/pipeline/{build,ranges,sources}.ts`, `pages/index/+Page.tsx`, `pages/style.css`. Test `tests/index.test.ts`, `tests/build.test.ts`.

**Interfaces:**
- Produces in `shared/index.ts`: `SOURCE_CATEGORIES = ['tor','proxy','vpn','hosting']`, `REPORT_CATEGORIES = ['bot','spam']`, `CATEGORIES = [...SOURCE_CATEGORIES, ...REPORT_CATEGORIES]`, types `SourceCategory`, `ReportCategory`, `Category`.
- Produces `public/data/allow.json`: `[4|6, string, string][]`, the start and end of each allowed range as decimal strings.

- [ ] **Step 1: Failing tests**

```ts
// tests/index.test.ts
const at = new Date('2026-12-28T12:00:00Z')
const bytes = encodeIndex([{ v: 4, start: 1n, end: 1n, mask: 0b110001 }], at)
expect(decodeIndex(bytes.buffer as ArrayBuffer).lookup({ v: 4, n: 1n })).toEqual(['tor', 'bot', 'spam'])
// tests/build.test.ts, in 'applies overrides'
expect(JSON.parse(read('data/allow.json'))).toEqual([[4, '1073741824', '1073741825']])
// tests/build.test.ts, in 'aborts on an invalid override line': `bot 1.0.0.0/24` in add.txt is also rejected
```

- [ ] **Step 2:** `pnpm test`. Expected: FAIL.
- [ ] **Step 3:** Split the constant. Everything in `scripts/pipeline/` uses `SOURCE_CATEGORIES`. `build.ts` writes `allow.json` from `merge(overrides.allow)`. Add to i18n `categories`: `bot` "Reported as a bot in the last 24 hours" / "Reportada como bot en las últimas 24 horas"; `spam` "Reported for spam in the last 24 hours" / "Reportada por spam en las últimas 24 horas". Add their names to `CATEGORY_NAMES`, and `--bot` and `--spam` colors in `style.css` with AA contrast in both themes. The downloads table shows `—` for a category absent from `meta.json`.
- [ ] **Step 4:** `pnpm test && pnpm typecheck`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: add the bot and spam categories`.

### Task 3: Schema, tokens and listing rule

**Files:** Create `migrations/0001_reports.sql`, `server/reports.ts`, `tests/d1.ts`, `tests/reports.test.ts`.

**Interfaces:**

```ts
export type Db = { prepare(sql: string): { bind(...values: unknown[]): Statement } }
type Statement = { run(): Promise<unknown>; first<T>(): Promise<T | null>; all<T>(): Promise<{ results: T[] }> }
export type Rule = { windowHours: number; minReporters: number; minTotal: number }

export function reportKey(ip: Ip): string // IPv4 as is; IPv6 the base of its /64
export function sha256(text: string): Promise<string> // hex
export function hmac(secret: string, text: string): Promise<string> // hex
export function accountForToken(db: Db, token: string): Promise<number | null> // null if unknown or banned
export function saveReport(db: Db, report: { ip: string; category: ReportCategory; accountId: number | null; network: string; now: Date }): Promise<void>
export function listedReports(db: Db, rule: Rule, now: Date): Promise<{ ip: string; category: ReportCategory }[]>
export function deleteOldReports(db: Db, now: Date): Promise<void> // older than 7 days
// tests/d1.ts
export function testDb(): Db // in-memory node:sqlite with every file in migrations/ applied
```

Schema:
- `accounts(id INTEGER PRIMARY KEY, github_id INTEGER UNIQUE, created_at INTEGER NOT NULL, banned INTEGER NOT NULL DEFAULT 0)`
- `tokens(hash TEXT PRIMARY KEY, account_id INTEGER NOT NULL → accounts ON DELETE CASCADE, name TEXT NOT NULL, created_at INTEGER NOT NULL)`
- `reports(ip TEXT, category TEXT CHECK in ('bot','spam'), reporter TEXT, account_id INTEGER NULL → accounts ON DELETE CASCADE, network TEXT, reported_at INTEGER, PRIMARY KEY (ip, category, reporter))`, all but `account_id` `NOT NULL`, indexed on `reported_at`.

`reporter` is `a:<accountId>`, or `n:<network>` when anonymous. Times are unix seconds.

The rule: let T = min(distinct accounts, distinct networks) among token reports in the window, not counting banned accounts, and N = distinct anonymous networks not used by any of those token reports. Listed when `T >= minReporters && T + N >= minTotal`.

- [ ] **Step 1: Failing tests**, with rule `{ windowHours: 24, minReporters: 5, minTotal: 10 }` and a helper that seeds n accounts and n anonymous networks:

| Test | Seed | Listed? |
|---|---|---|
| `lists with enough reporters` | 5 accounts, 5 anonymous | yes |
| `one short of the total` | 5 accounts, 4 anonymous | no |
| `anonymous reports never list alone` | 0 accounts, 50 anonymous | no |
| `accounts on one network count once` | 10 accounts, 1 network | no |
| `one account repeating counts once` | 4 accounts, one reports 20 times, 20 anonymous | no |
| `an account's network is not also anonymous` | 5 accounts, 5 anonymous on those same networks | no |
| `banned accounts do not count` | 5 accounts (one banned), 5 anonymous | no |
| `a report 24 hours old has expired` | 5 and 5, one account at exactly now − 24 h | no |
| `categories are counted apart` | 5 accounts `bot`, 5 anonymous `spam` | no |

Also: `reportKey` maps `2001:db8:1:2:3::4` to `2001:db8:1:2::`; `accountForToken` returns null for unknown and banned; `deleteOldReports` keeps a 6-day row and removes an 8-day row.

- [ ] **Step 2:** `pnpm vitest run tests/reports.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement. Do the rule in one SQL query, so the Worker's CPU does not grow with the number of rows. `saveReport` is an upsert that refreshes `reported_at` and `network`.
- [ ] **Step 4:** Run again. Expected: PASS.
- [ ] **Step 5:** Commit `feat: store reports and apply the listing rule`.

### Task 4: `POST /api/v1/reports`

**Files:** Modify `server/api.ts`, `tests/api.test.ts`.

**Interfaces:**
- Consumes Task 3.
- Produces a new optional dependency of `createApi`:

```ts
reports?: {
  db: Db
  secret: string | undefined
  limitCaller(key: string): Promise<boolean>   // before the token lookup
  limitAccount(key: string): Promise<boolean>  // key `a:<id>`
  now(): Date
}
```

Order: caller limit → `Authorization: Bearer` → account limit → body (`readBody`) → save. Network is `hmac(secret, rateKey(cf-connecting-ip))`.

- [ ] **Step 1: Failing tests** (`testDb()` with one account and token):

| Request | Status | `error.code` |
|---|---|---|
| valid `{"ip":"203.0.114.7","category":"bot"}` | 202, body `{"accepted":true}` | |
| no header, `Bearer nope`, banned account | 401 | `invalid_token` |
| `{"ip":"10.0.0.1",…}`, `{"ip":"x",…}` | 400 | `invalid_ip` |
| `"category":"vpn"` | 400 | `invalid_category` |
| either limiter false | 429, `Retry-After: 60` | `rate_limited` |
| db throws, or `secret` undefined | 503 | `reports_unavailable` |
| `GET` | 405 | `method_not_allowed` |

Also assert: a report of `::ffff:203.0.114.7` is stored as `203.0.114.7`; the stored `network` does not contain the caller's address; a bad token never calls `limitAccount`. The file's existing no-`console` hook covers the route.

- [ ] **Step 2:** `pnpm vitest run tests/api.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement the route before the `/api/*` catch-all. Extend `fail` with 401. Catch storage errors in this route so they answer `reports_unavailable`, not `data_unavailable`.
- [ ] **Step 4:** Run again. Expected: PASS.
- [ ] **Step 5:** Commit `feat: accept IP reports with a token`.

### Task 5: Publish the reports and serve them

**Files:** Create `server/publish.ts`, `tests/publish.test.ts`. Modify `server/api.ts`, `tests/api.test.ts`.

**Interfaces:**

```ts
// server/publish.ts
export type Kv = { put(key: string, value: ArrayBuffer | Uint8Array | string, options: { expirationTtl: number }): Promise<void> }
export function publishReports(deps: { db: Db; kv: Kv; loadAllow(): Promise<[4 | 6, string, string][]>; rule: Rule; now: Date }): Promise<void>
// server/api.ts
export function cacheFor<T>(load: () => Promise<T>, ms: number, clock?: () => number): () => Promise<T> // caches values, never promises, like cacheValue
// new optional createApi dependencies
loadReports?: () => Promise<Index | null>
loadList?: (category: ReportCategory) => Promise<string | null>
```

KV keys: `reports.bin`, `bot.txt`, `spam.txt`. Lists use the same three-line header as the pipeline's, then CIDRs (`/32` or `/64`).

- [ ] **Step 1: Failing tests**
  - `publishReports` writes three keys with `expirationTtl: 3600`; `decodeIndex` of `reports.bin` gives `['bot','spam']` for an IPv4 listed in both, and `['bot']` for any address inside a listed /64.
  - With no listed rows it still writes all three (empty index, header-only lists).
  - An allow range overlapping a listed address or /64, even by one address, removes it.
  - `loadAllow` rejecting → `publishReports` rejects and `kv.put` is never called.
  - The check returns `['hosting','bot']` for an IP in both indexes, `listed: true` for one only in reports, and `data_updated_at` from the base index.
  - `loadReports` rejecting (also what a corrupt file does) or returning null → 200 with base categories.
  - `GET /lists/v1/bot.txt` → 200, `text/plain`, `Access-Control-Allow-Origin: *`; 503 when `loadList` returns null.
  - `cacheFor` loads once within 60 000 ms and again after, with a fake clock.
- [ ] **Step 2:** `pnpm vitest run tests/publish.test.ts tests/api.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement. One segment per address with its categories OR-ed, sorted by family then start, through `encodeIndex`. Then `deleteOldReports`.
- [ ] **Step 4:** Run again. Expected: PASS.
- [ ] **Step 5:** Commit `feat: publish reported IPs to the check and lists`.

### Task 6: Bindings, cron and deployment

**Files:** Modify `server/worker.ts`, `server/app.ts`, `server/env.d.ts`, `wrangler.jsonc`, `.github/workflows/deploy.yml`, `scripts/smoke.mjs`, `tests/api.test.ts`, `.gitignore` (add `.dev.vars*`).

**Interfaces:** Bindings `DB` (D1), `REPORTS` (KV), `REPORT_LIMITER` (60/60), `REPORT_CALLER_LIMITER` (120/60), the three `REPORT_*` vars and the secret `REPORT_HMAC_SECRET`. Both environments declare their own.

- [ ] **Step 1: Owner step.** These create resources in the Cloudflare account, so ask before running them. Put the returned ids in `wrangler.jsonc`.

```bash
pnpm exec wrangler d1 create relaysniff-reports
```
```bash
pnpm exec wrangler d1 create relaysniff-dev-reports
```
```bash
pnpm exec wrangler kv namespace create relaysniff-reports
```
```bash
pnpm exec wrangler kv namespace create relaysniff-dev-reports
```

- [ ] **Step 2: Failing tests.** `run_worker_first` equals `['/api/v1/check','/api/v1/reports','/lists/v1/bot.txt','/lists/v1/spam.txt']`. In `scripts/smoke.mjs`: apply migrations locally, seed 5 accounts and 10 reports for `203.0.114.7` that satisfy the rule, run the scheduled handler, then expect `"categories":["bot"]` from the check and the address in `/lists/v1/bot.txt`.
- [ ] **Step 3:** `pnpm test && pnpm build && pnpm smoke`. Expected: FAIL.
- [ ] **Step 4:** Wire it. `scheduled` calls `publishReports` with `loadAllow` reading `data/allow.json` through `ASSETS`. In `deploy.yml`, before `Publish`, add a step running `pnpm exec wrangler d1 migrations apply DB --remote` (plus `--env dev` for development) with the same credentials.
- [ ] **Step 5:** `pnpm test && pnpm typecheck && pnpm build && pnpm smoke`. Expected: PASS. Commit `feat: run the reports cron and bind its storage`.

**Owner steps before the first tag:** add D1 edit permission to the deploy API token; set the secret in both environments.

```bash
pnpm exec wrangler secret put REPORT_HMAC_SECRET
```
```bash
pnpm exec wrangler secret put REPORT_HMAC_SECRET --env dev
```

### Task 7: Manual tokens and documentation

**Files:** Create `scripts/create-token.mjs`, `tests/token.test.ts`. Modify `components/docs/DocsEn.tsx`, `DocsEs.tsx`, `examples.ts`, `docs/deployment.md`, `README.md`.

**Interfaces:** `newToken(name: string, now: Date): { token: string; sql: string }`; the CLI prints both.

- [ ] **Step 1: Failing test:** the token matches `/^rs_[A-Za-z0-9_-]{43}$/`; running `sql` on `testDb()` makes `accountForToken(db, token)` return an id; a name with `'` does not break the SQL.
- [ ] **Step 2:** `pnpm vitest run tests/token.test.ts`. Expected: FAIL. Implement, run again, PASS.
- [ ] **Step 3:** Docs in both languages: the report endpoint with a `curl` example and its error table, the listing rule, that reported IPs are stored and checked IPs are not, and that reports are community signals, not proof. In `deployment.md`: replace "There is no database and no migration", and add the owner steps, token creation and banning (`UPDATE accounts SET banned = 1 WHERE id = ?` with `wrangler d1 execute DB --remote`).
- [ ] **Step 4:** `pnpm test && pnpm typecheck && pnpm build && pnpm smoke`. Expected: PASS.
- [ ] **Step 5:** Commit `docs: document IP reports`.
