// What Panner says, on its device and on the page, in the order a new user does things. Both come from the same messages.
import { describe, expect, test } from 'vitest'
import { look, place, row, start } from '../src/core'
import { unpacked } from '../src/view/unpack'
import { cardFor } from '../src/view/card'
import { heardOf, keyFor, nameOfBars, wordsFor } from '../src/view/words'
import { wordingFor } from '../src/live/without-max'
import { many, openSet, tone, type Setting } from './listening-set'
import type { Played, Sound } from './pretend-audio'
import { pretendWindow } from './pretend-window'
import type { PretendLive, Slider, Track } from './pretend-live'
import { lit, send } from './song'

type Knobs = { readonly send: Slider; readonly fader: Slider; readonly pan: Slider }
/** A set with the picture open, and what a user can read at any moment. */
function withBoth<Set extends object>(build: (live: PretendLive) => Set, setting: Setting = {}) {
  const page = pretendWindow()
  const set = openSet(build, { ...setting, window: page.window })
  const [tool] = set.tools
  if (!tool) throw new Error('no tool')
  const wait = (milliseconds: number) => {
    for (const until = set.live.now() + milliseconds; set.live.now() < until;) {
      set.live.wait(50)
      page.answer(tool.windowSays)
    }
  }
  tool.windowSays('hello', [1])
  wait(1000)
  /** Where each piece of this began that the page has. */
  const piecesOf = ({ id }: Track) => page.messages().flatMap((one) => (typeof one === 'object' && one !== null && 'source' in one && one.source === id && 'from' in one ? [Number(one.from)] : []))
  const shown = () => {
    page.answer(tool.windowSays)
    return look(send(start(), page.messages().map(unpacked)))
  }
  const reads = () => {
    const picture = shown()
    return { device: tool.screen()[3] ?? '', line: wordsFor(picture), count: heardOf(picture), key: keyFor(picture.dark).line, card: cardFor(picture, place(50), row(50)) }
  }
  return {
    ...set, tool, wait, piecesOf, shown, reads,
    setUp: () => {
      tool.setUp()
      wait(1000)
      for (let i = 0; i < 100 && /^Connecting/.test(reads().device); i++) wait(1000)
      wait(1000)
    },
    play: (played: readonly Played[], sounds: ReadonlyMap<Track, Sound>, meanwhile: (beat: number) => void = () => undefined, atStop: () => void = () => undefined) => {
      set.play(played, sounds, { meanwhile: (beat) => {
        page.answer(tool.windowSays)
        meanwhile(beat)
      }, atStop })
      wait(1000)
    },
  }
}
const clipped = (names: readonly string[], bars = 16) => (live: PretendLive) => ({ tracks: names.map((name) => {
  const track = live.addTrack({ name })
  live.addClip(track, 0, bars * 4)
  return track
}) })
const loud = (tracks: readonly Track[]) => new Map(tracks.map((track, i) => [track, tone(200 * (i + 1))] as const))
const notKnown = 'Bright is loud. Dark is not known yet.'

