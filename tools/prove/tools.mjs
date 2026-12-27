// Keeps the tools of `npm run check` loaded, and gives their answers for a copy with a mistake in it.
import { fork } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { giveAnswers, makeModules, standIn } from './stand-ins.mjs'

/** @typedef {import('./typed.mjs').Answer} Answer */
/** @typedef {{ done: readonly Answer[] } | { failed: string }} Reply */

const folders = ['src/core', 'src/live', 'src/view', 'tests', '.']
// Both make many short-lived objects. With more room for those, and one thread that clears them away, that takes much less work.
const memory = ['--max-semi-space-size=128', '--single-threaded-gc']

/** Lets only so many run at the same time. @param {number} most */
export function limit(most) {
  let running = 0
  /** @type {(() => void)[]} */
  const waiting = []
  /** @template T @param {() => Promise<T>} run @returns {Promise<T>} */
  return async (run) => {
    if (running >= most) await new Promise((/** @type {(value?: undefined) => void} */ go) => { waiting.push(go) })
    else running++
    try {
      return await run()
    } finally {
      const next = waiting.shift()
      if (next) next()
      else running--
    }
  }
}

/**
 * Starts a program that keeps tools loaded, and answers one question at a time.
 * @template Question
 * @param {URL} program
 * @param {readonly string[]} given
 */
function start(program, given) {
  const child = fork(program, given, { env: { ...process.env, NO_COLOR: '1' }, execArgv: memory })
  /** @type {{ resolve: (answers: readonly Answer[]) => void, reject: (error: Error) => void } | undefined} */
  let asked
  let stopped = false
  child.on('message', (/** @type {Reply} */ reply) => {
    if ('failed' in reply) asked?.reject(new Error(reply.failed))
    else asked?.resolve(reply.done)
  })
  child.on('exit', () => {
    stopped = true
    asked?.reject(new Error(`${program.pathname} stopped`))
  })
  process.on('exit', () => { child.kill() })
  const one = limit(1)
  return {
    ask: (/** @type {Question} */ question) => one(() => new Promise((/** @type {(answers: readonly Answer[]) => void} */ resolve, reject) => {
      asked = { resolve, reject }
      if (stopped) reject(new Error(`${program.pathname} stopped`))
      else child.send(/** @type {object} */ (question))
    })),
    stop: () => { child.kill() },
  }
}

/**
 * The real tools, with a note of what the tests read.
 * @param {string} work
 */
export function makeListening(work) {
  const folder = join(work, 'listening')
  const notes = join(work, 'reads')
  const main = join(work, 'vitest-process')
  const real = (/** @type {string} */ name) => resolve('node_modules/.bin', name)
  makeModules(folder, {
    ...Object.fromEntries(['tsc', 'eslint', 'depcruise', 'knip'].map((name) => [name, `#!/bin/sh\nexec '${real(name)}' "$@"\n`])),
    vitest: `#!/bin/sh\necho $$ > '${main}'\nPROVE_READS='${notes}' NODE_OPTIONS='--import=${new URL('reads.mjs', import.meta.url).href}' exec '${real('vitest')}' "$@"\n`,
  })
  return {
    folder,
    /** @param {string} base where the tests ran @param {string} output what they said */
    read(base, output) {
      /** @type {Record<string, number>} */
      const took = {}
      for (const [, file = '', time] of output.matchAll(/^ ✓ (\S+) > .* (\d+)ms$/gm)) took[file] = (took[file] ?? 0) + Number(time)
      const vitest = readFileSync(main, 'utf8').trim()
      const lines = readFileSync(notes, 'utf8').trim().split('\n').map((text) => {
        const space = text.indexOf(' ')
        return { byVitest: text.slice(0, space) === vitest, file: relative(base, text.slice(space + 1)) }
      })
      const files = (/** @type {boolean} */ byVitest) => [...new Set(lines.filter((one) => one.byVitest === byVitest).map(({ file }) => file))]
      return { byTests: files(false), byVitest: files(true), took }
    },
  }
}

/**
 * @param {string} work
 * @param {string} base an untouched copy that has passed
 * @param {import('./tests.mjs').Reads} reads what the tests read there
 */
export function loadTools(work, base, reads) {
  const standIns = join(work, 'stand-ins')
  makeModules(standIns, Object.fromEntries(['tsc', 'eslint', 'depcruise', 'knip', 'vitest'].map((name) => [name, standIn])))
  const typed = start(new URL('typed.mjs', import.meta.url), [base, ...folders])
  const rest = start(new URL('rest.mjs', import.meta.url), [])
  return {
    standIns,
    /** @param {string} copy @param {readonly string[]} names the changed files */
    async answer(copy, names) {
      const answers = await Promise.all([typed.ask({ copy, names }), rest.ask({ copy }), rest.ask({ copy, names, base, reads })])
      giveAnswers(copy, answers.flat())
    },
    stop() {
      typed.stop()
      rest.stop()
    },
  }
}
