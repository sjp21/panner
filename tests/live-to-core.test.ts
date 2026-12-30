// What the user does in Live, through `live` and `core`, up to the picture. The answers come from WALKTHROUGHS.md.
// Listening does not exist yet, so what was heard is made up here.
import { describe, expect, test } from 'vitest'
import { manners, open } from './following'
import type { Manners, PretendLive, Track } from './pretend-live'
import { lit, measuredMessage, type Knobs, type Stretch } from './song'

/** The chorus is bars 29 to 36. The vocal sings in bars 29 to 31, and the click plays everywhere, so loud that it is 0 dB. */
const chorus = (live: PretendLive) => {
  const [click, guitar, vocal] = [live.addTrack({ name: 'Click' }), live.addTrack({ name: 'Guitar' }), live.addTrack({ name: 'Vocal' })]
  const drums = live.makeGroup('Drums', [live.addTrack({ name: 'Kick' })])
  live.addClip(click, 0, 160)
  live.addClip(guitar, 112, 144)
  live.setLoop(112, 144)
  return { click, guitar, vocal, drums, words: live.addClip(vocal, 112, 124) }
}
const rowOf = { click: 50, guitar: 30, vocal: 20 }
type Name = keyof typeof rowOf

/** The set, and a way to play some bars of it. The drums were never heard, so they are off. */
function play(how: Manners) {
  const world = open(how, (live) => {
    const set = chorus(live)
    live.turn(set.drums.switch, 0)
    return set
  })
  const { live } = world
  let pass = 0
  const measured = (name: Name, bar: number, energy = name === 'click' ? 1000 : 10, knobs: Knobs = {}) => {
    const { id } = world[name]
    const edit = Math.max(0, ...world.sent.flatMap(({ message }) => (message.kind === 'edited' && message.source === id ? [message.edit] : [])))
    const stretch: Stretch = { dots: [{ row: rowOf[name], step: 16, energy }], then: [knobs] }
    return { ...measuredMessage(id, bar, stretch), edit, pass }
  }
  const hear = (bars: readonly number[], knobs: Partial<Record<Name, Knobs>> = {}, names: readonly Name[] = ['click', 'guitar', 'vocal']) => {
    pass += 1
    live.play()
    live.wait(300)
    world.toCore(bars.flatMap((bar) => names.map((name) => measured(name, bar, undefined, knobs[name]))))
    live.stop()
    live.wait(2000)
  }
  /** The line "Changed since you played it", for the loop. */
  const changed = () => world.picture('loop').changed.map((id) => world.picture('loop').label(id))
  const levelAt = (spot: string) => {
    const level = lit(world.picture('loop')).get(spot)
    return level === undefined ? 'silent' : Math.round(level * 10) / 10
  }
  return { ...world, measured, hear, changed, levelAt }
}
const all = [29, 30, 31, 32, 33, 34, 35, 36]

