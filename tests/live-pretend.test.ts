// The pretend Live itself: it has to be as unkind as the real one, and notice when it is treated in a way Live does not allow.
// These tests do not need `live`.
import { describe, expect, test, vi } from 'vitest'
import type { Values } from '../src/live/port'
import { pretendLive, type Manners } from './pretend-live'

const nothing = () => undefined
/** A set with a guitar in it, and everything that one watch reports. */
function watching(how: Manners, of: 'guitar' | 'song' | 'pan', property: string) {
  const live = pretendLive(how)
  const guitar = live.addTrack({ name: 'Guitar' })
  const reports: Values[] = []
  const stop = live.door.watch({ guitar: guitar.id, song: 'live_set', pan: guitar.pan.id }[of], property, (values) => { reports.push(values) })
  return { live, guitar, reports, stop }
}

describe('what it says', () => {
  test('lists, for one value, for objects and for no object', () => {
    const live = pretendLive()
    const guitar = live.addTrack({ name: 'Lead guitar' })
    const get = live.door.get
    expect(get(guitar.id, 'name')).toEqual(['Lead guitar'])
    expect(get('live_set', 'tracks')).toEqual(['id', Number(live.toolTrack.id), 'id', Number(guitar.id)])
    expect(get('live_set', 'return_tracks')).toEqual([])
    expect(get('live_set', 'master_track')).toEqual(['id', Number(live.master.id)])
    expect(get('live_set view', 'detail_clip')).toEqual(['id', 0])
    expect(get(guitar.id, 'output_routing_type')).toEqual(['{"output_routing_type": {"display_name": "Master", "identifier": 7}}'])
    expect(live.problems).toEqual([])
  })
  test('the first report comes at once or a little later', () => {
    const now = watching({ first: 'at once' }, 'pan', 'value')
    expect(now.reports).toEqual([[0]])
    const later = watching({ first: 'later' }, 'pan', 'value')
    expect(later.reports).toEqual([])
    later.live.wait(50)
    expect(later.reports).toEqual([[0]])
  })
  test('values that did not change are repeated, and names with spaces come in quotes', () => {
    const { live, guitar, reports } = watching({}, 'guitar', 'name')
    live.rename(guitar, 'Lead vox')
    live.rename(guitar, 'Vox')
    expect(reports).toEqual([['Guitar'], ['"Lead vox"'], ['"Lead vox"'], ['Vox'], ['Vox']])
  })
  test.each([[0.3024, '-24.0 dB'], [0.157, '-40.0 dB'], [0, '-inf dB']])('a fader at %d is "%s"', (value, words) => {
    const live = pretendLive()
    expect(live.door.words(live.addTrack().fader.id, value)).toBe(words)
  })
  test.each(['same number', 'new number'] as const)('something that is gone answers nothing, is announced without values, and is not followed after an undo with the %s', (undone) => {
    const { live, guitar, reports } = watching({ undone }, 'pan', 'value')
    const { id } = guitar.pan
    live.remove(guitar)
    live.wait(1000)
    expect(live.door.get(id, 'value')).toEqual([])
    expect(reports.length).toBeGreaterThan(2)
    expect(reports.slice(1).every((values) => values.length === 0)).toBe(true)
    const before = reports.length
    live.undo()
    live.turn(guitar.pan, 1)
    expect(reports).toHaveLength(before)
    expect(guitar.pan.id === id).toBe(undone === 'same number')
    expect(live.door.get(guitar.pan.id, 'value')).toEqual([1])
  })
  test('a track is not told that its clip went to another track', () => {
    const { live, guitar, reports } = watching({}, 'guitar', 'arrangement_clips')
    const bass = live.addTrack()
    const clip = live.addClip(guitar, 0, 4)
    const before = reports.length
    live.moveClip(clip, 8, bass)
    expect(reports).toHaveLength(before)
    expect(live.door.get(guitar.id, 'arrangement_clips')).toEqual([])
  })
  test('time passes in order, and the song with it', () => {
    const live = pretendLive()
    const order: string[] = []
    live.door.after(20, () => order.push('second'))
    live.door.after(10, () => {
      order.push('first')
      live.door.after(5, () => order.push('in between'))
    })
    live.play()
    live.wait(500)
    expect(order).toEqual(['first', 'in between', 'second'])
    expect(live.door.get('live_set', 'current_song_time')).toEqual([expect.closeTo(1, 6)])
  })
})

describe('what it does not allow', () => {
  test('its clock going back, which would keep a wait going forever', () => {
    const live = pretendLive()
    const broken = vi.spyOn(Math, 'max').mockReturnValue(0)
    try {
      expect(() => { live.wait(2000) }).toThrow('The clock went back')
    } finally {
      broken.mockRestore()
    }
  })
  type Door = ReturnType<typeof pretendLive>['door']
  const cases: readonly { readonly what: string; readonly act: (door: Door, guitar: string, group: string) => void; readonly problem: string }[] = [
    { what: 'reading inside a report', act: (door, guitar) => { door.watch(guitar, 'name', () => { door.get(guitar, 'color') }) }, problem: 'read color from inside a report' },
    { what: 'watching inside a report', act: (door, guitar) => { door.watch(guitar, 'name', () => { door.watch('live_set', 'tempo', nothing) }) }, problem: 'watched tempo from inside a report' },
    { what: 'reading what does not exist', act: (door, _, group) => { door.get(group, 'arrangement_clips') }, problem: 'read arrangement_clips of a group, which has none' },
    { what: 'watching what does not exist', act: (door, guitar) => { door.watch(guitar, 'volume', nothing) }, problem: 'watched volume of a track, which has none' },
    { what: 'watching what Live never announces', act: (door, guitar) => { door.watch(guitar, 'group_track', nothing) }, problem: 'watched group_track, which Live never announces' },
    { what: 'reading something that never was', act: (door) => { door.get('undefined', 'name') }, problem: 'read name of "undefined", which never existed' },
  ]
  test.each(cases)('$what', ({ act, problem }) => {
    const live = pretendLive()
    const guitar = live.addTrack()
    act(live.door, guitar.id, live.makeGroup('Group', [guitar]).id)
    expect(live.problems).toContain(problem)
  })
  test('going on watching something that is gone, unless that is stopped in time', () => {
    const leak = watching({}, 'pan', 'value')
    leak.live.remove(leak.guitar)
    leak.live.wait(4000)
    expect(leak.live.problems).toEqual([])
    leak.live.wait(4000)
    expect(leak.live.problems).toEqual(['still watching value of a slider that is gone'])
    const good = watching({}, 'pan', 'value')
    good.live.remove(good.guitar)
    good.stop()
    good.live.wait(8000)
    expect(good.live.problems).toEqual([])
  })
  test('going on watching a clip that is not the clicked one', () => {
    const live = pretendLive()
    const clip = live.addClip(live.addTrack(), 0, 4)
    live.click(clip)
    live.door.watch(clip.id, 'gain', nothing)
    live.wait(8000)
    expect(live.problems).toEqual([])
    live.click(undefined)
    live.wait(8000)
    expect(live.problems).toEqual(['still watching gain of a clip that is gone or not the clicked clip'])
  })
  test('it counts what is read and watched in each piece of work', () => {
    const live = pretendLive()
    const read = (times: number) => () => { for (let i = 0; i < times; i += 1) live.door.get('live_set', 'tempo') }
    live.door.after(1, read(7))
    live.door.after(2, read(12))
    live.door.after(3, read(5))
    live.wait(10)
    expect({ busiest: live.busiest(), asked: live.asked() }).toEqual({ busiest: 12, asked: 24 })
  })
})
