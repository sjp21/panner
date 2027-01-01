// Rule 24: the outline goes around everything that a track by itself puts in the picture, down to 45 dB below zero.
import * as fc from 'fast-check'
import { describe, expect, test } from 'vitest'
import { look, places, rows, type Picture } from '../src/core'
import { sourceId } from '../src/core/units'
import { mixer, playback } from './messages'
import { atRest, hear, loop, looping, measuredMessage, picture, send, type Dot, type Take } from './song'

const inside = (shown: Picture, id: string) => {
  const found = shown.track(sourceId(id))
  if (found === 'not heard') throw new Error(`${id} was not heard`)
  return rows.flatMap((row) => places.filter((place) => found.outline.at(place, row) === 'inside').map((place) => `${row}: ${place}`))
}
const spots = (row: number, from: number, to: number) => places.slice(from, to + 1).map((place) => `${row}: ${place}`)
const energy = (db: number) => 10 ** (db / 10)
const dry = (row: number, db: number, step = 16): Dot => ({ row, step, energy: energy(db) })
const loud: Take = { id: 'loud', bars: { 1: [{ dots: [dry(0, 0)] }], 2: [{ dots: [dry(0, 0)] }], 3: [{ dots: [dry(0, 0)] }] } }
const take = (id: string, ...bars: readonly (readonly Dot[])[]): Take => ({ id, bars: Object.fromEntries(bars.map((dots, i) => [i + 1, [{ dots }]])) })

describe('the outline', () => {
  test('of a dry track is as wide as the track is drawn, and no wider', () => {
    expect(inside(picture([loud, take('guitar', [dry(20, -10)])], 1), 'guitar')).toEqual(spots(20, 46, 54))
  })

  test('ends 45 dB below zero, and not below the track itself', () => {
    const shown = picture([loud, take('guitar', [dry(20, -20), dry(21, -44.9), dry(22, -45.1)])], 1)
    expect(inside(shown, 'guitar')).toEqual([...spots(20, 46, 54), ...spots(21, 46, 54)])
  })

  test('is not there for a track that is too quiet for the picture', () => {
    expect(inside(picture([loud, take('guitar', [dry(20, -46)])], 1), 'guitar')).toEqual([])
  })

  test('counts everything within 4 units, so it goes around sound that is spread thin', () => {
    // Two at -47 dB, at 50 and 56, are -44 dB together, where both are near.
    expect(inside(picture([loud, take('guitar', [dry(20, -47), dry(20, -47, 18)])], 1), 'guitar')).toEqual(spots(20, 52, 54))
    const wide = Array.from({ length: 33 }, (_, step) => dry(20, step === 0 || step === 32 ? -47.8 : -46, step))
    expect(inside(picture([loud, take('wide', wide)], 1), 'wide')).toEqual(spots(20, 0, 100))
  })

  test('goes by the loudest bar at each spot, and holds still while playing', () => {
    const heard = hear([loud, take('guitar', [dry(20, -44)], [dry(21, -44)], [])])
    const both = [...spots(20, 46, 54), ...spots(21, 46, 54)]
    expect(inside(loop(heard, 1, 3), 'guitar')).toEqual(both)
    expect(inside(loop(heard, 2, 3), 'guitar')).toEqual(spots(21, 46, 54))
    const playing = look(send(looping(atRest(heard), 1, 3), [playback(true), { ...measuredMessage('guitar', 1, { dots: [dry(40, 0)] }), to: 1 }]))
    expect(playing.shows.kind).toBe('right now')
    expect(inside(playing, 'guitar')).toEqual(both)
  })

  test('goes by the loudest spot of the whole song, also in a quiet section', () => {
    const start: Take = { id: 'loud', bars: { 1: [{ dots: [dry(0, 0)] }] } }
    expect(inside(picture([start, take('guitar', [], [dry(20, -40), dry(21, -50)])], 2, 3), 'guitar')).toEqual(spots(20, 46, 54))
  })

  test('goes by the loudest spot of the full mix during a solo', () => {
    const solo = { ...measuredMessage('guitar', 2, { dots: [dry(20, -40), dry(21, -50)] }), pass: 2, soloed: ['guitar'] }
    const shown = loop(send(hear([loud, take('guitar', [dry(20, -40), dry(21, -50)])]), [{ kind: 'solo', soloed: ['guitar'] }, solo]), 2)
    expect(shown.soloed).toEqual(['guitar'])
    expect(inside(shown, 'guitar')).toEqual(spots(20, 46, 54))
  })

  test('follows the fader', () => {
    const heard = hear([loud, take('guitar', [dry(20, -40)])])
    expect(inside(loop(send(heard, [mixer('guitar', { faderDb: -4.9 })]), 1), 'guitar')).toEqual(spots(20, 46, 54))
    expect(inside(loop(send(heard, [mixer('guitar', { faderDb: -5.1 })]), 1), 'guitar')).toEqual([])
  })

  test('rule 24, on random tracks: inside is exactly where the track alone is within 45 dB of zero', async () => {
    const dots = fc.uniqueArray(fc.record({ row: fc.integer({ min: 18, max: 22 }), step: fc.integer({ min: 0, max: 16 }).map((half) => half * 2), db: fc.integer({ min: -60, max: -1 }) }), { maxLength: 12, selector: ({ row, step }) => `${row} ${step}` })
    await fc.assert(fc.property(fc.tuple(dots, dots, dots), (bars) => {
      // Every other position is empty, so nothing is spread over the gaps, and at C each position has its own place.
      const placeOf = (step: number) => Math.sign(step - 16) * Math.floor((Math.abs(step - 16) * 50) / 16 + 0.5) + 50
      const shown = picture([loud, take('guitar', ...bars.map((bar) => [dry(30, -1), ...bar.map(({ row, step, db }) => dry(row, db, step))]))], 1, 3)
      const want = rows.flatMap((row) => places.filter((place) => bars.some((bar) =>
        bar.filter((dot) => dot.row === row && Math.abs(placeOf(dot.step) - place) <= 4).reduce((sum, { db }) => sum + energy(db), row === 30 && Math.abs(place - 50) <= 4 ? 1 : 0) >= energy(-45) * (1 - 1e-9))).map((place) => `${row}: ${place}`))
      expect(inside(shown, 'guitar')).toEqual(want)
    }))
  })
})
