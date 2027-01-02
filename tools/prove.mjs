// Breaks every guardrail on purpose, one at a time, in a temporary copy, and checks that `npm run check` catches it.
import { execFileSync, spawn } from 'node:child_process'
import { appendFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { availableParallelism, tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { allowed, breaks, onTop, tricks } from './prove/breaks.mjs'
import { differences } from './prove/differences.mjs'
import { limit } from './prove/limit.mjs'
import { blind, breakThePage, mistakes } from './prove/page.mjs'
import { planted, saidAbout, withPlanted } from './prove/planted.mjs'
import { loadTools, makeListening } from './prove/tools.mjs'

/** @typedef {import('./prove/breaks.mjs').Break} Break */

// `npm run prove -- cast` runs only the breaks whose name contains "cast". `npm run prove -- --part 2/8` runs the
// second of eight equal shares. `npm run prove -- --compare` also starts the real tools again for every break, which
// takes over an hour, and checks that the loaded ones give the same answers. GitHub runs that at night, and nothing on a push.
const { values: { part, compare }, positionals: [only = ''] } = parseArgs({ options: { part: { type: 'string', default: '1/1' }, compare: { type: 'boolean' } }, allowPositionals: true })
const [share = 0, shares = 0] = part.split('/').map(Number)
/** @type {(Break | { name: string, add: Record<string, string> })[]} */
const all = [...breaks, ...planted, ...(compare ? tricks : [])]
const chosen = all.filter((item, i) => item.name.includes(only) && i % shares === share - 1)
// The first share has all of them. They always start the real browser tests, so there is nothing to compare.
const wrongPages = share !== 1 ? [] : mistakes.filter(({ name }) => name.includes(only))
if (chosen.length === 0 && wrongPages.length === 0) {
  console.log(`\nNo break is called "${only}" in part ${part}.`)
  process.exit(1)
}

const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8' })
  .trim().split('\n').filter((file) => !/\.(?:png|flac|wav)$/.test(file))
const work = realpathSync(mkdtempSync(join(tmpdir(), 'panner-prove-')))
/** @type {Set<import('node:child_process').ChildProcess>} */
const running = new Set()
process.on('exit', () => {
  for (const { pid } of running) if (pid) process.kill(-pid, 'SIGKILL')
  rmSync(work, { recursive: true, force: true, maxRetries: 10 })
})
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => { process.exit(1) })
let copies = 0

/**
 * A clean copy with one mistake in it.
 * @param {Record<string, string>} add
 * @param {[file: string, text: string]} [top]
 * @param {string} [tools] the node_modules to use, if any
 */
function makeCopy(add, top, tools) {
  const copy = join(work, `copy-${copies++}`)
  for (const file of files) cpSync(file, join(copy, file))
  if (tools) symlinkSync(tools, join(copy, 'node_modules'))
  for (const [file, text] of Object.entries(add)) {
    mkdirSync(dirname(join(copy, file)), { recursive: true })
    appendFileSync(join(copy, file), text)
  }
  if (top) writeFileSync(join(copy, top[0]), top[1] + readFileSync(join(copy, top[0]), 'utf8'))
  return { copy, names: [...new Set([...Object.keys(add), ...(top ? [top[0]] : [])])] }
}

/** @typedef {{ status: number | null, output: string, flat: string, failing: (string | undefined)[] }} Result */
/** Runs the real command. @param {string} copy @returns {Promise<Result>} */
const check = (copy) => new Promise((resolve, reject) => {
  // In a group of its own, so that stopping early stops everything it started.
  const child = spawn('npm', ['run', 'check'], { cwd: copy, env: { ...process.env, NO_COLOR: '1' }, detached: true })
  running.add(child)
  let output = ''
  for (const stream of [child.stdout, child.stderr]) stream.setEncoding('utf8').on('data', (chunk) => { output += String(chunk) })
  child.on('error', reject)
  child.on('close', (status) => {
    running.delete(child)
    // The boundary report wraps long lines, so compare with every gap as one space.
    resolve({ status, output, flat: output.replace(/\s+/g, ' '), failing: [...output.matchAll(/^== (.+): FAILED$/gm)].map((match) => match[1]) })
  })
})

let wrong = 0
/**
 * @param {string} name
 * @param {string[]} problems
 * @param {string} good
 * @param {string} output
 */
function report(name, problems, good, output) {
  if (problems.length === 0) {
    console.log(`ok     ${name}  ->  ${good}`)
    return
  }
  wrong++
  console.log(`WRONG  ${name}\n       ${problems.join('\n       ')}\n${output}`)
}

const stopIfWrong = async () => {
  if (wrong === 0) return
  // Leaving at once would cut off a long report, and with it the name of the test that failed:
  // https://nodejs.org/api/process.html#processexitcode
  await new Promise((done) => { process.stdout.write('\nStopped: nothing below would mean anything.\n', done) })
  process.exit(1)
}

// The real tools check the untouched copy. After that, loaded ones work out only what each mistake changes. They wait until
// it is done, because its tests have time limits.
const listening = makeListening(work)
const { copy: clean } = makeCopy({}, undefined, listening.folder)
const untouched = await check(clean)
report('the untouched copy', untouched.status === 0 ? [] : ['It should pass.'], 'passes', untouched.output)
await stopIfWrong()
const reads = listening.read(clean, untouched.output)
const readAsText = reads.byTests.filter((file) => /^src\/.+\.ts$|^tests\/.+\.test\.ts$/.test(file))
report('no test reads our code as text', readAsText.length === 0 ? [] : [
  `Read by a test: ${readAsText.join(', ')}`,
  'Any mistake in these repeats every test that reads a file, which can take GitHub longer than it has. Import the code, or check this outside the tests.',
], 'so a mistake repeats only the tests that use that code', '')
await stopIfWrong()
const tools = loadTools(work, clean, reads)
const inTurn = limit(availableParallelism())
// The real tools keep three to four processors busy, so more at once is no faster, and tests with a time limit run out of it.
const inTurnForReal = limit(Math.ceil(availableParallelism() / 4))

// A change to the settings or the tools can change anything, so that needs the real tools. Code in another agent's worktree cannot.
const canBeLoaded = (/** @type {readonly string[]} */ names) => names.every((name) => /^(?:\.claude\/worktrees\/[^/]+\/)?(?:src|tests|browser)\/(?!.*\.config\.).+\.m?ts$|\.md$/.test(name))

/** Runs the real command, with answers from the loaded tools, or with the real tools. @param {boolean} real @param {Record<string, string>} add @param {[file: string, text: string]} [top] */
async function checkCopy(real, add, top) {
  const { copy, names } = makeCopy(add, top)
  const loaded = !real && canBeLoaded(names)
  symlinkSync(loaded ? tools.standIns : resolve('node_modules'), join(copy, 'node_modules'))
  if (loaded) await tools.answer(copy, names)
  const result = await (loaded ? inTurn : inTurnForReal)(() => check(copy))
  for (const place of [copy, `${copy}.answers`]) rmSync(place, { recursive: true, force: true })
  return result
}

/** @param {Break} item @param {Result} result */
function problemsOf({ says, failing, each = [] }, result) {
  const problems = says.filter((text) => !result.flat.includes(text)).map((text) => `Not in the output: ${text}`)
  problems.push(...each.filter(([file, text]) => !saidAbout(result.output, file).includes(text)).map(([file, text]) => `Not said about ${file}: ${text}`))
  if (result.status === 0) problems.push('npm run check passed.')
  if (result.failing.join() !== failing.join()) problems.push(`Should fail: ${failing.join(', ')}. Failed: ${result.failing.join(', ')}.`)
  return problems
}
/** When a tool breaks down, that is reported with the break it happened at. @param {Parameters<typeof checkCopy>} given */
const safely = (...given) => checkCopy(...given).catch((/** @type {unknown} */ error) => {
  const output = error instanceof Error ? error.stack ?? error.message : String(error)
  return /** @type {Result} */ ({ status: null, output, flat: output, failing: [] })
})
// When comparing, the loaded tools still get every break, because `npm run prove` gives them every break too.
const permitted = safely(false, withPlanted(allowed))
const tried = compare ? all : chosen
/** @type {Map<(typeof all)[number], Promise<Result>>} */
const results = new Map()
for (const item of tried.filter(({ add }) => canBeLoaded(Object.keys(add)))) results.set(item, safely(false, item.add, onTop[item.name]))
// The real tools wait until the loaded ones are done, because the tests have time limits.
const loadedDone = Promise.all(results.values())
for (const item of tried.filter((item) => !results.has(item))) results.set(item, loadedDone.then(() => safely(false, item.add, onTop[item.name])))

const { status, output } = await permitted
report('what the rules must allow', status === 0 ? [] : ['It should pass.'], 'passes', output)
await stopIfWrong()

const bare = await check(makeCopy({}).copy)
report('the tools are not installed', [
  ...(bare.status === 0 ? ['npm run check passed.'] : []),
  ...(bare.flat.includes('Run `npm ci`, then try again.') ? [] : ['Not in the output: Run `npm ci`, then try again.']),
  ...(bare.failing.length > 0 ? [`No check should run. Failed: ${bare.failing.join(', ')}.`] : []),
], 'says to install them', bare.output)

if (compare) await Promise.all(results.values())
/** @type {(Promise<Result> | undefined)[]} */
const realResults = compare ? [safely(true, withPlanted(allowed)), ...chosen.map(({ name, add }) => safely(true, add, onTop[name]))] : []
const realPermitted = await realResults.shift()
if (realPermitted) report('what the rules must allow, with the real tools', differences(realPermitted, await permitted), 'the same', realPermitted.output)

for (const [i, item] of chosen.entries()) {
  const [result, realResult] = [await results.get(item), await realResults[i]]
  if (!result) throw new Error(`${item.name} did not run`)
  const problems = [...('failing' in item ? problemsOf(item, result) : []), ...(realResult ? differences(realResult, result) : [])]
  report(item.name, problems, [...('failing' in item ? [`caught by ${item.failing.join(' and ')}`] : []), ...(realResult ? ['the same with the real tools'] : [])].join(', '), result.output)
}
tools.stop()

// After the rest, because the browser tests have time limits.
const pages = await breakThePage(wrongPages, () => makeCopy({}, undefined, resolve('node_modules')).copy, (copy) => { rmSync(copy, { recursive: true, force: true }) })
for (const { name, by, problems } of pages) report(`on the page: ${name}`, problems, `noticed by ${by.length === 1 ? by[0] : `${by.length} browser tests`}`, by.join('\n'))
// One mistake alone cannot show this.
if (wrongPages.length === mistakes.length) {
  const tests = pages[0]?.tests ?? []
  const missed = blind(tests, pages.map(({ by }) => by))
  report('every browser test notices something', missed.map((test) => `Notices none of the mistakes on the page: ${test}. Let it check more, or add the mistake it is there for to tools/prove/page.mjs.`), `all ${tests.length} do`, '')
}

const andPages = pages.length > 0 ? ` All ${pages.length} mistakes on the page were noticed.` : ''
console.log(wrong === 0 ? `\n${compare ? `The loaded tools and the real ones agree on all ${chosen.length} breaks` : `All ${chosen.length} breaks were caught`}, of ${all.length} in total.${andPages}` : `\n${wrong} of the results above are wrong.`)
process.exitCode = wrong === 0 ? 0 : 1
