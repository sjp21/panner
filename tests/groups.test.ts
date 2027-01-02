// What a group's effects do, groups inside groups, and a group's own sound: DESIGN.md decision 22, INVARIANTS.md rules 19 and 20.
// The answers are worked out by hand from those. The click is at 1000, so an energy of 1000 is 0 dB and 10 is -20.
import * as fc from 'fast-check'
import { describe, expect, test } from 'vitest'
import { inLufs, look, start, type Model } from '../src/core'
import { click, click_, clock, edited, mixer, named, playback, song } from './messages'
import { saturated } from './saturated-audio'
import { differences, listed, lit, loop, measuredMessage, nearby, send, type Dot, type Knobs } from './song'

const at = (row: number, energy: number, step = 16): Dot => ({ row, step, energy })
type Part = { readonly bar?: number; readonly pass?: number; readonly from?: number; readonly to?: number; readonly edit?: number; readonly beganBeforeChange?: boolean }
const message = (id: string, dots: readonly Dot[], then: readonly Knobs[], { bar = 1, from = 0, to = 4, ...part }: Part) =>
  ({ ...measuredMessage(id, bar, { dots, then }), from: (bar - 1) * 4 + from, to: (bar - 1) * 4 + to, ...part })
const inBus = [{}, { group: 'bus' }]
/** A track in the group. */
const track = (id: string, dots: readonly Dot[], part: Part = {}, then: readonly Knobs[] = inBus) => message(id, dots, then, part)
/** The group, heard after its effects. */
const bus = (dots: readonly Dot[], part: Part = {}, then: readonly Knobs[] = [{}]) => ({ ...message('bus', dots, then, part), kind: 'group measured', group: 'bus' })
const sources = (tracks: readonly { readonly id: string }[], groups: readonly string[] = ['bus']) =>
  ({ kind: 'sources', list: [click_, ...tracks], groups: groups.map((id) => ({ id, label: id, color: 0 })) })

const kick = listed('kick', { groups: ['bus'] })
const hat = listed('hat', { groups: ['bus'] })
/** A kick and a hat in one group, with nothing heard yet but the click, in four bars. */
const set = send(start(), [
  clock(100), song(), sources([kick, hat]), ...['click', 'kick', 'hat', 'bus'].map((id) => mixer(id)), playback(true), ...click(1, 2, 3, 4),
])
/** Changes made while the song stands still. */
const stopped = (...changes: readonly unknown[]) => [playback(false), ...changes, playback(true)]
const shown = (model: Model, bar = 1) => {
  const spots = lit(loop(model, bar))
  expect(spots.get('row 50, place 50')).toBe(0)
  for (const spot of nearby(new Map([['row 50, place 50', 0]])).keys()) spots.delete(spot)
  return spots
}
/** Compares the picture with energies, by row and single place. */
function expectEnergies(model: Model, want: readonly (readonly [row: number, place: number, energy: number])[], bar = 1) {
  expect(differences(shown(model, bar), nearby(new Map(want.map(([row, place, energy]) => [`row ${row}, place ${place}`, 10 * Math.log10(energy / 1000)]))))).toEqual([])
}
/** Hard left leaves nothing on the right, and doubles what was on the left. */
const aside = { pan: -50 }

