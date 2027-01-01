// What Live did, measured from the user's own exports by studies/live_curves.py (the "measured" columns).
// A tone on the left and one on the right, both equally loud before the mixer.
import { expect, test } from 'vitest'
import { dryAt, lit, picture, type Knobs } from './song'

const left = 20
const right = 40
const reference = 50

/** How far the sliders turned each side up or down, in dB. The reference is so loud that it is always 0 dB. */
function sides(now: readonly Knobs[]) {
  const tones = { id: 'tones', now, bars: { 1: [{ dots: [{ row: left, step: 0, energy: 1 }, { row: right, step: 32, energy: 1 }] }] } }
  const loud = { id: 'reference', bars: { 1: [{ dots: [{ row: reference, step: 16, energy: 1000 }] }] } }
  const shown = lit(picture([tones, loud], 1))
  expect(shown.get(`row ${reference}, place 50`)).toBe(0)
  // A tone in one channel stays at the edge, where it reaches 4 places inward. Nothing of it may be anywhere else.
  const side = (row: number, edge: number) => {
    const level = dryAt(shown, row, edge)
    expect([...shown.keys()].filter((spot) => spot.startsWith(`row ${row},`))).toHaveLength(level === 'silent' ? 0 : 5)
    return level === 'silent' ? level : level + 30
  }
  return [side(left, 0), side(right, 100)]
}

function expectSides(now: readonly Knobs[], want: readonly (number | 'silent')[]) {
  const got = sides(now)
  want.forEach((level, side) => {
    if (level === 'silent') expect(got[side]).toBe('silent')
    else expect(got[side]).toBeCloseTo(level, 2)
  })
}

test.each([
  { shown: '50L', pan: -49.5, want: [3.01, -39.088] },
  { shown: '31L', pan: -30.5, want: [2.596, -7.403] },
  { shown: '10L', pan: -10.25, want: [1.194, -1.653] },
  { shown: 'C', pan: 0, want: [0, 0] },
  { shown: '10R', pan: 10.25, want: [-1.653, 1.194] },
  { shown: '35R', pan: 35.25, want: [-9.77, 2.775] },
  { shown: '50R', pan: 50, want: ['silent', 3.01] },
] as const)('the pan slider at $shown', ({ pan, want }) => {
  expectSides([{ pan }], want)
})

test.each([6, -6, -12, -24, -40])('the fader at %d dB', (faderDb) => {
  expectSides([{ faderDb }], [faderDb, faderDb])
})

test('the fader at the very top, worked out with the formula in INTERFACE.md', () => {
  // A computer makes this 6.000000000000001.
  const faderDb = 40 * (1 - 0.85)
  expectSides([{ faderDb }], [6, 6])
})

test('the fader all the way down', () => {
  expectSides([{ faderDb: '-inf' }], ['silent', 'silent'])
})

// A track in a group that is at 25R and -6 dB. Each pan and fader counts once, the track's first.
test.each([
  { pan: 0, want: [-11.333, -3.678] },
  { pan: -31.25, want: [-8.705, -11.411] },
])('a track at $pan inside a group', ({ pan, want }) => {
  expectSides([{ pan }, { pan: 25, faderDb: -6 }], want)
})
