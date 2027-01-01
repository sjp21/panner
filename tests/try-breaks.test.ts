// tools/breaks decides whether the tests notice a broken core. A wrong answer there would go unseen, so here it gets a
// small example where the right answers are known: a core of three files, and tests that miss some breaks on purpose.
import ts from 'typescript'
import { expect, test } from 'vitest'
import { load, prepare } from '../tools/breaks/load.mjs'
import { startWorkers } from '../tools/breaks/workers.mjs'

/** These files are only here, not on the disk. */
const files = (texts: Readonly<Record<string, string>>) => new Map(Object.entries(texts).map(([name, text]) => [`/example/${name}`, text]))

const core = files({
  'core/total.ts': `
const isSilent = (total: Total) => total.loudest() === 0
export class Total {
  readonly #energy = [3, 0]
  loudest() { return Math.max(...this.#energy) }
  silent() { return isSilent(this) ? 'silent' : 'heard' }
}
export const startsAt = [1].length === 1 ? 5 : nowhere()
function nowhere(): never { throw new Error('There is nowhere to start') }
`,
  'core/sums.ts': `
export const add = (a: number, b: number) => a + b
export const cases = () => [1, 2]
export const first = (list: readonly number[]) => list[0] ?? 0
export function count(to: number) {
  let steps = 0
  for (let step = 0; step < to; step++) steps++
  return steps
}
const seen: number[] = []
export function once(value: number) {
  seen.push(value)
  const many = seen.length
  seen.length = 0
  return many
}
`,
  // Only this file minds when `first` can give nothing, and it is in a folder of its own.
  'core/parts/uses.ts': `
import { first } from '../sums'
import { startsAt } from '../total'
export const firstPlusOne = (list: readonly number[]) => first(list) + Math.sign(startsAt)
`,
})
const examples = files({
  'tests/sums.test.ts': `
import { expect, test } from 'vitest'
import { firstPlusOne } from '../core/parts/uses'
import { add, count, once } from '../core/sums'
test('adds', () => { expect(add(2, 1)).toBe(3) })
test('counts', () => { expect(count(4)).toBe(4) })
test('the first of a list', () => { expect(firstPlusOne([4])).toBe(5) })
test('one at a time', () => { expect(once(1)).toBe(1) })
test('one at a time, again', () => { expect(once(2)).toBe(1) })
`,
  'tests/total.test.ts': `
import { expect, test } from 'vitest'
import { startsAt, Total } from '../core/total'
test('hears it', () => { expect(new Total().silent()).toBe('heard') })
test('has a start', () => { expect(startsAt).toBeGreaterThan(0) })
`,
  'tests/cases.test.ts': `
import { expect, test } from 'vitest'
import { cases } from '../core/sums'
test.each(cases())('each case is above 0', (one) => { expect(one).toBeGreaterThan(0) })
`,
})

/** Breaks the one place where \`code\` stands. */
const breakAt = (id: string, code: string, text: string) => {
  const [found, ...more] = [...core].filter(([, whole]) => whole.includes(code))
  if (!found || more.length > 0 || found[1].split(code).length !== 2) throw new Error(`${code} is not in exactly one place`)
  const start = found[1].indexOf(code)
  return { id, file: found[0], start, end: start + code.length, text }
}
const answers = {
  'a wrong sum': { change: ['a + b', 'a - b'], verdict: 'caught' },
  // On good code the types pass here only because the class is not standing in a block of its own.
  'the wrong word, in a class that uses itself': { change: [`isSilent(this) ? 'silent' : 'heard'`, `isSilent(this) ? 'silent' : ''`], verdict: 'caught' },
  'no cases left, so no tests either': { change: ['[1, 2]', '[]'], verdict: 'caught' },
  'one case less': { change: ['=> [1, 2]', '=> [2]'], verdict: 'missed' },
  'a case that fails': { change: ['() => [1, 2]', '() => [1, 2, -1]'], verdict: 'caught' },
  'a start nobody checks': { change: ['? 5', '? 6'], verdict: 'missed' },
  'a loop that never ends': { change: ['step++', 'step--'], verdict: 'endless' },
  'no start': { change: ['].length === 1', '].length !== 1'], verdict: 'does not load' },
  'text for a number': { change: ['let steps = 0', `let steps = ''`], verdict: 'refused by types' },
  'nothing for a number, which only another file minds': { change: ['list[0] ?? 0', 'list[0]'], verdict: 'refused by types' },
  // This changes a type, and yet nobody minds. It is only seen if the other files that `uses.ts` needs are found.
  'another type that is fine as well': { change: ['list[0] ?? 0', 'list.length as 1 | 2'], verdict: 'caught' },
  // Each test alone still passes. They only fail after one another, so it depends on the order, and it does not count.
  'something left behind for the next test': { change: ['seen.length = 0', ';'], verdict: 'missed' },
} as const

test('every kind of break gets the right answer, whichever test goes first', async () => {
  const breaks = Object.entries(answers).map(([id, { change: [code, text] }]) => breakAt(id, code, text))
  const outcomes = await startWorkers(2, core, examples).tryAll(breaks, new Map())
  expect(Object.fromEntries([...outcomes].map(([id, { verdict }]) => [id, verdict])))
    .toEqual(Object.fromEntries(Object.entries(answers).map(([id, { verdict }]) => [id, verdict])))
})

