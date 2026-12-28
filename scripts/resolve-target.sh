#!/usr/bin/env bash
# Maps a tag to its deploy target. Single source of truth for the tag contract:
#   vX.Y.Z      -> production
#   vX.Y.Z.dev  -> development
# Anything else fails. Production is never the fallback.
set -euo pipefail
tag=${1:-}
if [[ $tag =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  echo production
elif [[ $tag =~ ^v[0-9]+\.[0-9]+\.[0-9]+\.dev$ ]]; then
  echo development
else
  echo "error: '$tag' is not vX.Y.Z (production) or vX.Y.Z.dev (development)" >&2
  exit 1
fi
