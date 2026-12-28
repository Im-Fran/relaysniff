import { spawnSync } from 'node:child_process'
import { expect, test } from 'vitest'

const resolve = (tag: string) => spawnSync(process.execPath, ['scripts/resolve-target.mjs', tag], { encoding: 'utf8' })

test('a tag picks its deploy target', () => {
  expect(resolve('v1.4.0').stdout).toBe('production\n')
  expect(resolve('v1.4.0.dev').stdout).toBe('development\n')
})

test('anything else fails without naming a target', () => {
  for (const tag of ['', '1.4.0', 'v1.4', 'v1.4.0-rc1', 'v1.4.0.prod', 'v1.4.0\n']) {
    const result = resolve(tag)
    expect([result.status, result.stdout]).toEqual([1, ''])
  }
})
