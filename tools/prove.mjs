// Breaks every guardrail on purpose, one at a time, in a temporary copy, and checks that `npm run check` catches it.
import { execFileSync, spawnSync } from 'node:child_process'
import { appendFileSync, cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/**
 * `add` appends to a file, making it if needed. `says` is what the output must contain: the message of the
 * rule that should catch the break, and its advice. `failing` is the exact list of checks that must fail.
 * @typedef {{ name: string, add: Record<string, string>, says: string[], failing: string[] }} Break
 */

const fix = {
  types: 'Make the code match the types.',
  lint: 'Follow the advice in each message above.',
  boundaries: 'Move the code to the folder that is allowed to use it.',
  unused: 'Delete what is listed, or use it.',
  tests: 'Fix the code, not the expected answer.',
  rules: 'Copy the newer of CLAUDE.md and AGENTS.md over the other.',
}
const castAdvice = 'Casts hide mistakes. Let TypeScript work the type out'
const core = 'src/core/types.ts'
const live = 'src/live/index.ts'
const view = 'src/view/index.ts'
const energy = `import type { Energy, SongDb } from '../core/types'\n`

/**
 * A break that only lint should catch.
 * @param {string} name
 * @param {string} file
 * @param {string} code
 * @param {string} message
 * @returns {Break}
 */
const lintOnly = (name, file, code, message) => ({
  name, add: { [file]: code }, says: [message, fix.lint], failing: ['lint'],
})

/** @type {Break[]} */
const breaks = [
  // Boundaries
  { name: '1 core imports from live, with import type', failing: ['boundaries'],
    add: { [live]: `export type FromMax = string\n`, [core]: `import type { FromMax } from '../live/index'\nexport type Leak = FromMax\n` },
    says: ['core-stands-alone', 'core is pure math and may only import from core.', fix.boundaries] },
  { name: '2 core imports from view', failing: ['boundaries'],
    add: { [view]: `export const shade = 1\n`, [core]: `import { shade } from '../view/index'\nexport const leak = shade\n` },
    says: ['core-stands-alone', 'core is pure math and may only import from core.', fix.boundaries] },
  { name: '3a view imports from live', failing: ['boundaries'],
    add: { [live]: `export type FromMax = string\n`, [view]: `import type { FromMax } from '../live/index'\nexport type Leak = FromMax\n` },
    says: ['view-uses-core-only', 'never reach into live', fix.boundaries] },
  { name: '3b live imports from view', failing: ['boundaries'],
    add: { [view]: `export type Shade = string\n`, [live]: `import type { Shade } from '../view/index'\nexport type Leak = Shade\n` },
    says: ['live-stands-alone', 'It may use types from core and nothing else.', fix.boundaries] },
  { name: '13 live imports a value from core', failing: ['boundaries'],
    add: { [core]: `export const rows = 60\n`, [live]: `import { rows } from '../core/types'\nexport const leak = rows\n` },
    says: ['live-uses-core-types-only', 'Write "import type"', fix.boundaries] },

  // What each folder's tsconfig knows
  { name: '4 core uses document', failing: ['types', 'lint'],
    add: { [core]: `export const page = () => document.title\n` },
    says: [`src/core/types.ts`, `Cannot find name 'document'`, 'Only view may use the browser.', fix.types, fix.lint] },
  { name: '5 core uses LiveAPI', failing: ['types', 'lint'],
    add: { [core]: `export const api = () => new LiveAPI()\n` },
    says: [`Cannot find name 'LiveAPI'`, 'Only live may talk to Live.', fix.types, fix.lint] },
  { name: 'view uses LiveAPI', failing: ['types', 'lint'],
    add: { [view]: `export const api = () => new LiveAPI()\n` },
    says: [`Cannot find name 'LiveAPI'`, 'Only live may talk to Live.', fix.types, fix.lint] },
  { name: 'live uses document', failing: ['types', 'lint'],
    add: { [live]: `export const page = () => document.title\n` },
    says: [`Cannot find name 'document'`, 'Only view may use the browser.', fix.types, fix.lint] },
  { name: 'live uses something newer than ES5', failing: ['types', 'lint'],
    add: { [live]: `export const found = ['a'].includes('a')\n` },
    says: [`Property 'includes' does not exist`, fix.types] },
  { name: 'core pulls in Max\'s names with a reference comment', failing: ['lint', 'boundaries'],
    add: {}, says: ['Do not use a triple slash reference', 'core-stands-alone', fix.lint, fix.boundaries] },

  // Strict settings
  { name: 'strict: a missing value is ignored', failing: ['types'],
    add: { [view]: `const name: string = null\nexport { name }\n` },
    says: [`Type 'null' is not assignable to type 'string'`, fix.types] },
  { name: 'noUncheckedIndexedAccess: a list item is assumed to exist', failing: ['types'],
    add: { [view]: `export const first = (list: readonly string[]): string => list[0]\n` },
    says: [`Type 'string | undefined' is not assignable to type 'string'`, fix.types] },
  { name: 'noUnusedLocals', failing: ['types', 'lint'],
    add: { [view]: `const leftover = 1\n` },
    says: [`'leftover' is declared but its value is never read`, fix.types] },
  { name: 'noUnusedParameters', failing: ['types', 'lint'],
    add: { [view]: `export const same = (leftover: number) => 1\n` },
    says: [`'leftover' is declared but its value is never read`, fix.types] },

  // Levels
  lintOnly('6a decibels are added and then turned into energy', view,
    `${energy}export const sum = (make: (n: number) => Energy, a: SongDb, b: SongDb) => make(a + b)\n`, 'Do not add song dB values. Add Energy instead'),
  lintOnly('6b LUFS added with +=', view,
    `import type { Lufs } from '../core/types'\nexport const sum = (total: number, b: Lufs) => { total += b; return total }\n`, 'Do not add LUFS values. Add Energy instead'),
  lintOnly('6c gain added to energy', view,
    `import type { Energy, Gain } from '../core/types'\nexport const sum = (a: Energy, b: Gain) => a + b\n`, 'Do not add gain values. Add Energy instead'),

  // Unused and untyped code
  { name: '7 an export nobody uses, in a file that is used', failing: ['unused code'],
    add: { 'src/view/probe.ts': `export const used = 1\nexport const spare = 2\n`, [view]: `import { used } from './probe'\nexport const one = used\n` },
    says: ['Unused exports (1)', 'spare', fix.unused] },
  { name: 'a file nobody imports', failing: ['unused code'],
    add: { 'src/view/probe.ts': `export const spare = 2\n` },
    says: ['Unused files (1)', 'src/view/probe.ts', fix.unused] },
  lintOnly('8a a value typed any', view, `export const loose = (x: any) => typeof x\n`, 'Unexpected any'),
  lintOnly('8b an any that nobody wrote down', view, `export const loose = (text: string): string => JSON.parse(text)\n`, 'Unsafe return of a value of type `any`'),

  // Switched-off errors. Each hides a real mistake, or would if it worked.
  { name: '9a eslint-disable', failing: ['lint'],
    add: { [view]: `// eslint-disable-next-line @typescript-eslint/no-explicit-any\nexport const loose = (x: any) => typeof x\n` },
    says: ['Unexpected any', 'Delete "eslint-disable-next-line"', fix.lint] },
  lintOnly('9b @ts-ignore', view, `// @ts-ignore\nexport const n: number = 'x'\n`, 'Delete "@ts-ignore" and fix what it hides.'),
  lintOnly('9c @ts-expect-error', view, `// @ts-expect-error\nexport const n: number = 'x'\n`, 'Delete "@ts-expect-error" and fix what it hides.'),
  { name: '9d @ts-nocheck', add: {}, says: ['Delete "@ts-nocheck" and fix what it hides.', fix.lint], failing: ['lint'] },
  ...['@public', '@beta', '@alias'].map((tag, i) => lintOnly(`9${'efg'.charAt(i)} ${tag}`, view,
    `/** ${tag} */\nexport const n = 1\n`, `Delete "${tag}" and fix what it hides.`)),

  // Casts and empty promises
  lintOnly('10a as', core, `export const e = (n: number) => n as Energy\n`, castAdvice),
  lintOnly('10b <Type>value', core, `export const e = (n: number) => <Energy>n\n`, castAdvice),
  lintOnly('10c !', core, `export const e = (n: number | undefined) => n!\n`, castAdvice),
  lintOnly('10d x is Type', core, `export const e = (n: number): n is Energy => n >= 0\n`, castAdvice),
  lintOnly('10e let x!: Type', core, `export const e = () => { let n!: Energy; return n }\n`, castAdvice),
  { name: '10f a cast in a file with another ending', failing: ['lint', 'unused code'],
    add: { 'src/core/probe.mts': `import type { Energy } from './types'\nexport const e = (n: number) => n as Energy\n` },
    says: [castAdvice, 'Unused files (1)', fix.lint, fix.unused] },
  lintOnly('declare function', core, `export declare function mix(): Energy\n`, 'A function that is declared but not written'),
  lintOnly('declare const', core, `export declare const loudest: Energy\n`, 'This says a value exists without making it.'),

  // Writing to Live
  lintOnly('11a .set', live, `export const go = () => { new LiveAPI().set('tempo', 90) }\n`, 'Remove ".set" and read with ".get"'),
  lintOnly('11b .call(\'create_scene\')', live, `export const go = () => { new LiveAPI().call('create_scene', 0) }\n`, `Only .call('str_for_value', ...) is allowed`),
  lintOnly('11c live.remote~', live, `export const box = 'live.remote~'\n`, 'Remove "live.remote~"'),
  lintOnly('11d [\'set\']', live, `export const go = () => { new LiveAPI()['set']('tempo', 90) }\n`, 'Remove ".set" and read with ".get"'),
  lintOnly('11e .call handed on', live, `export const go = (api: LiveAPI) => { const change = api.call; return typeof change }\n`, `Only .call('str_for_value', ...) is allowed`),
  lintOnly('11f { set } taken out of LiveAPI', live, `export const go = (api: LiveAPI) => { const { set } = api; return typeof set }\n`, 'Remove ".set" and read with ".get"'),
  { name: '11g a member name worked out while running', failing: ['types', 'lint'],
    add: { [live]: `export const go = (api: LiveAPI, name: string) => typeof api[name]\n` },
    says: ['Write the name of the LiveAPI member out', fix.lint] },

  // The clock and chance
  lintOnly('14a core reads the clock', core, `export const now = () => Date.now()\n`, 'core never reads a clock.'),
  { name: '14b core reads performance', failing: ['types', 'lint'],
    add: { [core]: `export const now = () => performance.now()\n` }, says: ['core never reads a clock.', fix.lint] },
  lintOnly('14c core uses Math.random', core, `export const dice = () => Math.random()\n`, 'The same messages must always give the same picture.'),
  lintOnly('14d core goes round through globalThis', core, `export const now = () => globalThis.Date.now()\n`, 'core uses no globals from outside.'),

  // The rest
  { name: '12 CLAUDE.md and AGENTS.md differ', failing: ['same rules'],
    add: { 'AGENTS.md': 'One more line.\n' }, says: ['CLAUDE.md and AGENTS.md differ.', fix.rules] },
  { name: 'a test fails', failing: ['tests'],
    add: { 'tests/known-answers.test.ts': `test('two', () => { if (Math.max(1, 2) === 2) throw new Error('caught') })\n` },
    says: ['Error: caught', fix.tests] },
  { name: 'a leftover test.only', failing: ['tests'],
    add: { 'tests/known-answers.test.ts': `test.only('one', () => {})\n` },
    says: ['Unexpected .only modifier', fix.tests] },
]

// These comments only work on the first line, so they go before what is there.
/** @type {Record<string, [file: string, text: string]>} */
const onTop = {
  'core pulls in Max\'s names with a reference comment': [core, '/// <reference types="maxmsp" />\n'],
  '9d @ts-nocheck': [view, `// @ts-nocheck\nexport const n: number = 'x'\n`],
}

// What the rules must still allow. Otherwise a rule that refuses everything would look like it works.
const allowed = {
  [live]: `import type { FromLive } from '../core/types'
export type Message = FromLive
export const level = (api: LiveAPI) => typeof api.call('str_for_value', 0.5)
export const tempo = (api: LiveAPI) => typeof api.get('tempo')
`,
  [view]: `import type { Energy, SongDb } from '../core/types'
export const names = ['Whole song', 'Loop'] as const
export const total = (a: Energy, b: Energy) => a + b
export const difference = (a: SongDb, b: SongDb) => a - b
export const title = () => document.title + String(Date.now())
`,
  'src/core/make.ts': `import type { Energy } from './types'\nexport const energy = (n: number) => n as Energy\n`,
  [core]: `export { energy } from './make'\n`,
}

const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8' })
  .trim().split('\n').filter((file) => !/\.(?:png|flac|wav)$/.test(file))

/**
 * @param {Record<string, string>} add
 * @param {[file: string, text: string]} [top]
 */
function checkCopy(add, top) {
  const copy = mkdtempSync(join(tmpdir(), 'panner-prove-'))
  try {
    for (const file of files) cpSync(file, join(copy, file))
    symlinkSync(join(process.cwd(), 'node_modules'), join(copy, 'node_modules'))
    for (const [file, text] of Object.entries(add)) appendFileSync(join(copy, file), text)
    if (top) writeFileSync(join(copy, top[0]), top[1] + readFileSync(join(copy, top[0]), 'utf8'))
    const { status, stdout, stderr } = spawnSync('npm', ['run', 'check'], { cwd: copy, encoding: 'utf8', env: { ...process.env, NO_COLOR: '1' } })
    // The boundary report wraps long lines, so compare with every gap as one space.
    const output = stdout + stderr
    const flat = output.replace(/\s+/g, ' ')
    return { status, output, flat, failing: [...output.matchAll(/^== (.+): FAILED$/gm)].map((match) => match[1]) }
  } finally {
    rmSync(copy, { recursive: true, force: true })
  }
}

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

for (const [name, add] of /** @type {const} */ ([['the untouched copy', {}], ['what the rules must allow', allowed]])) {
  const { status, output } = checkCopy(add)
  report(name, status === 0 ? [] : ['It should pass.'], 'passes', output)
}
if (wrong > 0) {
  console.log('\nStopped: nothing below would mean anything.')
  process.exit(1)
}

// `npm run prove -- cast` runs only the breaks whose name contains "cast".
const only = process.argv[2] ?? ''
const chosen = breaks.filter(({ name }) => name.includes(only))
if (chosen.length === 0) {
  console.log(`\nNo break is called "${only}".`)
  process.exit(1)
}
for (const { name, add, says, failing } of chosen) {
  const result = checkCopy(add, onTop[name])
  const problems = says.filter((text) => !result.flat.includes(text)).map((text) => `Not in the output: ${text}`)
  if (result.status === 0) problems.push('npm run check passed.')
  if (result.failing.join() !== failing.join()) problems.push(`Should fail: ${failing.join(', ')}. Failed: ${result.failing.join(', ')}.`)
  report(name, problems, `caught by ${failing.join(' and ')}`, result.output)
}

console.log(wrong === 0 ? `\nAll ${chosen.length} breaks were caught.` : `\n${wrong} of ${chosen.length} breaks were not caught as expected.`)
process.exitCode = wrong === 0 ? 0 : 1
