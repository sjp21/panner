// Breaks every guardrail on purpose, one at a time, in a temporary copy, and checks that `npm run check` catches it.
import { execFileSync, spawn } from 'node:child_process'
import { appendFileSync, cpSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { availableParallelism, tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { limit, loadTools, makeListening } from './prove/tools.mjs'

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
const waitingWithCode = 'This test is marked "todo" but has code in it, which never runs'
const core = 'src/core/types.ts'
const live = 'src/live/index.ts'
const view = 'src/view/index.ts'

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

/**
 * A break inside core/types.ts that only the types should catch.
 * @param {string} name
 * @param {string} code
 * @param {string} message
 * @returns {Break}
 */
const typesOnly = (name, code, message) => ({
  name, add: { [core]: code }, says: [message, fix.types], failing: ['types'],
})

/** @type {Break[]} */
const breaks = [
  // Boundaries
  { name: '1 core imports from live, with import type', failing: ['boundaries'],
    add: { [live]: `export type FromMax = string\n`, [core]: `import type { FromMax } from '../live/index'\nvoid ((x: FromMax) => x)\n` },
    says: ['core-stands-alone', 'core is pure math and may only import from core.', fix.boundaries] },
  { name: '2 core imports from view', failing: ['boundaries'],
    add: { [view]: `export const shade = 1\n`, [core]: `import { shade } from '../view/index'\nvoid shade\n` },
    says: ['core-stands-alone', 'core is pure math and may only import from core.', fix.boundaries] },
  { name: '3a view imports from live', failing: ['boundaries'],
    add: { [live]: `export type FromMax = string\n`, [view]: `import type { FromMax } from '../live/index'\nvoid ((x: FromMax) => x)\n` },
    says: ['view-uses-core-only', 'never reach into live', fix.boundaries] },
  { name: '3b live imports from view', failing: ['boundaries'],
    add: { [view]: `export type Shade = string\n`, [live]: `import type { Shade } from '../view/index'\nvoid ((x: Shade) => x)\n` },
    says: ['live-stands-alone', 'It may use types from core and nothing else.', fix.boundaries] },
  { name: '13 live imports a value from core', failing: ['boundaries'],
    add: { [core]: `export const rows = 60\n`, [live]: `import { rows } from '../core/types'\nvoid rows\n` },
    says: ['live-uses-core-types-only', 'Write "import type"', fix.boundaries] },

  // What each folder's tsconfig knows
  { name: '4 core uses document', failing: ['types', 'lint'],
    add: { [core]: `void (() => document.title)\n` },
    says: [`src/core/types.ts`, `Cannot find name 'document'`, 'Only view may use the browser.', fix.types, fix.lint] },
  { name: '5 core uses LiveAPI', failing: ['types', 'lint'],
    add: { [core]: `void (() => new LiveAPI())\n` },
    says: [`Cannot find name 'LiveAPI'`, 'Only live may talk to Live.', fix.types, fix.lint] },
  { name: 'view uses LiveAPI', failing: ['types', 'lint'],
    add: { [view]: `void (() => new LiveAPI())\n` },
    says: [`Cannot find name 'LiveAPI'`, 'Only live may talk to Live.', fix.types, fix.lint] },
  { name: 'live uses document', failing: ['types', 'lint'],
    add: { [live]: `void (() => document.title)\n` },
    says: [`Cannot find name 'document'`, 'Only view may use the browser.', fix.types, fix.lint] },
  { name: 'live uses something newer than ES5', failing: ['types', 'lint'],
    add: { [live]: `void (['a'].includes('a'))\n` },
    says: [`Property 'includes' does not exist`, fix.types] },
  { name: 'core pulls in Max\'s names with a reference comment', failing: ['lint', 'boundaries'],
    add: {}, says: ['Do not use a triple slash reference', 'core-stands-alone', fix.lint, fix.boundaries] },

  // Strict settings
  { name: 'strict: a missing value is ignored', failing: ['types'],
    add: { [view]: `const name: string = null\nvoid name\n` },
    says: [`Type 'null' is not assignable to type 'string'`, fix.types] },
  { name: 'noUncheckedIndexedAccess: a list item is assumed to exist', failing: ['types'],
    add: { [view]: `void ((list: readonly string[]): string => list[0])\n` },
    says: [`Type 'string | undefined' is not assignable to type 'string'`, fix.types] },
  { name: 'noUnusedLocals', failing: ['types', 'lint'],
    add: { [view]: `const leftover = 1\n` },
    says: [`'leftover' is declared but its value is never read`, fix.types] },
  { name: 'noUnusedParameters', failing: ['types', 'lint'],
    add: { [view]: `void ((leftover: number) => 1)\n` },
    says: [`'leftover' is declared but its value is never read`, fix.types] },

  { name: 'mix-up: a pan setting made into a place', failing: ['types'],
    add: { 'src/core/mixer.ts': `void ((pan: Parameters<PanCurve>[0]) => place(pan))\n` },
    says: [`Argument of type 'PanSetting' is not assignable to parameter of type`, fix.types] },
  { name: 'mix-up: a gain made into energy', failing: ['types'],
    add: { 'src/core/sound.ts': `void ((amount: ReturnType<typeof import('./make').gain>) => energy(amount))\n` },
    says: [`Argument of type 'Gain' is not assignable to parameter of type`, fix.types] },

  // Levels
  { name: '6a decibels are added and then turned into energy', failing: ['types', 'lint'],
    add: { [view]: `void ((make: (n: number) => import('../core/types').Energy, a: import('../core/types').SongDb, b: import('../core/types').SongDb) => make(a + b))\n` },
    says: [`Operator '+' cannot be applied to types`, 'Got `SongDb`', fix.types] },
  { name: '6b LUFS added with +=', failing: ['types', 'lint'],
    add: { [view]: `void ((total: number, b: import('../core/types').Lufs) => { total += b; return total })\n` },
    says: [`Operator '+=' cannot be applied to types 'number' and 'Lufs'`, fix.types] },
  lintOnly('6c gain added to energy', view,
    `void ((a: import('../core/types').Energy, b: import('../core/types').Gain) => a + b)\n`, 'Do not add gain values. Add Energy instead'),

  ...['SongDb', 'Lufs'].flatMap((unit) => [
    ['const x: number = a; const y: number = b; return x + y', `Type '${unit}' is not assignable to type 'number'`],
    ['const add = (x: number, y: number) => x + y; return add(a, b)', `Argument of type '${unit}' is not assignable to parameter of type 'number'`],
    ['const all: number[] = [a, b]; return all.reduce((sum, n) => sum + n, 0)', `Type '${unit}' is not assignable to type 'number'`],
    ['return a * 1 + b * 1', 'The left-hand side of an arithmetic operation must be of type'],
  ].map(([code = '', message = '']) => ({ name: `6d ${unit} turned into plain numbers and added: ${code}`, failing: ['types'],
    add: { [view]: `void ((a: import('../core/types').${unit}, b: import('../core/types').${unit}) => { ${code} })\n` }, says: [message, fix.types] }))),

  // The mix-ups the types in INTERFACE.md exist to stop
  ...[
    ['gain used as energy', 'Gain', 'Energy'],
    ['decibels used as energy', 'SongDb', 'Energy'],
    ['a row used as a place', 'Row', 'Place'],
    ['a pan setting used as a place', 'PanSetting', 'Place'],
    ['pan applied twice', 'PlacedSound', 'RawSound'],
    ['a group used as a track', 'GroupId', 'SourceId'],
    ['a message nobody checked', 'unknown', 'FromLive'],
    ['a plain number used as energy', 'number', 'Energy'],
  ].map(([name = '', given = '', wanted = '']) => typesOnly(`mix-up: ${name}`, `void ((x: ${given}): ${wanted} => x)\n`, `Type '${given}' is not assignable to type '${wanted}'`)),
  typesOnly('mix-up: silence used as "not heard"', `void ((): Extract<Spot, { state: 'nothing heard yet' }> => ({ state: 'silent' }))\n`, `Type '"silent"' is not assignable to type '"nothing heard yet"'`),
  typesOnly('mix-up: a soloed reverb stored as the normal sound', `void ((x: SoloReverb): WholeBar => x)\n`, `Property '[whole]' is missing in type 'SoloReverb' but required in type 'WholeBar'`),
  typesOnly('mix-up: half a bar passed off as heard', `void ((pieces: readonly Piece[]): WholeBar => ({ pieces }))\n`, `Property '[whole]' is missing`),
  typesOnly('mix-up: what a group plays kept as a track', `void ((x: WholeGroupBar): WholeBar => x)\n`, `Property '[whole]' is missing`),
  { name: 'mix-up: half a bar added to the picture', failing: ['types'],
    add: { 'src/core/mixdown.ts': `void ((bar: Pick<WholeBar, 'pieces'>): ReturnType<Listened['bars']['get']> => ({ bar }))\n` },
    says: [`is not assignable to type 'Listenable'`, `Property '[wholeGroup]' is missing`, fix.types] },
  typesOnly('mix-up: a plain number instead of heard or not heard', `void ((x: number): BarState<WholeBar> => x)\n`, `Type 'number' is not assignable to type 'BarState<WholeBar>'`),

  { name: 'view looks inside what core keeps', failing: ['types'],
    add: { [view]: `void ((model: import('../core/model').Model) => typeof model.known)\n` },
    says: [`Property 'known' does not exist on type 'Model'`, fix.types] },

  // Unused and untyped code
  { name: '7 an export nobody uses, in a file that is used', failing: ['unused code'],
    add: { 'src/view/probe.ts': `export const used = 1\nexport const spare = 2\n`, [view]: `import { used } from './probe'\nvoid used\n` },
    says: ['Unused exports (1)', 'spare', fix.unused] },
  ...[view, live].map((file) => ({ name: `7b an export nobody uses, in ${file}`, failing: ['unused code'],
    add: { [file]: `export type Spare = string\n` }, says: ['Unused exported types (1)', 'Spare', fix.unused] })),
  { name: 'a file nobody imports', failing: ['unused code'],
    add: { 'src/view/probe.ts': `export const spare = 2\n` },
    says: ['Unused files (1)', 'src/view/probe.ts', fix.unused] },
  lintOnly('8a a value typed any', view, `void ((x: any) => typeof x)\n`, 'Unexpected any'),
  lintOnly('8b an any that nobody wrote down', view, `void ((text: string): string => JSON.parse(text))\n`, 'Unsafe return of a value of type `any`'),

  // Switched-off errors. Each hides a real mistake, or would if it worked.
  { name: '9a eslint-disable', failing: ['lint'],
    add: { [view]: `// eslint-disable-next-line @typescript-eslint/no-explicit-any\nvoid ((x: any) => typeof x)\n` },
    says: ['Unexpected any', 'Delete "eslint-disable-next-line"', fix.lint] },
  lintOnly('9b @ts-ignore', view, `// @ts-ignore\nconst n: number = 'x'\nvoid n\n`, 'Delete "@ts-ignore" and fix what it hides.'),
  lintOnly('9c @ts-expect-error', view, `// @ts-expect-error\nconst n: number = 'x'\nvoid n\n`, 'Delete "@ts-expect-error" and fix what it hides.'),
  { name: '9d @ts-nocheck', add: {}, says: ['Delete "@ts-nocheck" and fix what it hides.', fix.lint], failing: ['lint'] },
  ...['@public', '@beta', '@alias'].map((tag, i) => lintOnly(`9${'efg'.charAt(i)} ${tag}`, view,
    `/** ${tag} */\nexport const n = 1\n`, `Delete "${tag}" and fix what it hides.`)),
  ...['Stryker disable all', 'Stryker disable next-line EqualityOperator: harmless', 'Stryker restore all'].map((comment) => lintOnly(`9h ${comment}`, core,
    `// ${comment}\n`, `Delete "${comment.split(' ').slice(0, 2).join(' ')}" and fix what it hides.`)),

  // Casts and empty promises
  lintOnly('10a as', core, `void ((n: number) => n as Energy)\n`, castAdvice),
  lintOnly('10b <Type>value', core, `void ((n: number) => <Energy>n)\n`, castAdvice),
  lintOnly('10c !', core, `void ((n: number | undefined) => n!)\n`, castAdvice),
  lintOnly('10d x is Type', core, `void ((n: number): n is Energy => n >= 0)\n`, castAdvice),
  lintOnly('10e let x!: Type', core, `void (() => { let n!: Energy; return n })\n`, castAdvice),
  { name: '10f a cast in a file with another ending', failing: ['lint', 'unused code'],
    add: { 'src/core/probe.mts': `import type { Energy } from './types'\nvoid ((n: number) => n as Energy)\n` },
    says: [castAdvice, 'Unused files (1)', fix.lint, fix.unused] },
  lintOnly('declare function', core, `declare function mix(): Energy\nvoid mix\n`, 'A function that is declared but not written'),
  lintOnly('declare const', core, `declare const loudest: Energy\nvoid loudest\n`, 'This says a value exists without making it.'),

  // Writing to Live
  lintOnly('11a .set', live, `void (() => { new LiveAPI().set('tempo', 90) })\n`, 'Remove ".set" and read with ".get"'),
  lintOnly('11b .call(\'create_scene\')', live, `void (() => { new LiveAPI().call('create_scene', 0) })\n`, `Only .call('str_for_value', ...) is allowed`),
  lintOnly('11c live.remote~', live, `void 'live.remote~'\n`, 'Remove "live.remote~"'),
  lintOnly('11d [\'set\']', live, `void (() => { new LiveAPI()['set']('tempo', 90) })\n`, 'Remove ".set" and read with ".get"'),
  lintOnly('11e .call handed on', live, `void ((api: LiveAPI) => { const change = api.call; return typeof change })\n`, `Only .call('str_for_value', ...) is allowed`),
  lintOnly('11f { set } taken out of LiveAPI', live, `void ((api: LiveAPI) => { const { set } = api; return typeof set })\n`, 'Remove ".set" and read with ".get"'),
  { name: '11g a member name worked out while running', failing: ['types', 'lint'],
    add: { [live]: `void ((api: LiveAPI, name: string) => typeof api[name])\n` },
    says: ['Write the name of the member out', fix.lint] },

  ...["outlet(0, 'set', 'tempo', 90)", "outlet(0, ['call', 'create_scene', 0])", "messnamed('to-live', 'set', 'tempo', 90)",
    "this.patcher.getnamed('live').message('set', 'tempo', 90)", "const name = 'set'; outlet(0, name, 'tempo', 90)",
  ].map((code) => lintOnly(`11h ${code}`, live, `void (function (this: { patcher: Patcher }) { ${code} })\n`, 'message to a live.object can')),
  ...["(name: string) => { outlet(0, name, 'tempo', 90) }", "(names: string[]) => { outlet(0, names) }",
    "(...sent: [number, string]) => { outlet(...sent) }",
  ].map((code) => lintOnly(`11i a message whose name is not written out: ${code}`, live, `void (${code})\n`, 'Write the message\'s name out as the first thing sent')),
  ...["outlet.apply(null, [0, 'set', 'tempo', 90])", "const send = outlet; send(0, 'set', 'tempo', 90)", "const send = messnamed; send('to-live', 'set', 'tempo', 90)",
    "const max = { send: outlet }; max.send(0, 'set', 'tempo', 90)", "new Task(outlet, null, 0, 'set', 'tempo', 90).execute()",
  ].map((code) => lintOnly(`11j a sender under another name: ${code}`, live, `void (() => { ${code} })\n`, 'Call outlet and messnamed directly, by name')),
  ...["const send = globalThis['outlet']; send(0, 'set', 'tempo', 90)", `eval("outlet(0, 'set', 'tempo', 90)")`,
    "const shared = new Global('x'); shared['change'] = ['set', 'tempo', 90]; shared.sendnamed('to-live', 'change')",
  ].map((code) => lintOnly(`11k a way round the check: ${code}`, live, `void (() => { ${code} })\n`, 'This can send a message to Live that no check sees.')),
  ...["patcher.newdefault(0, 0, 'live.' + 'remote~')", "patcher.newobject(['live.remote', '~'].join(''))", "outlet(0, 'script', 'newdefault', 'x', 0, 0, 'live.' + 'remote~')",
  ].map((code) => lintOnly(`11l live.remote~ made under a disguised name: ${code}`, live, `void (() => { ${code} })\n`, 'Place the object in the Max patch by hand')),
  ...["const name = 'newdefault'; patcher[name](0, 0, 'live.' + 'remote~')", "const name = 'message'; box[name]('set', 'tempo', 90)",
  ].map((code) => lintOnly(`11m a member name kept in a variable: ${code}`, live, `void (() => { ${code} })\n`, 'Write the name of the member out')),

  // The clock and chance
  lintOnly('14a core reads the clock', core, `void (() => Date.now())\n`, 'core never reads a clock.'),
  { name: '14b core reads performance', failing: ['types', 'lint'],
    add: { [core]: `void (() => performance.now())\n` }, says: ['core never reads a clock.', fix.lint] },
  lintOnly('14c core uses Math.random', core, `void (() => Math.random())\n`, 'The same messages must always give the same picture.'),
  ...['globalThis.Date.now()', 'new Intl.DateTimeFormat().format()'].map((code) => lintOnly(`14d core goes round through ${code}`, core,
    `void (() => ${code})\n`, 'core uses no globals from outside.')),
  ...['const runtime = Math; return runtime.random()', "const name = 'random'; return Math[name]()", 'const { random } = Math; return random()'].map((code) => lintOnly(`14e core hides Math.random: ${code}`, 'src/core/mixer.ts',
    `void (() => { ${code} })\n`, 'so that a random number cannot hide behind another name')),
  lintOnly('14f core imports while running, where the boundary check cannot see it', core, `const file = '../view/index'\nvoid import(file)\n`, 'The boundary check cannot follow an import made while running.'),

  // The rest
  { name: '12 CLAUDE.md and AGENTS.md differ', failing: ['same rules'],
    add: { 'AGENTS.md': 'One more line.\n' }, says: ['CLAUDE.md and AGENTS.md differ.', fix.rules] },
  { name: 'a test fails', failing: ['tests'],
    add: { 'tests/known-answers.test.ts': `test('two', () => { if (Math.max(1, 2) === 2) throw new Error('caught') })\n` },
    says: ['Error: caught', fix.tests] },
  { name: 'a leftover test.only', failing: ['tests'],
    add: { 'tests/known-answers.test.ts': `test.only('one', () => {})\n` },
    says: ['Unexpected .only modifier', fix.tests] },
  ...['process.env', 'globalThis'].map((name) => lintOnly(`a test that looks at what is running it: ${name}`, 'tests/known-answers.test.ts',
    `void (() => typeof ${name})\n`, 'A test must not know what is running it')),
  ...["import { env } from 'node:process'\nvoid env", "import { env } from 'process'\nvoid env", "void import('node:process')", 'void import.meta', "import { vi } from 'vitest'\nvoid vi.importActual('node:process')"].map((code) => lintOnly(`a test that looks at what is running it: ${code}`,
    'tests/known-answers.test.ts', `${code}\n`, 'A test must not know what is running it')),
  { name: 'the test setup passes on what is running the tests', failing: ['lint'],
    add: { 'tests/setup.ts': `export const inside = insideStryker\n`, 'tests/known-answers.test.ts': `import { inside } from './setup'\nvoid inside\n` },
    says: ['A test must not know what is running it', fix.lint] },
  ...['skip', 'fails'].map((option) => ({ name: `a test switched off by named options: ${option}`, failing: ['lint', 'tests'],
    add: { 'tests/known-answers.test.ts': `const options = { ${option}: true }\ntest('one', options, () => { throw new Error('wrong') })\n` },
    says: ['Write the options of a test out where it is called', 'Switched off: tests/known-answers.test.ts > one', fix.lint, fix.tests] })),
  { name: 'a test switched off where lint cannot see it', failing: ['tests'],
    add: { 'tests/known-answers.test.ts': `const options = { skip: true }\nconst run = test\nrun('one', options, () => { throw new Error('wrong') })\n` },
    says: ['Switched off: tests/known-answers.test.ts > one', fix.tests] },
  lintOnly('a random test that nobody waits for', 'tests/known-answers.test.ts',
    `import * as random from 'fast-check'\ntest('one', () => { random.assert(random.property(random.nat(), (n) => n >= 0)) })\n`, 'Promises must be awaited'),
  ...["test.skip('one', () => {})", "test['skip']('one', () => {})", "test.skipIf(true)('one', () => {})", "test.runIf(false)('one', () => {})",
    "test.fails('one', () => { throw new Error('wrong') })", "test('one', { skip: true }, () => {})", "test('one', { 'skip': true }, () => {})", "test('one', (context) => { context.skip() })",
  ].map((code) => ({ name: `a test switched off: ${code}`, failing: ['lint', 'tests'], add: { 'tests/known-answers.test.ts': `${code}\n` },
    says: ['A test that is switched off cannot fail. Fix the code, or delete the test if it is wrong. Use test.todo', 'Switched off: tests/known-answers.test.ts > one', fix.lint, fix.tests] })),
  ...["test.todo('one', () => { throw new Error('wrong') })", "const options = { todo: true }\ntest('one', options, () => { throw new Error('wrong') })", "const options = { todo: true }\ntest('one', { ...options }, () => { throw new Error('wrong') })",
    "const options = { todo: true }\ntest.each([1])('one', options, () => { throw new Error('wrong') })",
  ].map((code, i) => ({ name: `a test switched off: ${code}`, failing: ['lint', 'tests'], add: { 'tests/known-answers.test.ts': `${code}\n` },
    says: [i === 0 ? 'A test that is switched off cannot fail.' : 'Write the options of a test out where it is called', waitingWithCode, fix.lint, fix.tests] })),
  ...["const later = test.todo\nlater('one', () => { throw new Error('wrong') })", "const run = test\nconst options = { todo: true }\nrun('one', options, () => { throw new Error('wrong') })",
    "import { test as run } from 'vitest'\nconst options = { todo: true }\nrun('one', options, () => { throw new Error('wrong') })",
    "import { describe } from 'vitest'\nconst later = describe.todo\nlater('group', () => { test('one', () => { throw new Error('wrong') }) })",
  ].map((code) => ({ name: `a waiting test with code in it, where lint cannot see it: ${code}`, failing: ['tests'],
    add: { 'tests/known-answers.test.ts': `${code}\n` }, says: [waitingWithCode, fix.tests] })),
]

// These comments only work on the first line, so they go before what is there.
/** @type {Record<string, [file: string, text: string]>} */
const onTop = {
  'core pulls in Max\'s names with a reference comment': [core, '/// <reference types="maxmsp" />\n'],
  '9d @ts-nocheck': [view, `// @ts-nocheck\nconst n: number = 'x'\nvoid n\n`],
}

// What the rules must still allow. The names are unlikely ones, so that nothing clashes with real code in
// these files. Otherwise a rule that refuses everything would look like it works.
const allowed = {
  [live]: `import type { Energy as ProbeEnergy, FromLive as ProbeMessage } from '../core/types'
void ((message: ProbeMessage) => message.kind)
void ((api: LiveAPI) => typeof api.call('str_for_value', 0.5))
void ((api: LiveAPI) => typeof api.get('tempo'))
void ((level: ProbeEnergy, kind: 'measured' | 'edited', rows: number[]) => {
  outlet(0, 'level', level); outlet(0, level); outlet(0, rows); outlet(0, [kind, 1])
})
`,
  [view]: `import { inDb as probeInDb, probeEnergy } from '../core/make'
void (['Whole song', 'Loop'] as const)
void ((a: import('../core/types').Energy) => a + a + probeEnergy(1))
void ((a: import('../core/types').SongDb, b: import('../core/types').SongDb) => a > b || probeInDb(a) < -60)
void ((a: import('../core/types').SongDb) => \`\${probeInDb(a)} dB\`)
void (() => document.title + String(Date.now()))
`,
  'tests/util.ts': `export const probeTwice = (n: number) => 2 * n\n`,
  'tests/known-answers.test.ts': `import { probeTwice } from './util'
const probeBody = () => { expect(probeTwice(2)).toBe(4) }
test('a test with a name for its body, a time limit, and a helper named like one of Node\\'s', probeBody, 10_000)
`,
  'src/core/make.ts': `export const probeEnergy = (n: number) => n as import('./types').Energy\n`,
}

// `npm run prove -- cast` runs only the breaks whose name contains "cast". `npm run prove -- --part 2/8` runs the
// second of eight equal shares. `npm run prove -- --real` starts the real tools again for every break. That takes over an
// hour, and shows that the loaded ones give the same answers.
const { values: { part, real }, positionals: [only = ''] } = parseArgs({ options: { part: { type: 'string', default: '1/1' }, real: { type: 'boolean', default: false } }, allowPositionals: true })
const [share = 0, shares = 0] = part.split('/').map(Number)
const chosen = breaks.filter(({ name }, i) => name.includes(only) && i % shares === share - 1)
if (chosen.length === 0) {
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
  for (const [file, text] of Object.entries(add)) appendFileSync(join(copy, file), text)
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
  child.stdout.on('data', (chunk) => { output += String(chunk) })
  child.stderr.on('data', (chunk) => { output += String(chunk) })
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

const stopIfWrong = () => {
  if (wrong === 0) return
  console.log('\nStopped: nothing below would mean anything.')
  process.exit(1)
}

// The real tools check the untouched copy. After that, loaded ones work out only what each mistake changes. They wait until
// it is done, because its tests have time limits.
const listening = makeListening(work)
const { copy: clean } = makeCopy({}, undefined, listening.folder)
const untouched = await check(clean)
report('the untouched copy', untouched.status === 0 ? [] : ['It should pass.'], 'passes', untouched.output)
stopIfWrong()
const tools = real ? undefined : loadTools(work, clean, listening.read(clean, untouched.output))
// The real tools keep two processors busy.
const inTurn = limit(Math.ceil(availableParallelism() / (real ? 2 : 1)))

/** Runs the real command, with answers from the loaded tools. @param {Record<string, string>} add @param {[file: string, text: string]} [top] */
async function checkCopy(add, top) {
  const { copy, names } = makeCopy(add, top)
  // A change to the settings or the tools can change anything, so that needs the real tools.
  const loaded = names.every((name) => /^(?:src|tests)\/.+\.m?ts$|\.md$/.test(name)) ? tools : undefined
  symlinkSync(loaded?.standIns ?? resolve('node_modules'), join(copy, 'node_modules'))
  await loaded?.answer(copy, names)
  const result = await inTurn(() => check(copy))
  for (const place of [copy, `${copy}.answers`]) rmSync(place, { recursive: true, force: true })
  return result
}

/** @param {Break} item @param {Result} result */
function problemsOf({ says, failing }, result) {
  const problems = says.filter((text) => !result.flat.includes(text)).map((text) => `Not in the output: ${text}`)
  if (result.status === 0) problems.push('npm run check passed.')
  if (result.failing.join() !== failing.join()) problems.push(`Should fail: ${failing.join(', ')}. Failed: ${result.failing.join(', ')}.`)
  return problems
}
/** When a tool breaks down, that is reported with the break it happened at. @param {Parameters<typeof checkCopy>} given */
const safely = (...given) => checkCopy(...given).catch((/** @type {unknown} */ error) => {
  const output = error instanceof Error ? error.stack ?? error.message : String(error)
  return /** @type {Result} */ ({ status: null, output, flat: output, failing: [] })
})
const [permitted, ...results] = [safely(allowed), ...chosen.map(({ name, add }) => safely(add, onTop[name]))]

const { status, output } = await permitted
report('what the rules must allow', status === 0 ? [] : ['It should pass.'], 'passes', output)
stopIfWrong()

const bare = await check(makeCopy({}).copy)
report('the tools are not installed', [
  ...(bare.status === 0 ? ['npm run check passed.'] : []),
  ...(bare.flat.includes('Run `npm ci`, then try again.') ? [] : ['Not in the output: Run `npm ci`, then try again.']),
  ...(bare.failing.length > 0 ? [`No check should run. Failed: ${bare.failing.join(', ')}.`] : []),
], 'says to install them', bare.output)

for (const [i, result] of results.entries()) {
  const item = chosen[i]
  if (item) report(item.name, problemsOf(item, await result), `caught by ${item.failing.join(' and ')}`, (await result).output)
}
tools?.stop()

console.log(wrong === 0 ? `\nAll ${chosen.length} breaks were caught, of ${breaks.length} in total.` : `\n${wrong} of the ${chosen.length + 1} results above are wrong.`)
process.exitCode = wrong === 0 ? 0 : 1
