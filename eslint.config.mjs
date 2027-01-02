import { builtinModules } from 'node:module'
import tseslint from 'typescript-eslint'
import { keepTheUnit } from './tools/lint-rules/keep-the-unit.mjs'
import { liveOnlyReads } from './tools/lint-rules/live-only-reads.mjs'
import { noAddingLevels } from './tools/lint-rules/no-adding-levels.mjs'
import { noSilencingComments } from './tools/lint-rules/no-silencing-comments.mjs'
import { notHeardApart } from './tools/lint-rules/not-heard-apart.mjs'
import { onePlaceForPositions } from './tools/lint-rules/one-place-for-positions.mjs'
import { onlyThePicture } from './tools/lint-rules/only-the-picture.mjs'

const castAdvice =
  'Casts hide mistakes. Let TypeScript work the type out, or check the value first. Only src/core/units/index.ts and src/core/memory/bars.ts may make the special types.'

const casts = [
  // "as const" is the one cast that cannot lie.
  { selector: 'TSAsExpression:not([typeAnnotation.typeName.name="const"])', message: castAdvice },
  { selector: 'TSTypeAssertion', message: castAdvice },
  { selector: 'TSTypePredicate', message: castAdvice },
  { selector: 'TSNonNullExpression', message: castAdvice },
  { selector: 'VariableDeclarator[definite=true]', message: castAdvice },
  { selector: 'PropertyDefinition[definite=true]', message: castAdvice },
]

const promises = [
  {
    // Also each line of a function with more than one signature, because those lines are not compared with the code below them.
    selector: 'TSDeclareFunction',
    message: 'A function that is declared but not written passes the checks and then crashes. Write it, or leave it out. A function has one signature, because a second one can pass off decibels as energy.',
  },
  {
    selector: ':not(TSAbstractMethodDefinition) > TSEmptyBodyFunctionExpression',
    message: 'A method has one signature, because a second one can pass off decibels as energy. Write it once, with its code.',
  },
  ...['PropertyDefinition[declare=true]', 'ClassDeclaration[declare=true]', 'TSModuleDeclaration VariableDeclaration', 'TSModuleDeclaration[kind="global"] > TSModuleBlock > TSInterfaceDeclaration > TSInterfaceBody > TSPropertySignature[optional=false]'].map((selector) => ({
    selector,
    message: 'This says that something exists without making it. Make it, or mark it as optional, so that code has to check whether it is there.',
  })),
  {
    selector: 'ExportNamedDeclaration[source][exportKind="value"] > ExportSpecifier[exportKind="type"]',
    message: 'This still loads the file it comes from. Write "export type { X } from".',
  },
  {
    // "declare const x: unique symbol" only makes a type, so it is fine.
    selector: 'VariableDeclaration[declare=true] > VariableDeclarator:not([id.typeAnnotation.typeAnnotation.operator="unique"])',
    message: 'This says a value exists without making it. Give it a value, or pass it in.',
  },
]

const switchedOff = 'A test that is switched off cannot fail. Fix the code, or delete the test if it is wrong. Use test.todo, with a name only, for a test nobody has written yet.'
const skippers = ['skip', 'skipIf', 'runIf', 'fails'].map((property) => ({ property, message: switchedOff }))
const skippedTests = [
  { selector: 'CallExpression > ObjectExpression > Property:matches([key.name=/^(skip|todo|fails)$/], [key.value=/^(skip|todo|fails)$/])', message: switchedOff },
  // A test.todo with a body never runs it.
  { selector: 'CallExpression[callee.property.name="todo"][arguments.length>1]', message: switchedOff },
  // Options with a name, or spread out of something with a name, could hide a "todo". tools/no-skipped-tests.mjs sees the rest.
  {
    // A number at the end is a time limit, so then the second one is the test itself.
    selector: 'CallExpression:matches([callee.name=/^(test|it|describe|suite)$/], [callee.object.name=/^(test|it|describe|suite)$/], [callee.callee.object.name=/^(test|it|describe|suite)$/])[arguments.length>2]:not([arguments.2.type="Literal"]) > :matches(ObjectExpression:has(> SpreadElement), :not(ObjectExpression, ArrowFunctionExpression, FunctionExpression)):nth-child(2)',
    message: 'Write the options of a test out where it is called, so that everyone can see whether it runs.',
  },
]

