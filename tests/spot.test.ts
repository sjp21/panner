import { expect, test } from 'vitest'
import { answerFor, inDb, type Spot } from '../src/core'
import { songDb } from '../src/core/units'

const words = (spot: Spot) => answerFor(spot, { heard: (level) => `${inDb(level)} dB`, silent: 'open', 'nothing heard yet': 'not played yet' })

test('heard, silent and nothing heard yet each get their own answer', () => {
  expect(words({ state: 'heard', level: songDb(-12) })).toBe('-12 dB')
  expect(words({ state: 'silent' })).toBe('open')
  expect(words({ state: 'nothing heard yet' })).toBe('not played yet')
})