describe('what the effects do to the tracks', () => {
  test('an EQ turns each track down or up, at its own frequencies', () => {
    const heard = send(set, [track('kick', [at(10, 100)]), track('hat', [at(40, 20)]), bus([at(10, 25), at(40, 80)])])
    expectEnergies(heard, [[10, 50, 25], [40, 50, 80]])
    // The picture follows the tracks from here, with the same EQ.
    expectEnergies(send(heard, [mixer('hat', { faderDb: -10 })]), [[10, 50, 25], [40, 50, 8]])
    expectEnergies(send(heard, [mixer('hat', { on: false })]), [[10, 50, 25]])
  })
  test('tracks that share a frequency are turned up or down together', () => {
    const heard = send(set, [track('kick', [at(20, 30)]), track('hat', [at(20, 10)]), bus([at(20, 20)]), mixer('hat', { on: false })])
    expectEnergies(heard, [[20, 50, 15]])
  })
  test('each bar has its own', () => {
    const heard = send(set, [track('kick', [at(10, 100)]), track('hat', []), bus([at(10, 50)]), track('kick', [at(10, 100)], { bar: 2 }), track('hat', [], { bar: 2 }), bus([at(10, 10)], { bar: 2 })])
    expectEnergies(heard, [[10, 50, 50]])
    expectEnergies(heard, [[10, 50, 10]], 2)
  })
  test('while the group was not heard, its tracks show as they are', () => {
    expectEnergies(send(set, [track('kick', [at(10, 100)]), track('hat', [])]), [[10, 50, 100]])
  })
  test('boosts stop at 12 dB, and the rest is the own sound of the group', () => {
    const heard = send(set, [track('kick', [at(10, 1)]), track('hat', []), bus([at(10, 100)])])
    expectEnergies(heard, [[10, 50, 100]])
    // Moving the kick away shows how much of it is the kick: 12 dB more than 1 is 15.85.
    const twelveDb = 10 ** 1.2
    expectEnergies(send(heard, [mixer('kick', { faderDb: -10 })]), [[10, 50, 100 - twelveDb * 0.9]])
    // Just under the limit, all of it is the kick.
    expectEnergies(send(set, [track('kick', [at(10, 1)]), track('hat', []), bus([at(10, 15.8)]), mixer('kick', { faderDb: -10 })]), [[10, 50, 1.58]])
  })
  test('a track is not turned up where the tracks together had no real sound, 40 dB below their loudest row', () => {
    const quiet = (energy: number) =>
      send(set, [track('kick', [at(10, 100), at(40, energy)]), track('hat', []), bus([at(10, 100), at(40, energy * 4)]), mixer('kick', { faderDb: -10 })])
    // At 39.9 dB below it counts, so all four times as much is the kick. At 40.1 dB below, only the first is.
    expectEnergies(quiet(0.01023), [[10, 50, 10], [40, 50, 0.004092]])
    expectEnergies(quiet(0.00977), [[10, 50, 10], [40, 50, 0.000977 + 0.02931]])
  })
  test('real sound is what the tracks have together', () => {
    const heard = send(set, [track('kick', [at(10, 100), at(40, 0.006)]), track('hat', [at(40, 0.006)]), bus([at(10, 100), at(40, 0.048)]), mixer('kick', { on: false })])
    expectEnergies(heard, [[40, 50, 0.024]])
  })
  describe('real sound is judged by all the tracks in the group together', () => {
    const snare = listed('snare', { groups: ['bus'] })
    const three = send(set, [sources([kick, hat, snare]), mixer('snare')])
    const quieter = mixer('kick', { faderDb: -10 })
    const parts = { loud: track('snare', [at(10, 100)]), quiet: track('kick', [at(40, 0.001)]), other: track('hat', [at(20, 0.001)]) }
    const orders = [['loud', 'quiet', 'other'], ['quiet', 'loud', 'other'], ['quiet', 'other', 'loud']] as const

    test.each(orders)('the kick is 50 dB below the snare, so it is not turned up: %s, %s, %s', (...order) => {
      const played = order.map((name) => parts[name])
      const heard = send(three, [sources(played.map(({ source }) => listed(source, { groups: ['bus'] }))), ...played, bus([at(10, 100), at(20, 0.001), at(40, 0.02)]), quieter])
      expectEnergies(heard, [[10, 50, 100], [20, 50, 0.001], [40, 50, 0.0001 + 0.019]])
    })
    test('two equally loud tracks set the bar 3 dB higher than one of them', () => {
      const heard = send(set, [track('kick', [at(10, 100), at(40, 0.015)]), track('hat', [at(10, 100)]), bus([at(10, 200), at(40, 0.3)]), quieter])
      expectEnergies(heard, [[10, 50, 110], [40, 50, 0.0015 + 0.285]])
    })
    test('the bar goes by the loudest row, not by all rows added up', () => {
      const heard = send(set, [track('kick', [at(10, 100), at(20, 100), at(40, 0.015)]), track('hat', []), bus([at(10, 100), at(20, 100), at(40, 0.3)]), quieter])
      expectEnergies(heard, [[10, 50, 10], [20, 50, 10], [40, 50, 0.3 - 0.9 * 0.015 * 10 ** 1.2]])
    })
    test('the bar goes by what went in, not by what came out', () => {
      const heard = send(set, [track('kick', [at(10, 1), at(40, 0.0015)]), track('hat', []), bus([at(10, 15.8), at(40, 0.0015 * 20)]), quieter])
      expectEnergies(heard, [[10, 50, 1.58], [40, 50, 0.03 - 0.9 * 0.0015 * 10 ** 1.2]])
    })
    test('a quiet track is not real sound because it is the loudest thing in its own track', () => {
      const heard = send(set, [track('kick', [at(41, 0.001)]), track('hat', [at(10, 100)]), bus([at(10, 100), at(41, 0.02)]), quieter])
      expectEnergies(heard, [[10, 50, 100], [41, 50, 0.0001 + 0.019]])
    })
    test('real sound in the row beside it does not make a quiet row real', () => {
      const heard = send(set, [track('kick', [at(10, 100), at(39, 1), at(40, 0.001), at(41, 1)]), track('hat', []), bus([at(10, 100), at(39, 1), at(40, 0.02), at(41, 1)]), quieter])
      expectEnergies(heard, [[10, 50, 10], [39, 50, 0.1], [40, 50, 0.0001 + 0.019], [41, 50, 0.1]])
    })
  })
  test('turning down counts in full, also where there was no real sound', () => {
    const heard = send(set, [track('kick', [at(10, 100), at(40, 0.001)]), track('hat', [at(45, 50)]), bus([at(10, 100), at(40, 0.00025)])])
    expectEnergies(heard, [[10, 50, 100], [40, 50, 0.00025]])
  })
  test('compares with the sliders as they were, not as they are', () => {
    // The kick was at -10 dB and hard left, which doubles a sound on the left. The group changed nothing.
    const then = [{ faderDb: -10, pan: -50 }, { group: 'bus', faderDb: -3, pan: 20 }]
    const heard = send(set, [track('kick', [at(10, 100, 0)], {}, then), track('hat', []), bus([at(10, 20, 0)], {}, [{ faderDb: -3, pan: 20 }])])
    expectEnergies(heard, [[10, 0, 100]])
  })
  test('counts every stretch of a bar', () => {
    const moving = { faderAutomation: 'active' } as const
    const heard = send(set, [
      ...stopped(mixer('kick', moving)), track('kick', [at(10, 40)], { to: 1 }, [moving, { group: 'bus' }]), track('kick', [at(10, 60)], { from: 1 }, [{ ...moving, faderDb: -10 }, { group: 'bus' }]), track('hat', []),
      bus([at(10, 20)], { to: 3 }), bus([at(10, 3)], { from: 3 }),
    ])
    // 40 and 6 went in and 23 came out, so half. The automation does the same again.
    expectEnergies(heard, [[10, 50, 23]])
  })
})

