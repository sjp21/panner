// One of several workers that try the breaks at the same time. tools/mutate.mjs tells each one what to do next.
import { readFileSync } from 'node:fs'
import { relative } from 'node:path'
import { parentPort, workerData } from 'node:worker_threads'
import * as fastCheck from 'fast-check'
import ts from 'typescript'
import { expect } from 'vitest'
import { load, pathOf, prepare, read, watch } from './load.mjs'
import { refusedByUsers, refusedInside } from './types.mjs'

/** @typedef {import('./types.mjs').Break} Break */
/** A test that passes on good code: its file, its place in that file, and how long it takes. @typedef {{ file: string, index: number, title: string, time: number }} Known */
/** @typedef {'refused by types' | 'caught' | 'endless' | 'missed' | 'does not load'} Verdict */
/** The title of the test that noticed it, if one did. @typedef {{ verdict: Verdict, by?: string | undefined }} Outcome */
/** @typedef {{ tests: readonly Known[], counts: Readonly<Record<string, number>>, most: number }} Measured */
/** @typedef {{ do: 'measure', core: readonly string[], files: readonly string[], share: number, of: number } | { do: 'types' | 'types of users', core: readonly string[], breaks: readonly Break[] } | { do: 'learn', measured: Measured } | { do: 'try', one: Break, hint: string | undefined }} Task */
/** @typedef {{ title: string, run: () => unknown }} Run */

// tests/setup.ts looks at this, and then tries 15 random cases instead of 100.
process.env['STRYKER_MUTATOR_WORKER'] = '0'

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
}))

/** @type {unknown} */
const given = workerData
/** The files that came with the question. Others are read from the disk. */
const texts = /** @type {ReadonlyMap<string, string>} */ (given)
/** @type {Map<string, ReturnType<typeof read>>} */
const sources = new Map()
/** @param {string} file */
const sourceOf = (file) => {
  const source = sources.get(file) ?? read(file, texts.get(file))
  sources.set(file, source)
  return source
}
/** @template T @param {(file: string) => T} make @returns {(file: string) => T} */
function once(make) {
  /** @type {Map<string, T>} */
  const made = new Map()
  return (file) => {
    const before = made.get(file)
    if (before !== undefined) return before
    const now = make(file)
    made.set(file, now)
    return now
  }
}
const prepared = once((file) => prepare(sourceOf(file)))
const whole = once((file) => prepared(file).whole())

const setup = `${process.cwd()}/tests/setup.ts`
/** Everything that a file needs, itself included. @param {string} file */
function neededBy(file) {
  const needed = new Set([file])
  for (const one of needed) {
    /** @type {readonly string[]} */
    let from = []
    if (one.endsWith('.ts')) from = prepared(one).from
    else if (one.endsWith('.mjs')) from = ts.preProcessFile(readFileSync(one, 'utf8')).importedFiles.map(({ fileName }) => fileName)
    for (const other of from) needed.add(pathOf(other, one))
  }
  return needed
}

/** The tests in a file, on fresh copies of everything. @param {string} file @param {(file: string) => ReturnType<typeof whole>} partOf */
function testsIn(file, partOf) {
  collected = []
  afterwards = []
  isInGroup = false
  // Before every file, as Vitest does. It decides which random cases are tried, so without it no two runs are the same.
  load(setup, partOf, packages)
  load(file, partOf, packages)
  return collected
}

/** Runs each test by itself on good code. One that needs another test to go first fails here, and that stops the check. @param {readonly string[]} core @param {readonly string[]} files @param {number} share @param {number} of @returns {Promise<Measured>} */
async function measure(core, files, share, of) {
  /** @type {Known[]} */
  const tests = []
  /** @type {Record<string, number>} */
  const counts = {}
  let turn = 0
  for (const file of files) {
    const needed = neededBy(file)
    // One that never touches core cannot notice a break in it. One that draws is slow, and a break in core is not its to notice.
    if (!core.some((path) => needed.has(path)) || [...needed].some((path) => path.startsWith(`${process.cwd()}/src/view/`))) continue
    const count = testsIn(file, whole).length
    counts[file] = count
    for (let index = 0; index < count; index++) {
      if (turn++ % of !== share) continue
      const test = testsIn(file, whole)[index]
      if (!test) throw new Error(`${file} does not have the same tests each time`)
      const start = performance.now()
      await test.run()
      tests.push({ file, index, title: `${relative(process.cwd(), file)} ${test.title}`, time: performance.now() - start })
    }
  }
  return { tests, counts, most: watch.most }
}

