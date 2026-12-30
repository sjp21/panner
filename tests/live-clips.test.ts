// What counts as an edit, and in which bars: HANDOFF.md, "What counts as an edit".
import { describe, expect, test } from 'vitest'
import { edits, kinds, listIn, manners, only, open, raws } from './following'
import type { Clip, Manners, PretendLive, Track } from './pretend-live'

/** In 4/4. The vocal has bars 3 and 4, and bars 9 to 12. The keys, a MIDI track, have bars 3 and 4 too, and the bass has 1 to 4. */
const small = (live: PretendLive) => {
  const [vocal, bass, keys] = [live.addTrack({ name: 'Vocal' }), live.addTrack({ name: 'Bass' }), live.addTrack({ name: 'Keys', midi: true })]
  live.addDevice(keys, { instrument: true })
  return {
    vocal, bass, keys, verse: live.addClip(vocal, 8, 16), chorus: live.addClip(vocal, 32, 48), low: live.addClip(bass, 0, 16), chords: live.addClip(keys, 8, 16),
    drums: live.makeGroup('Drums', [live.addTrack({ name: 'Kick' })]), reverb: live.addReturn('Reverb'),
  }
}
const openSmall = (how: Manners) => open(how, small)
type Opened = ReturnType<typeof openSmall>
const clicked = (world: Opened, clip: Clip) => {
  world.live.click(clip)
  world.live.wait(1000)
  world.news()
}

