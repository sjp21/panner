// Tests the tests: makes small breaks in core, one at a time, and checks that a test notices each one.
// Takes about ten minutes, so it runs on GitHub when core or its tests change, and not before a push.
// `npm run mutate -- src/core/sound.ts` breaks only that file.
import { Stryker } from '@stryker-mutator/core'
import { appendFileSync, globSync, readFileSync } from 'node:fs'
import { relative } from 'node:path'
import { harmless } from './harmless-breaks.mjs'
import { judge } from './judge-breaks.mjs'

/** @typedef {{ line: number, column: number }} Position */

/**
 * The code between two positions. Stryker counts lines and columns from 1.
 * @param {string[]} lines
 * @param {Position} start
 * @param {Position} end
 * @returns {string}
 */
function between(lines, start, end) {
  const rows = lines.slice(start.line - 1, end.line)
  const last = rows.length - 1
  return rows.map((text, i) => text.slice(i === 0 ? start.column - 1 : 0, i === last ? end.column - 1 : undefined)).join('\n')
}

const only = process.argv.slice(2)
const files = only.length > 0 ? only : globSync('src/core/**/*.{ts,tsx,mts,cts}')
/** @type {Awaited<ReturnType<Stryker['runMutationTest']>>} */
const results = []
// One file at a time, because Stryker slows down every file it is given, for each break in any of them.
// `related` is off in stryker.config.json, so a file that no test uses counts as missed instead of stopping the run.
for (const file of files) results.push(...await new Stryker({ mutate: [file] }).runMutationTest())

/** @param {string[]} statuses */
const withStatus = (...statuses) => results.filter(({ status }) => statuses.includes(status))
// A timeout means the break made the code run forever, which the tests noticed. The time allowed in
// stryker.config.json is long, so that a break which only makes the code slower does not count.
const caught = withStatus('Killed', 'Timeout').length
const missed = withStatus('Survived', 'NoCoverage').map(({ fileName, location: { start, end }, replacement }) => {
  const lines = readFileSync(fileName, 'utf8').split('\n')
  return {
    file: relative(process.cwd(), fileName), line: (lines[start.line - 1] ?? '').trim(),
    code: between(lines, start, end), became: replacement ?? '',
  }
})

const { ok, report } = judge(caught, missed, only.length > 0 ? harmless.filter(({ file }) => only.includes(file)) : harmless)
const uncounted = `Not counted: ${withStatus('CompileError').length} breaks the types refused, and ${withStatus('RuntimeError').length} that stopped core from loading at all.`
console.log(`\n${report}\n${uncounted}`)
// Shows the same on the check's page on GitHub.
const page = process.env['GITHUB_STEP_SUMMARY'] ?? ''
if (page !== '') appendFileSync(page, `\`\`\`\n${report}\n${uncounted}\n\`\`\`\n`)
process.exitCode = ok ? 0 : 1