// Playwright has more ways to switch a test off. tools/browser/reporter.mjs sees them however they are written.
const usesTheTool = 'Take test and expect from browser/tool.ts. It fails a test when the page reports an error, and keeps the clock still.'
const browserSkippers = ['fixme', 'fail', 'only'].map((property) => ({ property, message: switchedOff }))

const browser = ['document', 'window'].map((name) => ({
  name,
  message: 'Only view may use the browser. Move this to src/view. Do not add the browser types here.',
}))
const max = [
  { name: 'LiveAPI', message: 'Only live may talk to Live. Move this to src/live and send the result as a message.' },
]
const clock = ['Date', 'performance'].map((name) => ({
  name,
  message: 'core never reads a clock. Take the time from the "clock" message.',
}))
const wayRound = ['globalThis', 'Intl', 'eval', 'Function', 'WeakRef', 'FinalizationRegistry'].map((name) => ({
  name,
  message: 'core uses no globals from outside. Pass what you need in as an argument.',
}))
// In src only: a class that builds on another may take fewer kinds of number than that one says, and a file of
// declarations promises what nobody has to write.
const inherits = { selector: ':matches(ClassDeclaration, ClassExpression)[superClass]:not([superClass.name="Error"])', message: 'A class that builds on another can take fewer kinds of number than that one says, so decibels can pass for energy. Write one class, or give it the other as a value.' }

const unseenAdvice = 'This can send a message to Live that no check sees. Call outlet directly, or pass the value in as an argument.'
const unseen = ['globalThis', 'eval', 'Function', 'Global'].map((name) => ({ name, message: unseenAdvice }))
// The first makes a function out of text. The second hands out any member, and says nothing about its type.
const unseenMembers = ['constructor', 'getOwnPropertyDescriptor'].map((property) => ({ property, message: unseenAdvice }))
const importedLate = { selector: 'ImportExpression', message: 'The boundary check cannot follow an import made while running. Import it at the top of the file.' }
const hidden = [
  importedLate,
  {
    selector: ':matches(:not(MemberExpression) > Identifier[name="Math"], MemberExpression[computed=true] > Identifier[name="Math"])',
    message: 'Write Math.something out in full, so that a random number cannot hide behind another name.',
  },
]

// The page draws what it is given. What was heard is kept only while the set is open, and nothing leaves the computer.
const onlyDraws = 'view only draws. It never saves anything, uses the internet or sends messages to Max. Remove this.'
const reachesOut = [
  'localStorage', 'sessionStorage', 'indexedDB', 'cookieStore', 'showSaveFilePicker',
  'fetch', 'XMLHttpRequest', 'WebSocket', 'WebTransport', 'EventSource', 'RTCPeerConnection', 'BroadcastChannel', 'Worker', 'SharedWorker', 'importScripts',
  'showDirectoryPicker', 'postMessage', 'Image', 'Audio', 'FontFace',
]
// What a window or a navigator hands out, and what Max adds to the page: https://docs.cycling74.com/legacy/max8/vignettes/jweb
const reachesOutAsMember = [...reachesOut, 'cookie', 'sendBeacon', 'serviceWorker', 'storage', 'clipboard', 'defaultView', 'contentWindow', 'submit', 'download', 'outlet', 'setDict', 'getDict']
// Common words, so only as something of the window.
const ofTheWindow = ['caches', 'history', 'location', 'open', 'name', 'parent', 'top', 'opener']
const roundabout = ['globalThis', 'self', 'eval', 'Function', 'Reflect']
/** @param {readonly string[]} allowed */
const inText = (allowed = []) => [
  { selector: ':matches(Literal[value=/@import|url\\((?!["\']?#)/], TemplateElement[value.raw=/@import|url\\((?!["\']?#)/], Property[key.name=/^(src|srcset|href)$/])', message: onlyDraws },
  { selector: `:matches(AssignmentExpression:not([right.value=""]) > MemberExpression.left[property.name=/^(${['src', 'srcset', 'href', 'action', 'innerHTML', 'outerHTML'].filter((name) => !allowed.includes(name)).join('|')})$/], CallExpression[callee.property.name="insertAdjacentHTML"], CallExpression[callee.property.name="setAttribute"][arguments.0.value=/^(src|srcset|href|action)$/])`, message: `This can load an address, and an address can carry data. ${onlyDraws}` },
]
const fromThePicture = [
  { selector: ':not(CallExpression[callee.name="parse"]) > CallExpression[callee.object.name="JSON"][callee.property.name="parse"]', message: 'Give what came from Max straight to parse() from core, so that nothing here can read it first.' },
  { selector: ':matches(CallExpression[callee.name="look"] > :not(Identifier).arguments, VariableDeclarator > CallExpression[callee.name="choose"])', message: 'This looks at something else than the model that the page keeps. Change that one first, so that what is drawn, hovered and read come from the same picture.' },
]
const readBack = ['getImageData', 'readPixels', 'toDataURL', 'toBlob'].map((property) => ({
  property, message: 'This reads the answer back from what was drawn. Ask the picture for it, so that what is drawn, hovered and read cannot disagree.',
}))

