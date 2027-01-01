import { expect, test } from 'vitest'
import { planted, saidAbout } from '../tools/prove/planted.mjs'

const output = `
== lint: FAILED

/tmp/copy-1/src/view/one.ts
  3:5  error  Do not add   decibels  panner/no-adding-levels

/tmp/copy-1/src/view/other.ts
  1:1  error  view only draws  no-restricted-globals

== unused code: FAILED
Unused files (1)
src/view/other.ts
Unused exports (1)
sum  function  src/view/one.ts:3:17
`

test('a message counts only for the file that it is about', () => {
  expect(saidAbout(output, 'src/view/one.ts')).toContain('Do not add decibels')
  expect(saidAbout(output, 'src/view/one.ts')).not.toContain('view only draws')
  expect(saidAbout(output, 'src/view/one.ts')).not.toContain('Unused files')
  expect(saidAbout(output, 'src/view/other.ts')).toContain('Unused files (1) src/view/other.ts')
  expect(saidAbout(output, 'src/view/missing.ts')).toBe('')
})

// By the number that the name of the file starts with. Otherwise a mistake can seem caught because of a detail in its own first lines.
const ofItsRule: Record<string, RegExp> = {
  1: /^Read a spot with answerFor|get the same answer|satisfy the constraint/,
  2: /^Do not add (?:decibels|gain)|gives back a level as any number|takes the list as plain numbers|^Argument of unary negation/,
  3: /reads a message from Live|keeps one model|reads the answer back|looks at something else|straight to parse|view-uses-the-front-door/,
  4: /view only draws/,
  5: /Only one place makes this|from the pan slider|Casts hide|A copy with other contents|declared but not written|takes the list as plain numbers/,
  6: /from the pan slider/,
  7: /declared but not written|without making it|promises things|one signature|Shorthand method|declaration merging|builds on another/,
  8: /^Unused files|core-stands-alone|view-uses-core-only/,
  9: /live-stands-alone|require|still loads the file|side effe|could not be resolved/,
}
test.each(planted.flatMap(({ each = [] }) => each))('%s asks for the message of its own rule', (file, says) => {
  // The names of test files are what rule 8 is about, so those have no number.
  const [, rule = '8'] = /planted-(\d)/.exec(file) ?? []
  expect(says).toMatch(ofItsRule[rule] ?? /^$/)
})

test('the tests that never run use only the front door of core, so that a change inside it does not break them in a second way', () => {
  const files = Object.entries(planted.find(({ name }) => name.endsWith('tests that never run'))?.add ?? {})
  expect(files.length).toBeGreaterThan(0)
  expect(files.filter(([, code]) => /from '[^']*\/src\/core\//.test(code)).map(([file]) => file)).toEqual([])
})
