<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/banner-dark.svg">
  <img src=".github/assets/banner-light.svg" alt="RelaySniff: who is really behind that IP? Tor, proxy, VPN or hosting" width="100%">
</picture>

**A free public service that tells whether an IP address is Tor, a proxy, a VPN or a hosting provider.**

[![CI](https://github.com/Im-Fran/relaysniff/actions/workflows/ci.yml/badge.svg)](https://github.com/Im-Fran/relaysniff/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/code-MIT-blue)](LICENSE)
[![Lists: CC BY 4.0](https://img.shields.io/badge/lists-CC%20BY%204.0-lightgrey)](LICENSE-DATA.md)

</div>

---

## 📖 Overview

RelaySniff answers one question about an IPv4 or IPv6 address: does it come from an anonymising network or a data
centre? Use it through the API, or download the lists and match on your own side. There is no sign-up for checking, and
checked addresses are never stored.

```bash
curl https://relaysniff.franciscosolis.cl/api/v1/check -d '{"ip":"185.220.101.1"}'
```

```json
{
  "ip": "185.220.101.1",
  "listed": true,
  "categories": ["tor", "hosting"],
  "data_updated_at": "2026-12-28T12:00:00.000Z"
}
```

It runs on a single Cloudflare Worker with a static website in English and Spanish. The full contract, error codes,
examples and blind spots are at `/docs` (Spanish at `/es/docs`).

---

## ✨ Features

- **Check API**: `POST /api/v1/check`, so the address never ends up in a URL. Version 1 is stable: fields and categories
  are only added.
- **Downloadable lists**: one CIDR per line at `/lists/v1/{tor,proxy,vpn,hosting,bot,spam}.txt`, with attributions in
  `/lists/v1/NOTICE.txt`.
- **Community reports**: token holders report `bot` and `spam` addresses with `POST /api/v1/reports`. An address is
  listed only when enough independent reporters agree within 24 hours.
- **Validated data**: a failing source keeps its last good version, so an empty list is never published.
- **Manual corrections**: `overrides/allow.txt` for false positives, `overrides/add.txt` for missing networks.
- **Privacy**: no application log of checked addresses. Reported addresses are kept for up to 7 days.

Limits: 120 checks per minute and 30 every 10 seconds per source IP; 60 reports per minute per account. There is no
availability guarantee: treat anything other than 200 as "I don't know".

"Not listed" does not mean "clean", and VPN and proxy coverage is low. Do not block anyone on this result alone.

---

## 🛠 Tech Stack

| Layer | Technology |
|---|---|
| Website | React, Vike (prerendered), three.js, Vite |
| Server | Hono on Cloudflare Workers, TypeScript |
| Storage | Cloudflare D1 (reports) and KV (published report lists); static assets for the source lists |
| Tests | Vitest |
| CI and deployment | GitHub Actions, Wrangler |

Sources: [OpenASN](https://github.com/openasn/openasn), [Tor Project](https://metrics.torproject.org/) and
[monosans/proxy-list](https://github.com/monosans/proxy-list). Full attributions in
[NOTICE.txt](scripts/pipeline/notice.txt).

---

## 🚀 Getting Started

Needs **Node.js 24** or newer, **pnpm** and **Git**. No Cloudflare account is needed for local development.

```bash
git clone https://github.com/Im-Fran/relaysniff.git
cd relaysniff
pnpm install
pnpm data   # downloads the sources and generates public/
pnpm dev
```

To try reports locally, put `REPORT_HMAC_SECRET=<any long random string>` in `.dev.vars` (without it
`/api/v1/reports` answers 503) and create the local database:

```bash
pnpm exec wrangler d1 migrations apply DB --local --config wrangler.jsonc
```

`node scripts/create-token.ts "name"` prints a token and the command that registers it (add `--local`).
`pnpm tokens` opens a terminal UI to create, reset, rename and ban them.

### Commands

| Command | What it does |
|---|---|
| `pnpm test` | Unit tests |
| `pnpm typecheck` | Type check |
| `pnpm build` | Production build in `dist/` |
| `pnpm smoke` | Checks the built Worker end to end (needs `pnpm data` and `pnpm build`) |
| `pnpm preview` | Build and serve locally |

### Project layout

| Folder | Contents |
|---|---|
| `pages/` | Vike routes; `+server.ts` at the root is the Hono app with Vike |
| `server/` | Worker only: entry, public API and the reports cron |
| `migrations/` | D1 schema for the reports |
| `shared/` | IP parsing, binary index, translations and site constants, with no runtime imports |
| `components/` | React components and hooks |
| `scripts/` | `pipeline/` downloads, validates and generates the lists; release, token and smoke scripts |
| `tests/` | Vitest |
| `overrides/` | Manual corrections |

---

## 🌐 Deployment

Merging publishes nothing. Only tags on `dev` do:

| Tag | Environment | URL |
|---|---|---|
| `vX.Y.Z` | production | https://relaysniff.franciscosolis.cl |
| `vX.Y.Z.dev` | development | https://relaysniff-dev.franciscosolis.cl |

```bash
pnpm release X.Y.Z --dev --push   # development
pnpm release X.Y.Z --push         # production
```

Every 3 hours the version live in production is redeployed with fresh data. Rollback and one-time setup are in
[docs/deployment.md](docs/deployment.md).

---

## 🤝 Contributing

See [CONTRIBUTING.md](.github/CONTRIBUTING.md). Branch off `dev`, use
[Conventional Commits](https://www.conventionalcommits.org) and open the pull request against `dev`.

Wrong result? Open a
[false positive](https://github.com/Im-Fran/relaysniff/issues/new?template=false-positive.yml) or
[missing network](https://github.com/Im-Fran/relaysniff/issues/new?template=missing-network.yml) issue.

---

## 🔒 Security

Found a vulnerability? Please read the [Security Policy](.github/SECURITY.md) before disclosing.

---

## 📄 License

Code: [MIT](LICENSE). Lists: [CC BY 4.0](LICENSE-DATA.md). Logo and usage rules: [brand page](https://relaysniff.franciscosolis.cl/brand).

---

<div align="center">
Made with ☕ by <a href="https://franciscosolis.cl">Fran</a>
</div>
