import { SITE_URL } from '../../shared/site.ts'

export const curl = `curl ${SITE_URL}/api/v1/check -d '{"ip":"185.220.101.1"}'`

export const response = `{
  "ip": "185.220.101.1",
  "listed": true,
  "categories": ["tor", "hosting"],
  "data_updated_at": "2026-12-28T12:00:00.000Z"
}`

export const report = `curl ${SITE_URL}/api/v1/reports \\
  -H 'Authorization: Bearer rs_your_token' \\
  -d '{"ip":"203.0.114.7","category":"bot"}'`

export const javascript = `const response = await fetch('${SITE_URL}/api/v1/check', {
  method: 'POST',
  body: JSON.stringify({ ip: '185.220.101.1' }),
})
if (response.ok) {
  const { listed, categories } = await response.json()
}`

export const java = `var client = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(2)).build();
var request = HttpRequest.newBuilder(URI.create("${SITE_URL}/api/v1/check"))
    .timeout(Duration.ofSeconds(2))
    .POST(BodyPublishers.ofString("{\\"ip\\":\\"" + address.getHostAddress() + "\\"}"))
    .build();
// Without a 200, you decide: usually you let the player in.
client.sendAsync(request, BodyHandlers.ofString());`

export const python = `import ipaddress, urllib.request

def load(name):
    # Cloudflare may reject urllib's default User-Agent
    request = urllib.request.Request(f"${SITE_URL}/lists/v1/{name}.txt", headers={"User-Agent": "my-project/1.0"})
    with urllib.request.urlopen(request) as r:
        return [ipaddress.ip_network(l) for l in r.read().decode().splitlines() if l and l[0] != "#"]

tor = load("tor")
print(any(ipaddress.ip_address("185.220.101.1") in net for net in tor))`
