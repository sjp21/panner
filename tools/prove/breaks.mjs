// The mistakes that `npm run prove` makes on purpose. tools/prove.mjs tries them.

/**
 * `add` appends to a file, making it if needed. `says` is what the output must contain: the message of the
 * rule that should catch the break, and its advice. `failing` is the exact list of checks that must fail. `each` is what the
 * output must say about each file, when a break has many.
 * @typedef {{ name: string, add: Record<string, string>, says: string[], failing: string[], each?: [file: string, says: string][] }} Break
 */

const fix = {
  types: 'Make the code match the types.',
  lint: 'Follow the advice in each message above.',
  boundaries: 'Move the code to the folder that is allowed to use it.',
  unused: 'Delete what is listed, or use it.',
  tests: 'Fix the code, not the expected answer.',
  browser: 'Fix the page, not the test.',
  device: 'Fix src/live or tools/device, not what tools/device/try.mjs expects.',
  work: 'Find what is worked out twice, or before anyone asks, and take it out.',
  rules: 'Copy the newer of CLAUDE.md and AGENTS.md over the other.',
}
const castAdvice = 'Casts hide mistakes. Let TypeScript work the type out'
const waitingWithCode = 'This test is marked "todo" but has code in it, which never runs'
const core = 'src/core/shapes/index.ts'
/** Where casts are refused, and numbers are worked with. */
const math = 'src/core/mixer/sound.ts'
const bars = 'src/core/memory/bars.ts'
const live = 'src/live/index.ts'
const writer = 'src/live/max-inputs.ts'
const view = 'src/view/index.ts'
const picture = 'browser/picture.spec.ts'
/** Other ways to write '../units'. */
const spellings = ['../units/', '../units/.', '../units/./index', '../units//index', '../memory/../units/']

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
 * A break inside core that only the types should catch.
 * @param {string} name
 * @param {string} code
 * @param {string} message
 * @param {string} [file]
 * @returns {Break}
 */
const typesOnly = (name, code, message, file = 'src/core/units/index.ts') => ({
  name, add: { [file]: code }, says: [message, fix.types], failing: ['types'],
})

