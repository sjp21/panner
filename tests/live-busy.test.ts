// When a lot happens at once, or things follow each other faster than Live can be asked. Found by the review of 2026-12-30.
import * as fc from 'fast-check'
import { describe, expect, test } from 'vitest'
import { sourceId } from '../src/core/make'
import type { FromLive } from '../src/core/types'
import { about20, open } from './following'
import type { Clip, PretendLive, Track } from './pretend-live'

type Got = readonly { readonly message: FromLive }[]
const barsOf = (got: Got, track: Track) => got.flatMap(({ message }) => (message.kind === 'edited' && message.source === track.id ? [message.bars].flat() : []))

/** 84 tracks with 60 clips each, and nothing else on the first one but one more clip at the end. */
const bigSet = (live: PretendLive) => {
  const tracks = Array.from({ length: 84 }, (_, i) => live.addTrack({ name: `Track ${i}` }))
  for (const track of tracks) for (let i = 0; i < 60; i += 1) live.addClip(track, i * 4, i * 4 + 4)
  const [first = live.toolTrack] = tracks
  return { first, clip: live.addClip(first, 400, 404) }
}

test('while a clip is dragged through a big set, its edits still arrive, and Live gets most of the time', () => {
  const { live, news, first, clip } = open({ cost: 0.5 }, bigSet)
  news()
  const before = live.asked()
  let moving = clip
  for (let i = 1; i <= 100; i += 1) {
    moving = live.moveClip(moving, 400 + i * 4)
    live.wait(50)
  }
  // The mouse is still down. Where the clip was only for a moment does not matter.
  expect(barsOf(news(), first)).toContain(101)
  live.wait(1000)
  expect(barsOf(news(), first)).toContain(201)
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
  live.turn(vocal.fader, 0.157)
  live.remove(vocal)
  live.wait(400)
  live.undo()
  live.wait(1000)
  const last = sent.flatMap(({ message }) => (message.kind === 'mixer moved' ? [message.mixer.fader] : [])).at(-1)
  // As measured in LIVE_CHECKLIST.md: 0.157 is -40 dB.
  expect(last).toBeCloseTo(0.0001, 6)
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
  await fc.assert(fc.property(fc.array(step, { minLength: 1, maxLength: 14 }), fc.constantFrom(0, 1, 3), fc.boolean(), fc.constantFrom('at once', 'later'), (steps, cost, trimsTellTheTrack, first) => {
    const { live, sent, tracks, leave } = open({ cost, trimsTellTheTrack, first }, (live) => {
      const tracks = [live.addTrack({ name: 'Vocal' }), live.addTrack({ name: 'Guitar' })]
      for (const track of tracks) for (let i = 0; i < 4; i += 1) live.addClip(track, i * 16, i * 16 + 8)
      return { tracks }
    })
    /** What plays in each bar of a track: which part of which sound, and how loud. */
    const playing = ({ clips }: Track, bar: number) => clips.filter(({ start, end }) => start < bar * 4 && end > bar * 4 - 4)
      .map((clip) => [Math.max(clip.start, bar * 4 - 4), Math.min(clip.end, bar * 4), clip.startMarker - clip.start, clip.gain].join(' ')).sort()
    const bars = Array.from({ length: 30 }, (_, i) => i + 1)
    const all = () => tracks.map((track) => bars.map((bar) => playing(track, bar)))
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
