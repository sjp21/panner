// Live says nothing of an edit to a clip that nobody watches, and only the clicked clip is watched. Seen in Live 11.3.43 on 2027-01-01.
import { describe, expect, test } from 'vitest'
import { edits, kinds, manners, only, open } from './following'
import type { PretendLive } from './pretend-live'

const clipsEveryTwoBars = (live: PretendLive) => {
  const [drums, vocal, guitar, keys] = [live.addTrack({ name: 'Drums' }), live.addTrack({ name: 'Vocal' }), live.addTrack({ name: 'Guitar' }), live.addTrack({ name: 'Keys', midi: true })]
  live.addDevice(keys, { instrument: true })
  const on = (track: typeof vocal) => [0, 8, 16, 24].map((start) => live.addClip(track, start, start + 8))
  return { vocal, guitar, keys, hits: on(drums), sung: on(vocal), played: on(guitar), pressed: on(keys) }
}
const some = <T>(all: readonly T[], ...which: readonly number[]) => which.flatMap((i) => all[i] ?? [])
const aSecond = 1000

describe.each(manners)('first reports $first', (how) => {
  const world = () => {
    const set = open(how, clipsEveryTwoBars)
    set.live.wait(15_000)
    set.news()
    return {
      ...set,
      /** What was told within a second. */
      within: (action: () => void, milliseconds = aSecond) => {
        set.news()
        action()
        set.live.wait(milliseconds)
        return edits(set.news())
      },
    }
  }
  test.each([
    { gain: 1 }, { pitch: 12 }, { detune: 20 }, { warpMode: 4 }, { muted: true }, { looping: true, loopStart: 0, loopEnd: 16, endMarker: 8 }, { warping: false, loopStart: 2, loopEnd: 6, startMarker: 2 }, { loopStart: 1 }, { startMarker: 1 },
  ])('%o of three clips of a track, and its undo and redo: each is told within a second, and nothing else is', (change) => {
    const { live, vocal, sung, within } = world()
    const three = some(sung, 0, 1, 3)
    expect(within(() => { live.selectClips(three) })).toEqual({})
    for (const what of [() => { live.changeClips(three, change) }, live.undo, live.redo, live.undo]) expect(within(what)).toEqual({ [vocal.id]: [1, 2, 3, 4, 7, 8] })
    expect(within(() => undefined, 60_000)).toEqual({})
  })
  test('without Warp they also get shorter', () => {
    const { live, guitar, played, within } = world()
    const two = some(played, 2, 3)
    live.selectClips(two)
    expect(within(() => { live.changeClips(two, { warping: false, end: 20.5 }) })).toEqual({ [guitar.id]: [5, 6, 7, 8] })
    expect(within(live.undo)).toEqual({ [guitar.id]: [5, 6, 7, 8] })
  })
  test('of clips on two tracks', () => {
    const { live, vocal, guitar, sung, played, within } = world()
    const both = [...some(sung, 1), ...some(played, 1, 2)]
    live.selectClips(both)
    const all = { [vocal.id]: [3, 4], [guitar.id]: [3, 4, 5, 6] }
    expect(within(() => { live.changeClips(both, { gain: 1 }) })).toEqual(all)
    expect(within(live.undo)).toEqual(all)
  })
  test('of all clips at once, while the selected track has none', () => {
    const { live, sung, played, hits, within } = world()
    live.select(live.toolTrack)
    live.click(undefined)
    expect(Object.values(within(() => { live.changeClips([...hits, ...sung, ...played], { gain: 1 }) }))).toEqual([1, 2, 3].map(() => [1, 2, 3, 4, 5, 6, 7, 8]))
  })
  test('the notes of several clips, every time', () => {
    const { live, keys, pressed, within } = world()
    const two = some(pressed, 1, 2)
    live.selectClips(two)
    live.wait(aSecond)
    for (let i = 0; i < 2; i++) expect(within(() => { two.forEach(live.editNotes) })).toEqual({ [keys.id]: [3, 4, 5, 6] })
  })
  test('an undo after something else was clicked, also the second one in a row', () => {
    const { live, vocal, guitar, sung, played, pressed, within } = world()
    const [two, three] = [some(sung, 0, 1), some(played, 1, 2, 3)]
    live.selectClips(two)
    within(() => { live.changeClips(two, { gain: 1 }) })
    live.selectClips(three)
    within(() => { live.changeClips(three, { gain: 1 }) })
    within(() => { live.click(pressed[0]) })
    expect(within(live.undo)).toEqual({ [guitar.id]: [3, 4, 5, 6, 7, 8] })
    expect(within(live.undo)).toEqual({ [vocal.id]: [1, 2, 3, 4] })
  })
  test('an undo of the clicked clip, after another one was clicked', () => {
    const { live, vocal, guitar, sung, played, within } = world()
    const [one, other] = [some(sung, 2), some(played, 0)]
    within(() => { live.click(one[0]) })
    expect(within(() => { live.changeClips(one, { gain: 1 }) })).toEqual({ [vocal.id]: [5, 6] })
    within(() => { live.click(other[0]) })
    within(() => { live.changeClips(other, { pitch: 1 }) })
    live.click(undefined)
    expect(within(live.undo)).toEqual({ [guitar.id]: [1, 2] })
    expect(within(live.undo)).toEqual({ [vocal.id]: [5, 6] })
  })
  test('the notes of one clip are undone after something else was clicked, also the second undo in a row', () => {
    const { live, keys, sung, pressed, within } = world()
    const [first, second] = some(pressed, 1, 2)
    for (const clip of [first, second]) if (clip) {
      within(() => { live.click(clip) })
      within(() => { live.editNotes(clip) })
    }
    live.click(sung[0])
    live.wait(70 * aSecond)
    expect(within(live.undo)).toEqual({ [keys.id]: [5, 6] })
    expect(within(live.undo)).toEqual({ [keys.id]: [3, 4] })
  })
  test('while the song plays no clip is read again, whatever is clicked, and what was changed is told once it stops', () => {
    const { live, vocal, sung, pressed, within } = world()
    const two = some(sung, 0, 1)
    live.play()
    live.selectClips(two)
    live.wait(aSecond)
    const before = live.asked()
    expect(within(() => { live.changeClips(two, { gain: 1 }) }, 5000)).toEqual({})
    const [asksForTheTimeAndTheUndo, inSeconds] = [12, 5]
    expect((live.asked() - before) / inSeconds).toBeLessThan(asksForTheTimeAndTheUndo + 20)
    expect(within(() => { live.click(pressed[0]) })).toEqual({})
    expect(within(live.stop)).toEqual({ [vocal.id]: [1, 2, 3, 4] })
  })
  test('the song is played before all clips were read once: what is changed in the meantime is told after the stop all the same', () => {
    const { live, vocal, sung, news } = open(how, clipsEveryTwoBars)
    const two = some(sung, 0, 1)
    live.play()
    live.wait(aSecond)
    live.selectClips(two)
    live.wait(aSecond)
    live.changeClips(two, { gain: 1 })
    live.wait(aSecond)
    live.click(undefined)
    live.stop()
    live.wait(aSecond)
    expect(edits(news())).toEqual({ [vocal.id]: [1, 2, 3, 4] })
  })
  test('two clips are pasted while the song loops, heard, and changed together in the next round: that is told after the stop', () => {
    const { live, vocal, news } = world()
    live.play()
    live.wait(aSecond)
    const pasted = [40, 48].map((start) => live.addClip(vocal, start, start + 8))
    live.clickAt(38)
    live.wait(10 * aSecond)
    live.clickAt(0)
    news()
    live.selectClips(pasted)
    live.changeClips(pasted, { pitch: 12 })
    live.wait(aSecond)
    live.stop()
    live.wait(aSecond)
    expect(edits(news())).toEqual({ [vocal.id]: [11, 12, 13, 14] })
  })
  test('after an undo or a redo it says that it is checking, until every clip was read again', () => {
    const { live, sung, news } = world()
    const two = some(sung, 0, 1)
    live.selectClips(two)
    live.changeClips(two, { gain: 1 })
    live.wait(aSecond)
    news()
    live.undo()
    live.wait(aSecond)
    const told = news()
    expect(kinds(told)).toEqual(['checking', 'edited'])
    expect(only(told, 'checking').map(({ message }) => message.kind === 'checking' && message.isDone)).toEqual([false, true])
    expect(told.at(-1)?.message).toEqual({ kind: 'checking', isDone: true })
  })
  test('it also says so once it found a change, because more clips may have been changed with it', () => {
    const { live, sung, news } = world()
    const two = some(sung, 0, 1)
    live.selectClips(two)
    news()
    live.changeClips(two, { gain: 1 })
    live.wait(aSecond)
    expect(only(news(), 'checking').map(({ message }) => message.kind === 'checking' && message.isDone)).toEqual([false, true])
  })
  test('no clip is left to check: the check ends all the same', () => {
    const { live, clip, news } = open(how, (live) => ({ clip: live.addClip(live.addTrack(), 0, 8) }))
    live.wait(3 * aSecond)
    live.removeClip(clip)
    live.undo()
    live.wait(3 * aSecond)
    live.removeClip(clip)
    live.wait(3 * aSecond)
    expect(only(news(), 'checking').at(-1)?.message).not.toEqual({ kind: 'checking', isDone: false })
  })
  test('if the song is played right after an undo, it is checked after the stop', () => {
    const { live, vocal, sung, pressed, news } = world()
    const two = some(sung, 0, 1)
    live.selectClips(two)
    live.changeClips(two, { gain: 1 })
    live.wait(aSecond)
    live.click(pressed[0])
    live.wait(aSecond)
    news()
    live.undo()
    live.play()
    live.wait(3 * aSecond)
    expect(only(news(), 'checking').at(-1)?.message, 'not checked while it plays').toEqual({ kind: 'checking', isDone: false })
    live.stop()
    live.wait(3 * aSecond)
    const told = news()
    expect(edits(told)).toEqual({ [vocal.id]: [1, 2, 3, 4] })
    expect(only(told, 'checking').at(-1)?.message).toEqual({ kind: 'checking', isDone: true })
  })
})