describe("a group's own sound", () => {
  test('sits where the group was heard at that frequency', () => {
    const heard = send(set, [track('kick', [at(10, 100)]), track('hat', []), bus([at(10, 100), at(30, 1, 8), at(30, 3, 24)])])
    expectEnergies(heard, [[10, 50, 100], [30, 25, 1], [30, 75, 3]])
  })
  test("goes through the group's pan and fader, and leaves with the group", () => {
    const heard = send(set, [track('kick', [at(10, 100)]), track('hat', []), bus([at(10, 100), at(30, 5, 0)])])
    // Hard left doubles what is on the left, and also what is at C.
    expectEnergies(send(heard, [mixer('bus', { ...aside, faderDb: -10 })]), [[10, 0, 10], [30, 0, 1]])
    expectEnergies(send(heard, [mixer('bus', { on: false })]), [])
  })
  test('uses the fader as it was then if that is automated', () => {
    const quiet = [{ faderDb: -10 }]
    const heard = send(set, [
      track('kick', []), track('hat', []), bus([at(30, 10)], { to: 2 }), bus([at(30, 10)], { from: 2 }, quiet), mixer('bus', { faderAutomation: 'active' }),
    ])
    expectEnergies(heard, [[30, 50, 11]])
  })
  test('is gone while everything in the group is off, and back once something is on', () => {
    const heard = send(set, [track('kick', []), track('hat', []), bus([at(30, 5)])])
    const oneOn = send(heard, [mixer('kick', { on: false })])
    const none = send(oneOn, [mixer('hat', { on: false })])
    for (const [model, energies] of [[oneOn, [[30, 50, 5]]], [none, []], [send(none, [mixer('hat')]), [[30, 50, 5]]]] as const) {
      expectEnergies(model, energies)
      // Also after core has already added everything up once for this slider.
      expectEnergies(send(model, [mixer('hat', { faderDb: -3, on: model !== none })]), energies)
    }
  })
  test('goes by its loudest bar, and its LUFS by all the bars the group was heard in', () => {
    const heard = send(set, [
      track('kick', []), track('hat', []), bus([at(30, 10)]), track('kick', [], { bar: 2 }), track('hat', [], { bar: 2 }), bus([], { bar: 2 }),
    ])
    const lufs = (to: number) => { const found = loop(heard, 1, to).track(named('bus')); return found === 'not heard' || found.loudness === 'silent' ? NaN : inLufs(found.loudness) }
    // Bar 2 is silent, so that is half the energy. Bar 3 was not heard, so it does not count.
    for (const to of [2, 3]) {
      expect(lit(loop(heard, 1, to)).get('row 30, place 50')).toBeCloseTo(-20, 5)
      expect(lufs(to) - lufs(1)).toBeCloseTo(-3.01, 2)
    }
  })
  test('counts for zero dB', () => {
    const heard = send(set, [track('kick', []), track('hat', []), bus([at(30, 10_000)])])
    expect(lit(loop(heard, 1)).get('row 50, place 50')).toBeCloseTo(-10, 5)
    expect(lit(loop(heard, 2)).get('row 50, place 50')).toBeCloseTo(-10, 5)
  })
  test('is not drawn when nothing in the group can be', () => {
    const split = [kick, hat].map((source) => ({ ...source, drawable: 'split pan' }))
    expectEnergies(send(set, [sources(split), track('kick', []), track('hat', []), bus([at(30, 5)])]), [])
  })
})

