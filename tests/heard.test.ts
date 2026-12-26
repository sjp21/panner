// What counts as heard: the state table in DESIGN.md, and what WALKTHROUGHS.md says about replays, solo and the lines.
// Everything goes in as messages and is judged by what core shows.
import * as fc from 'fast-check'
import { describe, expect, test } from 'vitest'
import { choose, look, start, type Look, type Model } from '../src/core/model'
import { differences, listed, lit, loop, measuredMessage, mixerMessage, send, type Knobs, type Stretch } from './song'

// Each one has a row to itself, so what is lit tells whose sound it is. The click is so loud that it is always 0 dB.
const rowOf = { click: 50, guitar: 30, drum: 20, synth: 25, reverb: 10, delay: 5 }
type Name = keyof typeof rowOf
type Part = { readonly edit?: number; readonly pass?: number; readonly from?: number; readonly to?: number; readonly soloed?: readonly string[]; readonly then?: readonly Knobs[] }

/** One message: a whole bar of a source, unless `part` says otherwise. `from` and `to` are beats within the bar. */
function play(id: Name, bar: number, energy: number, { from = 0, to = 4, then = [{}], ...part }: Part = {}) {
  const stretch: Stretch = { dots: [{ row: rowOf[id], step: 16, energy }], then }
  return { ...measuredMessage(id, bar, stretch), from: (bar - 1) * 4 + from, to: (bar - 1) * 4 + to, ...part }
}
const inDrums = [{}, { group: 'drums' }]
/** The drum group itself, which is heard only to learn what its effects do. */
const playDrums = (bar: number, part: Part = {}) => ({ ...play('drum', bar, 1, part), kind: 'group measured', group: 'drums' })
const click = (...bars: readonly number[]) => bars.map((bar) => play('click', bar, 1000))
const mixer = (of: string, knobs: Knobs = {}) => ({ kind: 'mixer moved', of, mixer: mixerMessage(knobs) })
const edited = (source: string, edit: number, bars: readonly number[] | 'all' = 'all') => ({ kind: 'edited', source, edit, bars })
const clock = (now: number) => ({ kind: 'clock', now })
const song = (more: object = {}) => ({ kind: 'song', end: 16, beatsPerBar: 4, tempo: 120, ...more })
const playback = (playing: boolean) => ({ kind: 'playback', playing, at: 0 })

const click_ = listed('click')
const guitar = listed('guitar', { feeds: ['reverb'] })
const drum = listed('drum', { groups: ['drums'], feeds: ['reverb'] })
const reverb = listed('reverb', { kind: 'return', feeds: ['delay'] })
const delay = listed('delay', { kind: 'return' })
const drums = { id: 'drums', label: 'Drums', color: 0 }
const sources = (list: readonly object[] = [click_, guitar, drum, reverb, delay], groups: readonly object[] = [drums]) => ({ kind: 'sources', list, groups })

/** A set with nothing heard yet. */
const set = send(start(), [clock(100), song(), sources(), ...['click', 'guitar', 'drum', 'reverb', 'delay', 'drums'].map((id) => mixer(id))])
/** Everything heard in these bars, each source at an energy of 10, which is 20 dB below the click. */
const everything = (...bars: readonly number[]) => bars.flatMap((bar) => [
  ...click(bar), play('guitar', bar, 10), play('drum', bar, 10, { then: inDrums }), play('reverb', bar, 10), play('delay', bar, 10), playDrums(bar),
])
/** How loud a source is in the picture, or that it is not there. All of them are at C. */
const level = (shown: Pick<Look, 'at'>, id: Name) => {
  const at = lit(shown).get(`row ${rowOf[id]}, place 50`)
  return at === undefined ? 'silent' : Math.round(at * 100) / 100
}

