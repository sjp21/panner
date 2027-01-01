import * as fc from 'fast-check'
import { describe, expect, test } from 'vitest'
import type { FromLive } from '../src/core/shapes'
import { sourceId } from '../src/core/units'
import { follow } from '../src/live/without-max'
import { about20, open } from './following'
import { pretendLive, type Clip, type PretendLive, type Track } from './pretend-live'

type Got = readonly { readonly message: FromLive }[]
const barsOf = (got: Got, track: Track) => got.flatMap(({ message }) => (message.kind === 'edited' && message.source === track.id ? [message.bars].flat() : []))

const bigSet = (live: PretendLive) => {
  const tracks = Array.from({ length: 84 }, (_, i) => live.addTrack({ name: `Track ${i}` }))
  for (const track of tracks) for (let i = 0; i < 60; i += 1) live.addClip(track, i * 4, i * 4 + 4)
  const [first = live.toolTrack] = tracks
  return { first, clip: live.addClip(first, 400, 404) }
}

test('while a clip is dragged through a big set, its edits still arrive, and Live gets most of the time', () => {
  const { live, news, first, clip } = open({ questionTakes: 0.5 }, bigSet)
  news()
  const before = live.asked()
  let moving = clip
  for (let i = 1; i <= 100; i += 1) {
    moving = live.moveClip(moving, 400 + i * 4)
    live.wait(50)
  }
  const [barItLeft, barItReached] = [101, 201]
  expect(barsOf(news(), first), 'while the mouse is still down').toContain(barItLeft)
  live.wait(1000)
  expect(barsOf(news(), first)).toContain(barItReached)
  expect((live.asked() - before) * 0.5, 'milliseconds that Live stood still, of about 5000').toBeLessThan(2500)
})

test('forty faders that are automated in the low end are asked about in small pieces', () => {
  const { live, sent, faders } = open({}, (live) => ({ faders: Array.from({ length: 40 }, () => live.addTrack().fader) }))
  for (const fader of faders) live.automate(fader, (beat) => 0.2 + (beat % 4) / 40)
  live.play()
  live.wait(3000)
  live.stop()
  live.wait(1000)
  expect(live.busiest()).toBeLessThanOrEqual(about20)
  expect(sent.filter(({ message }) => message.kind === 'mixer moved' && message.mixer.faderAutomation === 'active').length).toBeGreaterThan(40)
})

describe('faster than anything can be read', () => {
  const two = (live: PretendLive) => {
    const [vocal, guitar] = [live.addTrack({ name: 'Vocal' }), live.addTrack({ name: 'Guitar' })]
    return { vocal, guitar, clip: live.addClip(vocal, 8, 16), other: live.addClip(guitar, 32, 36) }
  }
  test('a clip is made louder, and another one is clicked at once', () => {
    const { live, after, vocal, clip, other } = open({}, two)
    after(() => live.click(clip))
    expect(barsOf(after(() => {
      live.changeClip(clip, { gain: 0.9 })
      live.click(other)
    }), vocal)).toEqual([3, 4])
  })
  test('a clip is dragged to another track, and deleted at once', () => {
    const { live, after, vocal, clip, guitar } = open({}, two)
    expect(barsOf(after(() => { live.removeClip(live.moveClip(clip, 8, guitar)) }), vocal)).toEqual([3, 4])
  })
})

test('a fader that is pulled down right before its track is deleted, which is then undone', () => {
  const { live, sent, vocal } = open({}, (live) => ({ vocal: live.addTrack({ name: 'Vocal' }) }))
  const [faderAtMinus40Db, energyOfMinus40Db] = [0.157, 0.0001]
  live.turn(vocal.fader, faderAtMinus40Db)
  live.remove(vocal)
  live.wait(400)
  live.undo()
  live.wait(1000)
  const last = sent.flatMap(({ message }) => (message.kind === 'mixer moved' ? [message.mixer.fader] : [])).at(-1)
  expect(last).toBeCloseTo(energyOfMinus40Db, 6)
})