/** @type {Break[]} */
export const breaks = [
  // Boundaries
  { name: '1 core imports from live, with import type', failing: ['boundaries'],
    add: { 'src/live/probe.ts': `export type FromMax = string\n`, [core]: `import type { FromMax } from '../../live/probe'\nvoid ((x: FromMax) => x)\n` },
    says: ['core-stands-alone', 'core is pure math and may only import from core.', fix.boundaries] },
  { name: '2 core imports from view', failing: ['boundaries'],
    add: { [view]: `export const shade = 1\n`, [core]: `import { shade } from '../../view/index'\nvoid shade\n` },
    says: ['core-stands-alone', 'core is pure math and may only import from core.', fix.boundaries] },
  { name: '3a view imports from live', failing: ['boundaries'],
    add: { 'src/live/probe.ts': `export type FromMax = string\n`, [view]: `import type { FromMax } from '../live/probe'\nvoid ((x: FromMax) => x)\n` },
    says: ['view-uses-core-only', 'never reach into live', fix.boundaries] },
  { name: '3b live imports from view', failing: ['boundaries'],
    add: { [view]: `export type Shade = string\n`, [live]: `import type { Shade } from '../view/index'\nvoid ((x: Shade) => x)\n` },
    says: ['live-stands-alone', 'uses nothing from core or view', fix.boundaries] },
  { name: '13 live imports from core', failing: ['types', 'boundaries', 'device'],
    add: { [live]: `import { rows as probe } from '../core/units'\nvoid probe\n` },
    says: ['live-stands-alone', 'uses nothing from core or view', fix.boundaries] },
  ...Object.entries({ './extra': 'extra.ts', './seventh': 'seventh/index.ts' }).map(([path, file]) => ({ name: `core has something next to its six parts: ${file}`, failing: ['boundaries'],
    add: { [`src/core/${file}`]: `export const extra = 1\n`, 'src/core/index.ts': `import { extra } from '${path}'\nvoid extra\n` },
    says: ['core-is-its-parts', 'Move this file into the part where it belongs.', fix.boundaries] })),

  // What each folder's tsconfig knows
  { name: '4 core uses document', failing: ['types', 'lint'],
    add: { [core]: `void (() => document.title)\n` },
    says: [core, `Cannot find name 'document'`, 'Only view may use the browser.', fix.types, fix.lint] },
  { name: '5 core uses LiveAPI', failing: ['types', 'lint'],
    add: { [core]: `void (() => new LiveAPI())\n` },
    says: [`Cannot find name 'LiveAPI'`, 'Only live may talk to Live.', fix.types, fix.lint] },
  { name: 'view uses LiveAPI', failing: ['types', 'lint'],
    add: { [view]: `void (() => new LiveAPI())\n` },
    says: [`Cannot find name 'LiveAPI'`, 'Only live may talk to Live.', fix.types, fix.lint] },
  { name: 'live uses document', failing: ['types', 'lint'],
    add: { [live]: `void (() => document.title)\n` },
    says: [`Cannot find name 'document'`, 'Only view may use the browser.', fix.types, fix.lint] },
  { name: 'live uses something newer than ES5', failing: ['types', 'lint', 'device'],
    add: { [live]: `void (['a'].includes('a'))\n` },
    says: [`Property 'includes' does not exist`, fix.types, fix.device] },
  { name: 'core pulls in Max\'s names with a reference comment', failing: ['types', 'lint', 'boundaries'],
    // The browser tests use core too, and have a Buffer and a window.max of their own.
    add: {}, says: ['Do not use a triple slash reference', 'core-stands-alone', fix.types, fix.lint, fix.boundaries] },

  // Browser tests
  { name: 'a browser test is switched off', failing: ['lint', 'browser'],
    add: { [picture]: `test.fixme('one', () => { expect(1).toBe(2) })\n` }, says: ['A test that is switched off cannot fail', 'Switched off: one (Chrome 90)', fix.lint, fix.browser] },
  { name: 'a browser test checks nothing', failing: ['browser'],
    add: { [picture]: `test('one', async ({ tool }) => { await tool.hear([]) })\n` }, says: ['Checks nothing: one (Chrome 90)', 'Say what the right answer is.', fix.browser] },
  lintOnly('a browser test goes around the tool', picture, `import { test as bare } from '@playwright/test'\nvoid bare\n`, 'Take test and expect from browser/tool.ts.'),
  { name: 'a part of the walkthroughs has no browser test', failing: ['browser'],
    add: { 'WALKTHROUGHS.md': `\n## 12. Something new\n` }, says: ['No browser test: "12. Something new"', fix.browser] },
  { name: 'the real page is not the one that is tested', failing: ['browser'],
    add: { [view]: `void (() => document.createElement('canvas'))\n` }, says: ['the browser tests still open the stand-in', fix.browser] },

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
    add: { 'src/core/mixer/desk.ts': `void ((pan: Parameters<PanCurve>[0]) => place(pan))\n` },
    says: [`Argument of type 'PanSetting' is not assignable to parameter of type`, fix.types] },
  { name: 'mix-up: a gain made into energy', failing: ['types'],
    add: { [math]: `void ((amount: ReturnType<typeof import('../units').gain>) => energy(amount))\n` },
    says: [`Argument of type 'Gain' is not assignable to parameter of type`, fix.types] },

  // Levels
  { name: '6a decibels are added and then turned into energy', failing: ['types', 'lint'],
    add: { [view]: `void ((make: (n: number) => string, a: import('../core').SongDb, b: import('../core').SongDb) => make(a + b))\n` },
    says: [`Operator '+' cannot be applied to types`, 'Got `SongDb`', fix.types] },
  { name: '6b LUFS added with +=', failing: ['types', 'lint'],
    add: { [view]: `void ((total: number, b: import('../core').Lufs) => { total += b; return total })\n` },
    says: [`Operator '+=' cannot be applied to types 'number' and 'Lufs'`, fix.types] },
  lintOnly('6c gain added to energy', math,
    `void ((a: Energy, b: import('../units').Gain) => a + b)\n`, 'Do not add gain values. Add Energy instead'),

  ...['SongDb', 'Lufs'].flatMap((unit) => [
    ['const x: number = a; const y: number = b; return x + y', `Type '${unit}' is not assignable to type 'number'`],
    ['const add = (x: number, y: number) => x + y; return add(a, b)', `Argument of type '${unit}' is not assignable to parameter of type 'number'`],
    ['const all: number[] = [a, b]; return all.reduce((sum, n) => sum + n, 0)', `Type '${unit}' is not assignable to type 'number'`],
    ['return a * 1 + b * 1', 'The left-hand side of an arithmetic operation must be of type'],
  ].map(([code = '', message = '']) => ({ name: `6d ${unit} turned into plain numbers and added: ${code}`, failing: code.includes('add(a, b)') ? ['types'] : ['types', 'lint'],
    add: { [view]: `void ((a: import('../core').${unit}, b: import('../core').${unit}) => { ${code} })\n` }, says: [message, fix.types] }))),

  // The mix-ups the types in INTERFACE.md exist to stop
  ...[
    ['gain used as energy', 'Gain', 'Energy'],
    ['decibels used as energy', 'SongDb', 'Energy'],
    ['a row used as a place', 'Row', 'Place'],
    ['a pan setting used as a place', 'PanSetting', 'Place'],
    ['pan applied twice', 'PlacedSound', 'RawSound', math],
    ['a group used as a track', 'GroupId', 'SourceId'],
    ['a message nobody checked', 'unknown', 'FromLive', 'src/core/shapes/index.ts'],
    ['a plain number used as energy', 'number', 'Energy'],
  ].map(([name = '', given = '', wanted = '', file]) => typesOnly(`mix-up: ${name}`, `void ((x: ${given}): ${wanted} => x)\n`, `Type '${given}' is not assignable to type '${wanted}'`, file)),
  typesOnly('mix-up: the effect of a group is forgotten', `void ((sound: RawSound, own: Sliders): Stretch => ({ sound, own, groups: [{ mixer: own }] }))\n`, `Property 'effect' is missing in type '{ mixer: Sliders; }'`, 'src/core/mixer/desk.ts'),
  typesOnly('mix-up: silence used as "not heard"', `void ((): Extract<Spot, { state: 'nothing heard yet' }> => ({ state: 'silent' }))\n`, `Type '"silent"' is not assignable to type '"nothing heard yet"'`, 'src/core/picture/types.ts'),
  typesOnly('mix-up: a soloed reverb stored as the normal sound', `void ((x: SoloReverb): WholeBar => x)\n`, `Property '[whole]' is missing in type 'SoloReverb' but required in type 'WholeBar'`, bars),
  typesOnly('mix-up: half a bar passed off as heard', `void ((pieces: readonly Piece[]): WholeBar => ({ pieces }))\n`, `Property '[whole]' is missing`, bars),
  typesOnly('mix-up: what a group plays kept as a track', `void ((x: WholeGroupBar): WholeBar => x)\n`, `Property '[whole]' is missing`, bars),
  { name: 'mix-up: half a bar added to the picture', failing: ['types'],
    add: { 'src/core/memory/sliders.ts': `void ((bar: Pick<WholeBar, 'pieces'>): ReturnType<Listened['bars']['get']> => ({ bar }))\n` },
    says: [`is not assignable to type 'Listenable'`, `Pick<WholeBar, "pieces">`, fix.types] },
  typesOnly('mix-up: a plain number instead of heard or not heard', `void ((x: number): BarState<WholeBar> => x)\n`, `Type 'number' is not assignable to type 'BarState<WholeBar>'`, bars),

  { name: 'view looks inside what core keeps', failing: ['types'],
    add: { [view]: `void ((model: import('../core').Model) => typeof model.known)\n` },
    says: [`Property 'known' does not exist on type 'Model'`, fix.types] },

  // Unused and untyped code
  { name: '7 an export nobody uses, in a file that is used', failing: ['unused code'],
    add: { 'src/view/probe.ts': `export const used = 1\nexport const spare = 2\n`, [view]: `import { used } from './probe'\nvoid used\n` },
    says: ['Unused exports (1)', 'spare', fix.unused] },
  ...[view, live].map((file) => ({ name: `7b an export nobody uses, in ${file}`, failing: ['unused code'],
    add: { [file]: `export type Spare = string\n` }, says: ['Unused exported types (1)', 'Spare', fix.unused] })),
  { name: 'the moving picture is worked out twice', failing: ['amount of work'],
    add: { 'tests/work.ts': `const { 'the moving picture': once } = { ...jobs }\nObject.assign(jobs, { 'the moving picture': () => { const both = [once?.(), once?.()]; return () => { for (const work of both) work?.() } } })\n` },
    says: ['steps for the moving picture', 'bytes for the moving picture', 'This is 2.00 times as much.', fix.work] },
  { name: '7c a function for Max that the patch never calls', failing: ['device'],
    add: { [live]: `export function spare(): void { return }\n` },
    says: ['hands out bang, copyfill, copyhere, notifydeleted, samplerate, savereport, setup, spare, and the patch calls bang, copyfill, copyhere, notifydeleted, samplerate, savereport, setup.', fix.device] },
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
  lintOnly('10a as', math, `void ((n: number) => n as Energy)\n`, castAdvice),
  lintOnly('10b <Type>value', math, `void ((n: number) => <Energy>n)\n`, castAdvice),
  lintOnly('10c !', math, `void ((n: number | undefined) => n!)\n`, castAdvice),
  lintOnly('10d x is Type', math, `void ((n: number): n is Energy => n >= 0)\n`, castAdvice),
  lintOnly('10e let x!: Type', math, `void (() => { let n!: Energy; return n })\n`, castAdvice),
  { name: '10f a cast in a file with another ending', failing: ['lint', 'unused code'],
    add: { 'src/core/probe.mts': `import type { Energy } from './units'\nvoid ((n: number) => n as Energy)\n` },
    says: [castAdvice, 'Unused files (1)', fix.lint, fix.unused] },
  { name: '10g a cast next to the makers in units', failing: ['lint'],
    add: { 'src/core/units/probe.ts': `export const same = <T>(n: unknown) => n as T\n`, 'src/core/units/index.ts': `import { same } from './probe'\nvoid same\n` },
    says: [castAdvice, fix.lint] },
  { name: 'a maker taken by a path that is spelled another way', failing: ['lint'],
    add: { 'src/core/mixer/loudness.ts': spellings.map((path, i) => `import { place as place${i} } from '${path}'\nvoid place${i}\n`).join('') },
    says: [...spellings.map((path) => `'place' import from '${path}' is restricted`), 'Only one place makes this', fix.lint] },
  lintOnly('declare function', core, `declare function mix(): Energy\nvoid mix\n`, 'A function that is declared but not written'),
  lintOnly('declare const', core, `declare const loudest: Energy\nvoid loudest\n`, 'This says a value exists without making it.'),

  // Writing to Live
  lintOnly('11a .set', live, `void (() => { new LiveAPI().set('tempo', 90) })\n`, 'Remove ".set" and read with ".get"'),
  ...[
    ['another file', live, "(place: number) => { new LiveAPI(null, `this_device audio_inputs ${place}`).set('routing_type', 0) }"],
    ['another setting', writer, "(place: number) => { new LiveAPI(null, `this_device audio_inputs ${place}`).set('value', 0) }"],
    ['a setting only the caller knows', writer, "(place: number, setting: string) => { new LiveAPI(null, `this_device audio_inputs ${place}`).set(setting, 0) }"],
    ['the input of a track', writer, "(place: number) => { new LiveAPI(null, `live_set tracks ${place}`).set('routing_type', 0) }"],
    ['a place that is text', writer, "(place: string) => { new LiveAPI(null, `this_device audio_inputs ${place}`).set('routing_type', 0) }"],
    ['more after the place', writer, "(place: number) => { new LiveAPI(null, `this_device audio_inputs ${place} canonical_parent`).set('routing_type', 0) }"],
    ['a path kept elsewhere', writer, "(path: string) => { new LiveAPI(null, path).set('routing_type', 0) }"],
    ['the input under another name', writer, "(place: number) => { const input = new LiveAPI(null, `this_device audio_inputs ${place}`); input.set('routing_type', 0) }"],
    ['a class of its own with that name', writer, "(place: number) => { class LiveAPI { set(property: string, to: number): void { void [property, to] } constructor(told: null, readonly path: string) { void told } } new LiveAPI(null, `this_device audio_inputs ${place}`).set('routing_type', 0) }"],
    ['a listener that can move it', writer, "(place: number) => { new LiveAPI(function (this: { path: string }) { this.path = 'live_set' }, `this_device audio_inputs ${place}`).set('routing_type', 0) }"],
  ].map(([what = '', file = '', code]) => lintOnly(`11q Set up writes too much: ${what}`, file, `void (${code})\n`, 'Only Set up may write')),
  lintOnly('11b .call(\'create_scene\')', live, `void (() => { new LiveAPI().call('create_scene', 0) })\n`, `Only .call('str_for_value', ...) is allowed`),
  lintOnly('11b .call(\'str_other\')', live, `void (() => { new LiveAPI().call('str_other', 0) })\n`, `Only .call('str_for_value', ...) is allowed`),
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
    "(...sent: [number, string]) => { outlet(...sent) }", "() => { outlet(0, [], 'set', 'tempo', 90) }",
  ].map((code) => lintOnly(`11i a message whose name is not written out: ${code}`, live, `void (${code})\n`, 'Write the message\'s name out as the first thing sent')),
  ...["outlet.apply(null, [0, 'set', 'tempo', 90])", "const send = outlet; send(0, 'set', 'tempo', 90)", "const send = messnamed; send('to-live', 'set', 'tempo', 90)",
    "const max = { send: outlet }; max.send(0, 'set', 'tempo', 90)", "new Task(outlet, null, 0, 'set', 'tempo', 90).execute()",
  ].map((code) => lintOnly(`11j a sender under another name: ${code}`, live, `void (() => { ${code} })\n`, 'Call outlet and messnamed directly, by name')),
  ...["const send = globalThis['outlet']; send(0, 'set', 'tempo', 90)", `eval("outlet(0, 'set', 'tempo', 90)")`,
    "post.constructor.apply(null, [\"outlet(0, 'set', 'tempo', 90)\"])", "const found = Object.getOwnPropertyDescriptor(LiveAPI.prototype, 'set'); const change: unknown = found?.value; return change",
    "const shared = new Global('x'); shared['change'] = ['set', 'tempo', 90]; shared.sendnamed('to-live', 'change')",
  ].map((code) => lintOnly(`11k a way round the check: ${code}`, live, `void (() => { ${code} })\n`, 'This can send a message to Live that no check sees.')),
  ...["patcher.newdefault(0, 0, 'live.' + 'remote~')", "patcher.newdefault.apply(patcher, [0, 0, 'live.' + 'remote~'])", "patcher.newobject(['live.remote', '~'].join(''))", "outlet(0, 'script', 'newdefault', 'x', 0, 0, 'live.' + 'remote~')",
  ].map((code) => lintOnly(`11l live.remote~ made under a disguised name: ${code}`, live, `void (() => { ${code} })\n`, 'Place the object in the Max patch by hand')),
  ...["const name = 'newdefault'; patcher[name](0, 0, 'live.' + 'remote~')", "const name = 'message'; box[name]('set', 'tempo', 90)",
  ].map((code) => lintOnly(`11m a member name kept in a variable: ${code}`, live, `void (() => { ${code} })\n`, 'Write the name of the member out')),
  ...["(api?: LiveAPI) => { const name = 'set'; api?.[name]('tempo', 90) }", "(api: LiveAPI | null) => { const name = 'call'; api?.[name]('create_scene', 0) }",
    "(box?: Maxobj) => { const name = 'message'; box?.[name]('set', 'tempo', 90) }", "(api: LiveAPI | undefined, name: keyof LiveAPI) => typeof api?.[name]",
    "<T extends LiveAPI>(api: T) => { const name = 'set'; api[name]('tempo', 90) }", "(api: LiveAPI & { extra: number }) => { const name = 'set'; api[name]('tempo', 90) }",
    "() => { class Own extends LiveAPI {} const name = 'set'; new Own()[name]('tempo', 90) }", "() => class Own extends LiveAPI { change() { const name = 'set'; this[name]('tempo', 90) } }",
    ...['set', 'call', 'message', 'newdefault', 'newobject', 'outlet', 'messnamed'].map((name) => `(max: { '${name}': (...given: unknown[]) => void }) => { const name = '${name}'; max[name]('tempo', 90) }`),
    "(api?: { set: (what: string, value: number) => void }) => { const name = 'set'; api?.[name]('tempo', 90) }", "(api: { set?: (what: string, value: number) => void }) => { const name = 'set'; api[name]?.('tempo', 90) }",
    "(api: { get: (what: string) => void; set: (what: string) => void }, name: 'get' | 'set') => { api[name]('tempo') }", "(api: { set: unknown }) => { const name = 'set'; return typeof api[name] }",
    "(api: { set: object }) => { const name = 'set'; return typeof api[name] }", "(api: LiveAPI) => { const names = { change: 'set' } as const; api[names.change]('tempo', 90) }",
    "<T, K extends keyof T>(from: T, key: K) => from[key]", "<T extends { id: number }>(from: T, key: keyof T) => typeof from[key]", "<T>(from: T | undefined, key: keyof T) => from?.[key]", "<T>(from: T, key: keyof T) => (from ? from[key] : null)",
    "<T, K extends keyof T>(from: Readonly<T>, key: K) => from[key]", "<T, K extends keyof T>(from: Pick<T, K>, key: K) => from[key]", "<K extends string, V>(from: Record<K, V>, key: K): V => from[key]", "<T>(from: T & { id: number }, key: keyof T | 'id') => from[key]",
  ].map((code) => lintOnly(`11n a member name kept in a variable, where the type is not plainly one of Max's: ${code}`, live, `void (${code})\n`, 'Write the name of the member out')),
  ...["(api: LiveAPI) => { const key = 'set'; const { [key]: change } = api; change.apply(api, ['tempo', 90]) }", "() => { const key = 'call'; return ({ [key]: change }: LiveAPI) => typeof change }",
    "(api: LiveAPI) => { const key = 'set'; const { inner: { [key]: change } } = { inner: api }; change.apply(api, ['tempo', 90]) }",
    "(api?: LiveAPI) => { const key = 'set'; const { [key]: change } = api ?? new LiveAPI(); change.apply(api, ['tempo', 90]) }",
    "(api: { set: (what: string, value: number) => void }) => { const key = 'set'; const { [key]: change } = api; change('tempo', 90) }", "(api: LiveAPI) => { const names = { change: 'set' } as const; const { [names.change]: change } = api; change.apply(api, ['tempo', 90]) }",
    "(api: LiveAPI) => { const key = 'set'; let change = (what: string, value: number) => { post(what, value) }; ({ [key]: change } = api); change.apply(api, ['tempo', 90]) }",
    "(api: LiveAPI) => { const key = 'set'; for (const { [key]: change } of [api]) change.apply(api, ['tempo', 90]) }", "<T, K extends keyof T>(from: T, key: K) => { const { [key]: one } = from; return one }", "<T, K extends keyof T>(from: Readonly<T>, key: K) => { const { [key]: one } = from; return one }",
    "() => { const key = 'newdefault'; const { [key]: make } = patcher; make.apply(patcher, [0, 0, 'live.' + 'remote~']) }",
  ].map((code) => lintOnly(`11o a member taken out under a name kept in a variable: ${code}`, live, `void (${code})\n`, 'Write the name of the member out')),
  ...["(max: { newdefault: (...given: unknown[]) => void }) => { const { newdefault: make } = max; make(0, 0, 'live.' + 'remote~') }",
    "(max: { newobject: (...given: unknown[]) => void }) => { let make = (...given: unknown[]) => { post(given.length) }; ({ newobject: make } = max); make('live.' + 'remote~') }",
  ].map((code) => lintOnly(`11o a member that makes Max objects, taken out: ${code}`, live, `void (${code})\n`, 'Place the object in the Max patch by hand')),
  ...["box.message.apply(box, ['set', 'tempo', 90])", "const send = box.message.bind(box); send('set', 'tempo', 90)", "box?.message.apply(box, ['set', 'tempo', 90])",
    "box['message'].apply(box, ['set', 'tempo', 90])", "patcher.message.apply(patcher, ['script', 'newdefault', 'x', 0, 0, 'live.' + 'remote~'])",
    "const names = ['set']; names.forEach(box.message, box)", "const sender: { message: (what: string, ...rest: unknown[]) => void } = box; sender.message.apply(box, ['set', 'tempo', 90])",
    "const sender: { message: (what: string, ...rest: unknown[]) => void } = box; const { message: send } = sender; send.apply(box, ['set', 'tempo', 90])", "const sender: { message: unknown } = box; const send = sender.message; return typeof send",
    "const send = <T,>(sender: { message: T }) => { const one = sender.message; return one }; send(box)",
    "const max: { 'outlet': (...given: unknown[]) => void } = { 'outlet': post }; max['outlet'].apply(max, [0, 'set', 'tempo', 90])",
    "const max: { 'outlet': (...given: unknown[]) => void } = { 'outlet': post }; const { 'outlet': send } = max; send(0, 'set', 'tempo', 90)",
  ].map((code) => lintOnly(`11p a message sent in a roundabout way: ${code}`, live, `void (() => { ${code} })\n`, 'Send the message directly, by name, so this check can see what is sent')),

  // A settings file closer to the code than eslint.config.mjs. It must not switch the rules off there.
  ...[
    { file: 'src/core/eslint.config.ts', user: 'src/core/index.ts', code: 'void ((n: unknown) => n as Picture)', message: castAdvice, failing: ['lint', 'boundaries'] },
    { file: 'src/view/eslint.config.ts', user: view, code: 'void ((x: any) => typeof x)', message: 'Unexpected any' },
    { file: 'src/live/eslint.config.ts', user: live, code: `void (() => { new LiveAPI().set('tempo', 90) })`, message: 'Remove ".set" and read with ".get"' },
    { file: 'tests/eslint.config.ts', user: 'tests/known-answers.test.ts', code: 'void (() => typeof process)', message: 'A test must not know what is running it' },
  ].map(({ file, user, code, message, failing = ['lint'] }) => ({ name: `15a settings that switch lint off: ${file}`, failing,
    add: { [file]: 'export default []\n', [user]: `import settings from './eslint.config'\nvoid settings\n${code}\n` }, says: [message, fix.lint] })),
  ...['src/live/eslint.config.mjs', 'src/eslint.config.mjs', 'eslint.config.js'].map((file) => ({ name: `15b settings that switch lint off, in a file that nothing imports: ${file}`, failing: ['lint'],
    add: { [file]: 'export default []\n', [live]: `void (() => { new LiveAPI().set('tempo', 90) })\n` }, says: ['Remove ".set" and read with ".get"', fix.lint] })),

  // The clock and chance
  lintOnly('14a core reads the clock', core, `void (() => Date.now())\n`, 'core never reads a clock.'),
  { name: '14b core reads performance', failing: ['types', 'lint'],
    add: { [core]: `void (() => performance.now())\n` }, says: ['core never reads a clock.', fix.lint] },
  lintOnly('14c core uses Math.random', core, `void (() => Math.random())\n`, 'The same messages must always give the same picture.'),
  ...['globalThis.Date.now()', 'new Intl.DateTimeFormat().format()'].map((code) => lintOnly(`14d core goes round through ${code}`, core,
    `void (() => ${code})\n`, 'core uses no globals from outside.')),
  ...['const runtime = Math; return runtime.random()', "const name = 'random'; return Math[name]()", 'const { random } = Math; return random()'].map((code) => lintOnly(`14e core hides Math.random: ${code}`, math,
    `void (() => { ${code} })\n`, 'so that a random number cannot hide behind another name')),
  lintOnly('14f core imports while running, where the boundary check cannot see it', core, `const file = '../../view/index'\nvoid import(file)\n`, 'The boundary check cannot follow an import made while running.'),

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
export const onTop = {
  'core pulls in Max\'s names with a reference comment': [core, '/// <reference types="maxmsp" />\n'],
  '9d @ts-nocheck': [view, `// @ts-nocheck\nconst n: number = 'x'\nvoid n\n`],
}