test.each([
  ['a test that needs another to go first', 'before = 1 })\ntest("needs it", () => { expect(before).toBe(1) })', 'expected +0 to be 1'],
  ['a promise to check something, which is not kept here', 'expect.assertions(2) })', 'expect.assertions is not known'],
  ['something to do after each test of one group', '})\ndescribe("group", () => { afterEach(() => undefined) })', 'afterEach inside a group is not known'],
  ['something to wait for after each test', '})\nafterEach(async () => { await add(1, 1) })', 'waited for after each test is not known'],
  ['a group that has to be waited for', '})\ndescribe("group", async () => { await add(1, 1) })', 'has to be waited for'],
])('%s stops the check instead of passing', async (_, rest, message) => {
  const examples = files({ 'tests/one.test.ts': `
import { afterEach, describe, expect, test } from 'vitest'
import { add } from '../core/sums'
let before = 0
test('first', () => { expect(add(1, 1)).toBe(2); ${rest}
` })
  await expect(startWorkers(2, core, examples).tryAll([breakAt('one', 'a + b', 'a - b')], new Map())).rejects.toThrow(message)
})

test.each([`export { add }`, `export * from './sums'`, `export * as sums from './sums'`, `export default 1`, `export enum Side { left }`])('%s is not skipped in silence', (text) => {
  const file = ts.createSourceFile('/example/one.ts', text, ts.ScriptTarget.ES2022, true)
  expect(() => load(file.fileName, () => prepare(file).whole(), new Map())).toThrow('not known here yet')
})

test('a file that only hands on what is in others: a break behind it is noticed through it', async () => {
  const behindADoor = files({ 'core/door.ts': `
export { add, first as firstOf } from './sums'
export type { Total } from './total'
` })
  const examples = files({ 'tests/door.test.ts': `
import { expect, test } from 'vitest'
import { add, firstOf } from '../core/door'
test('adds', () => { expect(add(2, 1)).toBe(3) })
test('the first of a list', () => { expect(firstOf([4])).toBe(4) })
` })
  const breaks = [breakAt('adds', 'a + b', 'a - b'), breakAt('first', 'list[0] ?? 0', 'list[1] ?? 0'), breakAt('unseen', 'steps++\n', 'steps--\n')]
  const outcomes = await startWorkers(2, new Map([...core, ...behindADoor]), examples).tryAll(breaks, new Map())
  expect(Object.fromEntries([...outcomes].map(([id, { verdict }]) => [id, verdict]))).toEqual({ adds: 'caught', first: 'caught', unseen: 'missed' })
})

test('what is checked after each test counts for that test, also when a file for several tests asks for it', async () => {
  const examples = files({
    'tests/adding.ts': `
import { afterEach, expect } from 'vitest'
import { add } from '../core/sums'
let sum = 0
afterEach(() => { expect(sum).toBe(3) })
export const addUp = () => { sum = add(2, 1) }
`,
    'tests/after.test.ts': `
import { expect, test } from 'vitest'
import { first } from '../core/sums'
import { addUp } from './adding'
test('adds', () => { addUp() })
test('the first of a list, and adds', async () => { addUp(); expect(await Promise.resolve(first([4]))).toBe(4) })
`,
  })
  const breaks = [breakAt('adds', 'a + b', 'a - b'), breakAt('first', 'list[0] ?? 0', 'list[1] ?? 0'), breakAt('unseen', 'steps++\n', 'steps--\n')]
  const outcomes = await startWorkers(2, core, examples).tryAll(breaks, new Map())
  expect(Object.fromEntries([...outcomes].map(([id, { verdict }]) => [id, verdict]))).toEqual({ adds: 'caught', first: 'caught', unseen: 'missed' })
})

test('tests may use a tool that is plain JavaScript and reads a file', async () => {
  const examples = files({
    'tests/tool.mjs': `
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
export const tripled = (value) => (readFileSync('package.json', 'utf8') !== '' ? runInNewContext('3 * value', { value }) : 0)
`,
    'tests/tool.test.ts': `
import { expect, test } from 'vitest'
import { add } from '../core/sums'
import { tripled } from './tool.mjs'
test('adds', () => { expect(tripled(add(2, 1))).toBe(9) })
`,
  })
  const breaks = [breakAt('adds', 'a + b', 'a - b'), breakAt('unseen', 'steps++\n', 'steps--\n')]
  const outcomes = await startWorkers(2, core, examples).tryAll(breaks, new Map())
  expect(Object.fromEntries([...outcomes].map(([id, { verdict }]) => [id, verdict]))).toEqual({ adds: 'caught', unseen: 'missed' })
})

test('a tool that writes a file stops the check, because several breaks are tried at the same time', async () => {
  const examples = files({
    'tests/tool.mjs': `
import { writeFileSync } from 'node:fs'
export const keep = (value) => { writeFileSync('/dev/null', String(value)) }
`,
    'tests/tool.test.ts': `
import { expect, test } from 'vitest'
import { add } from '../core/sums'
import { keep } from './tool.mjs'
test('adds', () => { keep(add(2, 1)); expect(add(2, 1)).toBe(3) })
`,
  })
  await expect(startWorkers(2, core, examples).tryAll([breakAt('adds', 'a + b', 'a - b')], new Map())).rejects.toThrow('writeFileSync')
})
