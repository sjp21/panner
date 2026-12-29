import { expect, test } from 'vitest'
import { unaccounted } from '../tools/browser/reporter.mjs'

const walkthroughs = '# Walkthroughs\n\n## 1. Opening\ntext\n\n## 2. Closing\ntext\n'

test('every part has a browser test, or a reason why not', () => {
  expect(unaccounted(['1. Opening'], walkthroughs, { '2. Closing': 'not built yet' })).toEqual([])
})

test('a part with neither is named', () => {
  expect(unaccounted(['1. Opening'], walkthroughs, {})).toEqual([expect.stringContaining('No browser test: "2. Closing"')])
})

test('a reason has to go once there is a test', () => {
  expect(unaccounted(['1. Opening', '2. Closing'], walkthroughs, { '2. Closing': 'not built yet' })).toEqual([expect.stringContaining('"2. Closing" has a browser test now')])
})

test('a reason for a part that is not there is named', () => {
  expect(unaccounted(['1. Opening', '2. Closing'], walkthroughs, { '3. Gone': 'not built yet' })).toEqual([expect.stringContaining('no part called "3. Gone"')])
})