describe('only full bars count', () => {
  const heardGuitar = (messages: readonly unknown[]) => level(loop(send(set, [...click(1, 2), ...messages]), 1), 'guitar')
  test.each([
    { name: 'the whole bar in one go', take: [play('guitar', 1, 10)] },
    { name: 'in three stretches', take: [play('guitar', 1, 5, { to: 1 }), play('guitar', 1, 3, { from: 1, to: 3.5 }), play('guitar', 1, 2, { from: 3.5 })] },
    { name: 'after a false start', take: [play('guitar', 1, 7, { to: 2 }), play('guitar', 1, 10, { pass: 2 })] },
    { name: 'while something else is edited', take: [play('guitar', 1, 5, { to: 2 }), edited('drum', 1), play('guitar', 1, 5, { from: 2 })] },
    { name: 'while the tracks are put in another order', take: [play('guitar', 1, 5, { to: 2 }), sources([delay, reverb, drum, guitar, click_]), play('guitar', 1, 5, { from: 2 })] },
    { name: 'after a bar that was cut short', take: [play('guitar', 2, 7, { to: 2 }), play('guitar', 1, 10)] },
  ])('counts: $name', ({ take }) => {
    expect(heardGuitar(take)).toBe(-20)
  })
  test.each([
    { name: 'the start is missing', take: [play('guitar', 1, 10, { from: 0.01 })] },
    { name: 'the end is missing', take: [play('guitar', 1, 10, { to: 3.99 })] },
    { name: 'the middle is missing', take: [play('guitar', 1, 5, { to: 2 }), play('guitar', 1, 5, { from: 2.5 })] },
    { name: 'a stretch is there twice', take: [play('guitar', 1, 5, { to: 2 }), play('guitar', 1, 5, { from: 1.5 })] },
    { name: 'playback jumped halfway', take: [play('guitar', 1, 5, { to: 2 }), play('guitar', 1, 5, { from: 2, pass: 2 })] },
    { name: 'the guitar was edited halfway', take: [play('guitar', 1, 5, { to: 2 }), play('guitar', 1, 5, { from: 2, edit: 1 })] },
    { name: 'something was soloed at first', take: [play('guitar', 1, 5, { to: 2, soloed: ['drum'] }), play('guitar', 1, 5, { from: 2 })] },
    { name: 'the guitar itself was soloed at the end', take: [play('guitar', 1, 5, { to: 2 }), play('guitar', 1, 5, { from: 2, soloed: ['guitar'] })] },
    { name: 'the guitar was off at the end', take: [play('guitar', 1, 5, { to: 2 }), play('guitar', 1, 5, { from: 2, then: [{ on: false }] })] },
    { name: 'its group was off', take: [play('guitar', 1, 10, { then: [{}, { on: false }] })] },
  ])('does not count: $name', ({ take }) => {
    expect(heardGuitar(take)).toBe('silent')
    // And it leaves alone what was heard before.
    expect(heardGuitar([play('guitar', 1, 100), ...take.map((part) => ({ ...part, pass: part.pass + 5 }))])).toBe(-10)
  })
  test('a group takes the same care', () => {
    const changed = (take: readonly unknown[]) => loop(send(set, [...everything(1).slice(0, -1), ...take]), 1).changed
    expect(changed([playDrums(1, { to: 2 }), playDrums(1, { from: 2 })])).toEqual([])
    for (const part of [{ from: 1 }, { soloed: ['guitar'] }, { then: [{ on: false }] }]) expect(changed([playDrums(1, part)])).toEqual(['drums'])
  })
  test('the bar lines follow the time signature', () => {
    const waltz = send(set, [song({ beatsPerBar: 3 }), { ...play('click', 2, 1000), from: 3, to: 6 }])
    expect(look(waltz).shows).toMatchObject({ barsHeard: 1, barsTotal: 5 })
    expect(look(send(waltz, [{ ...play('click', 3, 1000), from: 8, to: 12 }])).shows).toMatchObject({ barsHeard: 1 })
  })
  test.each([
    { name: 'no time yet', before: [song(), sources(), mixer('click')] },
    { name: 'no bar lines yet', before: [clock(1), sources(), mixer('click')] },
    { name: 'a source nobody has listed', before: [clock(1), song(), sources([guitar, reverb, delay], [])] },
  ])('waits until it knows enough: $name', ({ before }) => {
    const early = send(start(), [...before, ...click(1)])
    expect(look(send(early, [clock(1), song(), sources(), mixer('click')])).oldest).toBe('nothing heard yet')
  })
  test('a source is left out until its sliders are known', () => {
    const early = send(start(), [clock(1), song(), sources(), mixer('click'), mixer('drum'), ...click(1), play('drum', 1, 10, { then: inDrums })])
    expect(level(loop(early, 1), 'drum')).toBe('silent')
    expect(level(loop(send(early, [mixer('drums', { faderDb: -10 })]), 1), 'drum')).toBe(-30)
  })
})

