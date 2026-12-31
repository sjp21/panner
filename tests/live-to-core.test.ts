import { describe, expect, test } from 'vitest'
import { manners, open } from './following'
import type { Manners, PretendLive } from './pretend-live'
import { lit, measuredMessage, type Knobs, type Stretch } from './song'

const chorusBars = [29, 30, 31, 32, 33, 34, 35, 36]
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

function play(how: Manners) {
  const world = open(how, (live) => {
    const set = chorus(live)
    live.turn(set.drums.switch, 0)
    return set
  })
  const { live } = world
  let pass = 0
  const madeUp = (name: Name, bar: number, knobs: Knobs = {}) => {
    const energy = name === 'click' ? 1000 : 10
    const { id } = world[name]
    const edit = Math.max(0, ...world.sent.flatMap(({ message }) => (message.kind === 'edited' && message.source === id ? [message.edit] : [])))
    const stretch: Stretch = { dots: [{ row: rowOf[name], step: 16, energy }], then: [knobs] }
    return { ...measuredMessage(id, bar, stretch), edit, pass }
  }
  const hear = (bars: readonly number[], knobs: Partial<Record<Name, Knobs>> = {}) => {
    const names = ['click', 'guitar', 'vocal'] as const
    pass += 1
    live.play()
    live.wait(300)
    world.toCore(bars.flatMap((bar) => names.map((name) => madeUp(name, bar, knobs[name]))))
    live.stop()
    live.wait(2000)
  }
  const changedSincePlayed = () => world.picture('loop').changed.map((id) => world.picture('loop').label(id))
  const levelAt = (spot: string) => {
    const level = lit(world.picture('loop')).get(spot)
    return level === undefined ? 'silent' : Math.round(level * 10) / 10
  }
  return { ...world, hear, changed: changedSincePlayed, levelAt }
}

describe.each(manners)('first reports $first', (how) => {
  test('1 and 8: an empty picture, the whole song up to the last clip, and the loop', () => {
    const { picture, live } = play(how)
    expect(picture()).toMatchObject({ oldest: 'nothing heard yet', changed: [], choices: { wholeSong: { from: 1, to: 40 }, loop: { from: 29, to: 36 } } })
    live.setLoop(8, 16)
    live.wait(300)
    expect(picture().choices.loop).toMatchObject({ from: 3, to: 4 })
  })
  test('4: trimming a clip in bar 31 names the vocal, if bar 31 is in the section, until it is replayed', () => {
    const { live, hear, changed, words, picture } = play(how)
    hear(chorusBars)
    expect(changed()).toEqual([])
    live.click(words)
    live.wait(1000)
    expect(changed()).toEqual([])
    live.trim(words, { end: 122 })
    live.wait(2000)
    expect(changed()).toEqual(['Vocal'])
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
  test('3: moving the guitar to 35R moves it in the picture, once the slider was still for a second', () => {
    const { live, hear, levelAt, picture, guitar } = play(how)
    hear(chorusBars)
    expect(levelAt('row 30, place 50')).toBe(-20)
    for (let i = 1; i <= 35; i += 1) {
      live.turn(guitar.pan, i / 50)
      live.wait(30)
    }
    live.wait(250)
    expect(picture('loop').moving).toEqual([guitar.id])
    expect(picture('loop').moving.map((id) => picture('loop').pan(id))).toEqual([expect.closeTo(35, 6)])
    const untilTheClockEndsTheDrag = 2200
    live.wait(untilTheClockEndsTheDrag)
    expect(picture('loop').moving).toEqual([])
    expect([levelAt('row 30, place 50'), levelAt('row 30, place 85')]).toEqual(['silent', -20])
  })
  test('a track that was deleted and brought back is new: not heard, with its own sliders, and it can be selected', () => {
    const { live, hear, changed, levelAt, picture, guitar } = play(how)
    live.select(guitar)
    live.turn(guitar.pan, 0.7)
    live.wait(2000)
    hear(chorusBars, { guitar: { pan: 35 } })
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
    hear(chorusBars, { guitar: { pan: 35 } })
    expect(changed()).toEqual([])
    expect(levelAt('row 30, place 85')).toBe(-20)
  })
})