describe('groups inside groups', () => {
  const drums = [{}, { group: 'drums' }, { group: 'bus' }]
  const snare = listed('snare', { groups: ['drums', 'bus'] })
  const nested = send(set, stopped(sources([snare, hat], ['bus', 'drums']), mixer('snare'), mixer('drums')))
  const playDrums = (dots: readonly Dot[], part: Part = {}, then: readonly Knobs[] = inBus) =>
    ({ ...message('drums', dots, then, part), kind: 'group measured', group: 'drums' })
  test('each does its part', () => {
    const heard = send(nested, [
      ...stopped(mixer('drums', { faderDb: -10 })),
      // The snare is halved by the inner effects, turned down 10 dB by the inner fader, and halved again.
      track('snare', [at(20, 100)], {}, [{}, { group: 'drums', faderDb: -10 }, { group: 'bus' }]), track('hat', [at(40, 10)]),
      playDrums([at(20, 50)], {}, [{ faderDb: -10 }, { group: 'bus' }]), bus([at(20, 2.5), at(40, 20)]),
    ])
    expectEnergies(heard, [[20, 50, 2.5], [40, 50, 20]])
    expectEnergies(send(heard, [mixer('drums')]), [[20, 50, 25], [40, 50, 20]])
  })
  test("the inner group's own sound goes through the outer effects", () => {
    const heard = send(nested, [track('snare', [at(20, 100)], {}, drums), track('hat', []), playDrums([at(20, 100), at(30, 8)]), bus([at(20, 100), at(30, 2)])])
    expectEnergies(heard, [[20, 50, 100], [30, 50, 2]])
  })
  test("only tracks are real sound, so the outer effects do not turn the inner group's own sound up", () => {
    const heard = send(nested, [track('snare', [at(20, 100)], {}, drums), track('hat', []), playDrums([at(20, 100), at(30, 8)]), bus([at(20, 100), at(30, 24)])])
    expectEnergies(heard, [[20, 50, 100], [30, 50, 24]])
    // 8 belongs to the inner group and 16 to the outer.
    expectEnergies(send(heard, [mixer('drums', { faderDb: -10 })]), [[20, 50, 10], [30, 50, 16.8]])
  })
  test("the inner group's own sound does not set the bar for real sound", () => {
    const inner = [at(20, 10), at(30, 100), at(40, 0.0015)]
    const heard = send(nested, [
      track('snare', [at(20, 10), at(40, 0.0015)], {}, drums), track('hat', []), playDrums(inner), bus([at(20, 10), at(30, 100), at(40, 0.03)]), mixer('snare', { faderDb: -10 }),
    ])
    expectEnergies(heard, [[20, 50, 1], [30, 50, 100], [40, 50, 0.03 - 0.9 * 0.0015 * 10 ** 1.2]])
  })
  test("silent tracks are not real sound either, so the inner group's own sound is not turned up", () => {
    const heard = send(nested, [track('snare', [], {}, drums), track('hat', []), playDrums([at(30, 8)]), bus([at(30, 24)])])
    expectEnergies(send(heard, [mixer('drums', { faderDb: -10 })]), [[30, 50, 16.8]])
  })
  test('the outer group waits for the inner one', () => {
    const tracks = [track('snare', [at(20, 100)], {}, drums), track('hat', [])]
    const inner = playDrums([at(20, 50)])
    const outer = bus([at(20, 25)])
    for (const order of [[...tracks, inner, outer], [outer, ...tracks, inner], [outer, inner, ...tracks]]) {
      expectEnergies(send(nested, order), [[20, 50, 25]])
      expect(loop(send(nested, order), 1).changed).toEqual([])
    }
    const without = send(nested, [...tracks, outer])
    expect(loop(without, 1).changed).toEqual(['bus', 'drums'])
    // With the inner group off nothing comes out of it, and nothing in it has to be heard.
    const off = send(nested, [...stopped(mixer('drums', { on: false })), track('hat', [at(40, 10)]), bus([at(40, 5)])])
    expect(loop(off, 1).changed).toEqual([])
    expectEnergies(off, [[40, 50, 5]])
  })
})