describe('edits', () => {
  const heard = send(set, everything(1, 2))
  test('the picture stays, and the line names the source while the section has an edited bar', () => {
    const trimmed = send(heard, [edited('guitar', 1, [2, 3])])
    expect(loop(trimmed, 1).changed).toEqual([])
    expect(loop(trimmed, 2).changed).toEqual(['guitar'])
    expect(loop(trimmed, 1, 4).changed).toEqual(['guitar'])
    expect(level(loop(trimmed, 2), 'guitar')).toBe(-20)
    const replayed = send(trimmed, [play('guitar', 2, 100, { edit: 1, pass: 2 })])
    expect(loop(replayed, 2).changed).toEqual([])
    expect(level(loop(replayed, 2), 'guitar')).toBe(-10)
  })
  test('a device added to a track or a group covers every bar', () => {
    const all = send(heard, [edited('drum', 1), edited('drums', 1)])
    for (const bar of [1, 2]) expect(loop(all, bar).changed).toEqual(['drum', 'drums'])
  })
  test('a take that started before the edit is thrown away', () => {
    const late = send(heard, [edited('guitar', 3, [1]), play('guitar', 1, 100, { edit: 2, pass: 2 })])
    expect(level(loop(late, 1), 'guitar')).toBe(-20)
    expect(loop(late, 1).changed).toEqual(['guitar'])
    // Numbers only go up, so an old one that comes in late changes nothing about that.
    expect(loop(send(late, [edited('guitar', 1, [2]), play('guitar', 1, 100, { edit: 2, pass: 2 })]), 1).changed).toEqual(['guitar'])
    // Even if the number was not raised.
    const halfway = send(heard, [play('guitar', 1, 50, { to: 2, pass: 2 }), edited('guitar', 0, [1]), play('guitar', 1, 50, { from: 2, pass: 2 })])
    expect(loop(halfway, 1).changed).toEqual(['guitar'])
  })
  test('a bar that others were heard in, but this one was not, is named too', () => {
    const recorded = send(heard, [sources([click_, guitar, drum, listed('synth'), reverb, delay]), mixer('synth')])
    expect(loop(recorded, 1).changed).toEqual(['synth'])
    expect(loop(recorded, 3).changed).toEqual([])
    expect(loop(send(recorded, [play('synth', 1, 10)]), 1).changed).toEqual([])
    expect(loop(send(recorded, [play('synth', 1, 10)]), 1, 2).changed).toEqual(['synth'])
  })
  test('a source that is off, or cannot be drawn, is not named', () => {
    const all = send(heard, [edited('guitar', 1), edited('drum', 1), edited('drums', 1)])
    expect(loop(send(all, [mixer('guitar', { on: false })]), 1).changed).toEqual(['drum', 'drums'])
    expect(loop(send(all, [mixer('drums', { on: false })]), 1).changed).toEqual(['guitar'])
    const split = send(all, [sources([click_, guitar, { ...drum, drawable: 'split pan' }, reverb, delay])])
    expect(loop(split, 1)).toMatchObject({ changed: ['guitar'], cannotShow: [{ source: 'drum', why: 'split pan' }] })
  })
  test('a group inside a group that is off is not named either', () => {
    const band = { id: 'band', label: 'Band', color: 0 }
    const nested = send(set, [
      sources([click_, listed('drum', { groups: ['drums', 'band'] })], [drums, band]), mixer('band', { on: false }), ...click(1),
    ])
    expect(loop(nested, 1).changed).toEqual([])
    expect(loop(send(nested, [mixer('band')]), 1).changed).toEqual(['drum', 'drums', 'band'])
    // The outer group can still be heard when only the inner one is off.
    expect(loop(send(nested, [mixer('band'), mixer('drums', { on: false })]), 1).changed).toEqual(['band'])
  })
  test('moving into or out of a group is an edit to that track in every bar', () => {
    const moved = send(heard, [sources([click_, { ...guitar, groups: ['drums'] }, { ...drum, groups: [] }, reverb, delay])])
    for (const bar of [1, 2]) expect(loop(moved, bar).changed).toEqual(['guitar', 'drum'])
    const inside = send(heard, [
      play('guitar', 1, 50, { to: 2, pass: 2 }), sources([click_, { ...guitar, groups: ['drums'] }, drum, reverb, delay]), play('guitar', 1, 50, { from: 2, pass: 2 }),
    ])
    expect(loop(inside, 1).changed).toEqual(['guitar'])
  })
  test('a new name, color or order is not an edit', () => {
    const renamed = send(heard, [sources([reverb, delay, drum, { ...guitar, label: 'Gtr', color: 5 }, click_], [{ ...drums, label: 'Kit' }])])
    expect(loop(renamed, 1, 2).changed).toEqual([])
    expect(differences(lit(loop(renamed, 1, 2)), lit(loop(heard, 1, 2)))).toEqual([])
  })
  test.each([{ tempo: 121 }, { beatsPerBar: 3 }])('a new tempo or time signature is an edit to everything in every bar: $tempo $beatsPerBar', (change) => {
    const all = ['click', 'guitar', 'drum', 'reverb', 'delay', 'drums']
    const other = send(heard, [song(change)])
    expect(look(other).changed).toEqual(all)
    expect(look(send(heard, [song({ end: 12 })])).changed).toEqual([])
    const replayed = send(heard, [song({ tempo: 121 }), ...everything(1)])
    expect([loop(replayed, 1).changed, loop(replayed, 2).changed]).toEqual([[], all])
    const halfway = send(heard, [play('guitar', 1, 50, { to: 2, pass: 2 }), song({ tempo: 121 }), play('guitar', 1, 50, { from: 2, pass: 2 })])
    expect(loop(halfway, 1).changed).toEqual(all)
  })
  test('something deleted is gone, and does not come back by itself', () => {
    const deleted = send(heard, [sources([click_, guitar, reverb, delay], [])])
    expect(level(loop(deleted, 1), 'drum')).toBe('silent')
    expect(loop(deleted, 1).changed).toEqual([])
    const again = send(deleted, [sources(), mixer('drum'), mixer('drums')])
    expect(level(loop(again, 1), 'drum')).toBe('silent')
    expect(loop(again, 1).changed).toEqual(['drum', 'drums'])
    const halfway = send(heard, [
      play('drum', 1, 5, { to: 2, pass: 2, then: inDrums }), sources([click_, guitar, reverb, delay], []), sources(), play('drum', 1, 5, { from: 2, pass: 2, then: inDrums }),
    ])
    expect(level(loop(halfway, 1), 'drum')).toBe('silent')
  })
})

