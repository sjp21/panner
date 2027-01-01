// The two rules from INVARIANTS.md about the picture as a whole that came with step 4 of core, each tried on many random mixes: 13 and 22.
import * as fc from 'fast-check'
import { expect, test } from 'vitest'
import { inDb, look, place, places, row, rows, type Model, type Picture } from '../src/core'
import { click, click_, clock, inDrums, mixer, play, playback, playDrums, playSound, rowOf, set, sources } from './messages'
import { atRest, differences, listed, lit, loop, looping, nearby, send, upTo, type Dot } from './song'

const dot = fc.record({ row: fc.integer({ min: 0, max: 49 }), step: fc.integer({ min: 0, max: 32 }), energy: fc.double({ min: 0.001, max: 1000, noNaN: true }) })
const dots = fc.uniqueArray(dot, { maxLength: 40, selector: ({ row, step }) => `${row} ${step}` })
const pan = fc.integer({ min: -50, max: 50 })
const sliders = fc.record({ pan, faderDb: fc.integer({ min: -40, max: 6 }) })

/** All the sounds added up again, as energy. And only the loudest of them at each spot. */
function together(shown: Picture) {
  const [total, loudest] = [new Map<string, number>(), new Map<string, number>()]
  for (const sound of shown.sounds) for (const [spot, db] of lit(sound)) {
    total.set(spot, (total.get(spot) ?? 0) + 10 ** (db / 10))
    loudest.set(spot, Math.max(loudest.get(spot) ?? -Infinity, db))
  }
  return { sum: new Map([...total].map(([spot, energy]) => [spot, 10 * Math.log10(energy)])), loudest }
}

test('rule 22: in any one bar and while playing, the sounds, added as energy, make the same picture', async () => {
  const mix = fc.record({ guitar: dots, drum: dots, drums: dots, reverb: dots })
  await fc.assert(fc.property(mix, mix, sliders, sliders, sliders, fc.constantFrom('stopped', 'moving a pan', 'playing'), (one, two, own, group, back, how) => {
    const bar = (number: number, mix: typeof one, pass: number) => [
      ...click(number), playSound('guitar', number, mix.guitar, { pass }), playSound('drum', number, mix.drum, { pass, then: inDrums }),
      { ...playDrums(number, { pass }), sound: playSound('drum', number, mix.drums).sound }, playSound('reverb', number, mix.reverb, { pass }),
    ]
    const heard = send(set, [...bar(1, one, 1), ...bar(2, two, 1), mixer('guitar', own), mixer('drums', group), clock(5_000)])
    const model: Model = how === 'stopped' ? atRest(heard) : send(heard, how === 'playing' ? [playback(true), ...bar(1, two, 2)] : [mixer('reverb', back)])
    const check = (shown: Picture) => {
      expect(shown.shows.kind).toBe(how === 'playing' ? 'right now' : 'loudest bar')
      const spots = lit(shown)
      // The click is there in all of them, and nothing else is in its row.
      expect(spots.get(`row ${rowOf.click}, place 50`)).toBeLessThan(1e-6)
      return { spots, ...together(shown) }
    }
    const inOneBar = (how === 'playing' ? [model] : [looping(model, 1), looping(model, 2)]).map((model) => check(look(model)))
    for (const { spots, sum } of inOneBar) expect(differences(sum, spots)).toEqual([])
    if (how === 'playing') return
    // Over both bars, each sound goes by its own loudest one.
    const { spots, sum, loudest } = check(look(model))
    expect([...sum.keys()].sort()).toEqual([...spots.keys()].sort())
    expect([...spots].filter(([spot, db]) => db > (sum.get(spot) ?? NaN) + 1e-4 || db < (loudest.get(spot) ?? NaN) - 1e-4)).toEqual([])
    // Each spot of the picture is the louder of its two bars.
    const louder = new Map([...spots.keys()].map((spot) => [spot, Math.max(...inOneBar.map((one) => one.spots.get(spot) ?? -Infinity))]))
    expect(differences(spots, louder)).toEqual([])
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
        return { heard: from === to ? (from === 1 ? energy : other) : Math.max(energy, other), level: inDb(spot.level) }
      }).sort((one, next) => one.heard - next.heard)
      levels.forEach(({ heard, level }, i) => {
        const quieter = levels[i - 1]
        // Sounds are kept with seven digits, so two that are closer than that may come out the same.
        if (quieter && heard > quieter.heard * 1.00001) expect(level).toBeGreaterThan(quieter.level)
      })
      // The loudest there is in any bar is 0 dB.
      expect(levels[levels.length - 1]?.level).toBeCloseTo(0, 9)
    }
  }))
})

