// Counts the work that core does for a few pictures, and fails when it is more than what tools/work.json holds. It counts,
// and keeps no time, so the answer is the same on a busy computer. After a change that is worth its extra work: npm run work -- --save
import { Session } from 'node:inspector'
import { readFile, writeFile } from 'node:fs/promises'
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import { build } from 'esbuild'

/** @typedef {{ steps: number, bytes: number }} Work `steps` is how often each piece of code ran, all added up. `bytes` is the size of the new lists of numbers, which hold sound. */

const saved = 'tools/work.json'
const spare = 1.1

// The code is run from its own text. Without a name, a crash prints all of that text, and a pipe cuts it off. The night run
// caught that with "trick: some results change for whoever loads it" in tools/prove/breaks.mjs.
const bundle = 'tests/work.js'
const { outputFiles: [file] } = await build({ entryPoints: ['tests/work.ts'], bundle: true, write: false, format: 'esm', logLevel: 'error', footer: { js: `//# sourceURL=${bundle}` } })
const address = `data:text/javascript;base64,${Buffer.from(file?.contents ?? '').toString('base64')}`

let bytes = 0
for (const name of /** @type {const} */ (['Float64Array', 'Float32Array'])) {
  Object.assign(globalThis, { [name]: new Proxy(globalThis[name], {
    construct(kind, values, as) {
      /** @type {unknown} */
      const made = Reflect.construct(kind, values, as)
      if (!ArrayBuffer.isView(made)) throw new Error('This is not a list of numbers.')
      bytes += made.byteLength
      return made
    },
  }) })
}
// The code that V8 makes quicker on the way leaves out some of the counting, and when it does that depends on the computer.
setFlagsFromString('--no-opt')
setFlagsFromString('--expose-gc')
/** @type {unknown} */
const gc = runInNewContext('gc')
const cleanUp = /** @type {() => void} */ (gc)

const session = new Session()
session.connect()
session.post('Profiler.enable')
// V8 counts every piece of code, however often it runs: https://chromedevtools.github.io/devtools-protocol/v8/Profiler/
session.post('Profiler.startPreciseCoverage', { callCount: true, detailed: true })
/** Since the last time it was asked. */
function steps() {
  let sum = 0
  session.post('Profiler.takePreciseCoverage', (error, { result }) => {
    if (error) throw error
    for (const { url, functions } of result) if (url === bundle) for (const { ranges } of functions) for (const { count } of ranges) sum += count
  })
  return sum
}
// The second time waits for what the first one is still letting go.
const inMemory = () => { cleanUp(); cleanUp(); return process.memoryUsage().arrayBuffers }

/** @param {() => () => void} job @returns {Work} */
function workOf(job) {
  const work = job()
  steps()
  bytes = 0
  work()
  return { steps: steps(), bytes }
}

/** @type {unknown} */
const loaded = await import(address)
const { jobs, afterSolos } = /** @type {typeof import('../tests/work')} */ (loaded)
// This goes first, while nothing else is in memory.
const before = inMemory()
const model = afterSolos()
/** @type {Record<string, number>} */
const found = { 'bytes in memory after five solos': inMemory() - before }
if (!model) throw new Error('There is no song.')
for (const [name, job] of Object.entries(jobs)) for (const [what, count] of Object.entries(workOf(job))) found[`${what} for ${name}`] = count

if (process.argv.includes('--save')) await writeFile(saved, `${JSON.stringify(found, null, 1)}\n`)
/** @type {unknown} */
const read = JSON.parse(await readFile(saved, 'utf8'))
const allowed = /** @type {Record<string, number>} */ (read)
for (const name of new Set([...Object.keys(found), ...Object.keys(allowed)])) {
  const [is, was] = [found[name], allowed[name]]
  if (is !== undefined && was !== undefined && is <= was * spare) continue
  console.log(is === undefined || was === undefined ? `Only in ${was === undefined ? 'tests/work.ts' : saved}: ${name}` : `${name}: ${is}, and that was ${was}. This is ${(is / was).toFixed(2)} times as much.`)
  process.exitCode = 1
}