describe("when a group's bar counts", () => {
  const tracks = (part: Part = {}) => [track('kick', [at(10, 100)], part), track('hat', [at(40, 10)], part)]
  const halved = [at(10, 50), at(40, 5)]
  const full = [[10, 50, 100], [40, 50, 10]] as const
  const half = [[10, 50, 50], [40, 50, 5]] as const
  const changed = (model: Model) => loop(model, 1).changed
  test('whichever of them sends its last stretch first', () => {
    const [first, second] = tracks()
    for (const order of [[first, second, bus(halved)], [bus(halved), first, second], [first, bus(halved), second]]) {
      expectEnergies(send(set, order), half)
      expect(changed(send(set, order))).toEqual([])
    }
  })
  test('not if a track in it was edited, stopped short, or heard at another time', () => {
    const [first] = tracks()
    const cut = track('hat', [at(40, 10)], { to: 3 })
    for (const messages of [
      [first, bus(halved)], [first, cut, bus(halved)], [first, track('hat', [at(40, 10)], { to: 2 }), edited('hat', 1), track('hat', [at(40, 10)], { from: 2, edit: 1 }), bus(halved)],
    ]) {
      expect(changed(send(set, messages))).toEqual(['hat', 'bus'])
      expectEnergies(send(set, messages), [[10, 50, 100]])
    }
    // The hat was heard before, but not together with this take of the group.
    const apart = send(set, [...tracks(), first, bus(halved, { pass: 2 }), track('kick', [at(10, 100)], { pass: 2 })])
    expect(changed(apart)).toEqual(['bus'])
    expectEnergies(apart, full)
  })
  test('what was learned before stays when a new take does not count', () => {
    const heard = send(set, [...tracks(), bus(halved)])
    const again = send(heard, [track('kick', [at(10, 100)], { pass: 2 }), bus([at(10, 1)], { pass: 2 })])
    expectEnergies(again, half)
    expect(changed(again)).toEqual([])
    expectEnergies(send(again, [track('hat', [at(40, 10)], { pass: 2 })]), [[10, 50, 1]])
  })
  test('a track that is off does not have to be heard', () => {
    const heard = send(set, [...stopped(mixer('hat', { on: false })), track('kick', [at(10, 100)]), bus([at(10, 50)])])
    expect(changed(heard)).toEqual([])
    expectEnergies(heard, [[10, 50, 50]])
    // Turned on again, it is not turned down at a frequency where nothing went in.
    expectEnergies(send(heard, [mixer('hat'), track('hat', [at(40, 10)], { pass: 2 })]), [[10, 50, 50], [40, 50, 10]])
  })
  test.each([
    { name: 'was moved by hand', change: [mixer('hat', { faderDb: -20 })], then: [{ faderDb: -20 }, { group: 'bus' }] },
    { name: 'was deleted', change: [sources([kick])], then: inBus },
    { name: 'left the group', change: [sources([kick, listed('hat')]), track('hat', [], {}, [{}])], then: inBus },
  ])('not if something in it $name while the bar played', ({ change, then }) => {
    const [first] = tracks({ bar: 2 })
    const second = track('hat', [at(40, 10)], { bar: 2 }, then)
    const before = [...tracks(), bus(halved)]
    const during = send(set, [...before, first, ...change, second, bus(halved, { bar: 2, beganBeforeChange: true })])
    expect(loop(during, 2).changed).toContain('bus')
    // Also if the change came between two stretches of the group.
    const between = send(set, [...before, bus([], { bar: 2, to: 2 }), ...change, first, second, bus(halved, { bar: 2, from: 2 })])
    expect(loop(between, 2).changed).toContain('bus')
    // The next bar is right again.
    const after = send(during, [track('kick', [], { bar: 3 }), track('hat', [], { bar: 3 }, then), track('hat', [], { bar: 3 }, [{}]), bus([], { bar: 3 })])
    expect(loop(after, 3).changed).not.toContain('bus')
  })
  test('not if something in it was on for only some of the bar', () => {
    const [first] = tracks()
    const hatIs = (on: boolean, part: Part) => track('hat', [at(40, on ? 5 : 0)], part, [{ on }, { group: 'bus' }])
    const switched = (on: boolean) => [hatIs(!on, { to: 2 }), mixer('hat', { on }), hatIs(on, { from: 2 })]
    const off = stopped(mixer('hat', { on: false }))
    expect(changed(send(set, [first, ...switched(false), bus(halved)]))).toEqual(['bus'])
    expect(changed(send(set, [...off, first, ...switched(true), bus(halved)]))).toEqual(['hat', 'bus'])
    // The part before an edit is thrown away, but the group did hear it.
    const editedToo = [hatIs(true, { to: 2 }), edited('hat', 1), mixer('hat', { on: false }), hatIs(false, { from: 2, edit: 1 })]
    expect(changed(send(set, [first, ...editedToo, bus(halved)]))).toEqual(['bus'])
  })
  test.each([{ sent: 'after the first bar was measured' }, { sent: 'before the first bar was measured' }])('a switch exactly between two bars gets in the way of neither: $sent', ({ sent }) => {
    const later = sent.startsWith('after')
    const off = [mixer('hat', { on: false })]
    const loops = [1, 2].flatMap((pass) => [
      ...stopped(mixer('hat')), ...later ? [] : off, ...tracks({ pass }), bus(halved, { pass }), ...later ? off : [],
      track('kick', [at(10, 100)], { pass, bar: 2 }), track('hat', [], { pass, bar: 2 }, [{ on: false }, { group: 'bus' }]), bus([at(10, 50)], { pass, bar: 2 }),
    ])
    const heard = send(set, loops)
    for (const bar of [1, 2]) {
      expect(loop(heard, bar).changed).toEqual([])
      expectEnergies(heard, [[10, 50, 50]], bar)
    }
    expectEnergies(send(heard, [mixer('hat')]), half)
  })
  test('not if something in it went into an inner group while the bar played, even one that is off', () => {
    const into = (groups: readonly string[]) => sources([kick, listed('hat', { groups })], ['bus', 'drums'])
    const messages = [
      into(['bus']), mixer('drums', { on: false }), track('kick', [at(10, 5)], { to: 2 }), track('hat', [at(10, 50)], { to: 2 }), bus([at(10, 55)], { to: 2 }),
      into(['drums', 'bus']), track('kick', [at(10, 5)], { from: 2 }), bus([at(10, 5)], { from: 2 }),
    ]
    expect(changed(send(set, messages))).toEqual(['bus'])
    expectEnergies(send(set, messages), [[10, 50, 10]])
  })
  test('something new in a group names the group until the two are heard together', () => {
    const heard = send(set, [...tracks(), bus(halved)])
    const later = { pass: 2 }
    // The kick sounds different now. It was replayed while the hat was moved by hand, so that bar of the group does not count.
    const moved = [bus([], { ...later, to: 2 }), mixer('hat', { faderDb: -1 }), bus([at(20, 1)], { ...later, from: 2 })]
    const replayed = (part: Part, group: readonly object[]) => [track('kick', [at(20, 100)], { ...later, ...part }), track('hat', [], later), ...group]
    const kickEdited = [edited('kick', 1), ...stopped()]
    expect(changed(send(heard, [...kickEdited, ...replayed({ edit: 1 }, moved)]))).toEqual(['bus'])
    const together = send(heard, [...kickEdited, ...replayed({ edit: 1 }, [bus([at(20, 1)], later)])])
    expect(changed(together)).toEqual([])
    expectEnergies(together, [[20, 50, 1]])
    // Something that joins the group is new to it, and something that is off is not in the picture.
    const vox = listed('vox', { groups: ['bus'] })
    const joined = send(heard, [...stopped(sources([kick, hat, vox]), mixer('vox')), ...tracks(later), track('vox', [at(45, 9)], later), ...moved])
    expect(changed(joined)).toEqual(['bus'])
    expect(changed(send(joined, [mixer('vox', { on: false })]))).toEqual([])
    // Repeating what was heard before is not new.
    expect(changed(send(heard, [...stopped(), ...tracks(later), ...moved]))).toEqual([])
  })
  test('a slider that its automation moves does not get in the way', () => {
    const automated = send(set, [mixer('hat', { faderAutomation: 'active' }), ...tracks({ bar: 2 }), bus(halved, { bar: 2 })])
    const [first, second] = tracks()
    expect(changed(send(automated, [first, second, mixer('hat', { faderAutomation: 'active', faderDb: -5 }), bus(halved)]))).toEqual([])
  })
  test('a change while the song stood still does not get in the way either', () => {
    const heard = send(set, [...stopped(mixer('hat', { faderDb: -10 })), track('kick', []), track('hat', [], {}, [{ faderDb: -10 }, { group: 'bus' }]), bus([])])
    expect(changed(heard)).toEqual([])
  })
  test('a track that left is still in what was heard, so the group is named', () => {
    const two = send(set, [...tracks(), bus(halved), track('kick', [], { bar: 2 }), bus([], { bar: 2 })])
    const deleted = send(two, [sources([kick])])
    expect(loop(deleted, 1).changed).toEqual(['bus'])
    // A group it was not in has nothing to do with it.
    const lead = listed('lead', { groups: ['band'] })
    const other = [sources([kick, hat, lead], ['bus', 'band']), mixer('lead'), mixer('band'), message('lead', [], [{}, { group: 'band' }], {}), { ...bus([]), group: 'band' }]
    expect(loop(send(two, [...stopped(...other.slice(0, 3)), ...other.slice(3), sources([kick, lead], ['bus', 'band'])]), 1).changed).toEqual(['bus'])
    // The same if it was turned off first, or taken out of the group first.
    expect(loop(send(two, [mixer('hat', { on: false }), sources([kick])]), 1).changed).toEqual(['bus'])
    const outside = send(two, [sources([kick, listed('hat')])])
    expect(loop(outside, 1).changed).toEqual(['hat', 'bus'])
    expect(loop(send(outside, [sources([kick])]), 1).changed).toEqual(['bus'])
    const replayed = send(deleted, [...stopped(), track('kick', [at(10, 100)], { pass: 2 }), bus([at(10, 50)], { pass: 2 })])
    expect(loop(replayed, 1).changed).toEqual([])
    // It was not in the group while it was off, or in a bar it was never heard in.
    const off = [...stopped(mixer('hat', { on: false })), track('kick', [], { pass: 2 }), bus([], { pass: 2 })]
    expect(loop(send(two, [...off, sources([kick])]), 1).changed).toEqual([])
    const second = send(set, [...stopped(mixer('hat', { on: false })), track('kick', []), bus([]), mixer('hat'), track('hat', [], { bar: 2 }), track('kick', [], { bar: 2 }), sources([kick])])
    expect(loop(second, 1).changed).toEqual([])
  })
  test('a track with Split Stereo Pan is waited for like any other', () => {
    const split = send(set, [sources([kick, { ...hat, drawable: 'split pan' }])])
    const [first, second, group] = [track('kick', [at(10, 100)]), track('hat', [at(10, 100)]), bus([at(10, 100)])]
    expect(changed(send(split, [first, group]))).toEqual(['bus'])
    for (const order of [[first, second, group], [first, group, second]]) expectEnergies(send(split, order), [[10, 50, 50]])
  })
  test('a track that was turned off before the song started does not have to be measured', () => {
    for (const later of [{ bar: 2 }, { pass: 2 }]) {
      const heard = send(set, [...tracks(), bus(halved), ...stopped(mixer('hat', { on: false })), track('kick', [at(10, 100)], later), bus([at(10, 20)], later)])
      expectEnergies(heard, [[10, 50, 20]], later.bar)
    }
  })
  test('a track that is turned off while the song plays has to tell about that bar, because it may have been on for a part of it', () => {
    const waiting = send(set, [...tracks(), bus(halved), mixer('hat', { on: false }), track('kick', [at(10, 100)], { bar: 2 }), bus([at(10, 20)], { bar: 2 })])
    expect(loop(waiting, 2).changed).toEqual(['bus'])
    const told = send(waiting, [track('hat', [], { bar: 2 }, [{ on: false }, ...inBus.slice(1)])])
    expect(loop(told, 2).changed).toEqual([])
    expectEnergies(told, [[10, 50, 20]], 2)
  })
  test('a track that goes to another track never reaches the group', () => {
    const elsewhere = sources([kick, { ...hat, drawable: 'goes to another track' }])
    const without = send(set, [...stopped(elsewhere), ...tracks(), bus([at(10, 50), at(40, 7)])])
    expectEnergies(without, [[10, 50, 50], [40, 50, 7]])
    expect(changed(without)).toEqual([])
    expect(changed(send(without, [sources([kick])]))).toEqual([])
    // Sent into the group again it counts as edited, and sent away it leaves the group.
    expect(changed(send(without, [sources([kick, hat])]))).toEqual(['hat'])
    expect(changed(send(set, [...tracks(), bus(halved), elsewhere]))).toEqual(['bus'])
  })
  test('the reverb line shows if the group was heard anew while the return was off', () => {
    const rev = listed('rev', { kind: 'return' })
    const heard = send(set, [sources([{ ...kick, feeds: ['rev'] }, hat, rev]), mixer('rev'), ...tracks(), bus(halved), message('rev', [at(5, 7)], [{}], {})])
    const replayed = (part: Part, ...changes: readonly unknown[]) =>
      loop(send(heard, [...stopped(mixer('rev', { on: false }), ...changes), ...tracks({ pass: 2 }), bus([at(10, 1)], { pass: 2, ...part }), mixer('rev')]), 1).reverbBehind
    expect(replayed({ edit: 1 }, edited('bus', 1))).toBe(true)
  })
  test('the "played" line counts a group that was heard longer ago than its tracks', () => {
    const heard = send(set, [clock(5), ...tracks(), bus(halved), clock(900), ...click(1).map((bar) => ({ ...bar, pass: 2 })), ...tracks({ pass: 2 })])
    expect(loop(heard, 1).oldest).toBe(5)
    expect(loop(send(heard, [mixer('bus', { on: false })]), 1).oldest).toBe(900)
    expect(loop(send(heard, [bus(halved, { pass: 2 })]), 1).oldest).toBe(900)
  })
})

