// Rules from INVARIANTS.md on a whole mix: a track, a return, and two tracks in a group that was heard itself, so that its effects count.
import * as fc from 'fast-check'
import { expect, test } from 'vitest'
import { inDb, look, places, row, rows, start, type Picture } from '../src/core'
import { click, click_, clock, delay, drums, guitar, level, mixer, named, play, reverb, sendChanged, set, song, sources } from './messages'
import { atRest, differences, hear, listed, lit, loop, measuredMessage, nearby, send, type Dot, type Take } from './song'

const energy = fc.double({ min: -5, max: 3, noNaN: true }).map((power) => 10 ** power)
// Few rows, so that a group and its tracks often sound in the same one and its effects turn them up or down.
const dot = fc.record({ row: fc.integer({ min: 0, max: 9 }), step: fc.integer({ min: 0, max: 32 }), energy })
const dots = fc.uniqueArray(dot, { maxLength: 12, selector: ({ row, step }) => `${row} ${step}` })
const sliders = fc.record({ pan: fc.integer({ min: -50, max: 50 }), faderDb: fc.integer({ min: -30, max: 6 }) })
const names = ['guitar', 'kick', 'hat', 'bus', 'reverb'] as const
const mix = fc.record({ guitar: dots, kick: dots, hat: dots, bus: dots, reverb: dots })
const mixers = fc.record({ guitar: sliders, kick: sliders, hat: sliders, bus: sliders, reverb: sliders })
const whole = fc.record({ sound: mix, now: mixers })
type Whole = typeof whole extends fc.Arbitrary<infer W> ? W : never

// A blank picture would pass most of these rules. So each of the five also has a sound at C in a row that is always its own. The one of the bus
// is where neither of its tracks has anything, so its effects made it. Row 59 is so loud that it is always 0 dB.
const ownRow = { guitar: 54, kick: 55, hat: 56, bus: 53, reverb: 57 }
const knownRow = 59
const atC = (row: number, energy = 1): Dot => ({ row, step: 16, energy })

/** The mix after one bar. `known` and `own` are how loud those sounds are. It can be heard louder, with left and right swapped, or listed and sent the other way round. */
function heard({ sound, now }: Whole, { times = 1, swapped = false, reversed = false, known = 1e8, own = 1 } = {}) {
  const inOrder = <T>(all: readonly T[]) => (reversed ? [...all].reverse() : all)
  const bar = (id: string, dots: readonly Dot[], groups: readonly string[] = []) =>
    measuredMessage(id, 1, { dots: dots.map(({ row, step, energy }) => ({ row, step: swapped ? 32 - step : step, energy: energy * times })), then: [{}, ...groups.map((group) => ({ group }))] })
  const list = [listed('known'), listed('guitar'), listed('kick', { groups: ['bus'] }), listed('hat', { groups: ['bus'] }), listed('reverb', { kind: 'return' })]
  return send(start(), [
    clock(0), song(), sources(inOrder(list), [{ ...drums, id: 'bus' }]), ...['known', ...names].map((id) => mixer(id)),
    ...inOrder([
      bar('known', [atC(knownRow, known)]), bar('guitar', [...sound.guitar, atC(ownRow.guitar, own)]), bar('reverb', [...sound.reverb, atC(ownRow.reverb, own)]),
      bar('kick', [...sound.kick, atC(ownRow.kick, own)], ['bus']), bar('hat', [...sound.hat, atC(ownRow.hat, own)], ['bus']),
      // Its effects leave what its tracks have in their own rows as it is.
      { ...bar('', [...sound.bus, atC(ownRow.bus, own), atC(ownRow.kick, own), atC(ownRow.hat, own)]), kind: 'group measured', group: 'bus' },
    ]),
    ...names.map((id) => mixer(id, { ...now[id], pan: swapped ? -now[id].pan : now[id].pan })),
  ])
}
/** A track hard on one side, in a group hard on the other. That is the only way these pans leave nothing of it. */
const isSilenced = (now: Whole['now'], name: string) => (name === 'kick' || name === 'hat') && Math.abs(now[name].pan) === 50 && now.bus.pan === -now[name].pan
/** Its picture, once it is sure that all of it is there. */
function shown(mix: Whole, how: Parameters<typeof heard>[1] = {}): Picture {
  const picture = loop(heard(mix, how), 1)
  const spots = lit(picture)
  expect(spots.get(`row ${knownRow}, place 50`)).toBeCloseTo(0, 6)
  const isLit = (name: typeof names[number]) => [...spots.keys()].some((spot) => spot.startsWith(`row ${ownRow[name]}, `))
  expect(names.filter(isLit)).toEqual(names.filter((name) => !isSilenced(mix.now, name)))
  return picture
}
const mirrored = (spots: Map<string, number>) => new Map([...spots].map(([spot, db]) => {
  const [row, place] = spot.split(', place ')
  return [`${row}, place ${100 - Number(place)}`, db]
}))

