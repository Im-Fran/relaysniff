#!/usr/bin/env bash
# Checks the built Worker: what unit tests cannot see (Vike, assets, bindings).
set -euo pipefail
url=http://localhost:4173
pnpm exec vite preview --port 4173 --strictPort > /tmp/preview.log 2>&1 &
server=$!
trap 'kill $server' EXIT
for _ in $(seq 30); do curl -sf -o /dev/null "$url/lists/v1/meta.json" && break; sleep 1; done

check() { # description, expected text, curl arguments
  local name=$1 expected=$2 body
  shift 2
  body=$(curl -s -i "$@")
  if grep -qiF -- "$expected" <<<"$body"; then echo "ok   $name"; else echo "FAIL $name"; echo "$body" | head -20; exit 1; fi
}

tor=$(grep -v '^#' public/lists/v1/tor.txt | head -1 | cut -d/ -f1)
check "listed Tor IP" '"categories":["tor"' -d "{\"ip\":\"$tor\"}" "$url/api/v1/check"
check "private IP" '"listed":false' -d '{"ip":"192.168.1.1"}' "$url/api/v1/check"
check "invalid IP" 'invalid_ip' -d '{"ip":"nope"}' "$url/api/v1/check"
check "GET not allowed" '405 Method Not Allowed' "$url/api/v1/check"
check "unknown route" '404 Not Found' "$url/no-existe"
check "home" '200 OK' "$url/"
check "docs" '200 OK' -L "$url/docs"
check "home in English" 'Who is really behind that IP?' "$url/"
check "home in Spanish" '¿Quién está detrás de esa IP?' "$url/es/"
check "Spanish docs" 'lang="es"' "$url/es/docs/"
check "list with CORS" 'Access-Control-Allow-Origin: *' "$url/lists/v1/tor.txt"
