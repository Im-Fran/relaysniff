#!/usr/bin/env node
// Maps a tag to its deploy target. Single source of truth for the tag contract:
//   vX.Y.Z      -> production
//   vX.Y.Z.dev  -> development
// Anything else fails. Production is never the fallback.
// No dependencies and no modern syntax: CI runs it with the runner's own Node.
const tag = process.argv[2] ?? ''
const match = /^v\d+\.\d+\.\d+(\.dev)?$/.exec(tag)

if (match) console.log(match[1] ? 'development' : 'production')
else {
  console.error(`error: '${tag}' is not vX.Y.Z (production) or vX.Y.Z.dev (development)`)
  process.exitCode = 1
}