describe('the reverb line', () => {
  const heard = send(set, everything(1, 2))
  const behind = (messages: readonly unknown[], bar = 1) => loop(send(heard, messages), bar).reverbBehind
  /** Everything in bar 1 again, after a stop. */
  const again = [playback(false), playback(true), ...everything(1).map((message) => ({ ...message, pass: 2 })), playback(false)]
  const without = (id: string) => sources([click_, guitar, drum, reverb, delay].filter((source) => source.id !== id))
  test.each([
    { name: 'nothing changed', messages: [], want: false },
    { name: 'a pan moves', messages: [mixer('guitar', { pan: 35 })], want: true },
    { name: 'a fader moves', messages: [mixer('guitar', { faderDb: -1 })], want: true },
    { name: 'a track is turned off', messages: [mixer('guitar', { on: false })], want: true },
    { name: 'a pan moves on a track that is off either way', messages: [mixer('guitar', { on: false }), ...again, mixer('guitar', { on: false, pan: 9 })], want: false },
    { name: 'the same values again', messages: [mixer('guitar')], want: false },
    { name: 'a track that feeds no return', messages: [mixer('click', { pan: 35 })], want: false },
    { name: 'a group with a track that feeds one', messages: [mixer('drums', { pan: 35 })], want: true },
    { name: 'a send', messages: [{ kind: 'send changed', from: 'guitar', to: 'reverb' }], want: true },
    { name: 'a return that feeds another return', messages: [mixer('reverb', { pan: 35 })], want: true },
    { name: 'a return that feeds nothing', messages: [mixer('delay', { pan: 35 })], want: false },
    { name: 'a track is deleted', messages: [without('guitar')], want: true },
    { name: 'a track that is off is deleted', messages: [mixer('guitar', { on: false }), ...again, without('guitar')], want: false },
    { name: 'an edit, which a replay of the track already covers', messages: [edited('guitar', 1)], want: false },
    { name: 'a pan moved by its automation', messages: [mixer('guitar', { panAutomation: 'active' }), ...again, mixer('guitar', { panAutomation: 'active', pan: 5 })], want: false },
    { name: 'a fader moved by its automation', messages: [mixer('guitar', { faderAutomation: 'active' }), ...again, mixer('guitar', { faderAutomation: 'active', faderDb: -5 })], want: false },
    { name: 'a pan taken over from its automation', messages: [mixer('guitar', { panAutomation: 'active' }), ...again, mixer('guitar', { panAutomation: 'overridden' })], want: true },
    { name: 'a pan by hand, on a track with an automated fader', messages: [mixer('guitar', { faderAutomation: 'active' }), ...again, mixer('guitar', { faderAutomation: 'active', pan: 5 })], want: true },
    { name: 'something nobody has listed', messages: [mixer('ghost'), mixer('ghost', { pan: 5 })], want: false },
  ])('$name: $want', ({ messages, want }) => {
    expect(behind(messages)).toBe(want)
  })

  test.each([
    { name: 'the reverb', change: { kind: 'send changed', from: 'guitar', to: 'reverb' }, want: [true, true] },
    { name: 'only the delay', change: { kind: 'send changed', from: 'guitar', to: 'delay' }, want: [false, true] },
    { name: 'only the delay, by a pan', change: mixer('reverb', { pan: 5 }), want: [false, true] },
  ])('is about the returns that hear the change: $name', ({ change, want }) => {
    // Only the reverb was heard in bar 1, and only the delay in bar 2.
    const model = send(set, [play('reverb', 1, 10), play('delay', 2, 10), change])
    expect([loop(model, 1).reverbBehind, loop(model, 2).reverbBehind]).toEqual(want)
  })

  const moved = mixer('guitar', { pan: 35 })
  const bothReturns = (part: Part = {}) => [play('reverb', 1, 10, { pass: 2, ...part }), play('delay', 1, 10, { pass: 2, ...part })]
  test('goes away once every return in the section has been replayed', () => {
    expect(behind([moved, playback(true), ...bothReturns()])).toBe(false)
    expect(behind([moved, playback(true), ...bothReturns()], 2)).toBe(true)
    // The delay is fed by the reverb, so it is behind too.
    expect(behind([moved, playback(true), play('reverb', 1, 10, { pass: 2 })])).toBe(true)
  })
  test('stays if the move came while the bar was playing', () => {
    expect(behind([playback(true), moved, ...bothReturns()])).toBe(true)
    expect(behind([playback(true), ...bothReturns({ to: 2 }), moved, ...bothReturns({ from: 2 })])).toBe(true)
    expect(behind([playback(true), moved, playback(true), ...bothReturns()])).toBe(true)
    // The next time around it is right.
    expect(behind([playback(true), moved, ...bothReturns(), ...bothReturns({ pass: 3 })])).toBe(false)
    expect(behind([playback(true), moved, playback(false), playback(true), ...bothReturns()])).toBe(false)
  })
  test('is only about returns that are in the picture', () => {
    expect(behind([moved, mixer('reverb', { on: false }), mixer('delay', { on: false })])).toBe(false)
    expect(behind([moved], 3)).toBe(false)
    const split = [click_, guitar, drum, { ...reverb, drawable: 'split pan' }, { ...delay, drawable: 'split pan' }]
    expect(behind([moved, sources(split)])).toBe(false)
  })
})