test('a level that cannot be understood is a failure, and stops nothing else', () => {
  const live = pretendLive()
  const vocal = live.addTrack({ name: 'Vocal' })
  const [failures, sent]: [string[], string[]] = [[], []]
  const keepsGoing = (milliseconds: number, work: () => void) => { live.door.after(milliseconds, () => { try { work() } catch (problem) { failures.push(String(problem)) } }) }
  follow({ ...live.door, words: () => 'very quiet', after: keepsGoing }, ({ kind }) => { sent.push(kind) })
  live.wait(2000)
  live.turn(vocal.fader, 0.157)
  live.wait(2000)
  expect(failures).toEqual(['Error: Live wrote the level of a fader as "very quiet"'])
  sent.length = 0
  live.setTempo(130)
  live.wait(300)
  expect(sent).toContain('song')
})

test('a message that cannot be passed on: the edits are sent the next time', () => {
  const live = pretendLive()
  const [vocal, guitar] = [live.addTrack({ name: 'Vocal' }), live.addTrack({ name: 'Guitar' })]
  let isBroken = false
  const edited: string[] = []
  const keepsGoing = (milliseconds: number, work: () => void) => { live.door.after(milliseconds, () => { try { work() } catch { isBroken = false } }) }
  follow({ ...live.door, after: keepsGoing }, (message) => {
    if (message.kind !== 'edited') return
    if (isBroken) throw new Error('broken')
    edited.push(message.source)
  })
  live.wait(2000)
  isBroken = true
  live.addClip(vocal, 0, 4)
  live.addClip(guitar, 0, 4)
  live.wait(2000)
  live.setTempo(130)
  live.wait(300)
  expect({ isBroken, edited }).toEqual({ isBroken: false, edited: [vocal.id, guitar.id] })
})

test('while fourteen low faders keep Live busy half of the time, a new color still arrives', () => {
  const { live, news, vocal, tracks, leave } = open({ questionTakes: 1 }, (live) => {
    const vocal = live.addTrack({ name: 'Vocal' })
    return { vocal, tracks: [vocal, ...Array.from({ length: 13 }, () => live.addTrack())] }
  })
  for (const { fader } of tracks) live.automate(fader, (beat) => 0.2 + (beat % 4) / 40)
  live.play()
  live.wait(1000)
  const isListedAgain = () => news().some(({ message }) => message.kind === 'sources')
  for (let color = 1; color <= 8; color += 1) {
    live.recolor(vocal, color)
    const from = live.now()
    while (!isListedAgain() && live.now() - from < 300) live.wait(10)
    expect(live.now() - from, 'milliseconds until the color is known').toBeLessThan(300)
  }
  leave()
})

test('a fader that automation pulls all the way down, while something else is being read', () => {
  const { live, sent, vocal, other } = open({}, (live) => ({ vocal: live.addTrack({ name: 'Vocal' }), other: live.addTrack({ name: 'Other' }) }))
  live.remove(other)
  live.wait(49)
  live.undo()
  live.automate(vocal.fader, () => 0)
  live.wait(1000)
  expect(sent.flatMap(({ message }) => (message.kind === 'mixer moved' && message.of === sourceId(vocal.id) ? [message.mixer.fader] : [])).at(-1)).toBe(0)
})

test('the tool on a group: the group is still listed, because its tracks need it', () => {
  const { sent, drums, kick } = open({}, (live) => {
    const kick = live.addTrack({ name: 'Kick' })
    const drums = live.makeGroup('Drums', [kick])
    const [device] = live.toolTrack.devices
    if (device) live.moveDevice(device, live.toolTrack, drums, 0)
    return { drums, kick }
  })
  const lists = sent.flatMap(({ message }) => (message.kind === 'sources' ? [message] : []))
  expect(lists.map(({ groups }) => groups.map(({ id }) => id))).toEqual([[drums.id]])
  expect(lists[0]?.list.find(({ id }) => id === sourceId(kick.id))?.groups).toEqual([drums.id])
})