describe('any mix through any effects', () => {
  // Tracks are at C and the group is heard at 50L, so what is at C is the tracks and what is at 50L is the group's own.
  const level = fc.oneof(fc.constant(0), fc.double({ min: -6, max: 2, noNaN: true }).map((power) => 10 ** power))
  const inRows = fc.array(level, { minLength: 6, maxLength: 6 })
  const faders = fc.constantFrom(-12, -3, 0, 6)
  const rowOf = (i: number) => 5 + 7 * i
  const play = (energies: readonly number[], step = 16) => energies.map((energy, i) => at(rowOf(i), energy, step))
  const energyAt = (spots: Map<string, number>, i: number, place: number) => 1000 * 10 ** ((spots.get(`row ${rowOf(i)}, place ${place}`) ?? -Infinity) / 10)
  test('rules 19 and 20: tracks and own sound add up to the group, and nothing is turned up where nothing was', async () => {
    await fc.assert(fc.property(inRows, inRows, inRows, faders, faders, (kicks, hats, out, kickDb, hatDb) => {
      const heard = send(set, [
        ...stopped(mixer('kick', { faderDb: kickDb }), mixer('hat', { faderDb: hatDb })),
        track('kick', play(kicks), {}, [{ faderDb: kickDb }, { group: 'bus' }]), track('hat', play(hats), {}, [{ faderDb: hatDb }, { group: 'bus' }]), bus(play(out, 0)),
      ])
      const spots = shown(heard)
      const wentIn = kicks.map((energy, i) => energy * 10 ** (kickDb / 10) + (hats[i] ?? 0) * 10 ** (hatDb / 10))
      out.forEach((want, i) => {
        const [tracks, own] = [energyAt(spots, i, 50), energyAt(spots, i, 0)]
        expect(Math.abs(tracks + own - want)).toBeLessThanOrEqual(1e-5 * want)
        const isReal = (wentIn[i] ?? 0) > 1.001e-4 * Math.max(...wentIn)
        expect(tracks).toBeLessThanOrEqual((wentIn[i] ?? 0) * (isReal ? 10 ** 1.2 : 1) * 1.00001)
      })
    }))
  })
  test('rule 19 with a group in a group', async () => {
    const nested = send(set, [sources([listed('kick', { groups: ['drums', 'bus'] }), hat], ['drums', 'bus']), mixer('drums')])
    await fc.assert(fc.property(inRows, inRows, inRows, inRows, faders, (kicks, hats, inner, out, drumsDb) => {
      const heard = send(nested, [
        ...stopped(mixer('drums', { faderDb: drumsDb })),
        track('kick', play(kicks), {}, [{}, { group: 'drums', faderDb: drumsDb }, { group: 'bus' }]), track('hat', play(hats)),
        { ...message('drums', play(inner, 32), [{ faderDb: drumsDb }, { group: 'bus' }], {}), kind: 'group measured', group: 'drums' }, bus(play(out, 0)),
      ])
      expect(loop(heard, 1).changed).toEqual([])
      const spots = shown(heard)
      // The tracks at C, the inner group's own sound at 50R and the outer one's at 50L.
      out.forEach((want, i) => {
        expect(Math.abs(energyAt(spots, i, 50) + energyAt(spots, i, 100) + energyAt(spots, i, 0) - want)).toBeLessThanOrEqual(1e-5 * want)
      })
    }))
  })
})