describe('a return that was not heard since a change to what feeds it', () => {
  const turns = {
    'send, from -inf': { before: 0, turn: ({ send }: Knobs, live: PretendLive) => { live.turn(send, 0.9) } },
    'send, from a low level': { before: 0.3, turn: ({ send }: Knobs, live: PretendLive) => { live.turn(send, 0.9) } },
    fader: { before: 0.3, turn: ({ fader }: Knobs, live: PretendLive) => { live.turn(fader, 1) } },
    pan: { before: 0.3, turn: ({ pan }: Knobs, live: PretendLive) => { live.turn(pan, 0.5) } },
  }
  const cases = (['soloed', 'not soloed'] as const).flatMap((how) => Object.entries(turns).map(([what, turned]) => [how, what, turned] as const))
  test.each(cases)('%s, the %s: no dark is plainly open until then, and after the stop not as long as one bar is from before', (how, what, { before, turn }) => {
    let changedAt = Infinity
    const { live, lead, hall, setUp, play, piecesOf, shown, reads } = withBoth((live) => {
      const lead = live.addTrack({ name: 'Lead' })
      live.addClip(lead, 0, 16)
      return { lead, hall: live.addReturn('Hall') }
    })
    const [send] = lead.sends
    if (!send) throw new Error('no send')
    live.turn(send, before)
    setUp()
    live.setSolo(lead, how === 'soloed')
    const sounds = new Map([[lead, tone(1000)], [hall, (beat: number) => tone(3000, beat >= changedAt ? -12 : -40)(beat)]])
    const isHeardSince = () => piecesOf(hall).some((from) => from >= changedAt)
    /** What the key and the card say of dark. */
    const says = () => { const { key, card } = reads(); return [key, card?.words].join(' ') }
    const solo = how === 'soloed' ? ' in this solo' : ''
    const open = (limits: string) => `Bright is loud. Dark is open right now${solo}${limits}. Open right now${solo}${limits}`
    const [early, late] = [new Set<string>(), new Set<string>()]
    // The last beat of bar 2 comes in after the change, and the first beat of bar 3 begins before it.
    play([{ from: 0, to: 16 }, { from: 0, to: 8 }], sounds, (beat) => {
      if (changedAt === Infinity && beat >= 8.2) {
        changedAt = beat
        turn({ send, fader: lead.fader, pan: lead.pan }, live)
      } else if (beat > changedAt + 0.5 && !isHeardSince()) early.add(says())
      else if (beat > 15 || beat < 8 && changedAt < Infinity) late.add(says())
    })
    expect([...early]).toEqual([what === 'pan' ? 'Bright is loud. Dark is not known yet. Not known' : open(', apart from reverb')])
    expect([...late]).toEqual([open('')])
    expect(shown().dark).toMatchObject({ isReverbBehind: true })
    expect(reads().line).toContain('Reverb is from before your last change. Replay to update.')
    play([{ from: 8, to: 12 }], sounds)
    expect(shown().dark).toMatchObject({ state: 'open', isReverbBehind: false })
  })
})

describe('before anything was heard', () => {
  test('nothing is connected: both say to press Set up, and not to press play, also while the song plays', () => {
    const { live, wait, reads } = withBoth(many(3))
    expect(reads()).toEqual({
      device: 'Hears 0 of 3 tracks, groups and returns. Press Set up.',
      line: 'Hears 0 of 3 tracks, groups and returns. Press Set up.', count: '0 of 3 heard', key: notKnown, card: undefined,
    })
    live.play()
    wait(30_000)
    expect(reads()).toEqual({
      device: 'Hears 0 of 3 tracks, groups and returns. Stop playback, then press Set up.',
      line: 'Hears 0 of 3 tracks, groups and returns. Stop playback, then press Set up.', count: '0 of 3 heard', key: notKnown, card: undefined,
    })
  })
  test('all is connected: it says to press play. While it plays it listens, from the press until the first beat is there', () => {
    const { live, tracks, setUp, play, reads } = withBoth(clipped(['Lead', 'Bass']))
    setUp()
    expect(reads()).toMatchObject({ device: 'Hears all 2 tracks, groups and returns.', line: 'Nothing heard yet. Press play.', count: '', key: notKnown })
    const lines = [new Set<string>(), new Set<string>()]
    let [round, heardAt] = [0, NaN]
    const startedAt = live.now() + 500
    play([{ from: 0, to: 16, thenStopsFor: 2 }, { from: 0, to: 8 }], loud(tracks), (beat) => {
      const { line } = reads()
      if (beat > 0.25) lines[round]?.add(line)
      if (line === 'Playing now.' && isNaN(heardAt)) heardAt = live.now() - startedAt
    }, () => { round++ })
    expect(lines.map((seen) => [...seen])).toEqual([
      ['Listening. The picture comes after the first full beat.', 'Playing now.'],
      ['Listening. Until the first full beat, you see the loudest at each spot. 4 of 16 bars heard.', 'Playing now.'],
    ])
    expect(heardAt, 'one beat, and under half a second more').toBeLessThanOrEqual(1000)
  })
  test('Set up, and play at once: it stops connecting, and both say what helps', () => {
    const { live, tool, wait, reads } = withBoth(many(20))
    tool.setUp()
    wait(50)
    live.play()
    wait(30_000)
    const { device, line } = reads()
    expect(device).toMatch(/^Hears \d+ of 20 tracks, groups and returns\. Stop playback, then press Set up\.$/)
    expect(line).not.toMatch(/press play/i)
    live.stop()
    wait(2000)
    expect(reads().device).toMatch(/^Hears \d+ of 20 tracks, groups and returns\. Press Set up\.$/)
  })
  test('after it was heard, every input is lost: playing again does not help, and it says so', () => {
    const { live, tracks, setUp, play, wait, reads } = withBoth(clipped(['Lead', 'Bass']))
    setUp()
    play([{ from: 0, to: 16 }], loud(tracks))
    for (const [input, what] of live.listensTo().entries()) if (what.endsWith('Post FX')) live.listenByHand(input, 'No Input')
    wait(3000)
    expect(reads()).toMatchObject({ line: 'Hears 0 of 2 tracks, groups and returns. Press Set up. Stopped: the loudest at each spot. 4 of 16 bars heard.', count: '0 of 2 heard', key: notKnown })
    live.play()
    wait(10_000)
    expect(reads().line).toBe('Hears 0 of 2 tracks, groups and returns. Stop playback, then press Set up.')
  })
  test('a set with nothing in it', () => {
    const { reads } = withBoth(() => ({}))
    expect(reads()).toMatchObject({ device: 'There is nothing to hear yet. Add a track with sound.', line: 'There is nothing to hear yet. Add a track with sound.', count: '', key: notKnown })
  })
})