/** 150 questions a second in all were agreed on by the user, and what is not about clips needs up to 92 of them. */
test('once nothing has happened for a minute, and all clips were read since, no more than 58 questions a second are about clips. It still goes through all of them', () => {
  for (const isOneClicked of [true, false]) {
    const { live, clips, tracks, news, asksAboutClips } = open({}, (live) => {
      const tracks = Array.from({ length: 10 }, (_, i) => live.addTrack({ name: `Track ${i}` }))
      const clips = tracks.map((track) => Array.from({ length: 20 }, (_, bar) => live.addClip(track, 4 * bar, 4 * bar + 4)))
      const ids = new Set<unknown>(clips.flat().map(({ id }) => id))
      let asked = 0
      const { door } = live
      live.door = {
        ...door,
        get: (of, property) => {
          if (ids.has(of)) asked++
          return door.get(of, property)
        },
      }
      return { tracks, clips, asksAboutClips: () => asked }
    })
    const askedEachSecond = (seconds: number) => {
      const before = asksAboutClips()
      live.wait(seconds * aSecond)
      return (asksAboutClips() - before) / seconds
    }
    for (const happens of [() => undefined, () => { live.click(clips[4]?.[3]) }, () => { live.undo() }, () => { live.play(); live.wait(aSecond); live.stop() }, () => { live.click(isOneClicked ? clips[5]?.[3] : undefined) }]) {
      happens()
      live.wait(70 * aSecond)
      expect(askedEachSecond(20), happens.toString()).toBeLessThanOrEqual(58)
    }
    news()
    live.changeClips((clips[9] ?? []).slice(0, 2), { gain: 0.5 })
    live.wait(5 * 60 * aSecond)
    expect(edits(news())).toEqual({ [tracks[9]?.id ?? '']: [1, 2] })
  }
})