/** What a file in view may not use, except for what is named. @param {readonly string[]} [allowed] @returns {import('@typescript-eslint/utils').TSESLint.FlatConfig.Rules} */
const onlyDrawsIn = (allowed = []) => {
  const isRefused = (/** @type {string} */ name) => !allowed.includes(name)
  return {
    'no-restricted-syntax': ['error', ...casts, ...promises, ...inText(allowed), ...fromThePicture, importedLate, inherits],
    'no-restricted-globals': ['error', ...max, ...[...reachesOut, ...ofTheWindow, ...roundabout].filter(isRefused).map((name) => ({ name, message: onlyDraws }))],
    'no-restricted-properties': ['error', ...readBack, ...reachesOutAsMember.filter(isRefused).map((property) => ({ property, message: onlyDraws })), ...['window', 'document'].flatMap((object) => ofTheWindow.map((property) => ({ object, property, message: onlyDraws })))],
  }
}

// Only these files may turn a plain number or text into one of these. Anywhere else it is a mix-up, such as the slider's
// setting taken for the place where it is heard. A new file may make none of them.
const makers = {
  place: ['index', 'mixer/desk'], row: ['index'], songDb: ['picture/paint'], lufs: ['mixer/loudness'], panSetting: ['doorman/index'], energy: ['doorman/index', 'mixer/sound'],
  bar: ['doorman/index', 'memory/sections'], sourceId: ['doorman/index'], groupId: ['doorman/index'],
  finishBar: ['memory/follow'], finishGroupBar: ['memory/follow'], withOwnSound: ['memory/follow'], finishSoloBar: ['memory/solo'],
}
/** @param {string} [file] @returns {import('@typescript-eslint/utils').TSESLint.FlatConfig.Rules} */
const makersClosedTo = (file = '') => ({
  'no-restricted-imports': ['error', { patterns: [{
    regex: '/(?:units|bars)(?![\\w-])', importNames: Object.entries(makers).filter(([, files]) => !files.some((one) => one === file)).map(([name]) => name),
    message: 'Only one place makes this, so that one kind of number or name cannot pass for another. Use the value that was made there, or do this in that file: see "makers" in eslint.config.mjs.',
  }] }],
})

const knowsTheRunner = 'A test must not know what is running it, or it could pass or fail for the wrong reason. Remove this.'
const aroundTheCheck = ['process', 'globalThis', 'global'].map((name) => ({ name, message: knowsTheRunner }))
const runnerInTests = [
  { selector: 'MetaProperty', message: knowsTheRunner },
  { selector: 'ImportExpression', message: knowsTheRunner },
]

