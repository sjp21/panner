import { describe, expect, test } from 'vitest'
import { manners, only, open, raws } from './following'
import { many, openSet, tone } from './listening-set'
import type { PretendLive, Track } from './pretend-live'

const solo = (...tracks: readonly Track[]) => ({ kind: 'solo', soloed: tracks.map(({ id }) => id) })
const band = (live: PretendLive) => {
  const [kick, vocal] = [live.addTrack({ name: 'Kick' }), live.addTrack({ name: 'Vocal' })]
  return { kick, vocal, drums: live.makeGroup('Drums', [kick]) }
}

describe.each(manners)('core is told what is soloed, first reports $first', (how) => {
  test('when a solo is pressed, changed and released, also while the song is stopped', () => {
    const { live, after, kick, vocal, drums } = open(how, band)
    expect(raws(after(() => { live.setSolo(vocal, true) }))).toEqual([solo(vocal)])
    expect(raws(after(() => {
      live.setSolo(vocal, false)
      live.setSolo(kick, true)
    }))).toEqual([solo(kick)])
    expect(raws(after(() => { live.setSolo(kick, false) }))).toEqual([solo()])
    expect(raws(after(() => { live.setSolo(drums, true) }))).toEqual([solo(drums)])
  })
  test('at the start, after the list of tracks', () => {
    const { atStart, vocal } = open(how, (live) => {
      const set = band(live)
      live.setSolo(set.vocal, true)
      return set
    })
    expect(raws(only(atStart, 'solo'))).toEqual([solo(vocal)])
    expect(atStart.findIndex(({ message }) => message.kind === 'solo')).toBeGreaterThan(atStart.findIndex(({ message }) => message.kind === 'sources'))
  })
  test('when the soloed track is deleted', () => {
    const { live, after, vocal } = open(how, band)
    after(() => { live.setSolo(vocal, true) })
    expect(raws(only(after(() => { live.remove(vocal) }), 'solo'))).toEqual([solo()])
  })
})

function soloedIn(message: unknown): { readonly isTold: boolean; readonly soloed: string } | undefined {
  if (typeof message !== 'object' || message === null || !('kind' in message && 'soloed' in message)) return undefined
  return { isTold: message.kind === 'solo', soloed: JSON.stringify(message.soloed) }
}

test.each([0, 400])('core is told of a solo before anything measured in it, when Live stands still for %s ms after each press', (standsStillFor) => {
  const { tracks: [first, second, third], live, setUp, play } = openSet(many(3))
  if (!first || !second || !third) throw new Error('three tracks are needed')
  setUp()
  live.setSolo(third, true)
  live.wait(1000)
  const presses = [
    { at: 4.3, press: () => { live.setSolo(third, false) } }, { at: 8.3, press: () => { live.setSolo(first, true) } },
    { at: 12.3, press: () => { live.setSolo(second, true) } }, { at: 16.3, press: () => { for (const track of [first, second]) live.setSolo(track, false) } },
  ]
  const messages = play([{ from: 0, to: 20 }], new Map([[first, tone(1000)]]), { meanwhile: (beat) => {
    if (beat < (presses[0]?.at ?? Infinity)) return
    presses.shift()?.press()
    if (standsStillFor > 0) live.freeze(standsStillFor)
  } })
  const expected = [[third], [], [first], [first, second], []].map((tracks) => JSON.stringify(tracks.map(({ id }) => id)))
  const told: string[] = []
  const measured: string[] = []
  const early: string[] = []
  for (const message of messages) {
    const one = soloedIn(message)
    if (!one) continue
    if (one.isTold) told.push(one.soloed)
    else {
      if (measured[measured.length - 1] !== one.soloed) measured.push(one.soloed)
      if (told[measured.length - 1] !== one.soloed) early.push(JSON.stringify(one.soloed))
    }
  }
  expect({ told, measured, early }).toEqual({ told: expected, measured: expected, early: [] })
})