test('rule 5: the details of a spot are about what the picture shows there, also while a pan moves', async () => {
  // The known sound is the loudest. While that one moves and gets quieter, zero dB is not the loudest spot any more.
  await fc.assert(fc.property(whole, fc.constantFrom('guitar', 'known'), (mix, mover) => {
    const before = send(atRest(heard(mix)), [clock(2e12)])
    const was = { known: { pan: 0, faderDb: 0 }, guitar: mix.now.guitar }[mover]
    const moving = look(send(before, [mixer(mover, { pan: was.pan > 0 ? -50 : 50, faderDb: was.faderDb - 10 })]))
    // What moves leaves the picture, so the details may not name it either.
    expect(moving.moving).toEqual([mover])
    // The reverb is in both pictures, at the same level, because zero dB holds.
    const [reverbBefore, reverbNow] = [look(before), moving].map((picture) => [...lit(picture)].filter(([spot]) => spot.startsWith(`row ${ownRow.reverb}, `)))
    expect(reverbBefore).not.toEqual([])
    expect(reverbNow).toEqual(reverbBefore)
    for (const [picture, isThere] of [[look(before), true], [moving, false]] as const) {
      expect(picture.sounds.some(({ id }) => id === mover)).toBe(isThere)
      const wrong = [...new Set([...mix.sound.guitar.map(({ row }) => row), ...Object.values(ownRow), knownRow])].flatMap((number) => places.filter((place) => {
        const [spot, { spot: again, loudest }] = [picture.at(place, row(number)), picture.details(place, row(number))]
        if (loudest === 'nothing heard yet') return true
        const all = spot.state === 'heard' ? 10 ** (inDb(spot.level) / 10) : 0
        const named = loudest.reduce((sum, { level }) => sum + 10 ** (inDb(level) / 10), 0)
        const isSame = JSON.stringify(again) === JSON.stringify(spot)
        const isMisnamed = loudest.some(({ source, level }) => {
          const its = picture.sounds.find(({ id }) => id === source)?.at(place, row(number))
          return its?.state !== 'heard' || Math.abs(inDb(its.level) - inDb(level)) > 1e-6
        })
        // Three are named at most, so with three there can be more in the picture.
        return !isSame || isMisnamed || named > all * 1.000001 || (loudest.length < 3 && named < all * 0.999999)
      }).map((place) => `row ${number}, place ${place}`))
      expect(wrong).toEqual([])
    }
  }))
})

test('rule 8 in a whole mix: no pan creates a frequency or moves it', async () => {
  await fc.assert(fc.property(whole, (mix) => {
    const allowed = new Set([knownRow, ...Object.values(ownRow), ...Object.values(mix.sound).flat().map(({ row }) => row)])
    const spots = lit(shown(mix))
    expect(rows.filter((row) => !allowed.has(row) && places.some((place) => spots.has(`row ${row}, place ${place}`)))).toEqual([])
  }))
})

test('rule 10 in a whole mix: the order of tracks, returns and messages does not change the picture', async () => {
  await fc.assert(fc.property(whole, (mix) => {
    expect(differences(lit(shown(mix, { reversed: true })), lit(shown(mix)))).toEqual([])
  }))
})

test('rule 11 in a whole mix: swapping left and right mirrors the picture', async () => {
  await fc.assert(fc.property(whole, (mix) => {
    expect(differences(lit(shown(mix, { swapped: true })), mirrored(lit(shown(mix))))).toEqual([])
  }))
})

