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
]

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
const wayRound = [
  { name: 'globalThis', message: 'core uses no globals from outside. Pass what you need in as an argument.' },
]

const aroundTheCheck = ['process', 'globalThis', 'global'].map((name) => ({
  name,
  message: 'A test must not know what is running it, or it could pass or fail for the wrong reason. Remove this.',
}))

export default tseslint.config(
  // Copies that Stryker makes while it runs. Git ignores them too.
  { ignores: ['reports/'] },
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
      'no-restricted-properties': ['error', ...skippers],
      'no-restricted-syntax': ['error', ...casts, ...promises, ...skippedTests],
    },
  },
  { files: ['tests/**'], ignores: ['tests/setup.ts'], rules: { 'no-restricted-globals': ['error', ...aroundTheCheck] } },
  { files: ['src/core/make.ts'], rules: { 'no-restricted-syntax': ['error', ...promises] } },
  {
    files: ['src/core/**'],
    rules: {
      'no-restricted-globals': ['error', ...browser, ...max, ...clock, ...wayRound],
      'no-restricted-properties': [
        'error',
        { object: 'Math', property: 'random', message: 'The same messages must always give the same picture. Remove the random number, or pass it in.' },
      ],
    },
  },
  { files: ['src/view/**'], rules: { 'no-restricted-globals': ['error', ...max] } },
  {
    files: ['src/live/**'],
    rules: { 'panner/live-only-reads': 'error', 'no-restricted-globals': ['error', ...browser] },
  },
)
