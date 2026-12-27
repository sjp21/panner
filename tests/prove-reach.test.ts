import { expect, test } from 'vitest'
import { doesTheSame, neededBy, standsApart } from '../tools/prove/reach.mjs'

const before = `import { least } from './least'
// A note about later.
export const twice = (n: number) => n * least(n)
export function plain() { return Math.max(1, 2) }
`

test.each([
  ['a type', 'type Fresh = string\n', 'nobody'],
  ['a value', 'const fresh = 1\n', 'nobody'],
  ['a call', 'plain()\n', 'nobody'],
  ['an import of one thing', `import { most } from './most'\nvoid most\n`, 'nobody'],
  ['a name that the old part has', 'type least = 1\n', 'users'],
  ['a name that the old part takes from outside', 'const Math = { max: () => 1 }\n', 'users'],
  ['a name inside a pattern', 'const { Math } = { Math: 1 }\n', 'users'],
  ['a new property on a function', 'plain.extra = 1\n', 'users'],
  ['a new property, less in view', 'void [() => 1, (plain.extra = 1)]\n', 'users'],
  ['everything of another file', `export * from './most'\n`, 'users'],
  ['a type for every file', 'declare global { interface Window { fresh: 1 } }\n', 'everyone'],
  ['a type for another package', `declare module 'vitest' { interface Fresh { a: 1 } }\n`, 'everyone'],
])('who can see %s', (_, added, seenBy) => {
  expect(standsApart('/a.ts', before, before + added)).toBe(seenBy)
})

test('a change to what was there is seen by its users', () => {
  expect(standsApart('/a.ts', before, before.replace('n *', 'n +'))).toBe('users')
  expect(standsApart('/a.ts', before, `// @ts-nocheck\n${before}`)).toBe('users')
})

test('an ending that runs on into the new text is seen by its users', () => {
  expect(standsApart('/a.ts', 'export const one = f\n', 'export const one = f\n(1)\n')).toBe('users')
})

test('a file without imports or exports, or with a reference comment, is seen by every file', () => {
  expect(standsApart('/a.ts', '', 'interface Fresh { a: 1 }\n')).toBe('everyone')
  expect(standsApart('/a.ts', before, `/// <reference types="node" />\n${before}`)).toBe('everyone')
})

test.each([
  'type Fresh = string\n', 'interface Fresh { a: 1 }\n', 'const fresh = 1\n', 'const fresh = (n: number) => n\n', 'function fresh() { throw 1 }\n',
  'void ((n: number) => n)\n', 'const fresh = twice\n', 'void plain\n', `void (function () { throw 1 })\n`,
])('running a file does the same with this after it: %s', (added) => {
  expect(doesTheSame('/a.ts', before, before + added)).toBe(true)
})

test.each([
  'throw 1\n', 'plain()\n', 'void plain()\n', 'fresh\nconst fresh = 1\n', 'void fresh\nlet fresh = 1\n', 'let fresh\n', 'const fresh = [][0].a\n', 'void -(1n)\n',
  'Math.max = () => 0\n', '/* @__PURE__ */ Math.random()\n', 'void `${Symbol()}`\n', `'a' in 5\n`, 'for (;;) break\n', 'await 1\n',
  'class Fresh { static { throw 1 } }\n', 'class Fresh extends plain() {}\n', 'enum Fresh { a }\n', `import './most'\n`, `import { most } from './most'\n`,
  'void least\n', 'function Math() { return 1 }\n', 'const { fresh } = { fresh: 1 }\n', 'const fresh = 1, other = plain()\n',
])('running a file may do something else with this after it: %s', (added) => {
  expect(doesTheSame('/a.ts', before, before + added)).toBe(false)
})

test('a new export only shows to someone who asks for everything', () => {
  expect(doesTheSame('/a.ts', before, `${before}export const fresh = 1\n`)).toBe('unless listed')
  expect(doesTheSame('/a.ts', before, `${before}export const fresh = plain()\n`)).toBe(false)
})

test('a file needs what it imports, unless that is only a type', () => {
  expect(neededBy('/a.ts', `import a from './a'
import type b from './b'
import { type c } from './c'
import './d'
export { e } from './e'
export type { f } from './f'
export * from './g'
const h = () => import('./h')
const i = (name: string) => import(name)
import * as j from './j'
`).map(({ name, whole }) => (whole ? `all of ${name}` : name))).toEqual(['./a', './c', './d', './e', 'all of ./g', 'all of ./h', 'all of ?', 'all of ./j'])
})
