# relaysniff

A free public service that tells whether an IP address (IPv4 or IPv6) is **Tor, a proxy, a VPN or a hosting provider**,
by API or by downloading the lists. No sign-up, and checked addresses are never stored.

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
pnpm build && ./smoke.sh
```

| Folder | Contents |
|---|---|
| `lib/` | IP parsing, binary index, API and translations |
| `pipeline/` | Download, validation and generation of the lists |
| `pages/` | Website and Worker (`+server.ts`), built with Vike |
| `overrides/` | `allow.txt` (false positives) and `add.txt` (missing networks) |

## Deployment

Only tags publish: `vX.Y.Z` to production and `vX.Y.Z.dev` to development (`scripts/release-tag.sh`). Every 3 hours the
live production version is redeployed with fresh data. Destinations, rollback and one-time setup are in
[docs/deployment.md](docs/deployment.md).

## Licenses

Code: [MIT](LICENSE). Lists: [CC BY 4.0](LICENSE-DATA.md).
