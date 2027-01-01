import { describe, expect, test } from 'vitest'
import { manners, only, open, raws } from './following'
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
