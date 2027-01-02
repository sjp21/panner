// What live says it hears, and how soon. Without this, the picture could call a spot open that it knows nothing about.
import { describe, expect, test } from 'vitest'
import { look, place, places, row, rows, start, type Model } from '../src/core'
import { unpacked } from '../src/view/unpack'
import { many, openSet, tone, type Setting } from './listening-set'
import type { Sound } from './pretend-audio'
import type { Manners, PretendLive, Track } from './pretend-live'
import { pretendWindow } from './pretend-window'
import { looping, send } from './song'

const textsIn = (found: unknown) => (Array.isArray(found) ? found.map(String) : [])

/** A set with the picture open. Files come and are answered all the time, as in Live. */
function withPicture<Set extends object>(build: (live: PretendLive) => Set, copies = 1, manners: Manners = {}) {
  const page = pretendWindow()
  const set = openSet(build, { copies, manners, window: page.window })
  const [tool] = set.tools
  if (!tool) throw new Error('no tool')
  const wait = (milliseconds: number) => {
    for (const until = set.live.now() + milliseconds; set.live.now() < until;) {
      set.live.wait(50)
      page.answer(tool.windowSays)
    }
  }
  const open = () => {
    tool.windowSays('hello', [1])
    wait(1000)
  }
  const told = () => page.messages().filter(({ kind }) => kind === 'listening').map(({ to }) => textsIn(to))
  open()
  return {
    ...set, wait, open, told, page,
    hears: () => told().at(-1),
    /** How many milliseconds pass until this is so. */
    until: (isSo: () => boolean) => {
      const from = set.live.now()
      while (!isSo()) {
        if (set.live.now() - from > 60_000) throw new Error('not within a minute')
        wait(50)
      }
      return set.live.now() - from
    },
  }
}
const ids = (tracks: readonly { readonly id: string }[]) => tracks.map(({ id }) => id)

test('at the start it says what has an input, and again after Set up, with the groups and returns', () => {
  const { lead, kick, drums, hall, setUp, wait, hears, told } = withPicture((live) => {
    const [lead, kick] = [live.addTrack({ name: 'Lead' }), live.addTrack({ name: 'Kick' })]
    return { lead, kick, drums: live.makeGroup('Drums', [kick]), hall: live.addReturn('Hall') }
  })
  expect(told()).toEqual([[]])
  setUp()
  wait(1000)
  expect([...hears() ?? []].sort()).toEqual(ids([lead, kick, drums, hall]).sort())
  const before = told().length
  wait(30_000)
  expect(told(), 'nothing new while nothing changes').toHaveLength(before)
})
test('a page that begins anew is told again', () => {
  const { tracks, setUp, wait, open, told } = withPicture(many(3))
  setUp()
  wait(1000)
  open()
  expect(told()).toEqual([[], ids(tracks)])
})
test('a second copy adds what it hears, and takes it along when it goes, which is seen within 5 seconds', () => {
  const { tracks, setUp, addCopy, remove, wait, hears, until } = withPicture(many(40))
  setUp()
  wait(1000)
  expect(hears()).toHaveLength(31)
  addCopy()
  wait(5000)
  setUp()
  wait(1000)
  expect(hears()).toEqual(ids(tracks))
  remove(1)
  expect(until(() => hears()?.length === 31)).toBeLessThanOrEqual(5000)
})

