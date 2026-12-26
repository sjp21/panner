// Tests the tests: makes small breaks in core, one at a time, and checks that a test notices each one.
// It runs on GitHub when core or its tests change, and not before a push.
// `npm run mutate -- src/core/sound.ts` breaks only that file.
// Stryker decides what to break. Trying the breaks is done in tools/breaks, because Stryker starts Vitest again for
// each one, which takes far longer than the tests.
import { Instrumenter } from '@stryker-mutator/instrumenter'
import { appendFileSync, existsSync, globSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { relative, resolve } from 'node:path'
import { startWorkers } from './breaks/workers.mjs'
import { harmless } from './harmless-breaks.mjs'
import { judge } from './judge-breaks.mjs'

const only = process.argv.slice(2)
/** @param {string} pattern */
const find = (pattern) => globSync(pattern).map((file) => resolve(file)).sort()
const core = find('src/core/**/*.{ts,tsx,mts,cts}')
const workers = startWorkers(availableParallelism(), core, find('tests/**/*.test.ts'))

const texts = new Map(core.map((file) => [file, readFileSync(file, 'utf8')]))
const files = only.length > 0 ? only.map((file) => resolve(file)) : core
const nothing = () => undefined
const no = () => false
const quiet = {
  isTraceEnabled: no, isDebugEnabled: no, isInfoEnabled: no, isWarnEnabled: no, isErrorEnabled: no, isFatalEnabled: no,
  trace: nothing, debug: nothing, info: nothing, warn: nothing, error: nothing, fatal: nothing,
}
const { mutants } = await new Instrumenter(quiet).instrument(
  files.map((name) => ({ name, content: texts.get(name) ?? '', mutate: true })),
  { plugins: null, legacyDecorators: false, excludedMutations: [], ignorers: [] },
)
const breaks = mutants.map(({ id, fileName: file, location, replacement }) => {
  const text = texts.get(file) ?? ''
  const lines = text.split('\n')
  const [start, end] = [location.start, location.end].map(({ line, column }) => lines.slice(0, line).join('\n').length + (line > 0 ? 1 : 0) + column)
  if (start === undefined || end === undefined) throw new Error(`${file}: this break has no place`)
  const what = { file: relative(process.cwd(), file), line: (lines[location.start.line] ?? '').trim(), code: text.slice(start, end), became: replacement }
  return { id, file, start, end, text: replacement, what, name: JSON.stringify(Object.values(what)) }
})

// Which test caught each break last time, so that it can go first. It only saves time: when that test does not notice
// the break, or this file is lost, all the others are tried as well.
const memory = 'reports/caught-by.json'
/** @type {Map<string, string>} */
const caughtBy = new Map(existsSync(memory) ? /** @type {[string, string][]} */ (JSON.parse(readFileSync(memory, 'utf8'))) : [])
const outcomes = await workers.tryAll(
  breaks.map(({ id, file, start, end, text }) => ({ id, file, start, end, text })),
  new Map(breaks.flatMap(({ id, name }) => { const by = caughtBy.get(name); return by === undefined ? [] : [[id, by]] })),
)
mkdirSync('reports', { recursive: true })
writeFileSync(memory, JSON.stringify(breaks.flatMap(({ id, name }) => { const by = outcomes.get(id)?.by; return by === undefined ? [] : [[name, by]] })))

/** @param {readonly import('./breaks/worker.mjs').Verdict[]} wanted */
const withVerdict = (...wanted) => breaks.filter(({ id }) => wanted.some((verdict) => outcomes.get(id)?.verdict === verdict))
// A loop that never ends counts as caught, because the tests would never finish.
const caught = withVerdict('caught', 'endless').length
const missed = withVerdict('missed').map(({ what }) => what)

const { ok, report } = judge(caught, missed, only.length > 0 ? harmless.filter(({ file }) => only.includes(file)) : harmless)
const uncounted = `Not counted: ${withVerdict('refused by types').length} breaks the types refused, and ${withVerdict('does not load').length} that stopped core from loading at all.`
console.log(`\n${report}\n${uncounted}`)
// Shows the same on the check's page on GitHub.
const page = process.env['GITHUB_STEP_SUMMARY'] ?? ''
if (page !== '') appendFileSync(page, `\`\`\`\n${report}\n${uncounted}\n\`\`\`\n`)
process.exitCode = ok ? 0 : 1
