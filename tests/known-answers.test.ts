import { expect, test } from 'vitest'
import { differences, lit, picture } from './song'

// Word for word from GUARDRAILS.md, section 3. The ones marked todo wait for the code they test.
// The others start from sound that was already measured. Whether Max measures it correctly is not tested here.
// 55 Hz is row 8, 880 Hz is row 32. A place is the pan plus 50.

test('A bass tone at 31L lights only the low end at 31L.', () => {
  // Live says 31L when the slider is really at 30.5L.
  for (const pan of [-31, -30.5]) {
    const bass = { id: 'bass', now: [{ pan }], bars: { 1: [{ dots: [{ row: 8, step: 16, energy: 5 }] }] } }
    expect(differences(lit(picture([bass], 1)), new Map([['row 8, place 19', 0]]))).toEqual([])
  }
})

test('A dry source stays at its pan position; the same source with wide reverb spreads.', () => {
  const dry = { row: 32, step: 16, energy: 100 }
  const reverb = Array.from({ length: 33 }, (_, step) => ({ row: 32, step, energy: 1 })).filter(({ step }) => step !== 16)
  const at35R = (dots: readonly (typeof dry)[]) =>
    lit(picture([{ id: 'guitar', now: [{ pan: 35 }], bars: { 1: [{ dots }] } }], 1))
  expect([...at35R([dry]).keys()]).toEqual(['row 32, place 85'])
  const spread = at35R([dry, ...reverb])
  expect(spread.get('row 32, place 85')).toBe(0)
  // Wide sound reaches every place, with no empty stripes between the 33 positions it is kept at.
  expect(spread.size).toBe(101)
})

test('Doubles at 35L and 35R show as two sounds, not one in the center.', () => {
  const double = (id: string, pan: number) => ({ id, now: [{ pan }], bars: { 1: [{ dots: [{ row: 32, step: 16, energy: 3 }] }] } })
  const want = new Map([['row 32, place 15', 0], ['row 32, place 85', 0]])
  expect(differences(lit(picture([double('left', -35), double('right', 35)], 1)), want)).toEqual([])
})

test.todo('Pink noise reads level from 20 Hz to 20 kHz. (A 3 dB tilt was nearly added twice.)')
test.todo('Brightness never falls as level rises.')
test.todo('A sound with one side flipped does not pile up in the center.')
test.todo('A bass through a saturated group does not appear where it never was.')
test.todo('Unheard data never looks like silence.')
