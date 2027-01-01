// Answers `depcruise`, `knip` and `vitest run` for a copy of the project. It starts each of them in the copy the way its own
// command does, again and again in one process, because loading them takes much longer than what they do.
import { pathToFileURL } from 'node:url'
import { startVitest } from 'vitest/node'
import { knowTests } from './tests.mjs'

/** @typedef {import('./typed.mjs').Answer} Answer */

const packages = `${process.cwd()}/node_modules`
/** @type {unknown} */
const loaded = await import(pathToFileURL(`${packages}/dependency-cruiser/src/cli/index.mjs`).href)
const { default: depcruise } = /** @type {{ default: (what: readonly string[], options: object) => Promise<number> }} */ (loaded)

/** Runs something and keeps what it prints. @param {string} command @param {() => Promise<unknown>} run @returns {Promise<Answer>} */
async function listen(command, run) {
  const real = [process.stdout, process.stderr].map((stream) => /** @type {const} */ ([stream, stream.write.bind(stream)]))
  let output = ''
  for (const [stream] of real) {
    stream.write = (/** @type {unknown} */ text, /** @type {unknown[]} */ ...rest) => {
      output += String(text)
      const last = rest.at(-1)
      if (typeof last === 'function') Reflect.apply(last, undefined, [])
      return true
    }
  }
  process.exitCode = undefined
  try {
    const code = await run()
    return { command, code: Number(code ?? process.exitCode ?? 0), output }
  } finally {
    process.exitCode = undefined
    for (const [stream, write] of real) stream.write = write
  }
}

let runs = 0
async function code() {
  const boundaries = await listen('depcruise src tests browser --config .dependency-cruiser.mjs --output-type err-long', () => depcruise(['src', 'tests', 'browser'], { config: '.dependency-cruiser.mjs', outputType: 'err-long' }))
  process.argv.length = 2
  const unused = await listen('knip', async () => { await import(`${pathToFileURL(`${packages}/knip/dist/cli.js`).href}?run=${runs++}`) })
  // Each run adds listeners for errors that nothing catches. One run needs only its own.
  process.removeAllListeners('unhandledRejection')
  return [boundaries, unused]
}

/** @type {ReturnType<typeof knowTests> | undefined} */
let known
/** @typedef {{ copy: string, names: readonly string[], base: string, reads: import('./tests.mjs').Reads }} AboutTests */
/** @param {AboutTests} question @returns {Promise<Answer>} */
async function tests({ copy, names, base, reads }) {
  const files = (await (known ??= knowTests(base, reads)))(copy, names)
  if (files.length === 0) return { command: 'vitest run', code: 0, output: 'This cannot change what any test does.\n' }
  return listen('vitest run', async () => {
    const vitest = await startVitest('test', files, { watch: false, run: true })
    await vitest.close()
  })
}

/** @param {AboutTests | { copy: string }} question */
async function answer(question) {
  process.chdir(question.copy)
  return 'reads' in question ? [await tests(question)] : code()
}

process.on('message', (/** @type {AboutTests | { copy: string }} */ question) => {
  void answer(question).then((done) => { process.send?.({ done }) }, (/** @type {unknown} */ error) => { process.send?.({ failed: error instanceof Error ? error.stack : String(error) }) })
})
