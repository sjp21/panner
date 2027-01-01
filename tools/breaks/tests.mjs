// What the tests in a file are, without the real Vitest. For tools/mutate.mjs, which needs them thousands of times.
import * as fastCheck from 'fast-check'
import { readFileSync } from 'node:fs'
import * as vm from 'node:vm'
import ts from 'typescript'
import { expect } from 'vitest'
import { load, pathOf } from './load.mjs'

/** @typedef {{ title: string, run: () => unknown }} Run */
/** @typedef {{ readonly from: readonly string[] }} Prepared */

/** @type {Run[]} */
let collected = []
/** What has to be done after each test of the file. @type {(() => unknown)[]} */
let afterwards = []
let isInGroup = false
/** Stops the check, because this part of Vitest does nothing here, and a test that relies on it could never fail. @param {string} name @returns {never} */
const notHere = (name) => { throw new Error(`${name} is not known in tools/breaks yet`) }
/**
 * Only the parts of Vitest that the tests use. A test that uses another part fails on good code too, which stops the check.
 * `npm run check` runs the same tests in the real Vitest.
 * @template {(name: string, run: (...given: unknown[]) => unknown) => void} Add
 * @param {Add} add
 */
const withEach = (add) => Object.assign(add, {
  each: (/** @type {readonly unknown[]} */ cases) => (/** @type {string} */ name, /** @type {(...given: unknown[]) => unknown} */ run) => {
    for (const one of cases) {
      /** @type {unknown[]} */
      const given = Array.isArray(one) ? one : [one]
      add(name, () => run(...given))
    }
  },
  todo: () => undefined,
})
/** As Vitest does, also after a test that failed. @param {() => unknown} test @param {readonly (() => unknown)[]} last */
const followedBy = (test, last) => async () => {
  try {
    await test()
  } finally {
    for (const one of last) if (one() instanceof Promise) throw new Error('What has to be waited for after each test is not known here yet')
  }
}
const packages = new Map(Object.entries({
  vitest: {
    expect: Object.assign((/** @type {unknown} */ given, /** @type {string | undefined} */ message) => expect(given, message), expect, Object.fromEntries(
      ['assertions', 'hasAssertions', 'extend', 'addEqualityTesters', 'soft', 'poll'].map((name) => [name, () => notHere(`expect.${name}`)]),
    )),
    test: withEach((name, run) => {
      if (typeof run !== 'function') throw new Error(`"${name}": the second thing given to a test has to be the test`)
      const same = collected.filter(({ title }) => title.startsWith(`${name} #`)).length
      collected.push({ title: `${name} #${same}`, run: followedBy(run, afterwards) })
    }),
    describe: withEach((name, run) => {
      const wasInGroup = isInGroup
      isInGroup = true
      const found = run()
      isInGroup = wasInGroup
      if (found instanceof Promise) throw new Error(`"${name}": a group of tests that has to be waited for is not known here yet`)
    }),
    afterEach: (/** @type {() => unknown} */ work) => {
      if (isInGroup) notHere('afterEach inside a group')
      afterwards.push(work)
    },
    // The time limit. No test needs one here: a loop that does not end is stopped by load.mjs.
    vi: { setConfig: () => undefined },
  },
  'fast-check': fastCheck,
  // Only reading. Several workers try breaks at the same time, and would write over each other's files.
  'node:fs': { readFileSync },
  'node:vm': vm,
}))

const setup = `${process.cwd()}/tests/setup.ts`

/** Everything that a file needs, itself included. @param {string} file @param {(file: string) => Prepared} prepared @param {ReadonlyMap<string, string>} texts files that are not read from the disk */
export function neededBy(file, prepared, texts) {
  const needed = new Set([file])
  for (const one of needed) {
    /** @type {readonly string[]} */
    let from = []
    if (one.endsWith('.ts')) from = prepared(one).from
    else if (one.endsWith('.mjs')) from = ts.preProcessFile(texts.get(one) ?? readFileSync(one, 'utf8')).importedFiles.map(({ fileName }) => fileName)
    for (const other of from) needed.add(pathOf(other, one))
  }
  return needed
}

/**
 * One that never touches core cannot notice a break in it. One that draws is slow, and a break in core is not its to notice.
 * @param {ReadonlySet<string>} needed what a file of tests needs @param {readonly string[]} core
 */
export const canNotice = (needed, core) => core.some((path) => needed.has(path)) && ![...needed].some((path) => path.startsWith(`${process.cwd()}/src/view/`))

/** The tests in a file, on fresh copies of everything. @param {string} file @param {Parameters<typeof load>[1]} partOf */
export function testsIn(file, partOf) {
  collected = []
  afterwards = []
  isInGroup = false
  // Before every file, as Vitest does. It decides which random cases are tried, so without it no two runs are the same.
  load(setup, partOf, packages)
  load(file, partOf, packages)
  return collected
}
