import { globSync } from 'node:fs'
import { resolve, sep } from 'node:path'
import { prepare, read } from './load.mjs'
import { neededBy, testsIn } from './tests.mjs'

/** Loads every file of tests that touches core as npm run mutate does, without running a test. */
export function loadEveryTestOfCore() {
  /** @type {Map<string, ReturnType<typeof prepare>>} */
  const parts = new Map()
  /** @param {string} file */
  const prepared = (file) => {
    const part = parts.get(file) ?? prepare(read(file))
    parts.set(file, part)
    return part
  }
  const core = resolve('src/core') + sep
  /** @type {string[]} */
  const loaded = []
  /** @type {string[]} */
  const stopped = []
  for (const file of globSync('tests/**/*.test.ts')) {
    try {
      if (![...neededBy(resolve(file), prepared, new Map())].some((needed) => needed.startsWith(core))) continue
      const { length } = testsIn(resolve(file), (path) => prepared(path).whole())
      if (length > 0) loaded.push(file)
      else stopped.push(`${file} has no tests`)
    } catch (error) {
      stopped.push(`${file}: ${String(error)}`)
    }
  }
  return { loaded, stopped }
}