const number = fc.nat({ max: 1000 })
const step = fc.record({ do: fc.constantFrom('add', 'move', 'remove', 'undo', 'trim the end', 'trim the start', 'click', 'gain'), a: number, b: number, c: number, pause: fc.constantFrom(60, 100, 300, 1500) })
test('whatever the user does to clips, every bar that sounds different in the end was named', async () => {
  await fc.assert(fc.property(fc.array(step, { minLength: 1, maxLength: 14 }), fc.constantFrom(0, 1, 3), fc.boolean(), fc.constantFrom('at once', 'later'), (steps, questionTakes, trimsTellTheTrack, first) => {
    const { live, sent, tracks, leave } = open({ questionTakes, trimsTellTheTrack, first }, (live) => {
      const tracks = [live.addTrack({ name: 'Vocal' }), live.addTrack({ name: 'Guitar' })]
      for (const track of tracks) for (let i = 0; i < 4; i += 1) live.addClip(track, i * 16, i * 16 + 8)
      return { tracks }
    })
    const partsAndGainsIn = ({ clips }: Track, bar: number) => clips.filter(({ start, end }) => start < bar * 4 && end > bar * 4 - 4)
      .map((clip) => [Math.max(clip.start, bar * 4 - 4), Math.min(clip.end, bar * 4), clip.startMarker - clip.start, clip.gain].join(' ')).sort()
    const bars = Array.from({ length: 30 }, (_, i) => i + 1)
    const all = () => tracks.map((track) => bars.map((bar) => partsAndGainsIn(track, bar)))
    const before = all()
    for (const { do: what, a, b, c, pause } of steps) {
      const clips = tracks.flatMap((track) => track.clips)
      const clip: Clip | undefined = clips[a % Math.max(1, clips.length)]
      const track = tracks[c % 2]
      if (what === 'add' && track) live.addClip(track, b % 80, (b % 80) + 1 + (a % 12))
      else if (what === 'undo') live.undo()
      else if (!clip) continue
      else if (what === 'move') live.moveClip(clip, b % 80, track)
      else if (what === 'remove') live.removeClip(clip)
      else if (what === 'trim the end') live.trim(clip, { end: clip.start + 1 + (b % 12) })
      else if (what === 'trim the start') live.trim(clip, { start: Math.max(0, clip.end - 1 - (b % 12)) })
      else live.click(clip)
      if (what === 'gain' && clip) {
        live.wait(500)
        live.changeClip(clip, { gain: (c % 100) / 100 })
      }
      live.wait(pause)
    }
    live.wait(5000)
    const now = all()
    tracks.forEach((track, i) => {
      const named = barsOf(sent, track)
      const different = bars.filter((_, bar) => JSON.stringify(before[i]?.[bar]) !== JSON.stringify(now[i]?.[bar]))
      expect(different.filter((bar) => !named.some((one) => one === bar))).toEqual([])
    })
    leave()
  }))
})

test('a recording that starts while its new track is still being read is known to its last beat', () => {
  const live = pretendLive({ questionTakes: 1 })
  for (let i = 0; i < 84; i += 1) live.addTrack()
  const ends: number[] = []
  follow(live.door, (message) => { if (message.kind === 'song') ends.push(message.end) })
  live.wait(20_000)
  const track = live.addTrack()
  live.wait(100)
  live.record(track)
  const [seconds, beatsInASecond] = [5, 2]
  live.wait(seconds * 1000)
  live.stop()
  live.wait(3000)
  expect(ends.at(-1)).toBeCloseTo(seconds * beatsInASecond, 1)
})

test('the clicked clip is deleted and undone while something else is being read: it is still followed', () => {
  const live = pretendLive({ questionTakes: 1, undone: 'same number' })
  const track = live.addTrack()
  const clip = live.addClip(track, 0, 16)
  for (let i = 0; i < 84; i += 1) live.addTrack()
  live.click(clip)
  const edits: unknown[] = []
  follow(live.door, (message) => { if (message.kind === 'edited' && message.source === track.id) edits.push(message.bars) })
  live.wait(20_000)
  live.addReturn()
  live.wait(120)
  live.removeClip(clip)
  live.wait(300)
  live.undo()
  live.wait(300)
  live.click(clip)
  live.wait(8000)
  edits.length = 0
  live.changeClip(clip, { gain: 0.85 })
  live.wait(1000)
  expect(edits).toEqual([[1, 2, 3, 4]])
  expect(live.problems).toEqual([])
})
