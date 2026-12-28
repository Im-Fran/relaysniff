# Design: public IP list service (VPN, proxy, hosting, Tor)

Status: **approved on 2026-12-28, on Workers Paid**. Changes made the same day: the service is called `relaysniff` (`relaysniff.franciscosolis.cl`), the website is in English with Spanish under `/es`, it has light and dark mode, and the home page uses the “Swarm” design with three.js. Research dated 2026-12-28. Deployment later moved to tags; see [deployment.md](../../deployment.md).

## 1. Goal

Let any person or project find out whether an IP address (IPv4 or IPv6) belongs to a VPN, a proxy, a hosting provider or the Tor network: by API or by downloading the lists, for free, without signing up and without storing the addresses checked. The first consumer is a Minecraft authentication plugin, but the design does not depend on it.

**Non-goals (v1):** fraud scoring, geolocation, residential proxy detection, batch API, accounts or keys, admin panel.

## 2. Prior art: OpenASN

[OpenASN](https://github.com/openasn/openasn) (July 2026) publishes IP ranges classified as `hosting` or `vpn` every night, with licenses reviewed one by one, and offers a free keyless API at openasn.com (60 requests/min per IP). It overlaps a lot with this project. What this project adds: one answer with all four categories (OpenASN does not redistribute Tor and has no proxy category), checks that do not put the IP in the URL, and limits and lists under our control.

## 3. Sources

| Category | Source | License | Real coverage |
|---|---|---|---|
| `tor` | Tor Project [exit list](https://check.torproject.org/torbulkexitlist) and [Onionoo](https://onionoo.torproject.org) | CC0 (Tor Metrics data) | Very good. The most reliable category. |
| `hosting` | [OpenASN](https://github.com/openasn/openasn) artifacts (ipverse, curated X4BNet, bad-asn-list over RouteViews) | CC0 + CC BY 4.0 (RouteViews) + MIT notices | Good, at whole-network level. |
| `vpn` | Same (curated X4BNet lists) | MIT | **Weak.** The curated list is 27 ASNs and 1 manual range. Many commercial VPNs show up only as `hosting`. |
| `proxy` | [monosans/proxy-list](https://github.com/monosans/proxy-list) (exit IPs of verified open proxies), accumulated over 7 days | MIT | **Very weak.** About 2,000 proxies per update. No residential or paid proxies. |

**Rejected**

| Source | Reason |
|---|---|
| X4BNet generated lists (`output/`) | Since 2026-10-29 they derive from IPLocate (CC BY-SA 4.0) and mix in provider feeds X4BNet cannot relicense. |
| iCloud Private Relay (Apple) | Published so traffic can be recognized; no redistribution permission found. |
| Mullvad, PIA, Proton, NordVPN server lists | No known redistribution license. |
| FireHOL | Aggregates feeds with their own, unclear licenses. |
| TheSpeedX/PROXY-List (no license), proxifly (GPL-3.0) | Missing license, or one that would constrain ours. |
| Spamhaus DROP | Measures something else (hijacked or criminal networks). |

**License of what we publish:** lists under **CC BY 4.0**, with a `NOTICE.txt` next to the downloads (attribution to RouteViews, Tor Project, OpenASN, MIT notices of X4BNet, bad-asn-list and monosans). CC0 is not an option because RouteViews requires attribution. Code under **MIT**.

## 4. Approaches

**A. Own pipeline from primary sources** (ipverse CC0 + curated lists). Full control and no dependency on a young project; more code and more curation to maintain.

**B. Reuse OpenASN's nightly release** and add Tor and proxies. Much less code, with its license and quality gates; depends on a project about 6 months old with 33 stars. **Chosen.** If it disappears, the last good version keeps being served and we move to A without touching the API.

**C. Store the ranges in D1 or KV.** Rejected: on the free plan D1 allows 100,000 rows written per day and KV 1,000 writes, too little to refresh hundreds of thousands of ranges.

## 5. Architecture

```
GitHub Actions (every 3 h)
  download → validate → merge ranges → binary index + .txt lists + meta.json
  → commit to the `data` branch → vike build → wrangler deploy
                                              │
A single Worker (Vike)                        ▼
  /  /docs  (pre-rendered)          ┐ static assets: free, unlimited,
  /lists/v1/*.txt  meta.json NOTICE ┘ they do not run the Worker
  /api/v1/check                     → Worker: loads the index in memory and binary searches it
```

- **Vike:** `vike` + `vike-react`, with `+server` (Hono and `@vikejs/hono`) and `@cloudflare/vite-plugin` 1.x. `vike-photon`, still recommended by Cloudflare's guide, is deprecated. Vike is free for small organizations.
- **Why build the data in GitHub Actions:** with static assets, data is published by deploying. Actions is also free for public repositories and keeps history in git.
- **Why static assets and not R2:** no card and no possible charges, and every deployment is atomic. Limits: 20,000 files and 25 MiB per file.
- **CPU per check:** measured locally on 2026-12-28: 1.4 MB index, 0.5 ms to decode and ~0.1 µs per lookup (Node); in `vite preview`, 38 ms total for the first request and ~4 ms for the next ones. That is not billed CPU: confirm it in the dashboard after the first deployment. Configured cap: 50 ms.

Measured sizes: hosting 85,534 ranges (13% of IPv4), vpn 5,662, proxy 1,891, tor 1,090; the largest list is 2 MB.

**Failing or corrupt source**
- Each source is validated on its own: format, minimum entry count, maximum change against the previous version, no private ranges or absurdly wide prefixes, and residential canary addresses that must not appear.
- On failure, its last good copy (`data` branch) is used and `meta.json` shows the old date.
- If the build fails, nothing is deployed and the previous version stays.
- The `data` branch also serves as history and download mirror. GitHub disables crons of public repositories after 60 days without activity; data commits should prevent it (to be confirmed).

## 6. API contract (v1)

`POST /api/v1/check`

```bash
curl https://<host>/api/v1/check -d '{"ip":"185.220.101.1"}'
```

```json
{
  "ip": "185.220.101.1",
  "listed": true,
  "categories": ["tor", "hosting"],
  "data_updated_at": "2026-12-28T12:00:00Z"
}
```

- **POST, not GET:** the IP travels in the body, so it stays out of URLs, histories and Cloudflare analytics.
- Errors: `400 invalid_ip`, `429` (limit), `503 data_unavailable`, as `{"error":{"code","message"}}`.
- Private or reserved addresses: `listed: false` and `categories: []`. IPv4-mapped IPv6 is treated as IPv4.
- Open CORS.
- Stability: within v1 only fields and categories are added; clients must ignore what they do not know. A breaking change is `/api/v2`, with 6 months of notice.

Static: `/lists/v1/{tor,hosting,vpn,proxy}.txt` (CIDR, v4 and v6, date in the header), `/lists/v1/meta.json` (date and count per category and source), `/lists/v1/NOTICE.txt`, all with `ETag`.

## 7. Privacy

- Checked IP: only in memory while answering. No database, no `console.log` of input.
- `observability.enabled: false` on the Worker (Cloudflare's setup wizard enables it by default).
- No third-party analytics and no cookies.
- Honest limit: Cloudflare processes the traffic and sees the caller's IP, as any provider does. Anyone who does not want to send their users' addresses can download the lists and match locally.

## 8. Limits, abuse and costs (Workers Paid)

**Base cost: US$5/month**, with 10 million Worker requests and 30 million CPU ms included; then US$0.30 per million requests and US$0.02 per million ms. Static assets are free and unlimited.

| Layer | Limit | Purpose |
|---|---|---|
| Zone WAF rule (the only one on the free zone plan; Workers Paid does not add more) | 30 requests / 10 s per IP on `/api/v1/check`, 10 s block | Cuts before the Worker: not billed. |
| Worker rate limiting binding | 120 requests / 60 s per IPv4 or IPv6 /64 | Documented limit; answers `429` with `Retry-After`. Approximate and per Cloudflare location. |
| `limits.cpu_ms` | 50 ms per request | Bounds the cost of an odd request. |
| Workers spending limit | US$5 of extra usage | Last brake. Not exact, and it affects **every** Worker in the account. |

One IP at the WAF maximum adds up to about 7.8 million requests a month, within the included amount. An attacker with many IPs can generate cost (100 million extra requests would be about US$27 plus CPU) until the spending limit kicks in; the downloadable lists keep working even then.

For the plugin, downloading the lists and matching locally is still the recommendation.

## 9. Reports

GitHub Issues templates (“false positive” and “missing network”), linked from the website with fields prefilled, stating that they are public. Accepted corrections go to `overrides/allow.txt` and `overrides/add.txt` and apply on the next update. Reporting needs a GitHub account (using the service does not). Alternative: an own form with Turnstile and D1.

## 10. Documentation and declared limits

A page with examples (`curl`, Java, JavaScript), usage limits, sources, license, update date and this warning:

- “Not listed” does not mean “clean”: it means no source knows it.
- It does not detect residential proxies, private VPNs on uncatalogued networks or abuse behind CGNAT.
- `hosting` includes content and cloud networks (for example Cloudflare WARP shows up there); it does not imply bad intent.
- `vpn` and `proxy` have low coverage. Do not block on this result alone.

## 11. Tests

Lookup (range edges, IPv4, IPv6, mapped, private), source validation (corrupt input → previous version kept) and a CPU measurement before publishing.

## Sources consulted

- Cloudflare: [limits](https://developers.cloudflare.com/workers/platform/limits/), [pricing](https://developers.cloudflare.com/workers/platform/pricing/), [spending limits](https://developers.cloudflare.com/workers/platform/spend-management/), [rate limiting](https://developers.cloudflare.com/waf/rate-limiting-rules/), [logs](https://developers.cloudflare.com/workers/observability/logs/workers-logs/)
- [Vike on Cloudflare](https://vike.dev/cloudflare), [Vike pricing](https://vike.dev/pricing)
- [OpenASN attributions](https://github.com/openasn/openasn/blob/main/ATTRIBUTION.md), [X4BNet](https://github.com/X4BNet/lists_vpn), [ipverse](https://github.com/ipverse/as-ip-blocks), [Tor Metrics](https://metrics.torproject.org/collector.html), [GitHub: scheduled workflows](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows)
