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

`.github/workflows/update.yml` refreshes the data every 3 hours. If a source fails or falls behind, it publishes the last
good version and the job ends in error so GitHub notifies you. It only deploys when the repository variable
`DEPLOY_ENABLED` is `true`. Before the first deployment:

1. Turn on Workers Paid and set a spending limit (the design suggests US$5).
2. Create the zone's rate limiting rule: path `/api/v1/check`, 30 requests per 10 s per IP, block for 10 s.
3. Save `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` as secrets, and set `DEPLOY_ENABLED`.

`wrangler.jsonc` already routes `relaysniff.franciscosolis.cl`. `workers_dev` is off on purpose: that URL would bypass the
firewall rule.

## Licenses

Code: [MIT](LICENSE). Lists: [CC BY 4.0](LICENSE-DATA.md).
