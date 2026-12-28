import { CATEGORIES } from '../../shared/index.ts'
import { messages } from '../../shared/i18n.ts'
import { REPO_URL } from '../../shared/site.ts'
import { curl, java, javascript, python, report, response } from './examples.ts'

export function DocsEn() {
  return (
    <>
      <h1>Documentation</h1>
      <p className="lead">Checking needs no sign-up and no key. Version 1 of the API is stable.</p>

      <h2>Check an IP</h2>
      <p>
        <code>POST /api/v1/check</code> with a JSON body <code>{'{"ip":"…"}'}</code> of up to 256 bytes. It is a POST so the IP never ends up in a URL or a log.
      </p>
      <pre>{curl}</pre>
      <pre>{response}</pre>
      <p>
        Private and reserved addresses answer <code>listed: false</code>. IPv4-mapped IPv6 addresses are treated as IPv4. <code>data_updated_at</code> is the date, according to the
        source, of the oldest category. CORS is open.
      </p>
      <h3>Categories</h3>
      <table>
        <tbody>
          {CATEGORIES.map((category) => (
            <tr key={category}>
              <td>
                <code>{category}</code>
              </td>
              <td>{messages.en.categories[category]}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>Within v1 only fields and categories are added: ignore what you do not know. A breaking change ships as a new version with 6 months of notice.</p>

      <h3>Errors</h3>
      <p>
        They come as <code>{'{"error":{"code":"…","message":"…"}}'}</code>.
      </p>
      <table>
        <tbody>
          <tr>
            <td><code>400 invalid_ip</code></td>
            <td>The body has no valid IPv4 or IPv6 address.</td>
          </tr>
          <tr>
            <td><code>429 rate_limited</code></td>
            <td>You went over the limit. Wait as long as Retry-After says.</td>
          </tr>
          <tr>
            <td><code>503 data_unavailable</code></td>
            <td>The service cannot answer right now.</td>
          </tr>
        </tbody>
      </table>

      <h2>Report an IP</h2>
      <p>
        <code>POST /api/v1/reports</code> with a token. For now tokens are issued by hand; there is no sign-up yet.
      </p>
      <pre>{report}</pre>
      <p>
        <code>category</code> is <code>bot</code> or <code>spam</code>. The address must be public; IPv6 is reported and listed per /64. The answer is <code>202 {'{"accepted":true}'}</code> and does not say whether the address is listed. The limit is 60 reports per minute per account.
      </p>
      <h3>When an address gets listed</h3>
      <p>
        When, within 24 hours, at least 5 reporters on different networks report it and the total reaches 10, counting anonymous networks. Anonymous reporting is not open yet, so for now it takes 10 reporters. It drops out when the reports stop. The list is rebuilt every 5 minutes and is also at <a href="/lists/v1/bot.txt">bot.txt</a> and <a href="/lists/v1/spam.txt">spam.txt</a>. These are community signals, not proof.
      </p>
      <h3>Report errors</h3>
      <table>
        <tbody>
          <tr>
            <td><code>400 invalid_ip</code></td>
            <td>Not a public IPv4 or IPv6 address.</td>
          </tr>
          <tr>
            <td><code>400 invalid_category</code></td>
            <td>The category is not <code>bot</code> or <code>spam</code>.</td>
          </tr>
          <tr>
            <td><code>401 invalid_token</code></td>
            <td>Missing, unknown or revoked token.</td>
          </tr>
          <tr>
            <td><code>429 rate_limited</code></td>
            <td>You went over the limit. Wait as long as Retry-After says.</td>
          </tr>
          <tr>
            <td><code>503 reports_unavailable</code></td>
            <td>Reports cannot be taken right now.</td>
          </tr>
        </tbody>
      </table>

      <h2>Limits</h2>
      <p>
        120 checks per minute and 30 every 10 seconds per source IP (IPv6 is grouped by /64 for the per-minute limit). The 10-second cut is applied by the firewall and answers 429
        without JSON. The service is free and has no availability guarantee: treat anything other than 200 as “I don't know”.
      </p>

      <h2>Examples</h2>
      <h3>JavaScript</h3>
      <pre>{javascript}</pre>
      <h3>Java (for example, in a Minecraft plugin)</h3>
      <pre>{java}</pre>
      <h3>Match on your side (Python)</h3>
      <p>
        Lists are text with one CIDR per line, v4 and v6; lines with <code>#</code> are comments. Download them at most once an hour; they answer with ETag. Each one's date is in{' '}
        <a href="/lists/v1/meta.json">meta.json</a>.
      </p>
      <pre>{python}</pre>

      <h2>What it does not detect</h2>
      <ul>
        <li>“Not listed” does not mean “clean”: it means no source knows it.</li>
        <li>It does not detect residential proxies, private VPNs on uncatalogued networks or abuse behind CGNAT.</li>
        <li>“hosting” includes content and cloud networks (for example Cloudflare WARP) and does not imply bad intent.</li>
        <li>Coverage of “vpn” and “proxy” is low. Do not block anyone on this result alone.</li>
      </ul>

      <h2>Privacy</h2>
      <p>
        The IP you check only lives in memory while we answer: it is not stored and there is no application log. Addresses you report are stored for up to 7 days, with a keyed hash of the network you report from. Cloudflare, which hosts the service, processes the traffic and sees the
        address you call from. If you do not want to send your users' addresses, use the lists.
      </p>

      <h2>Sources and license</h2>
      <p>
        <a href="https://github.com/openasn/openasn">OpenASN</a> (hosting and VPN, with data from <a href="https://www.routeviews.org/">RouteViews</a> and X4BNet),{' '}
        <a href="https://metrics.torproject.org/">Tor Project</a> (Tor) and <a href="https://github.com/monosans/proxy-list">monosans/proxy-list</a> (proxies). The lists are
        published under <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>; if you redistribute them, include <a href="/lists/v1/NOTICE.txt">NOTICE.txt</a>. The{' '}
        <a href={REPO_URL}>code</a> is MIT.
      </p>

      <h2>Report a mistake</h2>
      <p>
        Open a <a href={`${REPO_URL}/issues/new?template=false-positive.yml`}>false positive</a> or <a href={`${REPO_URL}/issues/new?template=missing-network.yml`}>missing network</a>{' '}
        report. They are public on GitHub: do not include personal data.
      </p>
    </>
  )
}