describe('how late the warning can be', () => {
  test('a new track is listed without an input within half a second', () => {
    const { live, tracks, setUp, wait, until, hears, page } = withPicture(many(3))
    setUp()
    wait(1000)
    const added = live.addTrack({ name: 'New' })
    const isListed = () => page.messages().some(({ kind, list }) => kind === 'sources' && JSON.stringify(list).includes(`"id":"${added.id}"`))
    expect(until(isListed)).toBeLessThanOrEqual(500)
    expect(hears()).toEqual(ids(tracks))
  })
  test.each(['a group in no other', 'a group that holds a group'])('%s that is turned off or on while the song is stopped is told within half a second', (how) => {
    const { live, outer, setUp, wait, until, page } = withPicture((live) => {
      const group = live.makeGroup('Group', [live.addTrack({ name: 'Pad' })])
      return { outer: how === 'a group in no other' ? group : live.makeGroup('Outer', [group]) }
    })
    setUp()
    wait(1000)
    for (const on of [false, true]) {
      const isTold = () => JSON.stringify(page.messages().filter(({ kind, of }) => kind === 'mixer moved' && of === outer.id).at(-1)).includes(`"on":${String(on)}`)
      expect(isTold()).toBe(false)
      live.turn(outer.switch, Number(on))
      expect(until(isTold)).toBeLessThanOrEqual(500)
    }
  })
  test('an input that was filled is told within 2 seconds', () => {
    const { live, tools, tracks, until, hears } = withPicture(many(3))
    tools[0]?.setUp()
    until(() => live.listensTo().filter((what) => what.endsWith(', Post FX')).length === tracks.length)
    expect(until(() => hears()?.length === tracks.length)).toBeLessThanOrEqual(2000)
  })
  const without = (tracks: readonly { readonly id: string }[]) => ids(tracks).filter((_, i) => i !== 1)
  test.each(['stopped', 'playing'])('an input that the user changes, or an undo, is told within 1.3 seconds, %s', (when) => {
    const { live, tracks, setUp, wait, until, hears } = withPicture(many(3))
    setUp()
    wait(1000)
    if (when === 'playing') live.play()
    wait(7000)
    live.listenByHand(2, 'No Input')
    expect(until(() => hears()?.join() === without(tracks).join())).toBeLessThanOrEqual(1300)
  })
  test.each([33, 2])('an input that is lost on %i and filled again while the song plays stays unheard until the song has stopped', (number) => {
    const { live, tracks, setUp, wait, until, hears } = withPicture(many(3), 2)
    const [first, second, third] = tracks
    if (!first || !second || !third) throw new Error('the set has 3 tracks')
    setUp()
    for (const place of [1, 2, 3]) live.listenByHand(place, 'No Input')
    ;[[1, first], [number, second], [3, third]].forEach(([place, track]) => { if (typeof place === 'number' && typeof track === 'object') live.listenByHand(place, track) })
    wait(3000)
    expect(hears()).toEqual(ids(tracks))
    live.play()
    wait(5000)
    live.listenByHand(number, 'No Input')
    wait(200)
    live.listenByHand(number, second)
    wait(25_000)
    expect(hears()).toEqual(without(tracks))
    live.stop()
    expect(until(() => hears()?.length === 3)).toBeLessThanOrEqual(3000)
  })
  test.each([100, 300, 1500])('an input that is lost and filled again while the song plays is heard again after a stop of %i ms', (stands) => {
    const { live, tracks, setUp, wait, until, hears } = withPicture(many(3))
    setUp()
    live.play()
    wait(5000)
    live.listenByHand(2, 'No Input')
    wait(200)
    live.listenByHand(2, tracks[1] ?? 'No Input')
    wait(3000)
    expect(hears()).toEqual(without(tracks))
    live.stop()
    wait(stands)
    live.play()
    expect(until(() => hears()?.length === 3)).toBeLessThanOrEqual(3000)
  })
  test('an input that is lost right before a stop of 300 ms is told as lost first, and only then as back', () => {
    const { live, tracks, setUp, wait, until, hears } = withPicture(many(3))
    setUp()
    live.play()
    wait(5000)
    live.listenByHand(2, 'No Input')
    wait(50)
    live.listenByHand(2, tracks[1] ?? 'No Input')
    wait(50)
    live.stop()
    wait(300)
    live.play()
    expect(until(() => hears()?.length === 2)).toBeLessThanOrEqual(1300)
    expect(until(() => hears()?.length === 3)).toBeLessThanOrEqual(3000)
  })
  test('an input that hears the sound before the effects, or after the fader, does not count', () => {
    const { live, tracks, setUp, wait, hears } = withPicture(many(3))
    setUp()
    for (const channel of ['Pre FX', 'Post Mixer']) {
      live.listenByHand(2, tracks[1] ?? 'No Input', channel)
      wait(2000)
      expect(hears()).toEqual(without(tracks))
    }
    live.listenByHand(2, tracks[1] ?? 'No Input')
    wait(3000)
    expect(hears()).toEqual(ids(tracks))
  })
  test.each<Manners['undone']>(['same number', 'new number'])('a track or a return that was deleted for a while, and is back with the %s, is heard again within 3 seconds', (undone) => {
    const { live, tracks: [, second], hall, setUp, wait, until, hears } = withPicture((live) => ({ ...many(3)(live), hall: live.addReturn('Hall') }), 1, { undone })
    if (!second) throw new Error('the set has 3 tracks')
    setUp()
    for (const gone of [second, hall]) {
      live.remove(gone)
      wait(25_000)
      expect(hears()).toHaveLength(3)
      live.undo()
      expect(until(() => hears()?.length === 4)).toBeLessThanOrEqual(3000)
    }
    wait(25_000)
    expect(hears()).toHaveLength(4)
  })
  test('if Live did not say that an input changed, it would be noticed within 23 seconds of a stop', () => {
    const { live, tracks, setUp, wait, until, hears } = withPicture(many(3), 1, { tellsWhatInputsHear: false })
    setUp()
    wait(1000)
    live.listenByHand(2, 'No Input')
    expect(until(() => hears()?.join() === without(tracks).join())).toBeLessThanOrEqual(23_000)
  })
})