test('an even sound has as much at 50L and 50R as next to them', () => {
  // The outer two positions stand for less width than the others, so an even sound has two thirds as much there: DESIGN.md, decision 24.
  const even = Array.from({ length: 33 }, (_, step): Dot => ({ row: 30, step, energy: step === 0 || step === 32 ? 2 : 3 }))
  const at = (panned: number) => lit(loop(send(set, [play('click', 1, 1), mixer('guitar', { pan: panned }), playSound('guitar', 1, even)]), 1))
  // The positions are at these places, and mirrored on the right. Each gap shares 3, over three places or over four, so a place
  // in it gets 1 or 0.75, and a place between two gaps half of each.
  const left = [0, 3, 6, 9, 12, 16, 19, 22, 25, 28, 31, 34, 37, 41, 44, 47, 50]
  const gaps = [...left.slice(1), ...left.map((place) => 100 - place).reverse().slice(1)].map((to, i, ends) => ({ from: ends[i - 1] ?? 0, to }))
  const inGap = (place: number) => gaps.filter(({ from, to }) => place >= from && place <= to).map(({ from, to }) => 3 / (to - from))
  const single = places.map((place) => inGap(place).reduce((sum, energy, _, both) => sum + energy / both.length, 0))
  const want = nearby(new Map(single.map((energy, place) => [`row 30, place ${place}`, 10 * Math.log10(energy)])))
  const energyAt = (spots: Map<string, number>, place: number) => 10 ** ((spots.get(`row 30, place ${place}`) ?? -Infinity) / 10)
  const flat = at(0)
  for (const place of places) expect(energyAt(flat, place)).toBeCloseTo(energyAt(want, place), 6)
  // Panned, the sound gets louder toward one side, without a jump at its edge. The last two places can only be told together,
  // and a whole decibel at the very last one would put them more than 0.35 off the next.
  const db = (energy: number, other: number) => Math.abs(10 * Math.log10(energy / other))
  for (const pan of [4, 12]) {
    const right = at(pan)
    const passed = (place: number) => upTo(right, 30, place)
    expect(passed(100) - passed(91)).toBeGreaterThan(1.5 * passed(8))
    expect(db((passed(100) - passed(98)) / 2, passed(98) - passed(97))).toBeLessThan(0.35)
    expect(db(passed(1) / 2, passed(2) - passed(1))).toBeLessThan(0.35)
  }
})

test('what is only at 50L stays there, and so does what the next position has no match for', () => {
  const shown = (outer: number, next: number) => lit(loop(send(set, [play('click', 1, 6), playSound('guitar', 1, [{ row: 30, step: 0, energy: outer }, { row: 30, step: 1, energy: next }])]), 1))
  /** What the picture has to show for these energies at single places, from 50L on. */
  const from50L = (...single: readonly number[]) => energies(nearby(new Map(single.map((energy, place) => [`row 30, place ${place}`, 10 * Math.log10(energy / 6)]))))
  const energies = (spots: Map<string, number>) => rows.flatMap((row) => places.flatMap((place) => { const db = spots.get(`row ${row}, place ${place}`); return db === undefined || row === 50 ? [] : [Math.round(6e4 * 10 ** (db / 10)) / 1e4] }))
  expect(energies(shown(6, 0))).toEqual(from50L(6))
  // The two share an even sound of 3: 2 from the outer one and 1.5 from the other, over three places and a half. That is 1 for each
  // whole place, and half at the end. What is left, 4 and 1.5, stays where it is.
  expect(energies(shown(6, 3))).toEqual(from50L(5, 1, 1, 2))
})
