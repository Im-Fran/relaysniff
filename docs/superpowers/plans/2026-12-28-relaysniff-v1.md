# relaysniff v1 Implementation Plan

> Historical record of the plan v1 was built from. The code is the source of truth: review findings and later changes (name, languages, themes, home page design) are not folded back into the tasks below.

**Goal:** A public service that says whether an IP is Tor, proxy, VPN or hosting, with an API and downloadable lists.

**Architecture:** A Node script builds a binary index and the lists as static assets in GitHub Actions. A Vike Worker serves the pre-rendered website and `POST /api/v1/check`, which loads the index from `ASSETS` and binary searches it.

**Tech Stack:** pnpm, TypeScript ^5.9, vike ^0.5.1, vike-react ^0.6.35, react ^19, vite ^8, @cloudflare/vite-plugin ^1.72.4, wrangler ^4.177, hono ^5, @vikejs/hono ^0.4.4, vitest ^5. Node runs the pipeline's `.ts` files without transpiling (relative imports keep the `.ts` extension).

**Spec:** `docs/superpowers/specs/2026-12-28-vpn-list-design.md`

## Global Constraints

- Categories and bits, in this order: `tor`=1, `proxy`=2, `vpn`=4, `hosting`=8.
- The checked IP is never logged or stored: `observability.enabled: false`, no `console.*` in Worker code, and the IP only travels in the POST body.
- API errors: `{"error":{"code","message"}}` with `400 invalid_ip`, `429 rate_limited` (with `Retry-After: 60`), `503 data_unavailable`. CORS `*`.
- Limits: binding 120/60 s per IPv4 or IPv6 /64; `limits.cpu_ms: 50`.
- Lists CC BY 4.0 with `NOTICE.txt`; code MIT.
- Only the sources in section 3 of the spec.
- No dependencies outside the Tech Stack.

## Review Focus

1. Oddly formatted IP (`010.0.0.1`, `1.2.3`, `[::1]`, `fe80::1%en0`, with spaces) → `400`, never a different interpretation. Task 1.
2. Huge body, non-JSON or non-string `ip` → `400` with no exception and no log. Task 5.
3. Source answering 200 with an error page or a truncated file → previous version kept. Task 3.
4. OpenASN changes or renames columns → source rejected, never published empty. Task 3.
5. An `allow` inside a large range → the range is split and both ends stay listed. Task 2.

## Files

| File | Responsibility |
|---|---|
| `lib/ip.ts` | Parse and format IPs (shared by Worker and pipeline) |
| `lib/index.ts` | Binary index format: encode, decode, look up |
| `pipeline/ranges.ts` | Merge, subtract, flatten ranges and turn them into CIDRs |
| `pipeline/sources.ts` | Parsers and validation for each source |
| `pipeline/build.ts` | Download, validate, apply overrides and write `public/` |
| `pages/+server.ts` | Hono: `/api/v1/check` and Vike |
| `pages/` | `/` and `/docs`, pre-rendered |
| `overrides/{allow,add}.txt` | Manual corrections |
| `.github/workflows/{ci,update}.yml`, `.github/ISSUE_TEMPLATE/` | Tests, updates and reports |

## Tasks

### Task 1: Project base and IP parsing

`lib/ip.ts` produces:

```ts
export type Ip = { v: 4 | 6; n: bigint }
export function parseIp(input: string): Ip | null   // ::ffff:a.b.c.d -> v4
export function formatIp(ip: Ip): string            // canonical RFC 5952 for v6
export function isPublic(ip: Ip): boolean           // v6 public: 2000::/3 minus 2001:db8::/32
```

Tests: v4, mapped v4 and v6 parse; ambiguous or malformed input returns `null`; canonical formatting; special ranges are not public.

### Task 2: Ranges and binary index

```ts
export type Range = { v: 4 | 6; start: bigint; end: bigint }   // inclusive
export function parseCidr(s: string): Range | null
export function merge(ranges: Range[]): Range[]
export function subtract(ranges: Range[], remove: Range[]): Range[]
export function flatten(byCategory: Record<Category, Range[]>): Segment[]   // disjoint and sorted
export function toCidrs(r: Range): string[]
export function encodeIndex(segments: Segment[], updatedAt: Date): Uint8Array
export function decodeIndex(buf: ArrayBuffer): Index           // throws on wrong magic, version or size
```

Format (little-endian): magic, u32 version, u32 `updatedAt` in seconds, u32 `n4`, u32 `n6`; then columns `starts4`, `ends4`, `starts6` (4 words each), `ends6`, `masks4`, `masks6`. `decodeIndex` uses `Uint32Array` views, without copying or creating objects per range.

Tests: merging, splitting a range with one removed address, flattening masks, both ends of each range in the index, one before and one after, empty index, corrupt buffers.

### Task 3: Sources and validation

`parseOpenAsn`, `parseTor`, `parseProxies`, `validate`, with fixtures in the real formats.

- OpenASN `openasn.csv.gz` and `SHA256SUMS`: `core_verdict` `hosting` and `vpn`. No CSV library: the first three columns are never quoted and `core_verdict` is second to last, so it is read from the end.
- Tor bulk exit list plus Onionoo `exit_addresses` and `or_addresses`.
- monosans `proxies.json`: `exit_ip`, kept for 7 days.
- Validation: minimum merged ranges `tor` 500, `proxy` 200, `vpn` 1000, `hosting` 30000; rejected on sudden change against the previous run or on a range wider than `/7` (v4) or `/16` (v6).

Tests: exact addresses from each fixture; error pages, renamed columns and truncated files are rejected; proxies expire; validation reasons.

### Task 4: Data build

`build({ fetch, now, stateDir, outDir, overridesDir })` writes `public/data/index.bin`, `public/lists/v1/{tor,hosting,vpn,proxy}.txt`, `meta.json` and `NOTICE.txt`, and reports failed sources.

- Overrides: one entry per line, `#` comments. `allow.txt`: `CIDR`, removed from every category. `add.txt`: `category CIDR`. An invalid line aborts the build.
- A failing source with no previous version aborts the build: an empty category is never published.
- Downloads with a 60 s timeout and SHA256 verification for OpenASN.

Tests: first run, a failing source keeps the last good version, nothing written without a previous version, overrides applied, invalid override.

### Task 5: Worker and API

`createApi({ loadIndex, limit })` and `rateKey(ip)`. Response `{ ip, listed, categories, data_updated_at }` with `Cache-Control: no-store`. `wrangler.jsonc` disables observability and sets the CPU cap and rate limiter.

Tests: exact response, unlisted and private addresses, bad bodies, `429`, `503`, `OPTIONS`, `GET` → `405`, no console calls, IPv6 grouped by /64.

### Task 6: Website, documentation and reports

`/` with a try-it form, update dates from `meta.json` and download links; `/docs` with examples, contract, limits, sources, license and blind spots; issue templates; `README.md`, `LICENSE`, `LICENSE-DATA.md`.

### Task 7: Automation and measurement

`ci.yml` runs install, tests, typecheck and build. `update.yml` runs every 3 hours: restores the `data` branch, builds the data, commits it, builds and smoke tests the site, and deploys only when `DEPLOY_ENABLED` is `true`. Actions pinned by SHA.