// What the rules must still allow. The names are unlikely ones, so that nothing clashes with real code in
// these files. Otherwise a rule that refuses everything would look like it works.
export const allowed = {
  [live]: `void ((api: LiveAPI) => typeof api.call('str_for_value', 0.5))
void ((api: LiveAPI) => typeof api.get('tempo'))
void ((level: number, kind: 'measured' | 'edited', rows: number[]) => {
  outlet(0, 'level', level); outlet(0, level); outlet(0, rows); outlet(0, [kind, 1])
})
void ((api?: LiveAPI) => typeof api?.get('tempo'))
void ((api: LiveAPI) => { const { id, ['path']: path } = api; return [id, path, typeof api['get']('tempo')] })
void (<T extends LiveAPI>(api: T) => typeof api.get('tempo'))
void (() => class ProbeReader extends LiveAPI { tempo() { return typeof this.get('tempo') } })
void ((rows: number[], names: Record<string, number>, name: string, at: number) => { const { [name]: one } = names; return [rows[at], names[name], one] })
void ((error: Error) => { const { message } = error; return message === error.message })
void ((api: LiveAPI, key: 'id' | 'path') => { const { [key]: one } = api; return [api[key], one] })
void ((name: 'level' | 'set') => { const words = { level: 'a', set: 'b' }; return words[name] })
void (<T extends Record<string, number>>(rows: T, name: string) => rows[name])
void (() => class ProbeWords { level = 'a'; message = 'b'; look(name: 'level' | 'message') { return this[name] } })
void (<T extends { level: string; set: string }>(words: T, name: 'level' | 'set') => words[name])
void (<T extends readonly number[]>(rows: T, at: number) => rows[at])
void (<K extends string>(rows: Record<K, number>, key: K) => rows[key])
void ((handlers: Record<string, () => void>, name: string) => { handlers[name]?.() })
void (<T, At extends number>(rows: readonly T[], at: At) => rows[at])
void ((waiting: { message: { kind: string } }) => waiting.message.kind)
void ((box?: Maxobj) => { box?.message('level', 1); patcher.getnamed('level').message('level', 1) })
`,
  [math]: `import { probeEnergy } from '../units'\nvoid ((a: Energy) => a + a + probeEnergy(1))\n`,
  [view]: `import { answerFor as probeAnswer, inDb as probeInDb, type Picture as ProbePicture, type SongDb as ProbeLevel, type Spot as ProbeSpot } from '../core'
void (['Whole song', 'Loop'] as const)
void ((spot: ProbeSpot) => probeAnswer(spot, { heard: (level) => probeInDb(level).toFixed(1), silent: 'Open', 'nothing heard yet': 'Not played yet' }))
void ((picture: ProbePicture) => picture.oldest === 'nothing heard yet')
void ((a: ProbeLevel, b: ProbeLevel) => [1 + probeInDb(a) / 60, probeInDb(a) + 60, 20 + probeInDb(a) * 3, probeInDb(a) - probeInDb(b)])
void ((max: { bindInlet: (name: string, listen: (text: string) => void) => void }) => { max.bindInlet('message', (text) => { document.title = text }) })
void ((a: import('../core').SongDb, b: import('../core').SongDb) => a > b || probeInDb(a) < -60)
void ((a: import('../core').SongDb) => \`\${probeInDb(a)} dB\`)
void (() => document.title + String(Date.now()))
`,
  'tests/util.ts': `export const probeTwice = (n: number) => 2 * n\n`,
  'tests/known-answers.test.ts': `import { probeTwice } from './util'
const probeBody = () => { expect(probeTwice(2)).toBe(4) }
test('a test with a name for its body, a time limit, and a helper named like one of Node\\'s', probeBody, 10_000)
`,
  'src/core/units/index.ts': `export const probeEnergy = (n: number) => n as Energy\n`,
}