const open = { state: 'open', in: { kind: 'every bar' }, isSolo: false, isReverbBehind: false }
const inBars = (heard: number, of: number) => ({ ...open, in: { kind: 'bars heard', heard, of } })
const modelOf = (messages: readonly unknown[]) => send(start(), messages)
/** Spots that the first picture calls open, and that the second one uses. */
function wronglyOpen(before: Model, after: Model): number {
  const [one, other] = [look(before), look(after)]
  return rows.flatMap((row) => places.filter((place) => one.use(place, row).state === 'open' && other.use(place, row).state === 'used')).length
}
const singing = (from: number, to: number): Sound => (beat) => (beat >= from && beat < to ? tone(300)(beat) : [0, 0])
const leadAndVocal = (vocalFrom: number, end: number) => (live: PretendLive) => {
  const [lead, vocal] = [live.addTrack({ name: 'Lead' }), live.addTrack({ name: 'Vocal' })]
  live.addClip(lead, 0, end)
  live.addClip(vocal, vocalFrom, end)
  return { lead, vocal }
}

describe('from live to the picture, open says which bars', () => {
  test('only bar 1 of 4 is played, and the vocal sings from bar 3', () => {
    const heard = (to: number) => {
      const { lead, vocal, setUp, play } = openSet(leadAndVocal(8, 16))
      setUp()
      return modelOf(play([{ from: 0, to }], new Map([[lead, tone(1000)], [vocal, singing(8, 16)]])))
    }
    const [one, all] = [heard(4), heard(16)]
    expect(wronglyOpen(one, all), 'the vocal is where nothing was heard').toBeGreaterThan(0)
    expect(look(one).dark).toEqual(inBars(1, 4))
    expect(look(all).dark).toEqual(open)
  })
  test('all of it is played, but Live is busy for a moment in the only bar where the vocal sings', () => {
    const { live, lead, vocal, setUp, play } = openSet(leadAndVocal(8, 16))
    setUp()
    let isDone = false
    const shown = look(modelOf(play([{ from: 0, to: 16 }], new Map([[lead, tone(1000)], [vocal, singing(8, 12)]]), { meanwhile: (beat) => {
      if (isDone || beat < 9) return
      isDone = true
      live.freeze(600)
    } })))
    expect(shown.dark).toEqual(inBars(3, 4))
  })
  /** What the page knows at every beat while the song plays, with a vocal that comes in at bar 3. */
  const duringPlay = (act: (live: PretendLive, beat: number) => void, more = 0, setting: Setting = {}) => {
    const page = pretendWindow()
    const { lead, vocal, others, setUp, play, tools, live } = openSet((live) => ({ ...leadAndVocal(0, 64)(live), others: many(more)(live).tracks }), { ...setting, window: page.window })
    const [tool] = tools
    if (!tool) throw new Error('no tool')
    setUp()
    tool.windowSays('hello', [1])
    live.wait(1000)
    page.answer(tool.windowSays)
    const seen: { readonly beat: number; readonly state: string; readonly why: string; readonly vocal: string }[] = []
    play([{ from: 0, to: 28 }], new Map([[lead, tone(1000)], [vocal, singing(8, 28)], ...others.map((track) => [track, tone(2000, -30)] as const)]), { meanwhile: (beat) => {
      act(live, beat)
      page.answer(tool.windowSays)
      const picture = look(modelOf(page.messages().map(unpacked)))
      const { dark } = picture
      seen.push({ beat, state: dark.state, why: dark.state === 'open' ? dark.in.kind : dark.why, vocal: picture.use(place(50), row(23)).state })
    } })
    return { seen, status: tool.screen()[3] }
  }
  test('Live is busy in every beat from bar 2 to 5, so nothing comes in: that is said before the vocal has sung for a beat, and only until it goes on', () => {
    let next = 4
    const { seen } = duringPlay((live, beat) => {
      if (beat < next || beat >= 20) return
      next++
      live.freeze(300)
    })
    const between = (from: number, to: number) => seen.filter(({ beat }) => beat >= from && beat < to)
    expect(between(9, 20).filter(({ vocal }) => vocal === 'open')).toEqual([])
    expect(new Set(between(9, 20).map(({ why }) => why))).toEqual(new Set(['beats are missing']))
    expect(new Set(between(23, 28).map(({ vocal }) => vocal))).toEqual(new Set(['used']))
    expect(new Set(between(23, 28).map(({ why }) => why))).toEqual(new Set(['right now']))
  })
  test.each([['a small set', 0, 0], ['a set that is read slowly', 10, 15]])('%s that keeps up never says that beats are missing', (_, more, readingTakes) => {
    const { seen, status } = duringPlay(() => undefined, more, { readingTakes })
    expect(seen.length).toBeGreaterThan(100)
    expect(seen.filter(({ why }) => why === 'beats are missing')).toEqual([])
    expect(status).not.toMatch(/left out/)
  }, 60_000)
  test.each([50, 300, 600, 900])('an undo empties the input of the vocal in the last bar, and Set up is pressed %i ms after the stop: what it sang is not known', (after) => {
    const { live, lead, vocal, setUp, play, tools } = openSet(leadAndVocal(0, 8))
    setUp()
    const number = live.listensTo().indexOf('Vocal, Post FX')
    let [isLost, isPressed] = [false, false]
    const sings: Sound = (beat) => (isLost ? [0, 0] : singing(7, 8)(beat))
    const messages = play([{ from: 0, to: 8 }], new Map([[lead, tone(1000)], [vocal, sings]]), { meanwhile: (beat) => {
      if (isLost || beat <= 7) return
      isLost = true
      live.listenByHand(number, 'No Input')
      const press = () => {
        if (isPressed) return
        if (live.song().playing) live.door.after(10, press)
        else {
          isPressed = true
          live.door.after(after, () => { tools[0]?.setUp() })
        }
      }
      press()
    } })
    expect(isPressed).toBe(true)
    expect(live.listensTo()).toContain('Vocal, Post FX')
    expect(look(modelOf(messages)).dark).toEqual({ state: 'not known', why: 'changed since heard' })
  })
  test.each(["Panner's own", 'an empty MIDI'])('%s track is soloed while the song plays, so Live silences the reverb: that is not the full mix', (which) => {
    const { live, lead, hall, midi, setUp, play } = openSet((live) => {
      const lead = live.addTrack({ name: 'Lead' })
      live.addClip(lead, 0, 16)
      return { lead, hall: live.addReturn('Hall'), midi: live.addTrack({ name: 'Keys', midi: true }) }
    })
    setUp()
    const soloed = which === 'an empty MIDI' ? midi : live.toolTrack
    const played = (to: number, reverb: Sound) => modelOf(play([{ from: 0, to }], new Map([[lead, tone(1000)], [hall, reverb]])))
    live.setSolo(soloed, true)
    const during = look(played(16, () => [0, 0]))
    expect(during).toMatchObject({ dark: { state: 'not known', why: 'nothing heard yet' }, soloElsewhere: true, soloed: [] })
    live.setSolo(soloed, false)
    live.wait(1000)
    expect(look(played(4, tone(3000)))).toMatchObject({ dark: inBars(1, 4), soloElsewhere: false })
  })
  test('a track in the list is soloed together with one that is not: it is a solo like any other', () => {
    const { live, lead, setUp, play } = openSet(leadAndVocal(0, 16))
    setUp()
    live.setSolo(live.toolTrack, true)
    live.setSolo(lead, true)
    expect(look(modelOf(play([{ from: 0, to: 16 }], new Map([[lead, tone(1000)]]))))).toMatchObject({ dark: { ...open, isSolo: true }, soloed: [lead.id], soloElsewhere: false })
  })
  test('the gain of several clips is changed together while the song is stopped, and taken back: what was heard is not open any more', () => {
    const set = withPicture((live) => {
      const vocal = live.addTrack({ name: 'Vocal' })
      return { vocal, sung: [0, 4, 8, 12].map((start) => live.addClip(vocal, start, start + 4)) }
    })
    const { live, vocal, sung, setUp, play, wait, page } = set
    setUp()
    wait(15_000)
    const dark = () => look(modelOf(page.messages().map(unpacked))).dark
    const played = () => {
      play([{ from: 0, to: 16 }], new Map([[vocal, tone(1000)]]))
      wait(3000)
      return dark()
    }
    expect(played()).toEqual(open)
    live.selectClips(sung.slice(1))
    wait(2000)
    expect(dark(), 'a selection is no edit').toEqual(open)
    live.changeClips(sung.slice(1), { gain: 1 })
    wait(1000)
    expect(dark()).toEqual({ state: 'not known', why: 'changed since heard' })
    expect(played()).toEqual(open)
    live.undo()
    wait(1000)
    expect(dark()).toEqual({ state: 'not known', why: 'changed since heard' })
  })
  describe('clips in the Session view, which are not in the song', () => {
    const notKnown = (why: string) => ({ state: 'not known', why })
    const bars = (count: number) => [{ from: 0, to: 4 * count }]
    /** Two tracks with a Session clip each. The lead has an Arrangement of so many bars, if any. */
    const withSession = (arranged: number) => {
      const set = withPicture((live) => {
        const [lead, vocal] = [live.addTrack({ name: 'Lead' }), live.addTrack({ name: 'Vocal' })]
        if (arranged > 0) live.addClip(lead, 0, 4 * arranged)
        live.addSessionClip(lead)
        return { lead, vocal, clip: live.addSessionClip(vocal) }
      })
      set.setUp()
      const played = (count: number, vocal: Sound, meanwhile: (beat: number) => void = () => undefined) => {
        set.play(bars(count), new Map([[set.lead, tone(1000)], [set.vocal, vocal]]), { meanwhile })
        set.wait(3000)
        return look(modelOf(set.page.messages().map(unpacked)))
      }
      /** What dark is in each bar, if only that one is shown. */
      const each = (count: number) => {
        const model = modelOf(set.page.messages().map(unpacked))
        return Array.from({ length: count }, (_, i) => { const { dark } = look(looping(model, i + 1)); return dark.state === 'open' ? dark.state : dark.why })
      }
      return { ...set, played, each }
    }
    test('there is nothing else, and the vocal sings from bar 5: where it sings is not open', () => {
      const { live, clip, played } = withSession(0)
      live.launch(clip)
      const shown = played(8, singing(16, 32))
      expect(shown.use(place(50), row(23))).toEqual(notKnown('the Arrangement is empty'))
      expect(shown.dark).toEqual(notKnown('the Arrangement is empty'))
    })
    test('they play on after an Arrangement of 2 bars: not open, until the Arrangement was played on its own', () => {
      const { live, clip, played } = withSession(2)
      live.launch(clip)
      expect(played(8, singing(16, 32)).dark).toEqual(notKnown('Session clips played'))
      live.backToArrangement()
      expect(played(1, singing(0, 0)).dark).toEqual(notKnown('Session clips played'))
      expect(played(2, singing(0, 0)).dark).toEqual(open)
    })
    const clips = 'Session clips played'
    test('the song was heard, then one is tried in bar 1, and Back to Arrangement is pressed: only bar 1 has to be played again', () => {
      const { live, clip, played, each } = withSession(4)
      expect(played(4, singing(0, 0)).dark).toEqual(open)
      live.launch(clip)
      played(1, singing(0, 4))
      expect(each(4)).toEqual([clips, 'open', 'open', 'open'])
      live.backToArrangement()
      expect(each(4)).toEqual([clips, 'open', 'open', 'open'])
      expect(played(1, singing(0, 0)).dark).toEqual(open)
    })
    test.each<[string, number, number, readonly string[]]>([
      ['in the middle of bars 2 and 3', 6, 10, ['open', clips, clips, 'open']],
      ['150 milliseconds before the end of bars 1 and 2', 3.7, 7.7, [clips, clips, 'open', 'open']],
      ['right after the start of bars 2 and 3, and nobody can say that it was not a moment before', 4.05, 8.05, [clips, clips, clips, 'open']],
    ])('launched and back while the song plays, %s: every bar that may hold some of it, and no other', (_, from, to, expected) => {
      const { live, clip, played, each } = withSession(4)
      const presses = [{ at: from, press: () => { live.launch(clip) } }, { at: to, press: () => { live.backToArrangement() } }]
      const press = (beat: number) => {
        for (const next = presses[0]; next && presses[0] === next && beat + 0.2 > next.at;) live.door.after((next.at - beat) * 500, presses.shift()?.press ?? next.press)
      }
      played(4, singing(from, to), press)
      expect(each(4)).toEqual(expected)
    })
    test('one that never plays changes nothing, and nor does a reverb that rings past the last clip', () => {
      const { played } = withSession(2)
      expect(played(4, singing(4, 12)).dark).toEqual(open)
    })
  })
  test('every input is filled and only silence comes in, as when Panner cannot hear the song', () => {
    const silence: Sound = () => [0, 0]
    const played = (one: Sound) => {
      const { lead, vocal, setUp, play } = openSet(leadAndVocal(0, 8))
      setUp()
      return look(modelOf(play([{ from: 0, to: 8 }], new Map([[lead, one], [vocal, silence]])))).dark
    }
    expect(played(silence)).toEqual({ state: 'not known', why: 'only silence' })
    expect(played(singing(4, 5))).toEqual(open)
  })
  test('the window is loaded again in the middle of playing', () => {
    const page = pretendWindow()
    const { lead, vocal, setUp, play, tools, live } = openSet(leadAndVocal(0, 16), { window: page.window })
    const [tool] = tools
    if (!tool) throw new Error('no tool')
    setUp()
    tool.windowSays('hello', [1])
    live.wait(1000)
    page.answer(tool.windowSays)
    let isDone = false
    play([{ from: 0, to: 16 }], new Map([[lead, tone(1000)], [vocal, singing(0, 4)]]), { meanwhile: (beat) => {
      page.answer(tool.windowSays)
      if (isDone || beat < 6) return
      isDone = true
      tool.windowSays('hello', [1])
    } })
    for (let i = 0; i < 40; i++) {
      live.wait(100)
      page.answer(tool.windowSays)
    }
    expect(look(modelOf(page.messages().map(unpacked))).dark).toEqual({ ...open, in: { kind: 'every bar' } })
  })
  test.each(['it gets it back before the stop', 'it does not get it back'])('the second time around, the vocal loses its input, and %s', (how) => {
    const run = (loses: boolean) => {
      const { live, lead, vocal, setUp, play } = openSet(leadAndVocal(0, 8))
      setUp()
      const number = live.listensTo().indexOf('Vocal, Post FX')
      let [isConnected, turn, last] = [true, 1, 0]
      const sounds = new Map([[lead, tone(1000)], [vocal, ((beat) => (isConnected ? singing(0, 4)(beat) : [0, 0])) satisfies Sound]])
      return modelOf(play([{ from: 0, to: 8 }, { from: 0, to: 8 }], sounds, { meanwhile: (beat) => {
        if (beat < last) turn++
        last = beat
        if (!loses || turn === 1 && beat < 5) return
        if (isConnected && !(turn === 2 && beat > 6)) {
          isConnected = false
          live.listenByHand(number, 'No Input')
        } else if (!isConnected && turn === 2 && beat > 6 && how.includes('before')) {
          isConnected = true
          live.listenByHand(number, vocal)
        }
      } }))
    }
    const [good, bad] = [run(false), run(true)]
    expect(look(good).dark).toEqual(open)
    expect(wronglyOpen(bad, good)).toBe(0)
  })
})