describe('the "played" line', () => {
  test('goes by the oldest bar in the section', () => {
    const heard = send(set, [clock(200), ...click(1), clock(300), ...click(2), play('guitar', 2, 10), clock(400)])
    expect([loop(heard, 1).oldest, loop(heard, 2).oldest, loop(heard, 1, 2).oldest, loop(heard, 3).oldest]).toEqual([200, 300, 200, 'nothing heard yet'])
    const replayed = send(heard, [play('click', 1, 1000, { pass: 2 })])
    expect(loop(replayed, 1, 2).oldest).toBe(300)
    // An edit does not make it any newer.
    expect(loop(send(heard, [clock(500), edited('click', 1)]), 1).oldest).toBe(200)
  })
  test('ignores what is not in the picture, unless everything is off', () => {
    const heard = send(set, [clock(200), ...click(1), clock(300), play('guitar', 1, 10), mixer('click', { on: false })])
    expect(loop(heard, 1).oldest).toBe(300)
    expect(loop(send(heard, [mixer('guitar', { on: false })]), 1).oldest).toBe(200)
    expect(loop(send(heard, [sources([{ ...click_, drawable: 'split pan' }, guitar, reverb, delay], [])]), 1).oldest).toBe(300)
  })
})

describe('sections', () => {
  const shown = (messages: readonly unknown[]) => look(send(start(), messages)).choices
  test('Whole song is chosen until Loop is, and both are always offered', () => {
    const model = send(set, [{ kind: 'loop brace', from: 4, to: 12 }])
    const wholeSong = { section: { kind: 'whole song' }, label: 'Whole song', from: 1, to: 4 }
    const brace = { section: { kind: 'loop' }, label: 'Loop', from: 2, to: 3 }
    expect(look(model).choices).toEqual({ chosen: wholeSong, wholeSong, loop: brace })
    expect(loop(model, 2, 3).choices).toEqual({ chosen: brace, wholeSong, loop: brace })
    expect(loop(model, 2, 3).shows).toEqual({ kind: 'average', of: brace, barsHeard: 0, barsTotal: 2 })
  })
  test('one bar each before Live has said anything', () => {
    expect(shown([])).toMatchObject({ wholeSong: { from: 1, to: 1 }, loop: { from: 1, to: 1 } })
    expect(shown([{ kind: 'loop brace', from: 4, to: 12 }])).toMatchObject({ loop: { from: 1, to: 1 } })
  })
  test.each([[0, 1], [1.9, 1], [16, 4], [17.9, 4], [18, 5]])('a song of %d beats ends at bar %d', (end, to) => {
    expect(shown([song({ end })]).wholeSong).toMatchObject({ from: 1, to })
  })
  test.each([
    { brace: [0, 4], bars: [1, 1] },
    { brace: [1.9, 9.9], bars: [1, 2] },
    { brace: [2, 10], bars: [2, 3] },
    // Too short to reach from one bar line to the next: the bar its middle is in.
    { brace: [5, 5.5], bars: [2, 2] },
    { brace: [6.5, 7.5], bars: [2, 2] },
    { brace: [7, 9], bars: [3, 3] },
    { brace: [0, 0.1], bars: [1, 1] },
  ])('a loop from beat $brace covers bars $bars', ({ brace: [from, to], bars: [first, last] }) => {
    expect(shown([song(), { kind: 'loop brace', from, to }]).loop).toMatchObject({ from: first, to: last })
  })
  test('Loop follows the brace', () => {
    const model = choose(send(set, [...click(1), play('click', 2, 100), { kind: 'loop brace', from: 0, to: 4 }]), { kind: 'loop' })
    expect(level(look(model), 'click')).toBe(0)
    expect(level(look(send(model, [{ kind: 'loop brace', from: 4, to: 8 }])), 'click')).toBe(-10)
    expect(level(look(choose(model, { kind: 'whole song' })), 'click')).toBeCloseTo(-2.6, 2)
  })
  test('counts the bars that anything was heard in', () => {
    const heard = send(set, [...click(1, 2), play('guitar', 2, 10), play('guitar', 4, 10)])
    expect(look(heard).shows).toMatchObject({ kind: 'average', barsHeard: 3, barsTotal: 4 })
    expect(loop(heard, 3, 4).shows).toMatchObject({ barsHeard: 1, barsTotal: 2 })
    const split = send(heard, [sources([click_, { ...guitar, drawable: 'split pan' }, reverb, delay], [])])
    expect(look(split).shows).toMatchObject({ barsHeard: 2 })
  })
})

