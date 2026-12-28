# Deployment

Merging publishes nothing. A version is published by pushing an immutable tag.

```
branch → pull request → CI → dev → tag → Deploy workflow → verification
```

## Destinations

| Tag | Environment | URL | Worker | Writes the `data` branch |
|---|---|---|---|---|
| `vX.Y.Z` | `production` | https://relaysniff.franciscosolis.cl | `relaysniff` | yes |
| `vX.Y.Z.dev` | `development` | https://relaysniff-dev.franciscosolis.cl | `relaysniff-dev` | no |

Any other tag fails. Both destinations use the same Cloudflare account and read the same data. Development has its own
Worker, domain and rate limiter. The website of the development build still shows production URLs in its examples.

## Publish

```bash
scripts/release-tag.sh 1.0.0 --dev --push   # development
scripts/release-tag.sh 1.0.0 --push         # production
```

The script tags the tip of `dev`, asks before pushing, and the workflow checks the tag again.

## Data

`Refresh data` runs every 3 hours and redeploys **the version live in production** (read from `/version.json`) with fresh
data. It does nothing until there is a production release.

`overrides/` is always taken from `dev`, so an accepted correction applies on the next refresh without a release.

To accept a sudden change of a source as its new baseline:

```bash
gh workflow run deploy.yml --ref v1.0.0 -f accept=hosting
```

## Roll back

Run the deployment again on the previous tag. It publishes that code with today's data, and the refresh keeps that
version from then on.

```bash
gh workflow run deploy.yml --ref v1.0.0
```

For an immediate return to the previous upload, without rebuilding:

```bash
pnpm exec wrangler rollback --name relaysniff
```

There is no database and no migration. The binary index is built and read by the same tag.

## One-time setup

1. **Cloudflare:** turn on Workers Paid and set a spending limit.
2. **API token** (Manage Account → API Tokens → custom token):
   - Account · **Workers Scripts · Edit**, limited to your account.
   - Zone · **Workers Routes · Edit**, limited to `franciscosolis.cl`.
   If the first deployment answers with an authentication error, add Account · Account Settings · Read.
3. **GitHub environments** `production` and `development`, both restricted to tags `v*`, each with the secrets
   `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. Do not store them as repository secrets.
4. **Tag ruleset** on `v*`: no updates, no deletions. Only the owner has write access, so only they can create tags.
5. **WAF rate limiting rule** in the zone: path `/api/v1/check`, 30 requests per 10 s per IP, block for 10 s. It matches
   by path, so it covers both destinations.

Do not connect Workers Builds or any other integration to this repository: it would publish twice.
