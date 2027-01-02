import { describe, expect, test } from 'vitest'
import { edits, kinds, listIn, manners, only, open, raws } from './following'
import type { Clip, Manners, PretendLive, Track } from './pretend-live'

const small = (live: PretendLive) => {
  const [vocal, bass, synth, keys] = [live.addTrack({ name: 'Vocal' }), live.addTrack({ name: 'Bass' }), live.addTrack({ name: 'Synth' }), live.addTrack({ name: 'Keys', midi: true })]
  live.addDevice(keys, { instrument: true })
  return {
    vocal, bass, synth, keys, drums: live.makeGroup('Drums', [live.addTrack({ name: 'Kick' })]), reverb: live.addReturn('Reverb'),
    inBars3And4: live.addClip(vocal, 8, 16), inBars9To12: live.addClip(vocal, 32, 48), inBars1To4: live.addClip(bass, 0, 16),
    midiInBars3And4: live.addClip(keys, 8, 16), loopInBars3And4: live.addClip(synth, 8, 16, { looping: true, loopLength: 2 }),
    unwarpedInBars7And8: live.addClip(synth, 24, 32, { warping: false, loopLength: 4 }),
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
    test.each([
      { where: 'over two bars', from: 20, to: 28, bars: [6, 7] },
      { where: 'from bar line to bar line, which does not touch the next bar', from: 24, to: 28, bars: [7] },
      { where: 'from just before a bar line to just after it', from: 31.5, to: 32.25, bars: [8, 9] },
    ])('added $where', ({ from, to, bars }) => {
      const { live, after, bass } = openSmall(how)
      expect(edits(after(() => { live.addClip(bass, from, to) }))).toEqual({ [bass.id]: bars })
    })
    test('removed, and brought back, and the only one on its track removed', () => {
      const { live, after, vocal, inBars3And4, bass, inBars1To4 } = openSmall(how)
      expect(edits(after(() => live.removeClip(inBars3And4)))).toEqual({ [vocal.id]: [3, 4] })
      expect(edits(after(() => live.undo()))).toEqual({ [vocal.id]: [3, 4] })
      expect(edits(after(() => live.removeClip(inBars1To4)))).toEqual({ [bass.id]: [1, 2, 3, 4] })
    })
    test('moved on its track', () => {
      const { live, after, vocal, inBars3And4 } = openSmall(how)
      expect(edits(after(() => { live.moveClip(inBars3And4, 20) }))).toEqual({ [vocal.id]: [3, 4, 6, 7] })
    })
    test('moved to another track, while only the new track is told', () => {
      const { live, after, vocal, inBars3And4, bass, inBars1To4 } = openSmall(how)
      expect(edits(after(() => { live.moveClip(inBars3And4, 64, bass) }))).toEqual({ [vocal.id]: [3, 4], [bass.id]: [17, 18] })
      expect(edits(after(() => { live.moveClip(inBars1To4, 80, vocal) }))).toEqual({ [bass.id]: [1, 2, 3, 4], [vocal.id]: [21, 22, 23, 24] })
    })
    test('replaced by another one in the same place', () => {
      const { live, after, vocal, inBars3And4 } = openSmall(how)
      expect(edits(after(() => { live.moveClip(inBars3And4, inBars3And4.start) }))).toEqual({ [vocal.id]: [3, 4] })
    })
    test('split in two: at least the second half, and nothing outside the clip', () => {
      const { live, after, vocal, inBars9To12 } = openSmall(how)
      const { [vocal.id]: bars, ...others } = edits(after(() => { live.splitClip(inBars9To12, 40) }))
      expect(others).toEqual({})
      expect([[11, 12], [9, 10, 11, 12]]).toContainEqual(bars)
    })
    test('the clicked clip, moved and then removed', () => {
      const world = openSmall(how)
      clicked(world, world.inBars3And4)
      let moved = world.inBars3And4
      expect(edits(world.after(() => { moved = world.live.moveClip(world.inBars3And4, 20) }))).toEqual({ [world.vocal.id]: [3, 4, 6, 7] })
      expect(edits(world.after(() => world.live.removeClip(moved)))).toEqual({ [world.vocal.id]: [6, 7] })
    })
  })

  describe('trims', () => {
    const cases = [
      { what: 'its end, to the left', by: { end: -3 }, bars: [4] },
      { what: 'its end, to the right', by: { end: 5 }, bars: [5, 6] },
      { what: 'its start, to the right', by: { start: 1 }, bars: [3] },
      { what: 'its start, to the left', by: { start: -5 }, bars: [1, 2] },
      { what: 'more than a bar off its start', by: { start: 5 }, bars: [3, 4] },
    ]
    const trimBy = ({ live }: Opened, clip: Clip, { start = 0, end = 0 }: { readonly start?: number; readonly end?: number }) => live.trim(clip, { start: clip.start + start, end: clip.end + end })
    describe.each([
      { which: 'a clip that is not clicked', name: 'inBars3And4', isClicked: false },
      { which: 'the clicked clip', name: 'inBars3And4', isClicked: true },
      { which: 'the clicked MIDI clip', name: 'midiInBars3And4', isClicked: true },
      { which: 'the clicked clip, which loops', name: 'loopInBars3And4', isClicked: true },
    ] as const)('$which', ({ name, isClicked }) => {
      test.each(cases)('$what: only from the old edge to the new one', ({ by, bars }) => {
        const world = openSmall(how)
        const clip = world[name]
        if (isClicked) clicked(world, clip)
        expect(edits(world.after(() => trimBy(world, clip, by)))).toEqual({ [clip.track.id]: bars })
      })
    })
    test('without Warp, where Live counts in seconds: only from the old edge to the new one', () => {
      const world = openSmall(how)
      clicked(world, world.unwarpedInBars7And8)
      expect(edits(world.after(() => trimBy(world, world.unwarpedInBars7And8, { start: 1 })))).toEqual({ [world.synth.id]: [7] })
    })
    test('an edge that is dragged slowly', () => {
      const world = openSmall(how)
      clicked(world, world.inBars9To12)
      const got = world.after(() => {
        for (let end = 47.75; end >= 41; end -= 0.25) {
          world.live.trim(world.inBars9To12, { end })
          world.live.wait(40)
        }
      })
      expect(edits([...got, ...world.news()])).toEqual({ [world.vocal.id]: [11, 12] })
    })
    test('two trims, one after the other', () => {
      const world = openSmall(how)
      expect(edits(world.after(() => world.live.trim(world.inBars9To12, { end: 44 })))).toEqual({ [world.vocal.id]: [12] })
      expect(edits(world.after(() => world.live.trim(world.inBars9To12, { end: 40 })))).toEqual({ [world.vocal.id]: [11] })
      expect(edits(world.after(() => world.live.removeClip(world.inBars9To12)))).toEqual({ [world.vocal.id]: [9, 10] })
    })
  })

  describe('the clicked clip', () => {
    test.each([{ gain: 0.6 }, { muted: true }, { warping: false }, { pitch: -3 }, { looping: true }, { startMarker: 1 }])('changing %o counts in all its bars', (change) => {
      const world = openSmall(how)
      clicked(world, world.inBars3And4)
      const got = world.after(() => world.live.changeClip(world.inBars3And4, change))
      expect(kinds(got)).toEqual(['edited'])
      expect(edits(got)).toEqual({ [world.vocal.id]: [3, 4] })
    })
    test.each([{ loopStart: 1 }, { loopEnd: 1.5 }])('changing %o of a clip that loops counts in all its bars', (change) => {
      const world = openSmall(how)
      clicked(world, world.loopInBars3And4)
      expect(edits(world.after(() => world.live.changeClip(world.loopInBars3And4, change)))).toEqual({ [world.synth.id]: [3, 4] })
    })
    test('its MIDI notes, every time', () => {
      const world = openSmall(how)
      clicked(world, world.midiInBars3And4)
      for (let i = 0; i < 2; i += 1) expect(edits(world.after(() => world.live.editNotes(world.midiInBars3And4)))).toEqual({ [world.keys.id]: [3, 4] })
    })
    test('its gain, after its edge was trimmed', () => {
      const world = openSmall(how)
      clicked(world, world.inBars9To12)
      expect(edits(world.after(() => world.live.trim(world.inBars9To12, { start: 40 })))).toEqual({ [world.vocal.id]: [9, 10] })
      expect(edits(world.after(() => world.live.changeClip(world.inBars9To12, { gain: 0.1 })))).toEqual({ [world.vocal.id]: [11, 12] })
    })
    test('dragging its track to another place is not an edit', () => {
      const world = openSmall(how)
      clicked(world, world.inBars3And4)
      const drag = world.after(() => { world.live.moveToGroup(world.vocal, undefined) })
      expect(world.live.tracks().at(-1)).toBe(world.vocal)
      expect(kinds(drag)).toEqual(['sources'])
    })
    test('a fade, which Live only hints at', () => {
      const world = openSmall(how)
      clicked(world, world.inBars3And4)
      world.live.fade(world.inBars3And4)
      world.live.wait(2300)
      expect(edits(world.news())).toEqual({ [world.vocal.id]: [3, 4] })
    })
    test('clicking on clips is no edit, and only the last one is watched', () => {
      const world = openSmall(how)
      expect(raws(world.after(() => world.live.click(world.inBars3And4)))).toEqual([])
      expect(raws(world.after(() => world.live.click(world.midiInBars3And4)))).toEqual([])
      expect(raws(world.after(() => {
        world.live.click(world.inBars3And4)
        world.live.click(world.inBars1To4)
        world.live.click(world.inBars9To12)
      }))).toEqual([])
      const watched = () => world.live.watching().filter((what) => what.startsWith('clip'))
      expect(watched().length).toBeGreaterThan(0)
      expect(watched().filter((what) => !what.endsWith(` ${world.inBars9To12.id}`))).toEqual([])
      expect(raws(world.after(() => world.live.click(undefined)))).toEqual([])
      expect(watched()).toEqual([])
      expect(raws(world.after(() => world.live.click(world.inBars9To12)))).toEqual([])
      expect(edits(world.after(() => world.live.changeClip(world.inBars9To12, { gain: 0.9 })))).toEqual({ [world.vocal.id]: [9, 10, 11, 12] })
    })
  })

  test('a clip that is changed right after it was clicked, before its gain is watched', () => {
    const { live, after, vocal, inBars3And4 } = openSmall({ ...how, questionTakes: 3 })
    const isWatched = (what: string) => live.watching().some((watched) => watched.startsWith(what))
    expect(edits(after(() => {
      live.click(inBars3And4)
      while (!isWatched('clip ')) live.wait(1)
      expect(isWatched('clip gain')).toBe(false)
      live.changeClip(inBars3And4, { gain: 0.9 })
    }))).toEqual({ [vocal.id]: [3, 4] })
  })
  test('a clip in the Session view is not part of the song: clicking and changing it is no edit', () => {
    const { live, after, vocal } = openSmall(how)
    const clip = live.addSessionClip(vocal)
    expect(raws(after(() => live.click(clip)))).toEqual([])
    expect(live.watching().filter((what) => what.startsWith('clip'))).toEqual([])
    expect(raws(after(() => live.changeClip(clip, { gain: 0.9 })))).toEqual([])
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
      { what: 'a new name', sends: ['sources'], act: ({ live, vocal }: Opened) => live.rename(vocal, 'Lead vox') },
      { what: 'a new color', sends: ['sources'], act: ({ live, vocal }: Opened) => live.recolor(vocal, 1) },
      { what: 'going into a group', sends: ['sources'], act: ({ live, vocal, drums }: Opened) => live.moveToGroup(vocal, drums) },
      { what: 'a new tempo', sends: ['song'], act: ({ live }: Opened) => live.setTempo(140) },
      { what: 'a new time signature', sends: ['song'], act: ({ live }: Opened) => live.setSignature(6, 8) },
      { what: 'another loop', sends: ['loop brace'], act: ({ live }: Opened) => live.setLoop(4, 12) },
      { what: 'a solo', sends: ['solo'], act: ({ live, vocal }: Opened) => live.setSolo(vocal, true) },
      { what: 'a mute', sends: ['mixer moved'], act: ({ live, vocal }: Opened) => live.turn(vocal.switch, 0) },
      { what: 'everything said again', sends: [], act: ({ live }: Opened) => live.repeatEverything() },
    ])('$what', ({ sends, act }) => {
      const world = openSmall(how)
      clicked(world, world.inBars3And4)
      const got = world.after(() => act(world))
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
      expect(listIn(got)).toMatchObject({ list: [{}, {}, {}, {}, {}, { id: track?.id }, {}] })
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
      const { live, after, atStart, bass, inBars9To12 } = openSmall(how)
      expect(raws(only(atStart, 'song'))).toEqual([song])
      const ends = (action: () => void) => raws(only(after(action), 'song'))
      expect(ends(() => { live.addClip(bass, 40, 50.5) })).toEqual([{ ...song, end: 50.5 }])
      expect(ends(() => { live.addClip(bass, 20, 24) })).toEqual([])
      expect(ends(() => { for (const clip of [...bass.clips]) live.removeClip(clip) })).toEqual([song])
      expect(ends(() => live.trim(inBars9To12, { end: 45 }))).toEqual([{ ...song, end: 45 }])
      const nothing = after(() => { for (const track of live.tracks()) for (const clip of [...track.clips]) live.removeClip(clip) })
      expect(raws(only(nothing, 'song')).at(-1)).toEqual({ ...song, end: 0 })
    })
    test('its tempo and time signature', () => {
      const { live, after } = openSmall(how)
      expect(raws(after(() => live.setTempo(87.25)))).toEqual([{ ...song, tempo: 87.25 }])
      expect(raws(after(() => live.setSignature(6, 8))).at(-1)).toEqual({ ...song, tempo: 87.25, beatsPerBar: 3 })
      expect(raws(after(() => live.setSignature(7, 8))).at(-1)).toEqual({ ...song, tempo: 87.25, beatsPerBar: 3.5 })
    })
    test('in 6/8, a bar is three beats, so a clip from beat 8 to 16 is in bars 3 to 6', () => {
      const { live, after, vocal, inBars3And4 } = openSmall(how)
      live.setSignature(6, 8)
      live.wait(1000)
      expect(edits(after(() => { live.addClip(vocal, 60, 66) }))).toEqual({ [vocal.id]: [21, 22] })
      expect(edits(after(() => live.removeClip(inBars3And4)))).toEqual({ [vocal.id]: [3, 4, 5, 6] })
    })
    test('the loop brace', () => {
      const { live, after } = openSmall(how)
      expect(raws(after(() => live.setLoop(112, 144))).at(-1)).toEqual({ kind: 'loop brace', from: 112, to: 144 })
    })
  })

  test('a recording: its bars are named once the song stops, although Live does not announce the clip again', () => {
    const { live, news, vocal } = open(how, (live) => {
      const set = small(live)
      live.clickAt(52)
      return set
    })
    live.record(vocal)
    const beatsIn3200Milliseconds = 6.4
    const end: unknown = expect.closeTo(52 + beatsIn3200Milliseconds, 6)
    live.wait(3200)
    live.stop()
    live.wait(2000)
    const got = news()
    expect(edits(got)).toEqual({ [vocal.id]: [14, 15] })
    expect(only(got, 'song').at(-1)?.message).toMatchObject({ end })
    const recorded = vocal.clips.at(-1)
    if (!recorded) throw new Error('something was recorded')
    live.trim(recorded, { end: 54 })
    live.wait(2000)
    expect(edits(news())).toEqual({ [vocal.id]: [14, 15] })
  })
})