describe('Set up', () => {
  test('while the song plays it says to stop first, and no longer once it has stopped', () => {
    const { live, tool, wait, reads } = withBoth(many(3))
    live.play()
    wait(1000)
    tool.setUp()
    wait(1000)
    expect(reads().device).toBe('Stop playback first. Then press Set up.')
    live.stop()
    wait(1000)
    expect(reads().device).toBe('Hears 0 of 3 tracks, groups and returns. Press Set up.')
    live.play()
    wait(1000)
    expect(reads().device).toBe('Hears 0 of 3 tracks, groups and returns. Stop playback, then press Set up.')
  })
  test('of a big song with three copies says how far it is, on the device and on the page, until all is connected', () => {
    const { tool, wait, reads } = withBoth(many(83), { copies: 3, manners: { questionTakes: 2 } })
    wait(10_000)
    expect(reads().device).toBe('Hears 0 of 83 tracks, groups and returns. Press Set up.')
    tool.setUp()
    wait(400)
    const seen: number[] = []
    for (let i = 0; i < 200 && !/^Hears/.test(reads().device); i++) {
      const [, far] = /^Connecting: (\d+) of 83\. Don't press play yet\.$/.exec(reads().device) ?? []
      if (far === undefined) throw new Error(reads().device)
      expect(reads().line).toMatch(/^Connecting: \d+ of 83\. Don't press play yet\.$/)
      seen.push(Number(far))
      wait(200)
    }
    expect(seen).toEqual([...seen].sort((one, other) => one - other))
    expect(new Set(seen).size, 'it can be seen to go on').toBeGreaterThan(2)
    expect(reads().device).toBe('Hears all 83 tracks, groups and returns.')
    wait(1000)
    expect(reads().count).toBe('')
  })
  test('a copy is deleted while it connects: it does not say that it connects for ever', () => {
    const { tool, remove, wait, reads } = withBoth(many(60), { copies: 2, manners: { questionTakes: 2 } })
    wait(10_000)
    tool.setUp()
    wait(1000)
    expect(reads().device).toMatch(/^Connecting/)
    remove(1)
    wait(20_000)
    expect(reads().device).toBe('Hears 31 of 60 tracks, groups and returns. Add 1 more copy of Panner next to this one, then press Set up.')
  })
  test.each([[35, 1, 'Add 1 more copy of Panner next to this one'], [83, 1, 'Add 2 more copies of Panner next to this one'], [83, 2, 'Add 1 more copy of Panner next to this one']])('%i tracks with %i copies: it says how many more it takes, before and after', (count, copies, advice) => {
    const { live, tool, wait, reads } = withBoth(many(count), { copies })
    expect(reads()).toMatchObject({ device: `Hears 0 of ${count} tracks, groups and returns. ${advice}, then press Set up.`, line: reads().device })
    tool.setUp()
    wait(40_000)
    const heard = 31 * copies
    expect(reads()).toMatchObject({ device: `Hears ${heard} of ${count} tracks, groups and returns. ${advice}, then press Set up.`, count: `${heard} of ${count} heard`, line: `Hears ${heard} of ${count} tracks, groups and returns. ${advice}, then press Set up.` })
    live.play()
    wait(1000)
    const playing = `Hears ${heard} of ${count} tracks, groups and returns. ${advice}. Then stop playback and press Set up.`
    expect(reads()).toMatchObject({ device: playing, line: playing })
  })
  test('a song that is heard only in part is open nowhere, and says how much is heard', () => {
    const { tracks, setUp, play, reads } = withBoth(many(83))
    setUp()
    play([{ from: 0, to: 16 }], loud(tracks.slice(0, 2)))
    expect(reads()).toMatchObject({ count: '31 of 83 heard', key: notKnown, card: { words: 'Not known', why: 'Only 31 of 83 heard. The others may sound here.' } })
  })
})

describe('how much is heard, as the same number on the device and on the page', () => {
  test('Panner sits on a track with sound: that one is missing', () => {
    const { live, tracks, setUp, play, wait, reads } = withBoth(clipped(['Lead', 'Bass']))
    live.addClip(live.toolTrack, 0, 16)
    wait(1000)
    expect(reads().device).toBe("Hears 0 of 3 tracks, groups and returns. Press Set up. Panner sits on a track with sound, so it can't hear that one. Move Panner to an empty track.")
    setUp()
    play([{ from: 0, to: 64 }], loud(tracks))
    expect(reads()).toMatchObject({ device: "Hears 2 of 3 tracks, groups and returns. Panner sits on a track with sound, so it can't hear that one. Move Panner to an empty track.", count: '2 of 3 heard' })
  })
  test('the only sound is on the track of Panner itself: Set up would not help', () => {
    const { live, wait, reads } = withBoth(() => ({}))
    live.addClip(live.toolTrack, 0, 16)
    wait(1000)
    const { device, line } = reads()
    expect(device).toBe("Hears 0 of 1 tracks, groups and returns. Panner sits on a track with sound, so it can't hear that one. Move Panner to an empty track.")
    expect(line).toBe(device)
  })
  test('a group without any sound in it is no part of the song', () => {
    const { setUp, reads } = withBoth((live) => ({ lead: live.addTrack({ name: 'Lead' }), group: live.makeGroup('Empty', [live.addTrack({ name: 'Keys', midi: true })]) }))
    expect(reads()).toMatchObject({ device: 'Hears 0 of 1 tracks, groups and returns. Press Set up.', count: '0 of 1 heard' })
    setUp()
    expect(reads()).toMatchObject({ device: 'Hears all 1 tracks, groups and returns.', count: '' })
  })
  test('the device counts every bar it heard and says so, and the page those of the song', () => {
    const { tracks, setUp, play, reads } = withBoth(clipped(['Lead', 'Bass']))
    setUp()
    play([{ from: 0, to: 16 }, { from: 0, to: 16 }], loud(tracks))
    expect(reads()).toMatchObject({ device: 'Hears all 2 tracks, groups and returns. Heard 8 full bars so far, repeats included.', line: 'Stopped: the loudest at each spot. 4 of 16 bars heard.' })
  })
})

describe('with a solo on, the line and the card name it', () => {
  const band = (live: PretendLive) => {
    const { tracks: [lead, kick, snare] } = clipped(['Lead', 'Kick', 'Snare'], 4)(live)
    if (!lead || !kick || !snare) throw new Error('three tracks are needed')
    return { lead, kick, snare, drums: live.makeGroup('Drums', [kick, snare]) }
  }
  test.each(['Lead', 'Drums'])('%s, after the whole song was heard', (name) => {
    const { live, lead, kick, snare, drums, setUp, play, wait, reads } = withBoth(band)
    const sounds = loud([lead, kick, snare])
    setUp()
    const lines = new Set<string>()
    let isSolo = false
    play([{ from: 0, to: 16, thenStopsFor: 4 }, { from: 0, to: 16 }], sounds, (beat) => { if (isSolo && beat > 0.25) lines.add(reads().line) }, () => {
      if (isSolo) return
      isSolo = true
      wait(1000)
      expect(reads()).toMatchObject({ line: 'Stopped: the loudest at each spot. 4 of 4 bars heard.', key: 'Bright is loud. Dark is open.', card: { words: 'Open', why: '' } })
      live.setSolo(name === 'Lead' ? lead : drums, true)
      wait(1000)
      expect(reads().line).toBe(`Solo: ${name}. Nothing heard in this solo yet. Press play.`)
    })
    expect([...lines]).toEqual([`Solo: ${name}. Listening. The picture comes after the first full beat.`, `Solo: ${name}. Playing now.`])
    expect(reads()).toMatchObject({
      line: `Solo: ${name}. Stopped: the loudest at each spot. 4 of 4 bars heard.`, key: 'Bright is loud. Dark is open in this solo.',
      card: { words: 'Open in this solo', why: `Solo: ${name}. The rest of the song may sound here.` },
    })
  })
  test('on and off while the song plays: the line never says that it stopped', () => {
    const { live, lead, kick, snare, setUp, play, reads } = withBoth(band)
    setUp()
    const lines: string[] = []
    play([{ from: 0, to: 16, thenStopsFor: 2 }, { from: 0, to: 16 }], loud([lead, kick, snare]), (beat) => {
      if (beat < 1) return
      const isOn = beat >= 6 && beat < 10
      if (lead.solo !== isOn) live.setSolo(lead, isOn)
      const { line } = reads()
      if (lines.at(-1) !== line) lines.push(line)
    }, () => { lines.push('the song stops') })
    for (const line of lines) expect(line).not.toContain('Stopped')
    const [first = [], again = []] = [lines.slice(0, lines.indexOf('the song stops')), lines.slice(lines.indexOf('the song stops') + 1)]
    for (const round of [first, again]) {
      expect(round.some((line) => line.startsWith('Solo: Lead. ') && line.endsWith('Playing now.'))).toBe(true)
      expect(round.at(-1)).toBe('Playing now.')
    }
  })
  test('three at once', () => {
    const { live, lead, kick, snare, wait, setUp, reads } = withBoth(band)
    setUp()
    for (const track of [lead, kick, snare]) live.setSolo(track, true)
    wait(1000)
    expect(reads().line).toBe('Solo: Lead, Kick and 1 more. Nothing heard in this solo yet. Press play.')
  })
  test('something in the solo is not connected: the count is that of the solo, and says so', () => {
    const { live, lead, drums, wait, reads } = withBoth(band)
    live.setSolo(drums, true)
    wait(1000)
    expect(reads()).toMatchObject({ count: '0 of 3 heard in this solo', line: 'Solo: Drums. Hears 0 of 4 tracks, groups and returns. Press Set up.' })
    expect(lead.solo).toBe(false)
  })
})

test.each([
  ['an Arrangement too', 16, 'Clips from the Session view played in bars 1 to 4, and Panner only knows the Arrangement. Press Back to Arrangement in Live, then play them again.'],
  ['nothing in the Arrangement', 0, 'Your Arrangement is empty. Panner can only say what is open in there, not in the Session view.'],
])('clips from the Session view play, with %s: dark is not known, and the card says what helps', (_, end, why) => {
  const { live, lead, clip, setUp, play, reads } = withBoth((live) => {
    const lead = live.addTrack({ name: 'Lead' })
    if (end > 0) live.addClip(lead, 0, end)
    return { lead, clip: live.addSessionClip(lead) }
  })
  setUp()
  live.launch(clip)
  play([{ from: 0, to: 16 }], loud([lead]))
  expect(reads()).toMatchObject({ key: notKnown, card: { words: 'Not known', why } })
})

test('a quiet intro is played again after a loud part: the line says why the picture is dark', () => {
  const { tracks, setUp, play, reads } = withBoth(clipped(['Lead'], 4))
  setUp()
  const [lead] = tracks
  if (!lead) throw new Error('no track')
  const lines = new Set<string>()
  const quietUntilBar3: Sound = (beat) => tone(200, beat < 8 ? -66 : -6)(beat)
  play([{ from: 0, to: 16 }], new Map([[lead, quietUntilBar3]]))
  play([{ from: 0, to: 8 }], new Map([[lead, quietUntilBar3]]), (beat) => { if (beat > 3) lines.add(reads().line) })
  expect([...lines]).toEqual(['Playing now. What plays is too quiet to show next to the loudest bar you played. If that bar was an accident, play it again.'])
  expect(reads().line).toBe('Stopped: the loudest at each spot. 4 of 4 bars heard.')
})
test('after something was heard, the inputs are lost: stopped, the line says what helps, as the device does', () => {
  const { live, tracks, setUp, play, wait, reads } = withBoth(clipped(['Lead', 'Bass'], 4))
  setUp()
  play([{ from: 0, to: 12 }], loud(tracks))
  for (const place of [1, 2]) live.listenByHand(place, 'No Input')
  wait(3000)
  const helps = 'Hears 0 of 2 tracks, groups and returns. Press Set up.'
  expect(reads()).toMatchObject({ device: helps, line: `${helps} Stopped: the loudest at each spot. 3 of 4 bars heard.` })
})

describe('a Session clip is launched while the song plays', () => {
  const dark = 'Bright is loud. Dark is open right now.'
  const jam = () => {
    const world = withBoth((live) => {
      const lead = live.addTrack({ name: 'Lead' })
      live.addClip(lead, 0, 64)
      return { lead, clip: live.addSessionClip(lead) }
    })
    world.setUp()
    const { live, lead, clip, play, reads } = world
    const lines = new Map<number, string>()
    const launchAt = (start: number, from: number) => {
      let isLaunched = false
      return (beat: number) => {
        if (beat >= from && !isLaunched) live.launch(clip)
        isLaunched = isLaunched || beat >= from
        const { line, key } = reads()
        if (beat > start + 3) expect(key, 'what sounds now is known').toBe(dark)
        lines.set(Math.floor(beat), line)
      }
    }
    return { ...world, lines, playFrom: (from: number, to: number, launched = Infinity) => { play([{ from, to }], loud([lead]), launchAt(from, launched)) } }
  }
  test('the line says that it does not count, and what helps', () => {
    const { lines, playFrom } = jam()
    playFrom(0, 16, 8.5)
    expect([...lines].filter(([beat]) => beat >= 3 && beat < 8).map(([, line]) => line)).toEqual(Array.from({ length: 5 }, () => 'Playing now.'))
    expect([...lines].filter(([beat]) => beat >= 10).map(([, line]) => line)).toEqual(Array.from({ length: 6 }, () => "Playing now. This doesn't count, because clips from the Session view play. Press Back to Arrangement in Live."))
  })
  test('its bars do not count as heard, and the card says which to play again, and only what is left to do', () => {
    const { live, wait, playFrom, reads } = jam()
    playFrom(0, 16, 8.5)
    const line = 'Stopped: the loudest at each spot. 2 of 16 bars heard, and 2 with clips from the Session view.'
    const why = 'Clips from the Session view played in bars 3 and 4, and Panner only knows the Arrangement.'
    expect(reads().device).toBe('Hears all 1 tracks, groups and returns. Heard 2 full bars so far, repeats included.')
    expect(reads()).toMatchObject({ line, key: notKnown, card: { words: 'Not known', why: `${why} Press Back to Arrangement in Live, then play them again.` } })
    live.backToArrangement()
    wait(1000)
    expect(reads()).toMatchObject({ line, key: notKnown, card: { why: `${why} Play them again.` } })
    playFrom(8, 12)
    expect(reads()).toMatchObject({ line: 'Stopped: the loudest at each spot. 3 of 16 bars heard, and 1 with clips from the Session view.', card: { why: 'Clips from the Session view played in bar 4, and Panner only knows the Arrangement. Play it again.' } })
    playFrom(12, 16)
    expect(reads()).toMatchObject({ line: 'Stopped: the loudest at each spot. 4 of 16 bars heard.', key: 'Bright is loud. Dark is open in the 4 bars heard.' })
  })
  test('with nothing in the Arrangement, it says that, and not to go back to it', () => {
    const { live, lead, clip, setUp, play, reads } = withBoth((live) => {
      const lead = live.addTrack({ name: 'Lead' })
      return { lead, clip: live.addSessionClip(lead) }
    })
    setUp()
    live.launch(clip)
    const lines = new Set<string>()
    play([{ from: 0, to: 16 }], loud([lead]), (beat) => { if (beat > 3) lines.add(reads().line) })
    expect([...lines]).toEqual(["Playing now. This doesn't count, because your Arrangement is empty."])
  })
})
test.each([
  [[3], 'bar 3'], [[3, 4], 'bars 3 and 4'], [[3, 4, 5], 'bars 3 to 5'], [[1, 3, 4, 5], 'bars 1 and 3 to 5'], [[9, 1, 3, 4, 7], 'bars 1, 3, 4, 7 and 9'],
])('the bars %j are called %s', (bars, name) => { expect(nameOfBars(bars)).toBe(name) })

test("a track that Panner can't hear is soloed: both say that nothing counts, and it does again once that is off", () => {
  const { live, tracks, setUp, play, wait, reads } = withBoth(clipped(['Lead', 'Bass'], 4))
  setUp()
  const why = "A track that Panner can't hear is soloed. Until you turn that off, nothing you play counts."
  live.setSolo(live.toolTrack, true)
  wait(1000)
  expect(reads()).toMatchObject({ device: `Hears all 2 tracks, groups and returns. ${why}`, line: why })
  const lines = new Set<string>()
  play([{ from: 0, to: 16 }], loud(tracks), () => { lines.add(reads().line) })
  expect([...lines]).toEqual([why])
  expect(reads()).toMatchObject({ device: `Hears all 2 tracks, groups and returns. ${why}`, line: why })
  live.setSolo(live.toolTrack, false)
  play([{ from: 0, to: 8 }], loud(tracks))
  expect(reads().line).toBe('Stopped: the loudest at each spot. 2 of 4 bars heard.')
  live.setSolo(live.toolTrack, true)
  wait(1000)
  expect(reads()).toMatchObject({ device: `Hears all 2 tracks, groups and returns. Heard 2 full bars so far, repeats included. ${why}`, line: `${why} Stopped: the loudest at each spot. 2 of 4 bars heard.` })
  lines.clear()
  play([{ from: 0, to: 8 }], loud(tracks), (beat) => { if (beat > 1) lines.add(reads().line) })
  expect([...lines]).toEqual([`${why} You see the loudest at each spot. 2 of 4 bars heard.`])
})

describe('Set up works on any copy, and at any time', () => {
  test.each([[1, 40, 2], [2, 70, 3]])('pressed on copy %i, counted from 0, of a set with %i tracks and %i copies', (copy, count, copies) => {
    const { tools, wait, reads } = withBoth(many(count), { copies })
    tools[copy]?.setUp()
    wait(1000)
    expect(reads().device).toMatch(/^Connecting: /)
    wait(30_000)
    expect(reads().device).toBe(`Hears all ${count} tracks, groups and returns.`)
  })
  test.each([0, 1])('pressed on copy %i before any copy is in charge, or the set was read', (copy) => {
    const { live, tools } = openSet(many(40), { copies: 2, startsAfter: 100 })
    expect(tools[0]?.screen()).toEqual(['Starting.', '', '', 'Starting.'])
    tools[copy]?.setUp()
    live.wait(30_000)
    expect(tools[0]?.screen()[3]).toBe('Hears all 40 tracks, groups and returns.')
    const choices = live.listensTo().join()
    live.wait(30_000)
    expect(live.listensTo().join(), 'one press fills the inputs once').toBe(choices)
  })
  test('pressed on the second copy while the song plays: the first one says to stop, and nothing is filled then', () => {
    const { live, tools, wait, reads } = withBoth(many(40), { copies: 2 })
    live.play()
    wait(2000)
    tools[1]?.setUp()
    wait(1000)
    expect(reads().device).toBe('Stop playback first. Then press Set up.')
    live.stop()
    wait(20_000)
    expect(reads().device).toBe('Hears 0 of 40 tracks, groups and returns. Press Set up.')
  })
})

describe('a bar only counts as heard if something was connected, on the device as on the page', () => {
  test.each(['Set up is pressed again', 'the undo is taken back'])('Set up is undone in bar 4 while the song plays on, and after the stop %s', (how) => {
    const { live, tracks, setUp, play, wait, reads } = withBoth(clipped(['Lead', 'Bass', 'Keys']))
    setUp()
    let isUndone = false
    const sounds = new Map([...loud(tracks)].map(([track, sound]) => [track, ((beat) => (isUndone ? [0, 0] : sound(beat))) satisfies Sound]))
    play([{ from: 0, to: 32 }, { from: 0, to: 32 }], sounds, (beat) => {
      if (isUndone || beat < 12.5) return
      isUndone = true
      for (const input of [1, 2, 3]) live.listenByHand(input, 'No Input')
    })
    if (how === 'Set up is pressed again') setUp()
    else tracks.forEach((track, i) => { live.listenByHand(i + 1, track) })
    wait(5000)
    expect(reads()).toMatchObject({
      device: 'Hears all 3 tracks, groups and returns. Heard 3 full bars so far, repeats included.', key: notKnown,
      line: 'Stopped: the loudest at each spot. 3 of 16 bars heard.',
    })
  })
  test('with one of three tracks connected, its bars count, and the number beside the picture says that it was one of three', () => {
    const { live, tracks: [lead], play, wait, reads } = withBoth(clipped(['Lead', 'Bass', 'Keys']))
    if (!lead) throw new Error('the set has 3 tracks')
    live.listenByHand(1, lead)
    wait(25_000)
    play([{ from: 0, to: 32 }], loud([lead]))
    expect(reads()).toMatchObject({ key: notKnown, line: 'Hears 1 of 3 tracks, groups and returns. Press Set up. Stopped: the loudest at each spot. 8 of 16 bars heard.', count: '1 of 3 heard' })
  })
})

describe('a pan is moved by hand while the song plays', () => {
  const two = (live: PretendLive) => {
    const { tracks: [lead, bass] } = clipped(['Lead', 'Bass'], 8)(live)
    if (!lead || !bass) throw new Error('two tracks are needed')
    return { lead, bass, leads: live.makeGroup('Leads', [lead]) }
  }
  // Live needs a moment to tell of a move, and the tool a moment to send it.
  const beatsUntilTold = 0.4
  const drag = [[6, -0.1], [6.4, -0.3], [6.8, -0.6], [7.2, -0.8]] as const
  const undone = [[16, 0]] as const
  test.each(['the track', 'its group'])('%s: no dark spot is called open until the sound is back, also after an undo', (name) => {
    const { live, lead, bass, leads, setUp, play, shown, reads } = withBoth(two)
    setUp()
    live.turn(bass.pan, 0.6)
    const moves: (readonly [number, number])[] = [...drag, ...undone]
    const said: string[] = []
    const sings = tone(200)
    // What goes into the group is Live's constant power pan of the track. The group has no effects.
    const inGroup: Sound = (beat) => {
      const [left, right] = sings(beat)
      const turned = ((lead.pan.value + 1) * Math.PI) / 4
      return [left * Math.SQRT2 * Math.cos(turned), right * Math.SQRT2 * Math.sin(turned)]
    }
    play([{ from: 0, to: 28 }], new Map([[lead, sings], [leads, inGroup], [bass, tone(400)]]), (beat) => {
      for (let [next] = moves; next && beat >= next[0]; [next] = moves) {
        live.turn(name === 'the track' ? lead.pan : leads.pan, next[1])
        moves.shift()
      }
      if (beat < 5) return
      const { key, line } = reads()
      const soundsAt = [...lit(shown()).keys()].map((spot) => Number(spot.split('place ')[1]))
      const isLeadThere = soundsAt.some((at) => (beat < 7.2 || beat >= 16 ? at === 50 : at < 30))
      const isTold = [drag, undone].every((some) => beat < (some[0]?.[0] ?? 0) || beat >= (some[0]?.[0] ?? 0) + beatsUntilTold)
      if (isTold && key !== notKnown) expect(isLeadThere, `its sound is in the picture at beat ${beat}, which has ${[...new Set(soundsAt)].join()}`).toBe(true)
      const isLeftOut = line.includes('Left out while you move it')
      expect(key, `at beat ${beat}, while the page says: ${line}`).toBe(isLeftOut ? notKnown : 'Bright is loud. Dark is open right now.')
      const isMoving = [drag, undone].some((some) => beat >= (some[0]?.[0] ?? 0) + beatsUntilTold && beat < (some.at(-1)?.[0] ?? 0) + 1.8)
      if (isMoving) expect(isLeftOut, `left out at beat ${beat}`).toBe(true)
      if (said.at(-1) !== key) said.push(key)
    })
    expect(said).toEqual(['Bright is loud. Dark is open right now.', notKnown, 'Bright is loud. Dark is open right now.', notKnown, 'Bright is loud. Dark is open right now.'])
  })
})

test('once Panner connects by itself, no text names a button', () => {
  const { connect, addCopies } = wordingFor('by itself')
  expect([connect(false), connect(true), addCopies(1, false), addCopies(2, true)]).toEqual([
    'Panner connects the rest by itself.',
    'Stop playback, and Panner connects the rest by itself.',
    'Add 1 more copy of Panner next to this one. Panner then connects the rest by itself.',
    'Add 2 more copies of Panner next to this one. Then stop playback, and Panner connects the rest by itself.',
  ])
})