test('a bar heard in many stretches with the same sliders is kept as one', () => {
  // The guitar's fader moved once, so two are left.
  const stretch = (i: number) => play('guitar', 1, 10, { from: i / 2, to: (i + 1) / 2, then: [{ faderDb: i < 3 ? 0 : -3 }] })
  const { known: { ofSources: { bars } } } = send(set, Array.from({ length: 8 }, (_, i) => stretch(i)))
  const kept = [...bars.values()].flatMap((heard) => [...heard.values()]).map(({ bar }) => bar.pieces.length)
  expect(kept).toEqual([2])
})

test('while a slider keeps moving, everything else is added up only once', () => {
  const heard = send(set, everything(1))
  const first = send(heard, [mixer('guitar', { pan: 1 })])
  const same = [mixer('guitar', { pan: 2 }), clock(300), playback(true), play('guitar', 2, 10, { to: 2 }), mixer('guitar', { pan: 3 })]
  expect(send(first, same).still).toBe(first.still)
  // Anything that changes the rest means adding it up again.
  for (const other of [mixer('drum'), play('guitar', 2, 10), sources(), song({ end: 12 }), { kind: 'loop brace', from: 0, to: 4 }]) {
    expect(send(first, [other]).still).not.toBe(first.still)
  }
})

// From here on: random orders of everything the state table lists.
const names = ['guitar', 'drum', 'reverb', 'drums'] as const
type Thing = (typeof names)[number]
const thing = fc.constantFrom(...names)
const bar = fc.integer({ min: 1, max: 3 })
const amount = fc.integer({ min: 1, max: 900 })
const step = fc.oneof(
  { weight: 5, arbitrary: fc.record({ do: fc.constant('play'), what: thing, bar, amount, stretches: fc.integer({ min: 1, max: 3 }) }) },
  { weight: 5, arbitrary: fc.record({ do: fc.constant('play badly'), what: thing, bar, amount, how: fc.constantFrom('first half', 'second half', 'jump', 'solo', 'off', 'edit', 'late') }) },
  { weight: 3, arbitrary: fc.record({ do: fc.constant('edit'), what: thing, bars: fc.oneof(fc.constant('all' as const), fc.uniqueArray(bar)) }) },
  { weight: 2, arbitrary: fc.record({ do: fc.constant('turn'), what: thing, on: fc.boolean() }) },
  { weight: 2, arbitrary: fc.record({ do: fc.constant('fader'), what: thing, faderDb: fc.constantFrom(-6, -3, 0) }) },
  { weight: 1, arbitrary: fc.record({ do: fc.constant('delete and bring back'), what: fc.constantFrom('guitar', 'drum') }) },
  { weight: 1, arbitrary: fc.record({ do: fc.constant('regroup'), what: fc.constant('guitar') }) },
  { weight: 1, arbitrary: fc.record({ do: fc.constant('rename'), what: thing }) },
  { weight: 1, arbitrary: fc.record({ do: fc.constant('tempo') }) },
)
type Step = typeof step extends fc.Arbitrary<infer S> ? S : never
type Expected = { readonly state: 'heard' | 'edited'; readonly amount: number; readonly at: number }