test('Panner is duplicated with all it hears: every sound counts once, and the picture is as with one', () => {
  const heardWith = (copies: number) => {
    const { live, lead, vocal, setUp, play, addCopy, status } = openSet(leadAndVocal(0, 16))
    setUp()
    for (let copy = 1; copy < copies; copy++) {
      addCopy()
      live.listensTo().slice(0, 32).forEach((_, input) => {
        const hears = [lead, vocal].find(({ name }) => live.listensTo()[input] === `${name}, Post FX`)
        if (hears) live.listenByHand(copy * 32 + input, hears)
      })
    }
    live.wait(25_000)
    expect(status()).toMatch(/^Hears all 2 /)
    const { dark, shows, use } = look(modelOf(play([{ from: 0, to: 16 }], new Map([[lead, tone(1000)], [vocal, tone(300)]]))))
    return { dark, shows, uses: rows.map((row) => places.map((place) => use(place, row).state)) }
  }
  const one = heardWith(1)
  expect(one).toMatchObject({ dark: open, shows: { kind: 'loudest bar', barsHeard: 4 } })
  for (const copies of [2, 3]) expect(heardWith(copies)).toEqual(one)
})

describe('Panner on a track that makes sound', () => {
  const clipped = (live: PretendLive) => { live.addClip(live.toolTrack, 0, 16); return live.toolTrack }
  test.each<[string, (live: PretendLive) => Track, string]>([
    ['with clips', clipped, 'Track'],
    ['with only a clip in the Session view', (live) => { live.addSessionClip(live.toolTrack, 5); return live.toolTrack }, 'Track'],
    ['a MIDI track with an instrument', (live) => { const keys = live.addTrack({ name: 'Keys', midi: true }); live.addDevice(keys, { instrument: true }); return keys }, 'Track'],
    ['a group', (live) => live.makeGroup('Band', [live.addTrack({ name: 'Guitar' })]), 'Group'],
    ['a return', (live) => live.addReturn('Hall'), 'Return'],
  ])('%s: it is counted as not heard, and the page is told who it is', (_, build) => {
    const { live, lead, place, setUp, play, tools } = openSet((live) => {
      const lead = live.addTrack({ name: 'Lead' })
      live.addClip(lead, 0, 16)
      return { lead, place: build(live) }
    })
    const [device] = live.toolTrack.devices
    if (device && place !== live.toolTrack) live.moveDevice(device, live.toolTrack, place, place.devices.length)
    live.wait(2000)
    tools[0]?.setUp()
    live.wait(25_000)
    const shown = look(modelOf(play([{ from: 0, to: 16 }], new Map([[lead, tone(1000)]]))))
    expect(shown.dark).toEqual({ state: 'not known', why: 'Panner sits on it' })
    expect(shown.sitsOn).toBe(place.id)
    const { listening } = shown
    if (listening === 'not known yet') throw new Error(listening)
    expect(listening.of - listening.heard).toBe(1)
    expect(tools[0]?.screen()[3]).toMatch(/^Hears \d of \d .* Panner sits on a track with sound, so it can't hear that one\. Move Panner to an empty track\.$/)
    setUp()
  })
  test.each<[string, Setting]>([['alone', {}], ['with two more copies', { copies: 3 }], ['in racks', { manners: { tool: 'in racks' } }]])('an empty track of its own, %s, counts as nothing', (_, setting) => {
    const { lead, setUp, play } = openSet((live) => {
      const lead = live.addTrack({ name: 'Lead' })
      live.addClip(lead, 0, 16)
      return { lead }
    }, setting)
    setUp()
    const shown = look(modelOf(play([{ from: 0, to: 16 }], new Map([[lead, tone(1000)]]))))
    expect(shown).toMatchObject({ dark: open, listening: { heard: 1, of: 1 }, sitsOn: 'none' })
  })
  test('it is counted once a clip is put on it, and no longer once that is gone', () => {
    const { live, setUp, wait, page } = withPicture(many(2))
    setUp()
    wait(1000)
    const sitsOn = () => page.messages().filter(({ kind }) => kind === 'listening').at(-1)?.sitsOn
    expect(sitsOn()).toBeUndefined()
    const clip = live.addClip(live.toolTrack, 0, 16)
    wait(1000)
    expect(sitsOn()).toBe(live.toolTrack.id)
    live.removeClip(clip)
    wait(1000)
    expect(sitsOn()).toBeUndefined()
  })
  test('so it is with a clip in the Session view, in any scene, also one that was added later, and when Panner moves', () => {
    const { live, tracks: [other], setUp, wait, page } = withPicture(many(2))
    const [device] = live.toolTrack.devices
    if (!other || !device) throw new Error('a track and a device are needed')
    setUp()
    wait(1000)
    const sitsOn = () => {
      wait(1000)
      return page.messages().filter(({ kind }) => kind === 'listening').at(-1)?.sitsOn
    }
    for (const scene of [0, 7, 8]) {
      if (scene === 8) live.addScene()
      expect(sitsOn()).toBeUndefined()
      const clip = live.addSessionClip(live.toolTrack, scene)
      expect(sitsOn(), `a clip in scene ${scene + 1}`).toBe(live.toolTrack.id)
      if (scene === 8) live.removeScene()
      else live.removeSessionClip(clip)
    }
    const clip = live.addSessionClip(live.toolTrack)
    live.addSessionClip(other)
    expect(sitsOn()).toBe(live.toolTrack.id)
    live.removeSessionClip(clip)
    expect(sitsOn()).toBeUndefined()
    live.moveDevice(device, live.toolTrack, other, 0)
    expect(sitsOn()).toBe(other.id)
    wait(7000)
    expect(live.problems).toEqual([])
  })
})

describe('copies of Panner on tracks of their own', () => {
  /** A set in which each copy sits where it is told: on the track of the first one, on a new empty one, or on one that sounds. */
  const placed = (count: number, places: readonly ('with the first' | 'on an empty track' | 'on a track with sound')[], isFirstOnASound = false) => {
    const set = withPicture((live) => {
      const { tracks } = many(count)(live)
      if (isFirstOnASound) live.addClip(live.toolTrack, 0, 16)
      return { tracks }
    }, 1 + places.length)
    const { live } = set
    const own = places.map((place, i) => {
      const device = live.toolTrack.devices.find((_, at) => at === 1)
      if (place === 'with the first') return live.toolTrack
      const track = live.addTrack({ name: `Panner ${i + 2}` })
      if (place === 'on a track with sound') live.addClip(track, 0, 16)
      if (device) live.moveDevice(device, live.toolTrack, track, 0)
      return track
    })
    set.wait(25_000)
    return { ...set, own, status: () => set.tools[0]?.screen()[3], listening: () => set.page.messages().filter(({ kind }) => kind === 'listening').at(-1) }
  }
  test.each([[35, 1], [40, 1], [61, 1], [70, 2], [83, 2]])('%i tracks, and %i more copies, each on an empty track of its own: one press connects everything', (count, more) => {
    const { tracks, own, setUp, wait, hears, status } = placed(count, Array.from({ length: more }, () => 'on an empty track'))
    setUp()
    wait(1000)
    expect(status()).toBe(`Hears all ${count + more} tracks, groups and returns.`)
    expect([...hears() ?? []].sort()).toEqual(ids([...tracks, ...own]).sort())
  })
  test('the second copy has room, but what is missing is its own track, and the first is full: they swap one', () => {
    const { live, own, setUp, wait, status } = placed(40, ['with the first'])
    setUp()
    wait(1000)
    expect(status()).toBe('Hears all 40 tracks, groups and returns.')
    expect(own).toEqual([live.toolTrack])
    const second = live.toolTrack.devices.find((_, at) => at === 1)
    const moved = live.addTrack({ name: 'Panner 2' })
    if (second) live.moveDevice(second, live.toolTrack, moved, 0)
    wait(25_000)
    expect(status()).toMatch(/^Hears 40 of 41 /)
    setUp()
    wait(1000)
    expect(status()).toBe('Hears all 41 tracks, groups and returns.')
  })
  test.each([['the first', true], ['the second', false]])('%s copy sits on a track with sound, and the other one hears that', (_, isFirst) => {
    const { live, own, setUp, wait, status, listening } = placed(3, [isFirst ? 'on an empty track' : 'on a track with sound'], isFirst)
    setUp()
    wait(1000)
    expect(status()).toMatch(/^Hears all \d tracks, groups and returns\.$/)
    const { to, sitsOn } = listening() ?? {}
    expect(textsIn(to)).toContain(isFirst ? live.toolTrack.id : own[0]?.id)
    expect(sitsOn).toBeUndefined()
  })
  test('both sit on the same track with sound: no copy can hear it, and that is said as with one', () => {
    const { live, setUp, wait, status, listening } = placed(3, ['with the first'], true)
    setUp()
    wait(1000)
    expect(status()).toBe("Hears 3 of 4 tracks, groups and returns. Panner sits on a track with sound, so it can't hear that one. Move Panner to an empty track.")
    expect(listening()?.sitsOn).toBe(live.toolTrack.id)
  })
})

test.each([
  ['a track that is silent, off or without clips holds nothing up once it has an input', false, { heard: 5, of: 5 }, inBars(2, 4)],
  ['a track without an input does', true, { heard: 5, of: 6 }, { state: 'not known', why: 'not all heard' }],
])('from live to the picture: %s', (_, isOneNew, listening, dark) => {
  const { lead, off, setUp, play, live } = openSet((live) => {
    const [lead, off] = [live.addTrack({ name: 'Lead' }), live.addTrack({ name: 'Off' })]
    live.addClip(lead, 0, 16)
    live.addClip(off, 0, 16)
    live.turn(off.switch, 0)
    live.makeGroup('Silent group', [live.addTrack({ name: 'No clips' })])
    live.addReturn('Silent return')
    return { lead, off }
  })
  setUp()
  if (isOneNew) live.addTrack({ name: 'New' })
  live.wait(2000)
  const shown = look(send(start(), play([{ from: 0, to: 8 }], new Map([[lead, tone(1000)], [off, tone(300)]]))))
  expect(shown.shows).toMatchObject({ kind: 'loudest bar', barsHeard: 2 })
  expect(shown).toMatchObject({ listening, dark })
})
