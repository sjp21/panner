import { expect, test } from 'vitest'
import { saidAbout } from '../tools/prove/planted.mjs'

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
