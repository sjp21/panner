import { expect, test } from 'vitest'
import { places, rows } from '../src/core'
import { differences, hear, lit, loop, nearby, picture, upTo } from './song'

// Word for word from GUARDRAILS.md, section 3. The ones marked todo wait for the code they test.
// The others start from sound that was already measured. Whether Max measures it correctly is not tested here.
// 55 Hz is row 8, 880 Hz is row 32. A place is the pan plus 50.

test('A bass tone at 31L lights only the low end at 31L.', () => {
  // Live says 31L when the slider is really at 30.5L.
  for (const pan of [-31, -30.5]) {
    const bass = { id: 'bass', now: [{ pan }], bars: { 1: [{ dots: [{ row: 8, step: 16, energy: 5 }] }] } }
    expect(differences(lit(picture([bass], 1)), nearby(new Map([['row 8, place 19', 0]])))).toEqual([])
  }
})

test('A dry source stays at its pan position; the same source with wide reverb spreads.', () => {
  const dry = { row: 32, step: 16, energy: 100 }
  const reverb = Array.from({ length: 33 }, (_, step) => ({ row: 32, step, energy: 1 })).filter(({ step }) => step !== 16)
  const at35R = (dots: readonly (typeof dry)[]) =>
    lit(picture([{ id: 'guitar', now: [{ pan: 35 }], bars: { 1: [{ dots }] } }], 1))
  const near85 = nearby(new Map([['row 32, place 85', 0]]))
  expect(differences(at35R([dry]), near85)).toEqual([])
  const spread = at35R([dry, ...reverb])
  // All the reverb together is 32, and no pan more than doubles it. So only where the dry sound is can anything reach its 100.
  expect([...spread].filter(([, db]) => db >= 0).map(([spot]) => spot)).toEqual([...near85.keys()])
  // Wide sound reaches every place, with no empty stripes between the 33 positions it is kept at.
  expect(spread.size).toBe(101)
  const passed = Array.from({ length: 101 }, (_, place) => place).filter((place) => place % 9 !== 0).map((place) => upTo(spread, 32, place))
  expect(passed.filter((energy, i) => !(energy > (passed[i - 1] ?? 0) + 1e-6))).toEqual([])
})

test('Doubles at 35L and 35R show as two sounds, not one in the center.', () => {
  const double = (id: string, pan: number) => ({ id, now: [{ pan }], bars: { 1: [{ dots: [{ row: 32, step: 16, energy: 3 }] }] } })
  const want = nearby(new Map([['row 32, place 15', 0], ['row 32, place 85', 0]]))
  expect(differences(lit(picture([double('left', -35), double('right', 35)], 1)), want)).toEqual([])
})

test.todo('Pink noise reads level from 20 Hz to 20 kHz. (A 3 dB tilt was nearly added twice.)')
test.todo('Brightness never falls as level rises.')
test.todo('A sound with one side flipped does not pile up in the center.')
// "A bass through a saturated group does not appear where it never was." is in groups.test.ts, with the other groups.

test('Unheard data never looks like silence.', () => {
  // The piano was heard in bar 1 and made no sound. Nothing was heard in bar 2.
  const piano = hear([{ id: 'piano', bars: { 1: [{ dots: [] }] } }, { id: 'vocal', bars: {} }])
  const states = (bar: number) => {
    const shown = loop(piano, bar)
    return new Set(rows.flatMap((row) => places.map((place) => shown.at(place, row).state)))
  }
  expect(states(1)).toEqual(new Set(['silent']))
  expect(states(2)).toEqual(new Set(['nothing heard yet']))
  // The vocal was missed in bar 1, so the picture is not all there, and the line says so.
  expect(loop(piano, 1).changed).toEqual(['vocal'])
})