/** What one question took in Live 11.3.43, in the log of 2027-01-01: more when it is about another thing than the last one. */
const [aQuestion, aboutSomethingElse, aNewWatch] = [0.063, 0.49, 0.5]
function slowly(live: PretendLive) {
  const spent: { readonly at: number; readonly took: number }[] = []
  let last = ''
  const spend = (took: number) => {
    spent.push({ at: live.now(), took })
    live.work(took)
  }
  const { door } = live
  live.door = {
    ...door,
    get: (of, property) => {
      spend(aQuestion + (of === last ? 0 : aboutSomethingElse))
      last = of
      return door.get(of, property)
    },
    watch: (of, property, told) => {
      spend(aNewWatch)
      return door.watch(of, property, told)
    },
  }
  return {
    /** The busiest second since then, in parts of the whole. */
    busiestSecond: (since: number) => {
      const seconds = new Map<number, number>()
      for (const { at, took } of spent) if (at >= since) seconds.set(Math.floor((at - since) / aSecond), (seconds.get(Math.floor((at - since) / aSecond)) ?? 0) + took)
      return Math.max(0, ...seconds.values()) / aSecond
    },
  }
}
describe('in a song with 2,000 clips on 40 tracks, where each question takes as long as in Live', () => {
  const thousands = () => {
    const { live, ...world } = open({}, (live) => {
      const tracks = Array.from({ length: 40 }, (_, i) => live.addTrack({ name: `Track ${i}` }))
      return { tracks, clips: tracks.map((track) => Array.from({ length: 50 }, (_, bar) => live.addClip(track, 4 * bar, 4 * bar + 4))), ...slowly(live) }
    })
    const on = (...which: readonly number[]) => which.flatMap((i) => (world.clips[i] ?? []).slice(0, 2))
    const idOf = (i: number) => world.tracks[i]?.id ?? ''
    const isChecked = () => world.sent.filter(({ message }) => message.kind === 'checking').map(({ message }) => message.kind === 'checking' && message.isDone).at(-1) ?? true
    const until = (isSo: boolean) => {
      let waited = 0
      for (; isChecked() !== isSo && waited < 300 * aSecond; waited += 100) live.wait(100)
      expect(isChecked()).toBe(isSo)
      return waited
    }
    return { ...world, live, on, idOf, isChecked, until }
  }
  const [aRound, aRoundWithFavourites] = [30, 60]
  test('reading clips takes a tenth of the time at most, whatever happens, and next to nothing while the song plays', () => {
    const { live, on, tracks, busiestSecond, atStart } = thousands()
    const [aTenth, forTheRest] = [0.1, 0.015]
    const busy = (what: string, action: () => void, seconds: number, most = aTenth + forTheRest) => {
      const from = live.now()
      action()
      live.wait(seconds * aSecond)
      expect(busiestSecond(from), what).toBeLessThan(most)
      expect(busiestSecond(from), `${what}: something is asked`).toBeGreaterThan(0)
    }
    expect(atStart.length).toBeGreaterThan(0)
    busy('after loading', () => undefined, 60)
    const some = on(3, 30)
    busy('several clips are selected', () => { live.selectClips(some) }, 60)
    busy('they are changed', () => { live.changeClips(some, { gain: 1 }) }, 90)
    busy('that is undone', live.undo, 90)
    busy('a clip is clicked', () => { live.click(some[0]) }, 20)
    for (const track of tracks.slice(5, 9)) busy('another track is clicked', () => {
      live.select(track)
      live.click(undefined)
    }, 3)
    live.play()
    live.wait(2 * aSecond)
    busy('the song plays', () => { live.changeClips(some, { gain: 0.5 }) }, 20, 0.02)
  })
  test.each([{ what: 'from the start', bar: 1, heardTooEarly: [] }, { what: 'from the middle', bar: 26, heardTooEarly: [26] }])('played $what right after loading, each clip is read before it sounds, and only what was heard earlier counts as not known', ({ bar, heardTooEarly }) => {
    const { live, sent, busiestSecond } = thousands()
    live.clickAt(4 * (bar - 1))
    live.wait(aSecond / 2)
    const from = live.now()
    live.play()
    live.wait(2 * (50 - bar) * aSecond)
    expect(busiestSecond(from + 2 * aSecond)).toBeLessThan(0.06)
    live.stop()
    live.wait(100 * aSecond)
    expect([...new Set(Object.values(edits(sent)).flat())]).toEqual(heardTooEarly)
  })
  test('so are the clips in a loop: those after its end wait', () => {
    const { live, sent } = thousands()
    live.setLoop(0, 8)
    live.setLooping(true)
    live.play()
    for (let round = 0; round < 4; round++) {
      live.wait(4 * aSecond)
      live.clickAt(0)
    }
    // Live stops looping, and goes on after the end.
    live.setLooping(false)
    live.clickAt(8)
    live.wait(10 * aSecond)
    live.stop()
    live.wait(100 * aSecond)
    expect(edits(sent)).toEqual({})
  })
  test.each<[string, (world: ReturnType<typeof thousands>) => void]>([
    ['clips were dragged over, down to a track that has none of them', ({ live, tracks, on }) => {
      live.selectClips(on(3, 30))
      if (tracks[35]) live.select(tracks[35])
    }],
    ['one clip of another track is clicked', ({ live, clips }) => { live.click(clips[20]?.[9]) }],
  ])('%s: what is changed on other tracks is told, and so is its undo', (_, select) => {
    const world = thousands()
    const { live, on, idOf, news } = world
    live.wait(aRoundWithFavourites * aSecond)
    select(world)
    live.wait(5 * aSecond)
    news()
    const both = { [idOf(3)]: [1, 2], [idOf(30)]: [1, 2] }
    for (const what of [() => { live.changeClips(on(3, 30), { muted: true }) }, live.undo]) {
      what()
      live.wait((aRoundWithFavourites + aRound) * aSecond)
      expect(edits(news())).toEqual(both)
    }
  })
  test('what is changed while the song plays is told after the stop, on any track', () => {
    const { live, on, idOf, news, clips } = thousands()
    live.wait(aRoundWithFavourites * aSecond)
    live.play()
    live.wait(5 * aSecond)
    live.changeClips(on(3, 30), { gain: 0.5 })
    live.click(clips[20]?.[9])
    live.wait(5 * aSecond)
    expect(edits(news())).toEqual({})
    live.stop()
    live.wait((aRoundWithFavourites + aRound) * aSecond)
    expect(edits(news())).toEqual({ [idOf(3)]: [1, 2], [idOf(30)]: [1, 2] })
  })
  test('it never says that all is checked while a change from before or during the check is left', () => {
    for (const secondsLater of [1, 5, 12, 20, 25]) {
      const { live, on, idOf, news, clips, isChecked, until, leave } = thousands()
      live.wait(aRoundWithFavourites * aSecond)
      live.click(clips[20]?.[9])
      live.wait(aSecond)
      news()
      live.changeClips(on(18), { gain: 0.5 })
      until(false)
      live.wait(secondsLater * aSecond)
      expect(isChecked()).toBe(false)
      live.changeClips(on(19, 1, 38), { muted: true })
      const waited = until(true)
      expect(edits(news()), `${secondsLater} s`).toEqual({ [idOf(18)]: [1, 2], [idOf(19)]: [1, 2], [idOf(1)]: [1, 2], [idOf(38)]: [1, 2] })
      expect(waited).toBeLessThan(2 * aRound * aSecond)
      leave()
    }
  })
  test('a check that the song cuts off starts anew after the stop', () => {
    const { live, on, idOf, news, isChecked, until } = thousands()
    live.wait(aRoundWithFavourites * aSecond)
    live.selectClips(on(20))
    live.changeClips(on(20), { gain: 0.5 })
    until(false)
    live.wait(25 * aSecond)
    expect(isChecked()).toBe(false)
    live.play()
    live.wait(2 * aSecond)
    live.changeClips(on(19), { gain: 0.5 })
    live.wait(20 * aSecond)
    expect(isChecked()).toBe(false)
    news()
    live.stop()
    until(true)
    expect(edits(news())).toEqual({ [idOf(19)]: [1, 2] })
  })
})