describe.each(manners)('first reports $first', (how) => {
  describe('clips that come and go', () => {
    test('added', () => {
      const { live, after, bass, vocal } = openSmall(how)
      expect(edits(after(() => { live.addClip(vocal, 20, 28) }))).toEqual({ [vocal.id]: [6, 7] })
      // One bar exactly: it does not touch the next one.
      expect(edits(after(() => { live.addClip(bass, 24, 28) }))).toEqual({ [bass.id]: [7] })
      // From just before a bar line to just after one.
      expect(edits(after(() => { live.addClip(bass, 31.5, 32.25) }))).toEqual({ [bass.id]: [8, 9] })
    })
    test('removed, and brought back', () => {
      const { live, after, vocal, verse, bass, low } = openSmall(how)
      expect(edits(after(() => live.removeClip(verse)))).toEqual({ [vocal.id]: [3, 4] })
      expect(edits(after(() => live.undo()))).toEqual({ [vocal.id]: [3, 4] })
      // The only clip on its track, so the list is announced without any values.
      expect(edits(after(() => live.removeClip(low)))).toEqual({ [bass.id]: [1, 2, 3, 4] })
    })
    test('moved on its track', () => {
      const { live, after, vocal, verse } = openSmall(how)
      expect(edits(after(() => { live.moveClip(verse, 20) }))).toEqual({ [vocal.id]: [3, 4, 6, 7] })
    })
    test('moved to another track, while only the new track is told', () => {
      const { live, after, vocal, verse, bass, low } = openSmall(how)
      expect(edits(after(() => { live.moveClip(verse, 64, bass) }))).toEqual({ [vocal.id]: [3, 4], [bass.id]: [17, 18] })
      expect(edits(after(() => { live.moveClip(low, 80, vocal) }))).toEqual({ [bass.id]: [1, 2, 3, 4], [vocal.id]: [21, 22, 23, 24] })
    })
    test('replaced by another one in the same place', () => {
      const { live, after, vocal, verse } = openSmall(how)
      expect(edits(after(() => { live.moveClip(verse, verse.start) }))).toEqual({ [vocal.id]: [3, 4] })
    })
    test('split in two: at least the second half, and nothing outside the clip', () => {
      const { live, after, vocal, chorus } = openSmall(how)
      const { [vocal.id]: bars, ...others } = edits(after(() => { live.splitClip(chorus, 40) }))
      expect(others).toEqual({})
      expect(bars).toEqual(expect.arrayContaining([11, 12]))
      expect([9, 10, 11, 12]).toEqual(expect.arrayContaining([...bars ?? []]))
    })
    test('the clicked clip, moved and then removed', () => {
      const world = openSmall(how)
      clicked(world, world.verse)
      let moved = world.verse
      expect(edits(world.after(() => { moved = world.live.moveClip(world.verse, 20) }))).toEqual({ [world.vocal.id]: [3, 4, 6, 7] })
      expect(edits(world.after(() => world.live.removeClip(moved)))).toEqual({ [world.vocal.id]: [6, 7] })
    })
    test('the number goes up with every edit', () => {
      const { live, after, vocal } = openSmall(how)
      const numbers = [60, 70, 80].flatMap((beat) => only(after(() => { live.addClip(vocal, beat, beat + 2) }), 'edited'))
        .flatMap(({ message }) => (message.kind === 'edited' ? [message.edit] : []))
      expect(numbers.length).toBeGreaterThanOrEqual(3)
      expect(numbers.every((number, i) => i === 0 || number > (numbers[i - 1] ?? Infinity))).toBe(true)
    })
  })

  describe('trims', () => {
    const cases = [
      { what: 'its end, to the left', to: { end: 13 }, bars: [4] },
      { what: 'its end, to the right', to: { end: 21 }, bars: [5, 6] },
      { what: 'its start, to the right', to: { start: 9 }, bars: [3] },
      { what: 'its start, to the left', to: { start: 3 }, bars: [1, 2] },
      { what: 'more than a bar off its start', to: { start: 13 }, bars: [3, 4] },
    ]
    test.each(cases)('$what: only from the old edge to the new one', ({ to, bars }) => {
      const world = openSmall(how)
      expect(edits(world.after(() => world.live.trim(world.verse, to)))).toEqual({ [world.vocal.id]: bars })
    })
    test.each(cases)('$what, on the clicked clip', ({ to, bars }) => {
      const world = openSmall(how)
      clicked(world, world.verse)
      expect(edits(world.after(() => world.live.trim(world.verse, to)))).toEqual({ [world.vocal.id]: bars })
    })
    test.each(cases)('$what, on a clicked MIDI clip', ({ to, bars }) => {
      const world = openSmall(how)
      clicked(world, world.chords)
      expect(edits(world.after(() => world.live.trim(world.chords, to)))).toEqual({ [world.keys.id]: bars })
    })
    test.each(cases)('$what, on a clicked clip that loops', ({ to, bars }) => {
      const world = open(how, (live) => {
        const vocal = live.addTrack()
        return { vocal, clip: live.addClip(vocal, 8, 16, { looping: true, loopLength: 2 }) }
      })
      world.live.click(world.clip)
      world.live.wait(1000)
      expect(edits(world.after(() => world.live.trim(world.clip, to)))).toEqual({ [world.vocal.id]: bars })
    })
    test('without Warp, where Live counts in seconds: at least from the old edge to the new one', () => {
      const world = open(how, (live) => {
        const vocal = live.addTrack()
        return { vocal, clip: live.addClip(vocal, 8, 16, { warping: false, loopLength: 4 }) }
      })
      world.live.click(world.clip)
      world.live.wait(1000)
      const { [world.vocal.id]: bars, ...others } = edits(world.after(() => world.live.trim(world.clip, { start: 9 })))
      expect(others).toEqual({})
      expect(bars).toEqual(expect.arrayContaining([3]))
      expect([3, 4]).toEqual(expect.arrayContaining([...bars ?? []]))
    })
    test('an edge that is dragged slowly', () => {
      const world = openSmall(how)
      clicked(world, world.chorus)
      const got = world.after(() => {
        for (let end = 47.75; end >= 41; end -= 0.25) {
          world.live.trim(world.chorus, { end })
          world.live.wait(40)
        }
      })
      expect(edits([...got, ...world.news()])).toEqual({ [world.vocal.id]: [11, 12] })
    })
    test('two trims, one after the other', () => {
      const world = openSmall(how)
      expect(edits(world.after(() => world.live.trim(world.chorus, { end: 44 })))).toEqual({ [world.vocal.id]: [12] })
      expect(edits(world.after(() => world.live.trim(world.chorus, { end: 40 })))).toEqual({ [world.vocal.id]: [11] })
      expect(edits(world.after(() => world.live.removeClip(world.chorus)))).toEqual({ [world.vocal.id]: [9, 10] })
    })
  })

  describe('the clicked clip', () => {
    test.each([{ gain: 0.6 }, { muted: true }, { warping: false }, { pitch: -3 }, { looping: true }, { startMarker: 1 }])('changing %o counts in all its bars', (change) => {
      const world = openSmall(how)
      clicked(world, world.verse)
      const got = world.after(() => world.live.changeClip(world.verse, change))
      expect(kinds(got)).toEqual(['edited'])
      expect(edits(got)).toEqual({ [world.vocal.id]: [3, 4] })
    })
    test.each([{ loopStart: 1 }, { loopEnd: 1.5 }])('changing %o of a clip that loops counts in all its bars', (change) => {
      const world = open(how, (live) => {
        const vocal = live.addTrack()
        return { vocal, clip: live.addClip(vocal, 8, 16, { looping: true, loopLength: 2 }) }
      })
      world.live.click(world.clip)
      world.live.wait(1000)
      expect(edits(world.after(() => world.live.changeClip(world.clip, change)))).toEqual({ [world.vocal.id]: [3, 4] })
    })
    test('its MIDI notes, every time', () => {
      const world = openSmall(how)
      clicked(world, world.chords)
      for (let i = 0; i < 2; i += 1) expect(edits(world.after(() => world.live.editNotes(world.chords)))).toEqual({ [world.keys.id]: [3, 4] })
    })
    test('its gain, after its edge was trimmed', () => {
      const world = openSmall(how)
      clicked(world, world.chorus)
      expect(edits(world.after(() => world.live.trim(world.chorus, { start: 40 })))).toEqual({ [world.vocal.id]: [9, 10] })
      expect(edits(world.after(() => world.live.changeClip(world.chorus, { gain: 0.1 })))).toEqual({ [world.vocal.id]: [11, 12] })
    })
    test('a fade, which Live only hints at', () => {
      const world = openSmall(how)
      clicked(world, world.verse)
      world.live.fade(world.verse)
      world.live.wait(2300)
      expect(edits(world.news())).toEqual({ [world.vocal.id]: [3, 4] })
    })
    test('clicking on clips is no edit, and only the last one is watched', () => {
      const world = openSmall(how)
      expect(raws(world.after(() => world.live.click(world.verse)))).toEqual([])
      expect(raws(world.after(() => world.live.click(world.chords)))).toEqual([])
      expect(raws(world.after(() => {
        world.live.click(world.verse)
        world.live.click(world.low)
        world.live.click(world.chorus)
      }))).toEqual([])
      const watched = () => world.live.watching().filter((what) => what.startsWith('clip'))
      expect(watched().length).toBeGreaterThan(0)
      expect(watched().filter((what) => !what.endsWith(` ${world.chorus.id}`))).toEqual([])
      expect(raws(world.after(() => world.live.click(undefined)))).toEqual([])
      expect(watched()).toEqual([])
      expect(raws(world.after(() => world.live.click(world.chorus)))).toEqual([])
      expect(edits(world.after(() => world.live.changeClip(world.chorus, { gain: 0.9 })))).toEqual({ [world.vocal.id]: [9, 10, 11, 12] })
    })
  })

  describe('devices', () => {
    test.each(['vocal', 'drums', 'reverb'] as const)('added, removed and moved on the %s: every bar', (who) => {
      const { live, after, ...set } = openSmall(how)
      const track = set[who]
      const all = { [track.id]: 'all' }
      let first = live.addDevice(track)
      live.wait(1000)
      const added = after(() => { first = live.addDevice(track) })
      expect(kinds(added)).toEqual(['edited'])
      expect(edits(added)).toEqual(all)
      expect(edits(after(() => live.moveDevice(first, track, track, 0)))).toEqual(all)
      expect(edits(after(() => live.removeDevice(track, first)))).toEqual(all)
    })
    test('moved to another track: both', () => {
      const { live, after, vocal, bass } = open(how, (live) => {
        const set = small(live)
        live.addDevice(set.vocal)
        return set
      })
      const device = vocal.devices[0]
      if (!device) throw new Error('the vocal has a device')
      expect(edits(after(() => live.moveDevice(device, vocal, bass, 0)))).toEqual({ [vocal.id]: 'all', [bass.id]: 'all' })
    })
    test('switched off: not noticed', () => {
      const { live, after, vocal } = open(how, (live) => {
        const set = small(live)
        live.addDevice(set.vocal)
        return set
      })
      expect(raws(after(() => live.switchDevice(vocal)))).toEqual([])
    })
  })

  describe('what is no edit', () => {
    test.each([
      { what: 'a new name', sends: ['sources'], act: (live: PretendLive, { vocal }: ReturnType<typeof small>) => live.rename(vocal, 'Lead vox') },
      { what: 'a new color', sends: ['sources'], act: (live: PretendLive, { vocal }: ReturnType<typeof small>) => live.recolor(vocal, 1) },
      { what: 'going into a group', sends: ['sources'], act: (live: PretendLive, { vocal, drums }: ReturnType<typeof small>) => live.moveToGroup(vocal, drums) },
      { what: 'a new tempo', sends: ['song'], act: (live: PretendLive) => live.setTempo(140) },
      { what: 'a new time signature', sends: ['song'], act: (live: PretendLive) => live.setSignature(6, 8) },
      { what: 'another loop', sends: ['loop brace'], act: (live: PretendLive) => live.setLoop(4, 12) },
      { what: 'a solo', sends: [], act: (live: PretendLive, { vocal }: ReturnType<typeof small>) => live.setSolo(vocal, true) },
      { what: 'a mute', sends: ['mixer moved'], act: (live: PretendLive, { vocal }: ReturnType<typeof small>) => live.turn(vocal.switch, 0) },
      { what: 'everything said again', sends: [], act: (live: PretendLive) => live.repeatEverything() },
    ])('$what', ({ sends, act }) => {
      const world = openSmall(how)
      clicked(world, world.verse)
      const got = world.after(() => act(world.live, world))
      expect(kinds(got)).toEqual(sends)
    })
    test('a new track with a clip and a device on it', () => {
      const { live, after } = openSmall(how)
      let track: Track | undefined
      const got = after(() => {
        track = live.addTrack({ name: 'Doubles' })
        live.addDevice(track)
        live.addClip(track, 0, 8)
      })
      expect(kinds(got)).toEqual(['mixer moved', 'sources'])
      expect(listIn(got)).toMatchObject({ list: [{}, {}, {}, {}, { id: track?.id }, {}] })
    })
    test('clips of a track that is left out', () => {
      const { live, after } = open(how, (live) => ({ silent: live.addTrack({ midi: true }), bass: live.addClip(live.addTrack(), 0, 64) }))
      const silent = live.tracks().find(({ midi }) => midi)
      if (!silent) throw new Error('there is a MIDI track')
      expect(raws(after(() => { live.addClip(silent, 0, 8) }))).toEqual([])
    })
  })

  describe('the song', () => {
    const song = { kind: 'song', end: 48, beatsPerBar: 4, tempo: 120 }
    test('ends where the last clip on any track ends', () => {
      const { live, after, atStart, bass, chorus, low, verse, chords } = openSmall(how)
      expect(raws(only(atStart, 'song'))).toEqual([song])
      const ends = (action: () => void) => raws(only(after(action), 'song'))
      expect(ends(() => { live.addClip(bass, 40, 50.5) })).toEqual([{ ...song, end: 50.5 }])
      expect(ends(() => { live.addClip(bass, 20, 24) })).toEqual([])
      expect(ends(() => { for (const clip of [...bass.clips]) live.removeClip(clip) })).toEqual([song])
      expect(low.end).toBe(16)
      expect(ends(() => live.trim(chorus, { end: 45 }))).toEqual([{ ...song, end: 45 }])
      const nothing = after(() => { for (const clip of [chorus, verse, chords]) live.removeClip(clip) })
      expect(raws(only(nothing, 'song')).at(-1)).toEqual({ ...song, end: 0 })
    })
    test('its tempo and time signature', () => {
      const { live, after } = openSmall(how)
      expect(raws(after(() => live.setTempo(87.25)))).toEqual([{ ...song, tempo: 87.25 }])
      expect(raws(after(() => live.setSignature(6, 8))).at(-1)).toEqual({ ...song, tempo: 87.25, beatsPerBar: 3 })
      expect(raws(after(() => live.setSignature(7, 8))).at(-1)).toEqual({ ...song, tempo: 87.25, beatsPerBar: 3.5 })
    })
    test('in 6/8, a bar is three beats', () => {
      const { live, after, vocal, verse } = openSmall(how)
      live.setSignature(6, 8)
      live.wait(1000)
      expect(edits(after(() => { live.addClip(vocal, 60, 66) }))).toEqual({ [vocal.id]: [21, 22] })
      // From beat 8 to 16: bar 3 starts at 6, and bar 6 at 15.
      expect(edits(after(() => live.removeClip(verse)))).toEqual({ [vocal.id]: [3, 4, 5, 6] })
    })
    test('the loop brace', () => {
      const { live, after } = openSmall(how)
      expect(raws(after(() => live.setLoop(112, 144))).at(-1)).toEqual({ kind: 'loop brace', from: 112, to: 144 })
    })
  })

  test('a recording: its bars are named once the song stops, although Live does not announce the clip again', () => {
    const { live, news, vocal, bass } = open(how, (live) => {
      const set = small(live)
      live.clickAt(52)
      return set
    })
    live.record(vocal)
    // 6.4 beats, from 52 to 58.4.
    live.wait(3200)
    live.stop()
    live.wait(2000)
    const got = news()
    expect(edits(got)).toEqual({ [vocal.id]: [14, 15] })
    expect(only(got, 'song').at(-1)?.message).toMatchObject({ end: vocal.clips.at(-1)?.end })
    expect(bass.clips).toHaveLength(1)
    // And it is known where it ended.
    live.trim(vocal.clips.at(-1) ?? bass.clips[0] ?? live.addClip(bass, 0, 4), { end: 54 })
    live.wait(2000)
    expect(edits(news())).toEqual({ [vocal.id]: [14, 15] })
  })
})
