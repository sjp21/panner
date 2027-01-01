// The level at a spot while stopped: everything within 4 units added up, bar by bar, and the loudest of those bars.
import * as fc from 'fast-check'
import { describe, expect, test } from 'vitest'
import { inDb, look, place, places, row, rows, type Picture, type Spot } from '../src/core'
import { click, level, mixer, play, playDrums, inDrums, set, sources, click_ } from './messages'
import { atRest, hear, listed, loop, looping, measuredMessage, picture, send, type Take } from './song'

const inFull = (energy: number) => [{ dots: [{ row: 20, step: 16, energy }] }]
/** A dry track: one sound at one place, with an energy for each bar. At any pan it is as loud as at C. */
const dry = (id: string, pan: number, energies: readonly number[]): Take =>
  ({ id, now: [{ pan }], bars: Object.fromEntries(energies.map((energy, i) => [i + 1, inFull(energy)])) })
const db = (spot: Spot) => (spot.state === 'heard' ? inDb(spot.level) : spot.state)
const at = (shown: Picture, where: number, from = shown.at) => db(from(place(where), row(20)))
/** The same for the test as this number, give or take rounding. */
const close = (level: number, digits: number): unknown => expect.closeTo(level, digits)
const soundOf = (shown: Picture, id: string) => {
  const sound = shown.sounds.find((one) => one.id === id)
  if (!sound) throw new Error(`${id} is not in the picture`)
  return sound.at
}

describe('the loudest bar', () => {
  test('a sound that plays in one bar of eight is as bright as it was in that bar', () => {
    const shown = picture([dry('hit', 0, [0, 0, 10, 0, 0, 0, 0, 0])], 1, 8)
    expect(shown.shows).toMatchObject({ kind: 'loudest bar', barsHeard: 8, barsTotal: 8 })
    expect(at(shown, 50)).toBeCloseTo(0, 6)
  })

  test('each spot has its own', () => {
    const shown = picture([dry('left', -40, [10, 1]), dry('right', 40, [1, 10])], 1, 2)
    expect([at(shown, 10), at(shown, 90)]).toEqual([close(0, 6), close(0, 6)])
  })

  test('sounds that take turns are not added up', () => {
    const shown = picture([dry('one', 0, [10, 0]), dry('other', 0, [0, 10])], 1, 2)
    expect(at(shown, 50)).toBeCloseTo(0, 6)
    for (const id of ['one', 'other']) expect(at(shown, 50, soundOf(shown, id))).toBeCloseTo(0, 6)
  })

  test('only bars of the section count', () => {
    const heard = hear([dry('guitar', 0, [10, 1, 0.1])])
    expect(at(loop(heard, 2, 3), 50)).toBeCloseTo(-10, 6)
    expect(at(loop(heard, 3), 50)).toBeCloseTo(-20, 6)
  })
})

describe('everything within 4 units', () => {
  test('a dry track reaches 4 units to each side, and no further', () => {
    const shown = picture([dry('guitar', 0, [10])], 1)
    expect(places.filter((place) => at(shown, place) !== 'silent')).toEqual([46, 47, 48, 49, 50, 51, 52, 53, 54])
    expect(at(shown, 46)).toBeCloseTo(0, 6)
  })

  test('two tracks 6 units apart add up where both are near', () => {
    const shown = picture([dry('one', 0, [10]), dry('other', 6, [10])], 1)
    const both = 10 * Math.log10(2)
    expect([51, 52, 53, 54, 55].map((place) => at(shown, place))).toEqual([0, both, both, both, 0].map((level) => close(level, 6)))
    expect(shown.details(place(53), row(20)).loudest).toHaveLength(2)
    expect(shown.details(place(51), row(20)).loudest).toHaveLength(1)
  })

  test('the ends do not run on into the next row', () => {
    const shown = picture([dry('left', -50, [10]), dry('right', 50, [10])], 1)
    const lit = rows.flatMap((row) => places.filter((place) => shown.at(place, row).state !== 'silent').map((place) => `${row}: ${place}`))
    expect(lit).toEqual([0, 1, 2, 3, 4, 96, 97, 98, 99, 100].map((place) => `20: ${place}`))
  })
})