/** Plays the part of Live, and keeps its own record of what the table says should come of it. */
function script(steps: readonly Step[]) {
  const table = new Map<Thing, Map<number, Expected>>(names.map((name) => [name, new Map()]))
  const knobs = new Map<Thing, { on: boolean; faderDb: number }>(names.map((name) => [name, { on: true, faderDb: 0 }]))
  const messages: object[][] = []
  let [edit, pass, now, tempo, label, grouped] = [0, 1, 1000, 120, 0, false]
  const list = () => [click_, { ...guitar, label: `${label}`, groups: grouped ? ['drums'] : [] }, drum, reverb, delay]
  const markEdited = (what: Thing, bars: readonly number[] | 'all') => {
    const heard = table.get(what)
    for (const [bar, was] of heard ?? []) if (bars === 'all' || bars.includes(bar)) heard?.set(bar, { ...was, state: 'edited' })
  }
  const part = (what: Thing, bar: number, energy: number, more: Part) =>
    what === 'drums' ? playDrums(bar, { edit, pass, ...more }) : play(what, bar, energy, { edit, pass, ...more })

  for (const step of steps) {
    now += 10
    pass += 1
    const sent: object[] = [clock(now), playback(step.do.startsWith('play'))]
    switch (step.do) {
      case 'play': {
        const { what, bar, amount, stretches } = step
        for (let i = 0; i < stretches; i++) sent.push(part(what, bar, amount / stretches, { from: (4 * i) / stretches, to: (4 * (i + 1)) / stretches }))
        table.get(what)?.set(bar, { state: 'heard', amount, at: now })
        break
      }
      case 'play badly': {
        const { what, bar, amount, how } = step
        const first = (more: Part = {}) => part(what, bar, amount, { to: 2, ...more })
        const second = (more: Part = {}) => part(what, bar, amount, { from: 2, ...more })
        if (how === 'first half') sent.push(first())
        if (how === 'second half') sent.push(second())
        if (how === 'jump') sent.push(first(), second({ pass: ++pass }))
        if (how === 'solo') sent.push(first(), second({ soloed: ['guitar'] }))
        if (how === 'off') sent.push(first({ then: [{ on: false }] }), second())
        if (how === 'edit') {
          sent.push(first(), edited(what, ++edit, [bar]), second())
          markEdited(what, [bar])
        }
        if (how === 'late') {
          sent.push(edited(what, ++edit, []), part(what, bar, amount, { edit: edit - 1 }))
        }
        break
      }
      case 'edit':
        sent.push(edited(step.what, ++edit, step.bars))
        markEdited(step.what, step.bars)
        break
      case 'turn':
      case 'fader': {
        const { what } = step
        const was = knobs.get(what) ?? { on: true, faderDb: 0 }
        const next = step.do === 'turn' ? { ...was, on: step.on } : { ...was, faderDb: step.faderDb }
        knobs.set(what, next)
        sent.push(mixer(what, next))
        break
      }
      case 'delete and bring back':
        sent.push(sources(list().filter(({ id }) => id !== step.what)), sources(list()), mixer(step.what, knobs.get(step.what)))
        table.get(step.what)?.clear()
        break
      case 'regroup':
        grouped = !grouped
        sent.push(sources(list()))
        markEdited(step.what, 'all')
        break
      case 'rename':
        label++
        sent.push(sources(list().reverse()))
        break
      case 'tempo':
        sent.push(song({ tempo: ++tempo }))
        for (const name of names) markEdited(name, 'all')
    }
    messages.push([...sent, playback(false)])
  }
  return { messages, table, knobs, grouped, tempoChanged: tempo > 120 }
}