describe.each(manners)('first reports $first', (how) => {
  test('1 and 8: an empty picture, the whole song up to the last clip, and the loop', () => {
    const { picture, live } = play(how)
    expect(picture()).toMatchObject({ oldest: 'nothing heard yet', changed: [], choices: { wholeSong: { from: 1, to: 40 }, loop: { from: 29, to: 36 } } })
    live.setLoop(8, 16)
    live.wait(300)
    expect(picture().choices.loop).toMatchObject({ from: 3, to: 4 })
  })
  test('4: trimming a clip in bar 31 names the vocal, until bar 31 is replayed', () => {
    const { live, hear, changed, words, picture } = play(how)
    hear(all)
    expect(changed()).toEqual([])
    live.click(words)
    live.wait(1000)
    expect(changed()).toEqual([])
    live.trim(words, { end: 122 })
    live.wait(2000)
    expect(changed()).toEqual(['Vocal'])
    // Only if the section has a changed bar in it.
    live.setLoop(112, 120)
    live.wait(300)
    expect(changed()).toEqual([])
    live.setLoop(112, 144)
    live.wait(300)
    hear([30])
    expect(changed()).toEqual(['Vocal'])
    hear([31])
    expect(changed()).toEqual([])
    expect(picture('loop').shows).toMatchObject({ barsHeard: 8, barsTotal: 8 })
  })
  test('4: a take that was playing during the edit is thrown away', () => {
    const { live, hear, changed, words, measured, toCore } = play(how)
    hear(all)
    live.play()
    live.wait(300)
    toCore([{ ...measured('click', 31), pass: 9 }, { ...measured('guitar', 31), pass: 9 }, { ...measured('vocal', 31, 5), pass: 9, to: 122 }])
    live.trim(words, { end: 123 })
    live.wait(300)
    toCore([{ ...measured('vocal', 31, 5), pass: 9, from: 122 }])
    live.stop()
    live.wait(2000)
    expect(changed()).toEqual(['Vocal'])
  })
  test('4: a new device counts in every bar, and switching one off is not noticed', () => {
    const { live, hear, changed, guitar } = play(how)
    hear(all)
    live.switchDevice(guitar)
    live.wait(1000)
    expect(changed()).toEqual([])
    live.addDevice(guitar)
    live.wait(1000)
    expect(changed()).toEqual(['Guitar'])
    hear(all.slice(1))
    expect(changed()).toEqual(['Guitar'])
    hear(all)
    expect(changed()).toEqual([])
  })
  test('4: a new tempo counts for everything', () => {
    const { live, hear, changed } = play(how)
    hear(all)
    live.setTempo(130)
    live.wait(300)
    expect(changed()).toEqual(['Click', 'Guitar', 'Vocal'])
  })
  test('4: a move into a group counts for the track', () => {
    const { live, hear, changed, guitar, drums } = play(how)
    hear(all)
    live.turn(drums.switch, 1)
    live.moveToGroup(guitar, drums)
    live.wait(300)
    expect(changed()).toContain('Guitar')
    expect(changed()).not.toContain('Vocal')
  })
  test('4: a new track is named until it was heard', () => {
    const { live, hear, changed, toCore, measured } = play(how)
    hear(all)
    const bass: Track = live.addTrack({ name: 'Bass guitar' })
    live.wait(1000)
    expect(changed()).toEqual(['Bass guitar'])
    live.play()
    live.wait(300)
    toCore(all.map((bar) => ({ ...measured('guitar', bar), source: bass.id, edit: 0 })))
    live.stop()
    live.wait(1000)
    expect(changed()).toEqual([])
  })
  test('4: automation that is turned back on counts where the pan was held by hand', () => {
    const { live, hear, changed, guitar } = play(how)
    live.automate(guitar.pan, () => 0)
    live.wait(1000)
    hear([29, 30, 32, 33, 34, 35, 36], { guitar: { panAutomation: 'active' } })
    live.turn(guitar.pan, 0.5)
    live.wait(2000)
    hear([31], { guitar: { pan: 25, panAutomation: 'overridden' } })
    expect(changed()).toEqual([])
    live.backToArrangement()
    live.wait(1000)
    expect(changed()).toEqual(['Guitar'])
    live.setLoop(112, 120)
    live.wait(300)
    expect(changed()).toEqual([])
  })
  test('3: moving the guitar to 35R moves it in the picture, once the slider was still for a second', () => {
    const { live, hear, levelAt, picture, guitar } = play(how)
    hear(all)
    expect(levelAt('row 30, place 50')).toBe(-20)
    for (let i = 1; i <= 35; i += 1) {
      live.turn(guitar.pan, i / 50)
      live.wait(30)
    }
    live.wait(250)
    expect(picture('loop').moving).toEqual([guitar.id])
    expect(picture('loop').moving.map((id) => picture('loop').pan(id))).toEqual([expect.closeTo(35, 6)])
    // It takes no more than a clock to end the drag.
    live.wait(2200)
    expect(picture('loop').moving).toEqual([])
    expect([levelAt('row 30, place 50'), levelAt('row 30, place 85')]).toEqual(['silent', -20])
  })
  test('a pan that its automation moves is no drag, neither while playing nor by clicking around', () => {
    const { live, picture, guitar } = play(how)
    live.automate(guitar.pan, (beat) => Math.sin(beat))
    live.wait(1500)
    live.clickAt(9)
    live.wait(300)
    expect(picture().moving).toEqual([])
    live.play()
    live.wait(1000)
    expect(picture().moving).toEqual([])
    live.stop()
    live.turn(guitar.pan, 0.9)
    live.wait(300)
    expect(picture().moving).toEqual([guitar.id])
  })
  test('6: a track that is turned off leaves the picture, and comes back without a replay', () => {
    const { live, hear, levelAt, changed, guitar } = play(how)
    hear(all)
    live.turn(guitar.switch, 0)
    live.wait(300)
    expect(levelAt('row 30, place 50')).toBe('silent')
    live.turn(guitar.switch, 1)
    live.wait(300)
    expect(levelAt('row 30, place 50')).toBe(-20)
    expect(changed()).toEqual([])
  })
  test('7: the selected track is the one in Live, except for the Master and the tool', () => {
    const { live, picture, vocal, drums } = play(how)
    expect(picture().selected).toBe('none')
    for (const [one, expected] of [[vocal, vocal], [live.master, vocal], [live.toolTrack, vocal], [drums, drums]] as const) {
      live.select(one)
      live.wait(300)
      expect(picture().selected).toBe(expected.id)
    }
  })
  test('a track that was deleted and brought back is new: not heard, with its own sliders, and it can be selected', () => {
    const { live, hear, changed, levelAt, picture, guitar } = play(how)
    live.select(guitar)
    live.turn(guitar.pan, 0.7)
    live.wait(2000)
    hear(all, { guitar: { pan: 35 } })
    live.remove(guitar)
    live.wait(1000)
    expect(changed()).toEqual([])
    expect(levelAt('row 30, place 85')).toBe('silent')
    live.undo()
    live.wait(1000)
    live.select(guitar)
    live.wait(300)
    expect(changed()).toEqual(['Guitar'])
    expect(picture().selected).toBe(guitar.id)
    hear(all, { guitar: { pan: 35 } })
    expect(changed()).toEqual([])
    expect(levelAt('row 30, place 85')).toBe(-20)
  })
})