const energy = fc.oneof({ weight: 1, arbitrary: fc.constant(0) }, { weight: 2, arbitrary: fc.integer({ min: -40, max: 30 }).map((level) => 10 ** (level / 10)) })
const track = fc.record({ place: fc.integer({ min: 0, max: 100 }), energies: fc.tuple(energy, energy, energy) })

describe('on random mixes of dry tracks', () => {
  const near = (one: number, other: number) => Math.abs(one - other) <= 4
  const sum = (list: readonly number[]) => list.reduce((total, one) => total + one, 0)
  const level = (energy: number, zero: number) => (energy === 0 ? 'silent' : close(10 * Math.log10(energy / zero), 5))

  test('rules 22 and 23: every spot has the level of its loudest bar, and so has every sound', async () => {
    await fc.assert(fc.property(fc.array(track, { minLength: 1, maxLength: 8 }), (random) => {
      // One that is always heard, so that no mix is silent.
      const tracks = [...random, { place: 50, energies: [1, 1, 1] }]
      const shown = picture(tracks.map(({ place, energies }, i) => dry(`track ${i}`, place - 50, energies)), 1, 3)
      const loudest = (at: number, heard: typeof tracks, reaches = near) => Math.max(...[0, 1, 2].map((bar) => sum(heard.filter((one) => reaches(one.place, at)).map(({ energies }) => energies[bar] ?? NaN))))
      const zero = Math.max(...places.map((place) => loudest(place, tracks, (one, other) => one === other)))
      expect(places.map((place) => at(shown, place))).toEqual(places.map((place) => level(loudest(place, tracks), zero)))
      for (const { id, at: one } of shown.sounds) {
        const itself = tracks.filter((_, i) => id === `track ${i}`)
        expect(places.map((place) => at(shown, place, one))).toEqual(places.map((place) => level(loudest(place, itself), zero)))
      }
      expect(shown.sounds).toHaveLength(tracks.filter(({ energies }) => sum(energies) > 0).length)
    }))
  })

  test('following sliders one by one ends at the same picture as starting with them there', async () => {
    const move = fc.record({ which: fc.nat({ max: 3 }), pan: fc.integer({ min: -50, max: 50 }), faderDb: fc.integer({ min: -30, max: 6 }) })
    await fc.assert(fc.property(fc.array(track, { minLength: 4, maxLength: 4 }), fc.array(move, { minLength: 1, maxLength: 6 }), (tracks, moves) => {
      const all = [...tracks, { place: 50, energies: [1, 1, 1] }].map(({ place, energies }, i) => dry(`track ${i}`, place - 50, energies))
      let model = looping(atRest(hear(all)), 1, 3)
      look(model)
      for (const [i, { which, pan, faderDb }] of moves.entries()) {
        model = send(model, [{ kind: 'clock', now: 2e12 + i }, mixer(`track ${which}`, { pan, faderDb })])
        look(model).at(place(50), row(20))
      }
      const followed = look(send(model, [{ kind: 'clock', now: 3e12 }]))
      const fresh = picture(all.map((take, i) => { const last = moves.filter(({ which }) => which === i).at(-1); return last ? { ...take, now: [last] } : take }), 1, 3)
      expect(places.map((place) => at(followed, place))).toEqual(places.map((where) => { const want = at(fresh, where); return typeof want === 'number' ? close(want, 5) : want }))
    }))
  })
})

test('a track follows what the effects of its group do, however many sounds are between the two', () => {
  const others = Array.from({ length: 30 }, (_, i) => listed(`other ${i}`))
  const heard = (group: number, pass: number) => [play('drum', 1, 10, { pass, then: inDrums }), playDrums(1, { pass }, group)]
  const levels: unknown[] = []
  let model = send(set, [sources([click_, listed('drum', { groups: ['drums'] }), ...others]), ...click(1), ...others.flatMap(({ id }) => [mixer(id), measuredMessage(id, 1, { dots: [{ row: 40, step: 16, energy: 1 }] })])])
  for (const message of [...heard(10, 1), ...heard(2.5, 2), ...heard(1, 3)]) {
    model = send(model, [message])
    levels.push(level(look(atRest(model)), 'drum'))
  }
  // The drum is a hundredth of the click, and then the group takes another 6 and 10 dB off.
  expect(levels.slice(1)).toEqual([-20, expect.anything(), -26.02, expect.anything(), -30])
})