test('moving one slider and then another keeps what the first one did', () => {
  const heard = send(set, [track('kick', [at(10, 100)]), track('hat', [at(40, 10)]), bus([at(10, 100), at(40, 10), at(30, 20)])])
  const kickMoved = send(heard, [mixer('kick', { faderDb: -10 })])
  expectEnergies(kickMoved, [[10, 50, 10], [30, 50, 20], [40, 50, 10]])
  // `loop` sends a loop brace, which makes core add everything up again, so this looks at the whole song.
  const whole = (model: Model) => lit(look(model))
  // Four sounds, each over nine places.
  expect(whole(kickMoved).size).toBe(4 * 9)
  const hatMoved = send(kickMoved, [mixer('hat', { faderDb: -10 })])
  const fresh = send(heard, [mixer('kick', { faderDb: -10 }), mixer('hat', { faderDb: -10 })])
  expect(differences(whole(hatMoved), whole(fresh))).toEqual([])
  expect(differences(whole(hatMoved), new Map([...whole(kickMoved)].map(([spot, db]) => [spot, spot.startsWith('row 40') ? db - 10 : db])))).toEqual([])
})
test('the first look at a set with groups, before anything is heard', () => {
  expect(look(send(start(), [clock(1), song(), sources([kick, hat])])).changed).toEqual([])
})