// Changes that are easy for the loaded tools to get wrong. Nothing says how these should end: `npm run prove -- --compare`
// checks that the loaded tools and the real ones agree on them.
/** @type {{ name: string, add: Record<string, string> }[]} */
export const tricks = [
  { name: 'trick: a new file in view uses the page',
    add: { 'src/view/probe.ts': `export const probeTitle = () => document.title\n`, [view]: `import { probeTitle } from './probe'\nvoid probeTitle\n` } },
  { name: 'trick: a new file in live uses Live',
    add: { 'src/live/probe.ts': `export const probeApi = () => new LiveAPI(null, 'live_set')\n`, [live]: `import { probeApi } from './probe'\nvoid probeApi\n` } },
  { name: 'trick: a new file next to the folders', add: { 'src/probe.ts': `export const probe = 1\n` } },
  { name: 'trick: a hidden file', add: { 'src/view/.probe.ts': `export const probe = 1\n` } },
  { name: 'trick: a new file with a type error', add: { 'src/core/probe.ts': `export const probe: number = 'x'\n` } },
  { name: 'trick: a new test with a type error', add: { 'tests/probe.test.ts': `import { test } from 'vitest'\nconst wrong: number = 'x'\ntest('one', () => { void wrong })\n` } },
  { name: 'trick: a new test that fails', add: { 'tests/probe.test.ts': `import { test } from 'vitest'\ntest('one', () => { throw new Error('caught') })\n` } },
  { name: 'trick: a new file that changes what every other file sees', add: { 'src/core/probe.d.ts': `interface Math { max(...numbers: readonly number[]): string }\n` } },
  { name: 'trick: code that changes what every other file sees, in a file that no other uses', add: { 'src/core/doorman/index.ts': `declare global { interface Math { max(...numbers: readonly number[]): string } }\n` } },
  { name: 'trick: a type that other files make gets one more part', add: { 'src/core/shapes/index.ts': `export interface RawSound { probe: number }\n` } },
  { name: 'trick: other files get a value without a type', add: { 'src/core/shapes/index.ts': `export interface RawSound { at(row: Row, step: PanStep): any }\n` } },
  { name: 'trick: a new file that takes the place of another', add: { 'src/core/mixer/sound.mts': `export const nothing = 1\n` } },
  { name: 'trick: something goes wrong on load', add: { [math]: `throw new Error('on load')\n` } },
  { name: 'trick: some results change for whoever loads it', add: { [math]: `Math.max = () => 0\n` } },
  { name: 'trick: some results change for whoever loads it, by a call', add: { [math]: `Object.assign(Math, { max: () => 0 })\n` } },
  { name: 'trick: some results change in every test', add: { 'tests/setup.ts': `Math.max = () => 0\n` } },
  ...['type Fresh = ', '/* open', 'void (() => { await 1 })', 'void (() => /(/)', 'void (() => { break })', 'void ((a: number, a: number) => a)',
    'void (() => { const one = 1; const one = 2; return one })',
  ].map((code) => ({ name: `trick: code that cannot be read: ${code}`, add: { [math]: `${code}\n` } })),
]