export default tseslint.config(
  { linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: 'error' } },
  {
    files: ['**/*.{ts,tsx,mts,cts,mjs}'],
    extends: [tseslint.configs.recommendedTypeChecked],
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
    plugins: {
      panner: {
        rules: {
          'keep-the-unit': keepTheUnit,
          'live-only-reads': liveOnlyReads,
          'no-adding-levels': noAddingLevels,
          'no-silencing-comments': noSilencingComments,
          'not-heard-apart': notHeardApart,
          'one-place-for-positions': onePlaceForPositions,
          'only-the-picture': onlyThePicture,
        },
      },
    },
    rules: {
      'panner/keep-the-unit': 'error',
      'panner/no-adding-levels': 'error',
      'panner/no-silencing-comments': 'error',
      // Covered by no-silencing-comments, which also says how to fix it.
      '@typescript-eslint/ban-ts-comment': 'off',
      // These would let Max's or the browser's names into core without a tsconfig change.
      // Written as a method, TypeScript lets the code behind it take another kind of number than it says.
      '@typescript-eslint/method-signature-style': 'error',
      '@typescript-eslint/triple-slash-reference': ['error', { lib: 'never', path: 'never', types: 'never' }],
      'no-restricted-syntax': ['error', ...casts, ...promises],
    },
  },
  {
    files: ['tests/**'],
    rules: {
      'no-restricted-properties': ['error', ...skippers, { object: 'vi', property: 'importActual', message: knowsTheRunner }],
      'no-restricted-syntax': ['error', ...casts, ...promises, ...skippedTests, ...runnerInTests],
    },
  },
  {
    files: ['tests/**'],
    ignores: ['tests/setup.ts'],
    rules: {
      'no-restricted-globals': ['error', ...aroundTheCheck],
      'no-restricted-imports': ['error', {
        paths: builtinModules.map((name) => ({ name, message: knowsTheRunner })),
        patterns: [{ group: ['node:*'], message: knowsTheRunner }],
      }],
    },
  },
  {
    files: ['browser/**'],
    rules: {
      'no-restricted-properties': ['error', ...skippers, ...browserSkippers],
      'no-restricted-syntax': ['error', ...casts, ...promises, ...skippedTests, ...runnerInTests],
      'no-restricted-globals': ['error', ...aroundTheCheck],
      'no-restricted-imports': ['error', {
        paths: builtinModules.map((name) => ({ name, message: knowsTheRunner })),
        patterns: [{ group: ['node:*'], message: knowsTheRunner }, { group: ['**/tools/**'], message: knowsTheRunner }, { group: ['@playwright/*', 'playwright*'], message: usesTheTool }],
      }],
    },
  },
  {
    files: ['browser/tool.ts'],
    rules: { 'no-restricted-imports': 'off' },
  },
  {
    // It is the one file that may look at what runs the tests, so it must not pass that on.
    files: ['tests/setup.ts'],
    rules: { 'no-restricted-syntax': ['error', ...casts, ...promises, { selector: ':matches(ExportNamedDeclaration, ExportDefaultDeclaration, ExportAllDeclaration)', message: knowsTheRunner }] },
  },
  {
    files: ['src/core/**'],
    rules: {
      'no-restricted-syntax': ['error', ...casts, ...promises, ...hidden, inherits],
      'no-restricted-globals': ['error', ...browser, ...max, ...clock, ...wayRound],
      'no-restricted-properties': [
        'error',
        { object: 'Math', property: 'random', message: 'The same messages must always give the same picture. Remove the random number, or pass it in.' },
      ],
    },
  },
  { files: ['src/core/**'], rules: makersClosedTo() },
  ...[...new Set(Object.values(makers).flat())].map((file) => ({ files: [`src/core/${file}.ts`], rules: makersClosedTo(file) })),
  { files: ['src/core/units/index.ts', 'src/core/memory/bars.ts'], rules: { 'no-restricted-syntax': ['error', ...promises, ...hidden, inherits] } },
  { files: ['src/view/**'], rules: { 'panner/not-heard-apart': 'error', 'panner/only-the-picture': 'error', ...onlyDrawsIn() } },
  // Allowed by the user on 2027-01-01, for these two files and nothing else: GUARDRAILS.md, "What `view` may do".
  { files: ['src/view/from-max.ts'], rules: onlyDrawsIn(['src', 'outlet']) },
  { files: ['src/view/worker.ts'], rules: onlyDrawsIn(['Worker', 'postMessage']) },
  {
    files: ['src/live/**'],
    rules: {
      'panner/live-only-reads': 'error',
      // "import { type X }" still loads the file it comes from. "import type { X }" does not.
      '@typescript-eslint/no-import-type-side-effects': 'error',
      'no-restricted-globals': ['error', ...browser, ...unseen],
      'no-restricted-properties': ['error', ...unseenMembers],
    },
  },
  { files: ['src/core/**', 'src/view/**'], ignores: ['src/core/mixer/desk.ts'], rules: { 'panner/one-place-for-positions': 'error' } },
  { files: ['src/**/*.d.ts'], rules: { 'no-restricted-syntax': ['error', { selector: 'Program', message: 'A file of declarations promises things that nobody has to write. Put the types and the code in an ordinary file.' }] } },
)