/** The click is heard in all three bars, long before anything else, and the delay never. */
const before = send(set, [mixer('delay', { on: false }), clock(500), ...click(1, 2, 3)])
const steps = fc.array(step, { minLength: 1, maxLength: 25 })
const everyBar = (model: Model) => [1, 2, 3].map((bar) => loop(model, bar))

test('rules 1, 9 and 18: any order of playing, editing and moving gives what the state table says', async () => {
  await fc.assert(fc.property(steps, (steps) => {
    const { messages, table, knobs, grouped, tempoChanged } = script(steps)
    const model = send(before, messages.flat())
    const shown = everyBar(model)
    shown.forEach((picture, i) => {
      const bar = i + 1
      const isOn = (name: Thing) => {
        const groupOn = name === 'drum' || (name === 'guitar' && grouped) ? knobs.get('drums')?.on : true
        return knobs.get(name)?.on === true && groupOn === true
      }
      // The line names what was edited since, and what is still unheard. The click was heard in every bar.
      const line = names.filter((name) => isOn(name) && table.get(name)?.get(bar)?.state !== 'heard')
      expect([...picture.changed].sort()).toEqual([...line, ...(tempoChanged ? ['click'] : [])].sort())
      // The picture has the last good take of each, once, whether edited since or not.
      const want = new Map([[`row ${rowOf.click}, place 50`, 0]])
      for (const name of ['guitar', 'drum', 'reverb'] as const) {
        const heard = table.get(name)?.get(bar)
        const group = name === 'drum' || (name === 'guitar' && grouped) ? (knobs.get('drums')?.faderDb ?? NaN) : 0
        if (heard && isOn(name)) want.set(`row ${rowOf[name]}, place 50`, 10 * Math.log10(heard.amount / 1000) + (knobs.get(name)?.faderDb ?? NaN) + group)
      }
      expect(differences(lit(picture), want)).toEqual([])
      expect(picture.oldest).toBe(500)
      // With the click off, the oldest of the others. With everything off, it is the click again.
      const times = (['guitar', 'drum', 'reverb'] as const).filter(isOn).flatMap((name) => table.get(name)?.get(bar)?.at ?? [])
      expect(loop(send(model, [mixer('click', { on: false })]), bar).oldest).toBe(times.length > 0 ? Math.min(...times) : 500)
    })
  }))
})

test('rule 16: a solo never changes the picture or the lines', async () => {
  const solo = fc.record({ after: fc.nat(), what: thing, bar, amount })
  await fc.assert(fc.property(steps, fc.array(solo, { minLength: 1, maxLength: 5 }), (steps, solos) => {
    const { messages } = script(steps)
    const withSolos = messages.flatMap((sent, i) => [
      ...sent,
      // The solo plays through whole bars, of every source. Its edit number is high, so only the solo can be why it does not count.
      ...solos.filter(({ after }) => after % messages.length === i).flatMap(({ what, bar, amount }) => [
        playback(true),
        ...[...everything(bar), play('guitar', bar, amount), play('reverb', bar, amount)].map((heard) => ({ ...heard, pass: 1e6 + i, edit: 1e6, soloed: [what] })),
        playback(false),
      ]),
    ])
    const [plain, soloed] = [messages.flat(), withSolos].map((all) => everyBar(send(before, all)))
    if (!plain || !soloed) throw new Error('nothing to test')
    plain.forEach((picture, i) => {
      const other = soloed[i]
      if (!other) throw new Error('nothing to test')
      expect(level(picture, 'click')).toBe(0)
      expect(differences(lit(other), lit(picture))).toEqual([])
      expect([other.changed, other.reverbBehind, other.oldest]).toEqual([picture.changed, picture.reverbBehind, picture.oldest])
    })
  }))
})

test('looking often gives the same picture as looking once', async () => {
  // core keeps the sum of what is not moving, so this is where a sum kept for too long would show.
  await fc.assert(fc.property(steps, (steps) => {
    const { messages } = script(steps)
    const often = messages.flat().reduce((model: Model, message) => {
      const next = send(model, [message])
      look(next)
      return next
    }, before)
    const once = send(before, messages.flat())
    expect(level(look(once), 'click')).toBeGreaterThanOrEqual(0)
    expect(differences(lit(look(often)), lit(look(once)))).toEqual([])
  }))
})
