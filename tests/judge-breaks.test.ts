import { expect, test } from 'vitest'
import { judge } from '../tools/judge-breaks.mjs'

const missed = (count: number) => Array.from({ length: count }, (_, i) => ({ file: 'src/core/a.ts', line: `line ${i}`, code: '<', became: '<=' }))
const explained = (count: number) => missed(count).map((item) => ({ ...item, why: 'No test can tell.' }))

test.each([
  { name: 'all caught', caught: 100, missed: 0, listed: 0, ok: true },
  { name: 'exactly 90%, with nothing explained', caught: 90, missed: 10, listed: 0, ok: true },
  { name: 'a little under 90%, with nothing explained', caught: 89, missed: 11, listed: 0, ok: false },
  { name: 'a little under 90%, with enough of it harmless', caught: 89, missed: 11, listed: 2, ok: true },
  { name: 'a little under 90%, with too little of it harmless', caught: 87, missed: 13, listed: 2, ok: false },
  { name: 'exactly 85%, all harmless', caught: 85, missed: 15, listed: 15, ok: true },
  { name: 'under 85%, all harmless', caught: 84, missed: 16, listed: 16, ok: false },
  { name: 'nothing ran', caught: 0, missed: 0, listed: 0, ok: false },
])('$name', ({ caught, missed: count, listed, ok }) => {
  expect(judge(caught, missed(count), explained(listed)).ok).toBe(ok)
})

test('a harmless break that is no longer missed has to come off the list', () => {
  const { ok, report } = judge(99, missed(1), explained(2))
  expect(ok).toBe(false)
  expect(report).toContain('Take it off the list: ["src/core/a.ts","line 1","<","<="]')
})

test('every missed break is shown, with its reason if it has one', () => {
  const { report } = judge(98, missed(2), explained(1))
  expect(report).toContain('Caught 98 of 100 breaks: 98.0%. Without the harmless ones: 99.0%.')
  expect(report).toContain('src/core/a.ts: line 0\n    <  ->  <=\n    No test can tell.')
  expect(report).toContain('src/core/a.ts: line 1\n    <  ->  <=\n    NOT EXPLAINED')
})
