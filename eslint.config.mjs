import { builtinModules } from 'node:module'
import tseslint from 'typescript-eslint'
import { liveOnlyReads } from './tools/lint-rules/live-only-reads.mjs'
import { noAddingLevels } from './tools/lint-rules/no-adding-levels.mjs'
import { noSilencingComments } from './tools/lint-rules/no-silencing-comments.mjs'

const castAdvice =
  'Casts hide mistakes. Let TypeScript work the type out, or check the value first. Only src/core/make.ts may make the special types.'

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
    selector: 'TSDeclareFunction[declare=true]',
    message: 'A function that is declared but not written passes the checks and then crashes. Write it, or leave it out.',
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
const unseenAdvice = 'This can send a message to Live that no check sees. Call outlet directly, or pass the value in as an argument.'
const unseen = ['globalThis', 'eval', 'Function', 'Global'].map((name) => ({ name, message: unseenAdvice }))
// The first makes a function out of text. The second hands out any member, and says nothing about its type.
const unseenMembers = ['constructor', 'getOwnPropertyDescriptor'].map((property) => ({ property, message: unseenAdvice }))
const hidden = [
  { selector: 'ImportExpression', message: 'The boundary check cannot follow an import made while running. Import it at the top of the file.' },
  {
    selector: ':matches(:not(MemberExpression) > Identifier[name="Math"], MemberExpression[computed=true] > Identifier[name="Math"])',
    message: 'Write Math.something out in full, so that a random number cannot hide behind another name.',
  },
]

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
          'live-only-reads': liveOnlyReads,
          'no-adding-levels': noAddingLevels,
          'no-silencing-comments': noSilencingComments,
        },
      },
    },
    rules: {
      'panner/no-adding-levels': 'error',
      'panner/no-silencing-comments': 'error',
      // Covered by no-silencing-comments, which also says how to fix it.
      '@typescript-eslint/ban-ts-comment': 'off',
      // These would let Max's or the browser's names into core without a tsconfig change.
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
      'no-restricted-syntax': ['error', ...casts, ...promises, ...hidden],
      'no-restricted-globals': ['error', ...browser, ...max, ...clock, ...wayRound],
      'no-restricted-properties': [
        'error',
        { object: 'Math', property: 'random', message: 'The same messages must always give the same picture. Remove the random number, or pass it in.' },
      ],
    },
  },
  { files: ['src/core/make.ts'], rules: { 'no-restricted-syntax': ['error', ...promises, ...hidden] } },
  { files: ['src/view/**'], rules: { 'no-restricted-globals': ['error', ...max] } },
  {
    files: ['src/live/**'],
    rules: {
      'panner/live-only-reads': 'error',
      'no-restricted-globals': ['error', ...browser, ...unseen],
      'no-restricted-properties': ['error', ...unseenMembers],
    },
  },
)
