import { expect, test } from 'vitest'
import { differences } from '../tools/prove/differences.mjs'
import { comparisonFor } from '../tools/prove/when.mjs'

const run = (copy: number, { types = '', lint = '', tests = '', passing = '' }) => {
  const part = (name: string, report: string, otherwise = '') => `\n== ${name}: ${report === '' ? `passed\n${otherwise}` : `FAILED\n${report}`}\n`
  const failed = types + lint + tests !== ''
  return { status: failed ? 1 : 0, output: `${part('types', types)}${part('lint', lint)}${part('tests', tests, passing)}\n${failed ? 'FAILED. How to fix:\n- advice\n' : 'All checks passed.\n'}`.replaceAll('COPY', `/tmp/work/copy-${copy}`) }
}
const types = `COPY/src/core/types.ts(1,1): error TS2322: Type 'string' is not assignable to type 'number'.`
const tests = ' × tests/a.test.ts > one 12ms\n   → wrong\n FAIL  tests/a.test.ts > one\nError: wrong\n   Duration  1.20s'

test('runs that only differ in their folder and their times are the same', () => {
  expect(differences(run(1, { types, tests }), run(2, { types, tests: tests.replace('12ms', '340ms').replace('1.20s', '9s') }))).toEqual([])
  expect(differences(run(1, {}), run(2, {}))).toEqual([])
})

test('how often a click was tried is not a difference, but what follows it is', () => {
  const click = (tries: number, next: string) => ({ lint: `Failed: one\nError: locator.click: too late\nCall log:\n  - waiting for a button\n    ${tries} × waiting for it to stand still${'\n      - done'.repeat(tries)}\n\nFailed: ${next}` })
  expect(differences(run(1, click(28, 'two')), run(2, click(29, 'two')))).toEqual([])
  expect(differences(run(1, click(28, 'two')), run(2, click(28, 'three')))).not.toEqual([])
})

test('fewer test files are fine when the tests pass', () => {
  const passing = ' ✓ tests/a.test.ts > one 12ms\n ✓ tests/b.test.ts > two 3ms\n Test Files  2 passed (2)'
  expect(differences(run(1, { passing }), run(2, { passing: 'This cannot change what any test does.' }))).toEqual([])
  expect(differences(run(1, { passing }), run(2, { passing: ' ✓ tests/b.test.ts > two 4ms\n Test Files  1 passed (1)' }))).toEqual([])
  expect(differences(run(1, { passing }), run(2, { passing: ' ✓ tests/b.test.ts > three 4ms' }))).not.toEqual([])
})

test('fewer test files are fine when the tests fail all the same', () => {
  expect(differences(run(1, { tests: `${tests}\n FAIL  tests/b.test.ts > two\nError: also wrong` }), run(2, { tests }))).toEqual([])
})

test.each([
  ['a check that fails only with the real tools', { types }, {}],
  ['a check that fails only with the loaded tools', {}, { types }],
  ['another check that fails', { types }, { lint: types }],
  ['one more check that fails', { types }, { types, lint: 'one problem' }],
  ['tests that fail only with the real tools', { types, tests }, { types }],
  ['other words', { types }, { types: types.replace('string', 'boolean') }],
  ['another line', { types }, { types: types.replace('(1,1)', '(2,1)') }],
  ['another test', { tests }, { tests: tests.replaceAll('one', 'two') }],
  ['a second failure that only the real tools see in the same file', { tests: `${tests}\n FAIL  tests/a.test.ts > two` }, { tests }],
  ['a failure without a test', { tests }, { tests: 'killed' }],
  ['another reason in a test', { tests }, { tests: tests.replace('Error: wrong', 'Error: late') }],
])('%s is a difference', (_, real, loaded) => {
  expect(differences(run(1, real), run(2, loaded))).not.toEqual([])
})

test('a tool that breaks down is a difference', () => {
  expect(differences(run(1, { types }), { status: null, output: 'Error: typed.mjs stopped' })).not.toEqual([])
  expect(differences({ status: null, output: 'Error: no space left' }, { status: null, output: 'Error: typed.mjs stopped' })).not.toEqual([])
})

test.each([
  'tools/prove.mjs', 'tools/prove/reach.mjs', 'tools/prove/when.mjs', 'tools/prove/planted.mjs', 'tools/check.mjs', 'tools/no-skipped-tests.mjs', 'tools/lint-rules/live-only-reads.mjs', 'tools/something-new.mjs',
  'package.json', 'package-lock.json', 'eslint.config.mjs', '.dependency-cruiser.mjs', 'knip.json', 'vitest.config.mjs', 'tsconfig.base.json', 'tsconfig.json', 'src/core/tsconfig.json',
  'tests/tsconfig.json', 'src/view/tsconfig.build.json', 'src/core/eslint.config.mjs', 'tests/vitest.config.ts', 'src/package.json', 'tests/setup.ts', '.github/workflows/check.yml', 'something-new.json',
])('a change to %s needs every break compared', (file) => {
  expect(comparisonFor([file])).toBe('all')
  expect(comparisonFor(['README.md', 'tools/prove/breaks.mjs', file])).toBe('all')
})

test.each(['tools/prove/breaks.mjs', 'tools/prove/planted/refused/view/1-new.txt', 'tools/prove/planted/allowed/core/2-new.txt'])('a change to %s, a list of mistakes, needs only the new ones compared', (file) => {
  expect(comparisonFor([file, 'src/core/mixer.ts'])).toBe('new')
})

test.each(['src/core/mixer.ts', 'src/view/index.ts', 'tests/known-answers.test.ts', 'README.md', 'studies/a.mjs', 'live-tests/pan.wav', 'tools/breaks/load.mjs', 'tools/mutate.mjs', 'tools/prove/page.mjs'])('a change to %s needs no comparison', (file) => {
  expect(comparisonFor([file])).toBe('none')
})

test('no change needs no comparison', () => {
  expect(comparisonFor([])).toBe('none')
})
