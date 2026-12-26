// The two rules from INVARIANTS.md about the picture as a whole that came with step 4 of core, each tried on many random mixes: 13 and 22.
import * as fc from 'fast-check'
import { expect, test } from 'vitest'
import { inDb, place, places, row, rows } from '../src/core/make'
import { look, type Model } from '../src/core/model'
import type { Picture } from '../src/core/types'
import { click, click_, clock, inDrums, mixer, play, playback, playDrums, playSound, rowOf, set, sources } from './messages'
import { atRest, differences, listed, lit, loop, send, type Dot } from './song'

const dot = fc.record({ row: fc.integer({ min: 0, max: 49 }), step: fc.integer({ min: 0, max: 32 }), energy: fc.double({ min: 0.001, max: 1000, noNaN: true }) })
const dots = fc.uniqueArray(dot, { maxLength: 40, selector: ({ row, step }) => `${row} ${step}` })
const pan = fc.integer({ min: -50, max: 50 })
const sliders = fc.record({ pan, faderDb: fc.integer({ min: -40, max: 6 }) })

/** All the sounds added up again, as energy. */
function together(shown: Picture): Map<string, number> {
  const total = new Map<string, number>()
  for (const sound of shown.sounds) for (const [spot, db] of lit(sound)) total.set(spot, (total.get(spot) ?? 0) + 10 ** (db / 10))
  return new Map([...total].map(([spot, energy]) => [spot, 10 * Math.log10(energy)]))
}

test('rule 22: the sounds, added as energy, make the same picture', async () => {
  const mix = fc.record({ guitar: dots, drum: dots, drums: dots, reverb: dots })
  await fc.assert(fc.property(mix, mix, sliders, sliders, sliders, fc.constantFrom('average', 'moving a pan', 'playing'), (one, two, own, group, back, how) => {
    const bar = (number: number, mix: typeof one, pass: number) => [
      ...click(number), playSound('guitar', number, mix.guitar, { pass }), playSound('drum', number, mix.drum, { pass, then: inDrums }),
      { ...playDrums(number, { pass }), sound: playSound('drum', number, mix.drums).sound }, playSound('reverb', number, mix.reverb, { pass }),
    ]
    const heard = send(set, [...bar(1, one, 1), ...bar(2, two, 1), mixer('guitar', own), mixer('drums', group), clock(5_000)])
    const model: Model = how === 'average' ? atRest(heard) : send(heard, how === 'playing' ? [playback(true), ...bar(1, two, 2)] : [mixer('reverb', back)])
    const shown = look(model)
    expect(shown.shows.kind).toBe(how === 'playing' ? 'right now' : 'average')
    // The click is there in all of them, and nothing else is in its row.
    expect(lit(shown).get(`row ${rowOf.click}, place 50`)).toBeLessThan(1e-6)
    expect(differences(together(shown), lit(shown))).toEqual([])
  }))
})

test('rule 13: a louder spot never gets a lower level, in any section', async () => {
  // From the quietest sound that can be kept to the loudest one that is let in, one row each, all at C.
  const energy = fc.double({ min: -37, max: 30, noNaN: true }).map((power) => 10 ** power)
  await fc.assert(fc.property(fc.array(energy, { minLength: 2, maxLength: 30 }), fc.integer({ min: -40, max: 6 }), (energies, faderDb) => {
    const sound = energies.map((energy, row): Dot => ({ row, step: 16, energy }))
    const heard = send(set, [sources([click_, listed('guitar')]), mixer('guitar', { faderDb }), playSound('guitar', 1, sound), playSound('guitar', 2, [...sound].reverse().map((dot, row) => ({ ...dot, row })))])
    for (const [from, to] of [[1, 1], [2, 2], [1, 2]] as const) {
      const shown = loop(heard, from, to)
      const levels = energies.map((energy, i) => {
        const other = energies[energies.length - 1 - i] ?? 0
        const spot = shown.at(place(50), row(i))
        if (spot.state !== 'heard') throw new Error('nothing to test')
        return { heard: from === to ? (from === 1 ? energy : other) : energy + other, level: inDb(spot.level) }
      }).sort((one, next) => one.heard - next.heard)
      levels.forEach(({ heard, level }, i) => {
        const quieter = levels[i - 1]
        // Sounds are kept with seven digits, so two that are closer than that may come out the same.
        if (quieter && heard > quieter.heard * 1.00001) expect(level).toBeGreaterThan(quieter.level)
      })
      // The loudest there is in any bar is 0 dB.
      if (from === to) expect(levels[levels.length - 1]?.level).toBeCloseTo(0, 9)
    }
  }))
})

test('an even sound is as bright at 50L and 50R as next to them', () => {
  // The outer two positions stand for less width than the others, so an even sound has two thirds as much there: DESIGN.md, decision 24.
  const even = Array.from({ length: 33 }, (_, step): Dot => ({ row: 30, step, energy: step === 0 || step === 32 ? 2 : 3 }))
  const at = (panned: number) => {
    const shown = lit(loop(send(set, [play('click', 1, 1), mixer('guitar', { pan: panned }), playSound('guitar', 1, even)]), 1))
    return places.map((place) => 10 ** ((shown.get(`row 30, place ${place}`) ?? -Infinity) / 10))
  }
  const [flat, right] = [at(0), at(20)]
  // Up to the third position on each side, every gap is three places wide, so each place gets a third of what a position has.
  const loudest = Math.max(...flat)
  for (const place of [0, 1, 2, 3, 4, 5, 6, 94, 95, 96, 97, 98, 99, 100]) expect(flat[place]).toBeCloseTo(loudest, 6)
  // In between, some gaps are four places wide: 3 and 4 differ by 1.25 dB.
  expect(10 * Math.log10(Math.min(...flat) / loudest)).toBeGreaterThan(-1.26)
  // Panned, the sound gets louder toward one side, without a jump at its edge.
  const db = (energy = 0, other = 0) => Math.abs(10 * Math.log10(energy / other))
  expect(db(right[100], right[99])).toBeLessThan(1)
  expect(db(right[0], right[1])).toBeLessThan(1)
})

test('what is only at 50L stays there, and so does what the next position has no match for', () => {
  const shown = (outer: number, next: number) => lit(loop(send(set, [play('click', 1, 6), playSound('guitar', 1, [{ row: 30, step: 0, energy: outer }, { row: 30, step: 1, energy: next }])]), 1))
  const energies = (spots: Map<string, number>) => rows.flatMap((row) => places.flatMap((place) => { const db = spots.get(`row ${row}, place ${place}`); return db === undefined || row === 50 ? [] : [Math.round(6e4 * 10 ** (db / 10)) / 1e4] }))
  expect(energies(shown(6, 0))).toEqual([6])
  // The two share an even sound of 3: 2 from the outer one and 1.5 from the other, over three places and a half. That is 1 for each
  // whole place, and half at the end. What is left, 4 and 1.5, stays where it is.
  expect(energies(shown(6, 3))).toEqual([5, 1, 1, 2])
})
