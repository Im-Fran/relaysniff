# Design: community IP reports

Status: **draft, waiting for approval**. Builds on the [v1 design](2026-12-28-vpn-list-design.md) and replaces its
"no accounts or keys" non-goal.

Values marked *(proposed)* were not discussed; change them freely.

## 1. Intent

Let many servers warn each other. When enough independent reporters say an IP is a bot or sends spam, every consumer of
relaysniff can see it and block it. The first big reporter will be a Minecraft plugin, designed in another session.
Anyone can report, and anyone can still use the check API without an account.

**Goals**
- Public report API with access tokens, 60 reports per minute.
- Anonymous report form protected by Turnstile.
- A reported IP shows up in the check within minutes, and drops out when reports stop.

**Non-goals:** the plugin, automatic abuse detection, admin panel, batch reports, reporter reputation scores, `vpn` or
`proxy` reports (the plugin would learn those from this API, so reports would feed themselves).

**Anti-goals:** one person getting an innocent IP listed; storing checked IPs; the check getting slower or failing
because of the reports system.

## 2. Approaches

| | How it works | Trade-off |
|---|---|---|
| Every 3 h | The pipeline reads D1 and merges reports into `index.bin` | Fewest parts; up to 3 h delay |
| **Every few minutes (chosen)** | A cron builds a second index only with reported IPs | Minutes of delay; the check reads two indexes |
| Instant | One Durable Object counts per IP | No delay; more code and cost per check |

Chosen by the owner: attacks are short, so hours are too slow, and instant counting is not worth its cost.

## 3. Architecture

```
plugin / client ──token──▶ POST /api/v1/reports ─────────┐
browser form ──Turnstile─▶ POST /api/v1/reports/anonymous┴▶ D1
                                                            │ cron, every 5 min
                                                            ▼
                                             KV: reports.bin, bot.txt, spam.txt
                                                            │
POST /api/v1/check ── index.bin (static, as today) + reports.bin (KV, cached 60 s) ── union
```

- A new IP is visible after at most about 7 minutes *(cron 5 min + KV propagation and cache)*.
- If KV or `reports.bin` is unavailable, the check answers with the base categories only. It never fails for this.
- The cron writes the KV values with a 1 hour expiry, so a stopped cron cannot leave old reports listed for ever.
- `reports.bin` uses the existing `encodeIndex` format: each entry is a segment with a category mask.

**To verify first:** that the Vike server entry can export a `scheduled` handler. If it cannot, the cron is a small
second Worker bound to the same D1 and KV.

## 4. Categories

`bot` and `spam` join the existing four. Adding categories is allowed within API v1. In code, the list of source
categories (the pipeline iterates it) must be split from the list of all categories (the index decodes it).

## 5. Listing rule

A reporter is one account, however many tokens or servers it has.

An IP gets a category when, in the last **24 hours** *(proposed)*:

1. at least **5 token reporters** *(proposed)*, counted as the smaller of distinct accounts and distinct networks, **and**
2. token reporters plus anonymous networks add up to at least **10** *(proposed)*. A network already used by an account
   does not count again as anonymous.

So anonymous reports help but never list an IP alone. All numbers are Worker variables, changed without code.

- A network is an IPv4 address or an IPv6 /64.
- IPv6 reports are stored and listed per **/64** *(proposed)*: bots rotate addresses inside it.
- One row per (reported IP, category, reporter): reporting again only refreshes its date.
- Nothing else expires entries: when the 24 h count falls below the rule, the next cron removes the IP.
- `overrides/allow.txt` always wins. The pipeline publishes it as `data/allow.json`, and the cron skips any reported address or /64 that overlaps it.
- A share of installations ("90%") is not used: most servers never see a given IP.

## 6. API

`POST /api/v1/reports` with `Authorization: Bearer rs_…`

```json
{ "ip": "203.0.113.7", "category": "bot" }
```

Answers `202 {"accepted": true}`. It does not say whether the IP is now listed.

| Code | When |
|---|---|
| `400 invalid_ip` / `invalid_category` | Bad body, or an address that is not public |
| `401 invalid_token` | Missing, unknown or revoked token, or banned account |
| `429 rate_limited` | Over 60 per minute **per account**, with `Retry-After` |
| `503 reports_unavailable` | D1 is down |

A per-caller-network limit runs before the token lookup, so bad tokens cannot hammer D1. The rate limiter is
approximate and counts per Cloudflare location.

`POST /api/v1/reports/anonymous`: same body plus `turnstile`, verified server-side. **5 per minute per network**
*(proposed)*. Used by the form at `/report` and `/es/report`.

`GET /lists/v1/bot.txt` and `spam.txt` are served from KV by the Worker, so consumers of downloads get reports too
*(proposed)*. `meta.json` does not include them.

## 7. Accounts and tokens

- Sign in with GitHub *(proposed)*: no passwords or email to handle. Accounts younger than **30 days** on GitHub are
  refused *(proposed)*, to make fake accounts harder.
- `/account` (and `/es/account`): create a token (shown once), list, revoke, delete the account and its reports.
- Tokens: `rs_` + 32 random bytes. Only the SHA-256 is stored. At most 10 per account *(proposed)*.
- Session: signed, `HttpOnly`, `Secure`, `SameSite=Lax` cookie, with Origin check on every change.
- Banning is a documented `wrangler d1 execute` command.

## 8. Data

D1 tables: `accounts` (id, GitHub id, created, banned), `tokens` (hash, account, name, created), `reports` (ip,
category, reporter, reporter network, anonymous, reported_at; unique per ip, category and reporter).

The cron deletes reports older than 7 days *(proposed)*; only the last 24 h count.

## 9. Privacy

- Reported IPs are stored; checked IPs still are not. The documentation must say both.
- Reporter networks are stored only as an HMAC with a secret key.
- The site gains one cookie (only after signing in) and Turnstile (only on `/report`). The v1 text "no cookies" changes.
- The published lists contain reported IPs, never who reported them.

## 10. Operations

- Separate D1, KV, GitHub OAuth app and Turnstile keys for `dev` and production.
- The deploy workflow runs D1 migrations before publishing. Migrations only add, so rolling back a tag keeps working.
- The Cloudflare API token needs D1 edit permission. `docs/deployment.md` no longer says "there is no database".
- Cost risk: D1 writes scale with reports (50 million rows a month included). The spending limit stays as the brake.

## 11. Tests

Listing rule (thresholds, window, anonymous only, repeated reporter, same network, allowlist, IPv6 /64), endpoints
(token, revoked, banned, limits, invalid input, Turnstile failure), check with and without `reports.bin`, and a smoke
run of the cron locally.

## 12. Delivery order

1. D1, report API with tokens created by hand, cron, check reading both indexes, lists.
2. GitHub sign-in and `/account`.
3. Anonymous form and documentation.

## Left to the builder

SQL details, page layout (following the current design), KV key names and error messages.