test('rule 11 for outlines: swapping left and right mirrors them too', async () => {
  const inside = (picture: Picture, id: string) => {
    const found = picture.track(named(id))
    if (found === 'not heard') throw new Error(`${id} was not heard`)
    const { at } = found.outline
    return rows.flatMap((row) => places.filter((place) => at(place, row) === 'inside').map((place) => ({ row, place: Number(place) })))
  }
  await fc.assert(fc.property(whole, (mix) => {
    // The outline ends 45 dB below zero, so zero is closer here. That puts many of the random sounds inside.
    const levels = { known: 1e6, own: 5e4 }
    const [one, other] = [shown(mix, levels), shown(mix, { ...levels, swapped: true })]
    for (const id of names) {
      const [outline, swapped] = [inside(one, id), inside(other, id)]
      // Nothing else is in its own row, so the picture tells what has to be inside there.
      const itsOwn = places.filter((place) => { const spot = one.at(place, row(ownRow[id])); return spot.state === 'heard' && inDb(spot.level) >= -45 })
      expect(outline.filter((spot) => spot.row === ownRow[id]).map(({ place }) => place)).toEqual(itsOwn.map(Number))
      // It is 13 dB down, and one fader takes off 30 at most. Through two faders it can be too quiet.
      if (id !== 'kick' && id !== 'hat') expect(itsOwn).not.toEqual([])
      const back = swapped.map(({ row, place }) => ({ row, place: 100 - place })).sort((a, b) => a.row - b.row || a.place - b.place)
      expect(back).toEqual(outline)
    }
  }))
})

test('rule 12 in a whole mix: everything louder by the same amount gives the same picture', async () => {
  await fc.assert(fc.property(whole, fc.integer({ min: -4, max: 4 }), (mix, power) => {
    expect(differences(lit(shown(mix, { times: 10 ** power })), lit(shown(mix)))).toEqual([])
  }))
})

test('rule 17 in a big set: each of 120 tracks is drawn once, or named', () => {
  // Two tracks for each row, one at 50L and one at 50R, all equally loud. One in ten cannot be drawn.
  const tracks = Array.from({ length: 120 }, (_, i): Take & { readonly spot: string } => ({
    id: `track ${i}`, drawable: i % 10 === 9 ? 'split pan' : 'yes', spot: `row ${Math.floor(i / 2)}, place ${i % 2 === 0 ? 0 : 100}`,
    bars: { 1: [{ dots: [{ row: Math.floor(i / 2), step: i % 2 === 0 ? 0 : 32, energy: 1 }] }] },
  }))
  const picture = loop(hear(tracks), 1)
  expect(differences(lit(picture), nearby(new Map(tracks.filter(({ drawable }) => drawable === 'yes').map(({ spot }) => [spot, 0]))))).toEqual([])
  // All are equally loud, so a picture with everything in it twice would look the same.
  expect(picture.sounds.map(({ id }) => id)).toEqual(tracks.filter(({ drawable }) => drawable === 'yes').map(({ id }) => id))
  expect(picture.cannotShow.map(({ source }) => source)).toEqual(tracks.filter(({ drawable }) => drawable !== 'yes').map(({ id }) => id))
})

test('rule 21: turning something on while a slider moves updates zero dB at once', () => {
  // The guitar is 20 dB louder than the click, but off. The fader of the click has just moved.
  const moving = send(set, [...click(1), play('guitar', 1, 100_000), mixer('guitar', { on: false }), clock(9_000), mixer('click', { faderDb: -3 })])
  expect([level(look(moving), 'click'), level(look(moving), 'guitar')]).toEqual([-3, 'silent'])
  const on = send(moving, [mixer('guitar', { on: true })])
  expect([level(look(on), 'click'), level(look(on), 'guitar')]).toEqual([-23, 0])
  // The move is not over, so zero dB holds again: the guitar comes back 10 dB louder.
  const louder = send(on, [play('guitar', 1, 1e6, { pass: 2 })])
  expect([level(look(louder), 'click'), level(look(louder), 'guitar')]).toEqual([-23, 10])
  const letGo = look(send(louder, [clock(11_000)]))
  expect([level(letGo, 'click'), level(letGo, 'guitar')]).toEqual([-33, 0])
})

test('the reverb line follows a change through three returns in a row', () => {
  const list = [click_, guitar, reverb, { ...delay, feeds: ['third'] }, listed('third', { kind: 'return', feeds: ['last'] }), listed('last', { kind: 'return' })]
  const heard = send(start(), [
    clock(0), song(), sources(list, []), ...list.map(({ id }) => mixer(id)), ...click(1), play('guitar', 1, 10), measuredMessage('last', 1, { dots: [atC(3, 10)] }),
  ])
  // Of the returns, only the last one was heard, so the line can only be about that one.
  expect(lit(loop(heard, 1)).get('row 3, place 50')).toBeCloseTo(-20, 6)
  expect(loop(heard, 1).reverbBehind).toBe(false)
  expect(loop(send(heard, [sendChanged('guitar', 'reverb')]), 1).reverbBehind).toBe(true)
})
