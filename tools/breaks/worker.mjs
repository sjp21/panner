// One of several workers that try the breaks at the same time. tools/mutate.mjs tells each one what to do next.
import { relative } from 'node:path'
import { parentPort } from 'node:worker_threads'
import * as fastCheck from 'fast-check'
import { expect } from 'vitest'
import { branchAround, forgetWhatRan, load, pathOf, prepare, read, watch, whatRan } from './load.mjs'
import { refusedByUsers, refusedInside } from './types.mjs'

/** @typedef {import('./types.mjs').Break} Break */
/** A test, by its file and its place in that file. @typedef {{ file: string, index: number }} Name */
/** What a test did on good code. `ran` is every branch it went through. @typedef {Name & { title: string, time: number, ran: readonly string[] }} Known */
/** @typedef {'refused by types' | 'caught' | 'endless' | 'missed' | 'does not load'} Verdict */
/** The title of the test that noticed it, if one did. @typedef {{ verdict: Verdict, by?: string | undefined }} Outcome */
/** @typedef {{ tests: readonly Known[], counts: Readonly<Record<string, number>>, most: number }} Measured */
/** @typedef {{ do: 'measure', files: readonly string[], share: number, of: number } | { do: 'types' | 'types of users', core: readonly string[], breaks: readonly Break[] } | { do: 'learn', measured: Measured } | { do: 'try', one: Break, hint: string | undefined }} Task */
/** @typedef {{ title: string, run: () => unknown }} Run */

// tests/setup.ts looks at this, and then tries 15 random cases instead of 100.
process.env['STRYKER_MUTATOR_WORKER'] = '0'

/** @type {Run[]} */
let collected = []
/**
 * Only the parts of Vitest that the tests use. A test that uses more stops the check, because then it cannot even start.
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
const packages = new Map(Object.entries({
  vitest: {
    expect,
    test: withEach((name, run) => {
      if (typeof run !== 'function') throw new Error(`"${name}": the second thing given to a test has to be the test`)
      const same = collected.filter(({ title }) => title.startsWith(`${name} #`)).length
      collected.push({ title: `${name} #${same}`, run })
    }),
    describe: withEach((_, run) => { run() }),
    // The time limit. No test needs one here: a loop that does not end is stopped by load.mjs.
    vi: { setConfig: () => undefined },
  },
  'fast-check': fastCheck,
}))

/** @type {Map<string, ReturnType<typeof read>>} */
const sources = new Map()
/** @param {string} file */
const sourceOf = (file) => {
  const source = sources.get(file) ?? read(file)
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
const telling = once((file) => prepared(file).whole(true))

const setup = `${process.cwd()}/tests/setup.ts`
/** Everything that a file needs, itself included. @param {string} file */
function neededBy(file) {
  const needed = new Set([file])
  for (const one of needed) if (one.endsWith('.ts')) for (const from of prepared(one).from) needed.add(pathOf(from, one))
  return needed
}

/** The tests in a file, on fresh copies of everything. @param {string} file @param {(file: string) => ReturnType<typeof whole>} partOf */
function testsIn(file, partOf) {
  collected = []
  // Before every file, as Vitest does. It decides which random cases are tried, so without it no two runs are the same.
  load(setup, partOf, packages)
  load(file, partOf, packages)
  return collected
}

/** @param {readonly string[]} files @param {number} share @param {number} of @returns {Promise<Measured>} */
async function measure(files, share, of) {
  /** @type {Known[]} */
  const tests = []
  /** @type {Record<string, number>} */
  const counts = {}
  let turn = 0
  for (const file of files) {
    // One that never touches core cannot notice a break in it.
    if (![...neededBy(file)].some((path) => path.startsWith(`${process.cwd()}/src/core/`))) continue
    forgetWhatRan()
    const all = testsIn(file, telling)
    const whileLoading = whatRan()
    counts[file] = all.length
    for (const [index, { title, run }] of all.entries()) {
      if (turn++ % of !== share) continue
      forgetWhatRan()
      const start = performance.now()
      await run()
      tests.push({ file, index, title: `${relative(process.cwd(), file)} ${title}`, time: performance.now() - start, ran: [...whileLoading, ...whatRan()] })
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

/** Tries the tests that could notice this break until one does. The order changes how long that takes, not what comes out. @param {Break} one @param {string} [hint] the title of the test that caught it last time @returns {Promise<Outcome>} */
async function attempt(one, hint) {
  const around = branchAround(sourceOf(one.file), one)
  // A test that never goes into the broken branch does the same as before, up to the end.
  const able = around === undefined ? quickestFirst : quickestFirst.filter(({ ran }) => ran.includes(around))
  const before = able.filter(({ title }) => title === hint)
  const lately = (latest.get(one.file) ?? []).filter((test) => able.includes(test))
  const broken = prepared(one.file).changed(one)
  watch.endless = false
  let loads = true
  /** @type {Map<string, readonly Run[]>} */
  const opened = new Map()
  /** @param {string} file */
  const open = (file) => {
    const before = opened.get(file)
    if (before) return before
    /** @type {readonly Run[]} */
    let tests = []
    try {
      tests = testsIn(file, (path) => (path === one.file ? broken : whole(path)))
    } catch {
      loads = false
    }
    opened.set(file, tests)
    return tests
  }
  /** @param {Run | undefined} test */
  const notices = async (test) => {
    try {
      await test?.run()
    } catch {
      return true
    }
    return watch.endless
  }
  for (const test of new Set([...before, ...lately, ...able])) {
    if (await notices(open(test.file)[test.index])) {
      latest.set(one.file, [test, ...lately.filter((other) => other !== test)].slice(0, 3))
      return { verdict: watch.endless ? 'endless' : 'caught', by: test.title }
    }
  }
  // The break changed how many tests there are, so they are not the ones that were measured.
  for (const [file, tests] of opened) {
    if (tests.length !== counts[file]) for (const test of tests) if (await notices(test)) return { verdict: watch.endless ? 'endless' : 'caught' }
  }
  return { verdict: loads ? 'missed' : 'does not load' }
}

/** @param {Task} task */
async function answer(task) {
  switch (task.do) {
    case 'measure':
      return measure(task.files, task.share, task.of)
    case 'types':
    case 'types of users':
      return (task.do === 'types' ? refusedInside : refusedByUsers)(new Map(task.core.map((file) => [file, sourceOf(file)])), task.breaks)
    case 'learn':
      quickestFirst = [...task.measured.tests].sort((a, b) => a.time - b.time)
      counts = task.measured.counts
      // Stryker allows a hundred times as much too.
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