test('A bass through a saturated group does not appear where it never was.', () => {
  // The bass at 31L and the guitar at 20R, moved there after they were heard, so what is at C is the group's own sound.
  const play = (energies: readonly number[]) => energies.map((energy, row) => at(row, energy))
  const { bass, guitar, group } = saturated
  const model = send(set, [track('kick', play(bass)), track('hat', play(guitar)), bus(play(group))])
  const inPlace = shown(send(model, [mixer('kick', { pan: -31 }), mixer('hat', { pan: 20 })]))
  const energyAt = (spots: Map<string, number>, row: number, place: number) => 1000 * 10 ** ((spots.get(`row ${row}, place ${place}`) ?? -Infinity) / 10)
  const loudest = Math.max(...group)
  // The bass has 55 and 110 Hz. From 160 Hz, row 18, it had nothing, so it stays 60 dB down. The new sound, about 20 dB down, is at C.
  const above = group.map((_, row) => row).filter((row) => row >= 18)
  for (const row of above) expect(energyAt(inPlace, row, 19)).toBeLessThan(1e-6 * loudest)
  expect(Math.max(...above.map((row) => energyAt(inPlace, row, 50)))).toBeGreaterThan(5e-3 * loudest)
  // Back at C, all of it adds up to what the group really played.
  const together = shown(model)
  // Row 50 is the click's.
  group.forEach((energy, row) => { if (row !== 50) expect(energyAt(together, row, 50) / energy).toBeCloseTo(1, 4) })
})
