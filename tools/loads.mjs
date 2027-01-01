// Loads every file of tests that `npm run mutate` uses, the way it does, without running a test. It takes seconds, and
// runs before a push, because GitHub runs `npm run mutate` itself only at night.
// It is not one of the tests: it reads all the code, so `npm run prove` would repeat it for every mistake.
import { globSync } from 'node:fs'
import { resolve } from 'node:path'
import { prepare, read } from './breaks/load.mjs'
import { canNotice, neededBy, testsIn } from './breaks/tests.mjs'

/** @type {Map<string, ReturnType<typeof prepare>>} */
const parts = new Map()
/** @param {string} file */
const prepared = (file) => {
  const part = parts.get(file) ?? prepare(read(file))
  parts.set(file, part)
  return part
}
const core = globSync('src/core/**/*.ts').map((file) => resolve(file))
let loaded = 0
/** @type {string[]} */
const stopped = []
for (const file of globSync('tests/**/*.test.ts')) {
  try {
    if (!canNotice(neededBy(resolve(file), prepared, new Map()), core)) continue
    if (testsIn(resolve(file), (path) => prepared(path).whole()).length > 0) loaded++
    else stopped.push(`${file} has no tests`)
  } catch (error) {
    stopped.push(`${file}: ${String(error)}`)
  }
}
console.log(stopped.length === 0 && loaded > 0 ? `All ${loaded} files of tests that npm run mutate uses load there.`
  : `These do not load in npm run mutate. Let tools/breaks know what they use, or test it without core:\n${stopped.join('\n')}`)
process.exitCode = stopped.length === 0 && loaded > 0 ? 0 : 1
