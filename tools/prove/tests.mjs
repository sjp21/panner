// Finds the test files that a mistake can change. Vitest runs each test file by itself, so only those have to run again.
import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { createVitest } from 'vitest/node'
import { doesTheSame, neededBy } from './reach.mjs'

/**
 * What the tests read by themselves, and what Vitest read. A path that is not there counts too. `took` is the milliseconds
 * that each test file needed. It only decides which one goes first.
 * @typedef {{ byTests: readonly string[], byVitest: readonly string[], took: Readonly<Record<string, number>> }} Reads
 */

/** @param {string} path */
const isFile = (path) => existsSync(path) && statSync(path).isFile()

/** Everything that runs with a test file. @param {readonly string[]} start */
function runsWith(start) {
  const files = new Set(start)
  /** @type {Set<string>} */
  const packages = new Set()
  /** Files that someone asks for everything of. @type {Set<string>} */
  const listed = new Set()
  for (const path of files) {
    for (const { name, whole } of neededBy(path, readFileSync(path, 'utf8'))) {
      const found = name.startsWith('.') ? ['', '.ts', '.mts', '.mjs', '/index.ts'].map((ending) => join(path, '..', name) + ending).find(isFile) : undefined
      if (found && whole) listed.add(found)
      if (found) files.add(found)
      else packages.add(name.replace('node:', ''))
    }
  }
  return { files: [...files], packages, listed }
}

/** Without its ending, because a new file can take the place of one with another ending. @param {string} path */
const stem = (path) => path.replace(/(?:\/index)?\.\w+$/, '')

/**
 * Finds out what each test depends on, in the untouched copy.
 * @param {string} base
 * @param {Reads} reads
 */
export async function knowTests(base, { byTests, byVitest, took }) {
  // Vitest itself says which files are tests.
  const vitest = await createVitest('test', { root: base, watch: false })
  const known = (await vitest.globTestSpecifications()).map(({ moduleId, project }) => {
    const { files, packages, listed } = runsWith([...project.config.setupFiles, moduleId])
    return {
      file: relative(base, moduleId),
      files: files.map((path) => relative(base, path)),
      listed: [...listed].map((path) => relative(base, path)),
      // These two never read a file for a test. With anything else, it might.
      alone: [...packages].every((name) => name === 'vitest' || name === 'fast-check') && !files.some((path) => /\bprocess\b(?!\.env\b)|\bimport\.meta\b/.test(readFileSync(path, 'utf8'))),
      // Nobody can tell what another program reads.
      startsOthers: packages.has('child_process'),
    }
  })
  await vitest.close()

  /**
   * The test files that a mistake can change.
   * @param {string} copy
   * @param {readonly string[]} names the changed files
   */
  return (copy, names) => {
    const before = (/** @type {string} */ name) => (existsSync(join(base, name)) ? readFileSync(join(base, name), 'utf8') : undefined)
    const text = (/** @type {string} */ name) => readFileSync(join(copy, name), 'utf8')
    const fresh = names.filter((name) => before(name) === undefined)
    const freshTests = fresh.filter((name) => vitest.projects.some((project) => project.matchesTestGlob(join(base, name), () => text(name))))
    const uses = (/** @type {string} */ name) => known.filter(({ files }) => files.some((used) => stem(used) === stem(name)))
    // Vitest reads its own settings too, and those can change every test.
    if (names.some((name) => uses(name).length === 0 && byVitest.includes(name))) return [...known.map(({ file }) => file), ...freshTests]

    const noticed = names.some((name) => byTests.includes(name)) || fresh.some((name) => byTests.includes(dirname(name)))
    const again = new Set([...freshTests, ...known.filter(({ alone, startsOthers }) => startsOthers || (noticed && !alone)).map(({ file }) => file)])
    for (const name of names) {
      const old = before(name)
      const users = uses(name)
      const same = old !== undefined && !known.some(({ file }) => file === name) && doesTheSame(name, old, text(name))
      if (!same || (same === 'unless listed' && known.some(({ listed }) => listed.includes(name)))) for (const { file } of users) again.add(file)
      else {
        // It does the same if it can be loaded at all. One of its tests is enough to see that.
        const [quickest] = users.sort((a, b) => (took[a.file] ?? Infinity) - (took[b.file] ?? Infinity))
        if (quickest) again.add(quickest.file)
      }
    }
    return [...again]
  }
}
