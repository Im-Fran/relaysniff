#!/usr/bin/env node
// Creates (and optionally pushes) the tag that starts a deploy.
//   release-tag.mjs 1.4.0               -> v1.4.0      (production)
//   release-tag.mjs 1.4.0 --dev         -> v1.4.0.dev  (development)
//   release-tag.mjs 1.4.0 [--dev] --push   asks before pushing
// RELEASE_BRANCH: integration branch (default: origin's HEAD).
// RELEASE_REF: commit to tag (default: tip of that branch).
import { execFileSync, spawnSync } from 'node:child_process'
import { createInterface } from 'node:readline/promises'
import { fileURLToPath } from 'node:url'

function die(message) {
  console.error(`error: ${message}`)
  process.exit(1)
}

// Git prints its own error; we only need to stop.
function git(...args) {
  try {
    return execFileSync('git', args, { encoding: 'utf8', stdio: ['inherit', 'pipe', 'inherit'] }).trim()
  } catch (error) {
    process.exit(error.status ?? 1)
  }
}

let version = ''
let suffix = ''
let push = false
for (const arg of process.argv.slice(2)) {
  if (arg === '--dev') suffix = '.dev'
  else if (arg === '--push') push = true
  else if (arg.startsWith('-')) die(`unknown option ${arg}`)
  else if (version) die('one version only')
  else version = arg.replace(/^v/, '')
}
if (!version) die('usage: release-tag.mjs X.Y.Z [--dev] [--push]')
if (version.endsWith('.dev')) die('use --dev instead of typing the suffix')

const tag = `v${version}${suffix}`
const resolved = spawnSync(process.execPath, [fileURLToPath(new URL('resolve-target.mjs', import.meta.url)), tag], {
  encoding: 'utf8',
  stdio: ['ignore', 'pipe', 'inherit'],
})
if (resolved.status !== 0) process.exit(1)
const target = resolved.stdout.trim()

const originHead = () => spawnSync('git', ['symbolic-ref', '--short', 'refs/remotes/origin/HEAD'], { encoding: 'utf8' }).stdout.trim().replace(/^origin\//, '')
const branch = process.env.RELEASE_BRANCH || originHead()
if (!branch) die('set RELEASE_BRANCH')

git('fetch', '--quiet', '--tags', 'origin', branch)
const sha = git('rev-parse', '--verify', `${process.env.RELEASE_REF || `origin/${branch}`}^{commit}`)
if (spawnSync('git', ['merge-base', '--is-ancestor', sha, `origin/${branch}`]).status !== 0) die(`${sha} is not on origin/${branch}`)
if (git('tag', '--list', tag)) die(`${tag} already exists locally`)
if (git('ls-remote', '--tags', 'origin', `refs/tags/${tag}`)) die(`${tag} already exists on origin`)

console.log(`${tag} -> ${target}`)
console.log(git('log', '-1', '--format=commit %h %s', sha))
git('tag', '-a', tag, sha, '-m', tag)

if (!push) console.log(`push it with: git push origin ${tag}`)
else {
  const prompt = createInterface({ input: process.stdin, output: process.stdout })
  // A closed stdin never answers the question: it counts as a "no".
  const answer = await new Promise((resolve) => {
    prompt.once('close', () => resolve(''))
    prompt.question(`Push ${tag}? It starts a ${target} deploy and cannot be moved. [y/N] `).then(resolve, () => resolve(''))
  })
  prompt.close()
  if (answer === 'y') git('push', 'origin', tag)
  else console.log(`not pushed; delete it with: git tag -d ${tag}`)
}