/** @type {readonly Known[]} */
let quickestFirst = []
/** @type {Readonly<Record<string, number>>} */
let counts = {}
/** The tests that caught the latest breaks in each file. The next break is often caught by the same one. @type {Map<string, readonly Known[]>} */
const latest = new Map()

/**
 * Tries the tests until one notices this break. The order changes how long that takes. It could only change what comes
 * out if one test leaves something behind for the next, so a test that fails after others has to fail by itself as well.
 * @param {Break} one
 * @param {string} [hint] the title of the test that caught it last time
 * @returns {Promise<Outcome>}
 */
async function attempt(one, hint) {
  const broken = prepared(one.file).changed(one)
  /** @param {string} file */
  const fresh = (file) => testsIn(file, (path) => (path === one.file ? broken : whole(path)))
  /** The files that are open now. `used` is true once a test in it has run. @type {Map<string, { tests: readonly Run[], used: boolean }>} */
  const opened = new Map()
  /** Files that do not start with this break. @type {Set<string>} */
  const stuck = new Set()

  /** What one test says, or nothing if it still passes. @param {string} file @param {number} index @returns {Promise<Verdict | undefined>} */
  const run = async (file, index) => {
    const { tests, used } = opened.get(file) ?? { tests: fresh(file), used: false }
    opened.set(file, { tests, used: true })
    watch.endless = false
    let failed = false
    try {
      await tests[index]?.run()
    } catch {
      failed = true
    }
    if (!failed && !watch.endless) return undefined
    if (!used) return watch.endless ? 'endless' : 'caught'
    opened.delete(file)
    return run(file, index)
  }
  /** Opens a file, and says so if that is enough to notice the break. @param {string} file @returns {Promise<Verdict | undefined>} */
  const start = async (file) => {
    watch.endless = false
    /** @type {readonly Run[]} */
    let tests = []
    try {
      tests = fresh(file)
    } catch {
      stuck.add(file)
      return watch.endless ? 'endless' : undefined
    }
    opened.set(file, { tests, used: false })
    if (tests.length === counts[file]) return undefined
    // The break changed how many tests there are, so they are not the ones that were measured. Vitest fails a file without tests.
    if (tests.length === 0) return 'caught'
    for (const index of tests.keys()) {
      const verdict = await run(file, index)
      if (verdict) return verdict
    }
    return undefined
  }

  const before = quickestFirst.filter(({ title }) => title === hint)
  const lately = latest.get(one.file) ?? []
  for (const test of new Set([...before, ...lately, ...quickestFirst])) {
    let verdict = opened.has(test.file) || stuck.has(test.file) ? undefined : await start(test.file)
    if (!verdict && !stuck.has(test.file)) verdict = await run(test.file, test.index)
    if (verdict) {
      latest.set(one.file, [test, ...lately.filter((other) => other !== test)].slice(0, 3))
      return { verdict, by: test.title }
    }
  }
  return { verdict: stuck.size > 0 ? 'does not load' : 'missed' }
}

/** @param {Task} task */
async function answer(task) {
  switch (task.do) {
    case 'measure':
      return measure(task.core, task.files, task.share, task.of)
    case 'types':
    case 'types of users':
      return (task.do === 'types' ? refusedInside : refusedByUsers)(new Map(task.core.map((file) => [file, sourceOf(file)])), task.breaks)
    case 'learn':
      quickestFirst = [...task.measured.tests].sort((a, b) => a.time - b.time)
      counts = task.measured.counts
      // Far more than any loop needs on good code, so only one that never ends gets there.
      watch.most = 100 * task.measured.most
      watch.measuring = false
      return undefined
    case 'try':
      return attempt(task.one, task.hint)
  }
}
parentPort?.on('message', (/** @type {Task} */ task) => {
  void answer(task).then((done) => { parentPort?.postMessage({ done }) }, (/** @type {unknown} */ error) => { parentPort?.postMessage({ failed: error instanceof Error ? error.stack : String(error) }) })
})
