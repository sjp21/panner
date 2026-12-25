import { describe, test } from 'vitest'

/**
 * Hand-worked test fixture from WALKTHROUGHS.md ("Example worked by hand").
 *
 * Kept as test.todo in the skeleton milestone because GUARDRAILS.md forbids
 * product math, export declare functions, and src/core/make.ts until Step 3 (core),
 * and AGENTS.md forbids fake-passing tests.
 *
 * Fixture inputs (2 bars, energy in made-up units, before fader and pan):
 * - Bass, 55 Hz (row 50-57 Hz), center:
 *     Bar 1: 100, Bar 2: 100, Pan: C, Fader: 0 dB (gain 1.0)
 * - Guitar, 880 Hz (row 806-905 Hz), center:
 *     Bar 1: 100, Bar 2: silent, Pan: 25R, Fader: -10 dB (energy gain 0.1)
 * - Reverb return (row 806-905 Hz), 25L, center, 25R:
 *     Bar 1: 1 each, Bar 2: 1 each, Pan: C, Fader: 0 dB (gain 1.0)
 *
 * Expected answers (0 dB = loudest single spot = Bass at 100):
 * - Bass row, C:       Bar 1 = 0 dB,   Bar 2 = 0 dB,   Average = 0 dB
 * - Guitar row, 25R:   Bar 1 = -9.6 dB (11), Bar 2 = -20 dB (1), Average = -12.2 dB (6)
 * - Guitar row, C:     Bar 1 = -20 dB, Bar 2 = -20 dB, Average = -20 dB
 * - Guitar row, 25L:   Bar 1 = -20 dB, Bar 2 = -20 dB, Average = -20 dB
 * - Everywhere else:   silent
 *
 * Mistakes caught:
 * - Averaging decibels instead of energy (-14.8 dB instead of -12.2 dB)
 * - Treating fader as amplitude 0.316 instead of energy 0.1 (-4.9 dB instead of -9.6 dB)
 * - Ignoring the fader (0 dB instead of -9.6 dB)
 * - Drawing a blank picture (every assertion fails)
 */
describe('Hand-worked example fixture (WALKTHROUGHS.md)', () => {
  test.todo('Bar 1: Bass row C is 0 dB, Guitar row 25R is -9.6 dB (energy 11), C and 25L are -20 dB, everywhere else silent')
  test.todo('Bar 2: Bass row C is 0 dB, Guitar row 25R/C/25L are -20 dB (energy 1 each), everywhere else silent')
  test.todo('Average of bars 1 and 2: Guitar row 25R averages energy to 6 (-12.2 dB, not -14.8 dB from averaging dB)')
  test.todo('Moving Guitar pan to 35R updates Bar 1 immediately: 35R becomes -10 dB (energy 10), 25R drops to -20 dB (energy 1), return unchanged')
  test.todo('Hard left and right: left-only sound of energy 10 stays 10 at 50L when pan=C, becomes 20 (+3 dB) at pan=50L, and is silent at pan=50R')
})
