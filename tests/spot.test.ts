import { expect, test } from 'vitest'
import { inDb, songDb } from '../src/core/make'
import { answerFor } from '../src/core/spot'
import type { Spot } from '../src/core/types'

const words = (spot: Spot) => answerFor(spot, { heard: (level) => `${inDb(level)} dB`, silent: 'open', 'nothing heard yet': 'not played yet' })

test('heard, silent and nothing heard yet each get their own answer', () => {
  expect(words({ state: 'heard', level: songDb(-12) })).toBe('-12 dB')
  expect(words({ state: 'silent' })).toBe('open')
  expect(words({ state: 'nothing heard yet' })).toBe('not played yet')
})
