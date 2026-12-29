# relaysniff

A free public service that tells whether an IP address (IPv4 or IPv6) is **Tor, a proxy, a VPN or a hosting provider**,
by API or by downloading the lists. No sign-up, and checked addresses are never stored. Token holders can also report
`bot` and `spam` addresses, which are listed once enough independent reporters agree.

```bash
curl https://relaysniff.franciscosolis.cl/api/v1/check -d '{"ip":"185.220.101.1"}'
```

The contract, limits, sources and blind spots are documented at `/docs` (Spanish at `/es/docs`).

## Development

Needs Node 24 or newer and pnpm.

```bash
pnpm install
pnpm data       # downloads the sources and generates public/
pnpm dev
pnpm test
pnpm typecheck
pnpm build && pnpm smoke
```

| Folder | Contents |
|---|---|
| `pages/` | Vike routes; `+server.ts` at the root is the Worker entry |
| `server/` | Worker only: Hono app, public API and the reports cron |
| `migrations/` | D1 schema for the reports |
| `shared/` | IP parsing, binary index, translations and site constants, with no runtime imports |
| `components/` | React components and hooks |
| `scripts/` | `pipeline/` downloads, validates and generates the lists; release and smoke scripts |
| `tests/` | Vitest |
| `overrides/` | `allow.txt` (false positives) and `add.txt` (missing networks) |

## Deployment

Only tags publish: `vX.Y.Z` to production and `vX.Y.Z.dev` to development (`scripts/release-tag.mjs`). Every 3 hours the
live production version is redeployed with fresh data. Destinations, rollback and one-time setup are in
[docs/deployment.md](docs/deployment.md).

## Licenses

Code: [MIT](LICENSE). Lists: [CC BY 4.0](LICENSE-DATA.md).
