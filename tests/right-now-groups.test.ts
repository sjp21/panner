// How loud the sounds in a group are while the song plays, when its effects change what comes out: rule 19, DESIGN.md decisions 9 and 22.
// The answer never comes from core. A group is heard after its effects, so what was sent for it is how loud everything in it has to be.
import * as fc from 'fast-check'
import { describe, expect, test } from 'vitest'
import { inLufs, look, type Model } from '../src/core'
import { groupId } from '../src/core/units'
import { click_, clock, mixer, named, play, playback, set, song, sources } from './messages'
import { seconds as lasts, steady } from './steady-sounds'
import { listed, lit, measuredMessage, send, type Dot, type Knobs } from './song'

type ByRow = Readonly<Record<number, number>>
type Stretch = { readonly bar: number; readonly from: number; readonly to: number }
const dots = (energies: ByRow): readonly Dot[] => Object.entries(energies).map(([row, energy]) => ({ row: Number(row), step: 16, energy }))
const track = (id: string, { bar, from, to }: Stretch, energies: ByRow, groups: readonly Knobs[], own: Knobs = {}) =>
  ({ ...measuredMessage(id, bar, { dots: dots(energies), then: [own, ...groups] }), from: (bar - 1) * 4 + from, to: (bar - 1) * 4 + to })
const group = (id: string, at: Stretch, energies: ByRow, groups: readonly Knobs[] = [], own: Knobs = {}) => ({ ...track(id, at, energies, groups, own), kind: 'group measured', group: id })

const low = 20
const high = 40
/** Half a bar lasts one second. The click is 1000 for each bar, so that is 0 dB. */
const halves = (count: number): readonly Stretch[] => Array.from({ length: count }, (_, i) => ({ bar: 1 + Math.floor(i / 2), from: (i % 2) * 2, to: (i % 2) * 2 + 2 }))
const clicks = (count: number) => halves(count).map(({ bar, from, to }) => play('click', bar, 500, { from, to }))
/** What was heard a second ago counts 1/e as much. Each number is the energy of one second, and two of them make a bar. */
const smoothed = (seconds: readonly number[]) => {
  const weights = seconds.map((_, i) => Math.exp(i - seconds.length))
  return (2 * seconds.reduce((sum, energy, i) => sum + energy * (weights[i] ?? 0), 0)) / weights.reduce((sum, weight) => sum + weight, 0)
}
const dbOf = (energy: number) => 10 * Math.log10(energy / 1000)
/** How loud one sound is on its own, and not the total. */
const levelOf = (model: Model, id: string, row: number) => {
  const sound = look(model).sounds.find((sound) => sound.id === id)
  return (sound && lit(sound).get(`row ${row}, place 50`)) ?? -Infinity
}

describe('a group is as loud as it was heard', () => {
  const drums = [{ group: 'drums' }]
  const kit = send(set, [
    sources([click_, listed('kick', { groups: ['drums'] }), listed('hat', { groups: ['drums'] })]), mixer('kick'), mixer('hat'), playback(true),
  ])
  type Second = { readonly kick: number; readonly hat: number; readonly out: ByRow }
  const played = (seconds: readonly Second[], from = kit) => send(from, [...clicks(seconds.length), ...halves(seconds.length).flatMap((at, i) => {
    const { kick, hat, out } = seconds[i] ?? { kick: 0, hat: 0, out: {} }
    return [track('kick', at, { [low]: kick }, drums), track('hat', at, { [high]: hat }, drums), group('drums', at, out)]
  })])
  const inRow = (model: Model, row: number) => lit(look(model)).get(`row ${row}, place 50`)

  test('when a part comes in where the effects had added sound of their own', () => {
    // A saturator adds 5 where the hat is, all along. The hat is 50, and comes in after two seconds.
    const before = { kick: 50, hat: 0, out: { [low]: 50, [high]: 5 } }
    const model = played([before, before, { kick: 50, hat: 50, out: { [low]: 50, [high]: 55 } }])
    expect(inRow(model, high)).toBeCloseTo(dbOf(smoothed([5, 5, 55])), 2)
    expect(inRow(model, low)).toBeCloseTo(-10, 2)
  })
  test('when only a trace of the part was there before it comes in', () => {
    const before = { kick: 50, hat: 0.5, out: { [low]: 50, [high]: 5.5 } }
    const model = played([before, before, { kick: 50, hat: 50, out: { [low]: 50, [high]: 55 } }])
    expect(inRow(model, high)).toBeCloseTo(dbOf(smoothed([5.5, 5.5, 55])), 2)
  })
  test('and a part exactly 40 dB under the loudest is still a part, and not a trace', () => {
    // A row can be made four times as loud by the effects when a part is there. Without one, the rest would be the group's own.
    const second = { kick: 30_000, hat: 3, out: { [low]: 30_000, [high]: 12 } }
    const model = played([second, second])
    expect(look(model).sounds.map(({ id }) => id)).toEqual(['click', 'kick', 'hat'])
    // The kick is the loudest, so it is 0 dB here.
    expect(inRow(model, high)).toBeCloseTo(10 * Math.log10(12 / 30_000), 2)
  })
  test('when a compressor turns it down partway through a bar', () => {
    const [open, down] = [{ kick: 50, hat: 0, out: { [low]: 50 } }, { kick: 50, hat: 0, out: { [low]: 5 } }]
    expect(inRow(played([open, open, down]), low)).toBeCloseTo(dbOf(smoothed([50, 50, 5])), 2)
    expect(inRow(played([down, down, open]), low)).toBeCloseTo(dbOf(smoothed([5, 5, 50])), 2)
  })
  test('from the first second of the song', () => {
    expect(inRow(played([{ kick: 50, hat: 0, out: { [low]: 5 } }]), low)).toBeCloseTo(-20, 2)
  })
  test('and a track that is turned off by hand goes at once, without turning into sound of the group', () => {
    const both = { kick: 50, hat: 50, out: { [low]: 50, [high]: 50 } }
    const model = send(played([both, both]), [mixer('hat', { on: false })])
    expect(look(model).sounds.map(({ id }) => id)).toEqual(['click', 'kick'])
    expect(inRow(model, low)).toBeCloseTo(-10, 2)
  })
  test('and until the group is heard as far as its tracks, its effects do what they did last', () => {
    const steadily = { kick: 50, hat: 0, out: { [low]: 5 } }
    const next = halves(3)[2]
    if (!next) throw new Error('nothing to test')
    const model = send(played([steadily, steadily]), [play('click', 2, 500, { to: next.to }), track('kick', next, { [low]: 500 }, drums), track('hat', next, {}, drums)])
    expect(inRow(model, low)).toBeCloseTo(dbOf(smoothed([50, 50, 500]) / 10), 2)
  })
  test('however long each stretch is', () => {
    // Two seconds of 10 for each second, of which half is let through, and then half a second of 100, of which a tenth is.
    const model = send(kit, [
      play('click', 1, 1000), track('kick', { bar: 1, from: 0, to: 4 }, { [low]: 20 }, drums), track('hat', { bar: 1, from: 0, to: 4 }, {}, drums), group('drums', { bar: 1, from: 0, to: 4 }, { [low]: 10 }),
      play('click', 2, 250, { to: 1 }), track('kick', { bar: 2, from: 0, to: 1 }, { [low]: 50 }, drums), track('hat', { bar: 2, from: 0, to: 1 }, {}, drums), group('drums', { bar: 2, from: 0, to: 1 }, { [low]: 5 }),
    ])
    const [older, newer] = [Math.exp(-0.5) - Math.exp(-2.5), 1 - Math.exp(-0.5)]
    expect(inRow(model, low)).toBeCloseTo(dbOf((2 * (5 * older + 10 * newer)) / (older + newer)), 2)
  })
  test('and its own fader is no effect', () => {
    const quiet = { faderDb: -20 }
    const at = { bar: 1, from: 0, to: 2 }
    const model = send(kit, [
      mixer('drums', quiet), play('click', 1, 500, { to: 2 }), track('kick', at, { [low]: 500 }, [{ group: 'drums', ...quiet }]), track('hat', at, {}, [{ group: 'drums', ...quiet }]), group('drums', at, { [low]: 500 }, [], quiet),
    ])
    expect(look(model).sounds.map(({ id }) => id)).toEqual(['click', 'kick'])
    expect(inRow(model, low)).toBeCloseTo(-20, 2)
  })
  test('and the pan of a track is no effect', () => {
    // Everything of the kick is on the left, and at 20R Live lets this much of the left through.
    const left = 2 * Math.sin((0.3 * Math.PI) / 2) ** 2
    const right20 = { pan: 20 }
    const at = { bar: 1, from: 0, to: 2 }
    const kick = { ...measuredMessage('kick', 1, { dots: [{ row: low, step: 0, energy: 500 }], then: [right20, ...drums] }), to: 2 }
    const model = send(kit, [
      mixer('kick', right20), clock(50_000), play('click', 1, 500, { to: 2 }), kick, track('hat', at, {}, drums),
      { ...measuredMessage('drums', 1, { dots: [{ row: low, step: 0, energy: 500 * left }] }), to: 2, kind: 'group measured', group: 'drums' },
    ])
    expect(look(model).sounds.map(({ id }) => id)).toEqual(['click', 'kick'])
    expect(lit(look(model)).get(`row ${low}, place 0`)).toBeCloseTo(10 * Math.log10(left), 2)
  })
  test('without waiting for a track that is off, but not without one that is on', () => {
    const at = { bar: 1, from: 0, to: 2 }
    const heard = [play('click', 1, 500, { to: 2 }), track('kick', at, { [low]: 50 }, drums), group('drums', at, { [low]: 5, [high]: 50 })]
    expect(inRow(send(kit, [playback(false), mixer('hat', { on: false }), playback(true), ...heard]), low)).toBeCloseTo(-20, 2)
    expect(inRow(send(kit, heard), low)).toBeCloseTo(-10, 2)
  })
  test.each([[0, 1, 2], [1, 0, 2], [1, 2, 0]])('and a track that was off all along makes no difference, whenever its silence is reported', (...order) => {
    const off = { on: false }
    const pieces = halves(2).flatMap((at, i) => {
      const sent = [track('hat', at, {}, drums, off), track('kick', at, { [low]: 50 }, drums), group('drums', at, { [low]: [5, 25][i] ?? 0 })]
      return order.flatMap((n) => sent.slice(n, n + 1))
    })
    expect(inRow(send(kit, [playback(false), mixer('hat', off), playback(true), ...clicks(2), ...pieces]), low)).toBeCloseTo(dbOf(smoothed([5, 25])), 2)
  })
  test('and nothing waits for longer than a bar for a track that sends nothing once it is off', () => {
    const [first, ...later] = halves(4)
    if (!first) throw new Error('nothing to test')
    const model = send(kit, [
      ...clicks(4), track('kick', first, { [low]: 50 }, drums), track('hat', first, { [high]: 50 }, drums), group('drums', first, { [low]: 5, [high]: 5 }), mixer('hat', { on: false }),
      ...later.flatMap((at, i) => [track('kick', at, { [low]: 50 }, drums), group('drums', at, { [low]: [5, 25, 25][i] ?? 0 })]),
    ])
    expect(inRow(model, low)).toBeCloseTo(dbOf(smoothed([5, 5, 5, 25])), 2)
  })
  test('and a track that is turned off just after a jump does not turn into sound of the group', () => {
    const both = { kick: 50, hat: 50, out: { [low]: 50, [high]: 50 } }
    const at = { bar: 4, from: 0, to: 2 }
    const reports = [play('click', 4, 500, { to: 2 }), track('kick', at, { [low]: 50 }, drums), group('drums', at, { [low]: 50, [high]: 50 })]
    const model = send(played([both, both]), [mixer('hat', { on: false }), ...reports.map((message) => ({ ...message, pass: 2 }))])
    expect(look(model).sounds.map(({ id }) => id)).toEqual(['click', 'kick'])
  })
  test('and what was just turned off is waited for until the next bar, and not for one piece only', () => {
    // Quarters of a bar. The hat sounds in all three, and is turned off before any of its reports is in.
    const quarters = [0, 1, 2].map((from) => ({ bar: 1, from, to: from + 1 }))
    const model = send(kit, [mixer('hat', { on: false }), ...quarters.flatMap((at) => [play('click', 1, 250, at), track('kick', at, { [low]: 25 }, drums), group('drums', at, { [low]: 25, [high]: 25 })])])
    expect(look(model).sounds.map(({ id }) => id)).toEqual(['click', 'kick'])
  })
  test('also when the group is turned off before the reports of its last sound are in', () => {
    const sound = (out: number) => ({ kick: 50, hat: 0, out: { [low]: out } })
    const [, second] = halves(2)
    if (!second) throw new Error('nothing to test')
    const model = send(played([sound(5)]), [mixer('drums', { on: false }), play('click', 1, 500, { from: 2 }), track('kick', second, { [low]: 50 }, drums), track('hat', second, {}, drums), group('drums', second, { [low]: 25 }), mixer('drums')])
    expect(inRow(model, low)).toBeCloseTo(dbOf(smoothed([5, 25])), 2)
  })
  test('and after a jump the group is compared again from the next bar, also when a track that was turned off sends nothing', () => {
    const [first, ...others] = halves(4)
    if (!first) throw new Error('nothing to test')
    const after = [...clicks(4), ...[first, ...others].flatMap((at, i) => [track('kick', at, { [low]: 50 }, drums), group('drums', at, { [low]: i < 3 ? 5 : 25 })])]
    const model = send(played([{ kick: 50, hat: 50, out: { [low]: 5, [high]: 5 } }]), [mixer('hat', { on: false }), ...after.map((message) => ({ ...message, pass: 2 }))])
    expect(inRow(model, low)).toBeCloseTo(dbOf(smoothed([5, 5, 5, 5, 25])), 2)
  })
  test('and what a group goes on playing after a part in it stops is its own', () => {
    // The group lets everything through, and plays 5 of its own where the hat is, with and without the hat.
    const [both, alone] = [{ kick: 50, hat: 50, out: { [low]: 50, [high]: 55 } }, { kick: 50, hat: 0, out: { [low]: 50, [high]: 5 } }]
    const model = played([both, both, alone, alone, alone])
    expect(inRow(model, high)).toBeCloseTo(dbOf(smoothed([55, 55, 5, 5, 5])), 2)
    expect(levelOf(model, 'hat', high)).toBeCloseTo(dbOf(smoothed([55, 55, 0, 0, 0])), 2)
    expect(levelOf(model, 'drums', high)).toBeCloseTo(dbOf(smoothed([0, 0, 5, 5, 5])), 2)
  })
  test('and the fader of a track that automation moves is no effect', () => {
    // The group halves everything all along. The kick is turned down for two seconds, and then it is not.
    const [loud, quiet] = [{ faderAutomation: 'active' }, { faderAutomation: 'active', faderDb: -20 }] as const
    const model = send(kit, [playback(false), mixer('kick', loud), playback(true), ...clicks(3), ...halves(3).flatMap((at, i) => [
      mixer('kick', i < 2 ? quiet : loud), track('kick', at, { [low]: 50 }, drums, i < 2 ? quiet : loud), track('hat', at, {}, drums), group('drums', at, { [low]: i < 2 ? 0.25 : 25 }),
    ])])
    expect(inRow(model, low)).toBeCloseTo(dbOf(50), 2)
  })
  test('and after a jump it is not compared with what was heard before it', () => {
    const [first, second] = halves(2)
    if (!first || !second) throw new Error('nothing to test')
    const steadily = [track('hat', first, {}, drums), track('kick', first, { [low]: 50 }, drums), group('drums', first, { [low]: 5 })]
    // The kick was heard up to the end of the bar, then the song jumped back, and the group was heard up to there again.
    const jumped = { pass: 2 }
    const model = send(kit, [
      ...clicks(2), ...steadily, track('hat', second, {}, drums), track('kick', second, { [low]: 50 }, drums), { ...group('drums', second, { [low]: 50 }), ...jumped }, { ...track('hat', second, {}, drums), ...jumped },
    ])
    expect(inRow(model, low)).toBeCloseTo(dbOf(smoothed([5, 5])), 2)
  })
  test('and a track that moves to another group keeps what the first one did to it until then', () => {
    const elsewhere = [{ group: 'other' }]
    const moved = send(played([{ kick: 50, hat: 0, out: { [low]: 5 } }, { kick: 50, hat: 0, out: { [low]: 5 } }]), [
      mixer('other'), sources([click_, listed('kick', { groups: ['other'] }), listed('hat', { groups: ['drums'] })], ['drums', 'other'].map((id) => ({ id, label: id, color: 0 }))),
    ])
    const next = halves(3)[2]
    if (!next) throw new Error('nothing to test')
    const model = send(moved, [play('click', 2, 500, { to: next.to }), track('hat', next, {}, drums), group('drums', next, {}), track('kick', next, { [low]: 50 }, elsewhere), group('other', next, { [low]: 25 })])
    expect(inRow(model, low)).toBeCloseTo(dbOf(smoothed([5, 5, 25])), 2)
  })
  test.each([
    ['a jump', 4, { pass: 2 }, 'drums'], ['a gap', 8, {}, 'drums'], ['a move to another group', 4, {}, 'other'],
  ])('and what was heard of a track just before %s still counts, with the effects as they were', (_, from, jumped, home) => {
    // The group lets a tenth through. Of the second second only the kick is heard. After that, half is let through.
    const [first, second] = halves(2)
    if (!first || !second) throw new Error('nothing to test')
    const before = [track('hat', first, {}, drums), track('kick', first, { [low]: 50 }, drums), group('drums', first, { [low]: 5 }), track('kick', second, { [low]: 50 }, drums)]
    const next = { bar: 1, from, to: from + 2 }
    const list = [mixer('other'), sources([click_, listed('kick', { groups: [home] }), listed('hat', { groups: ['drums'] })], ['drums', 'other'].map((id) => ({ id, label: id, color: 0 })))]
    const after = [track('hat', next, {}, drums), track('kick', next, { [low]: 50 }, [{ group: home }]), group(home, next, { [low]: 25 })].map((message) => ({ ...message, ...jumped }))
    const model = send(kit, [...clicks(3), ...before, ...(home === 'other' ? list : []), ...after])
    expect(levelOf(model, 'kick', low)).toBeCloseTo(dbOf(smoothed([5, 5, 25])), 2)
  })
  test('while another group still waits for its own', () => {
    // All tracks are sent first, and then the groups one by one. Each lets through another part.
    const model = send(set, [
      sources([click_, listed('kick', { groups: ['drums'] }), listed('bass', { groups: ['low end'] })], ['drums', 'low end'].map((id) => ({ id, label: id, color: 0 }))),
      ...['kick', 'bass', 'low end'].map((id) => mixer(id)), playback(true), ...clicks(2), ...halves(2).flatMap((at, i) => [
        track('kick', at, { [low]: 50 }, drums), track('bass', at, { [high]: 50 }, [{ group: 'low end' }]), group('drums', at, { [low]: [5, 25][i] ?? 0 }), group('low end', at, { [high]: [25, 5][i] ?? 0 }),
      ]),
    ])
    expect(levelOf(model, 'kick', low)).toBeCloseTo(dbOf(smoothed([5, 25])), 2)
    expect(levelOf(model, 'bass', high)).toBeCloseTo(dbOf(smoothed([25, 5])), 2)
  })
  test('and hearing more does not change what an earlier picture was made from', () => {
    const [first, second] = halves(2)
    if (!first || !second) throw new Error('nothing to test')
    const earlier = send(kit, [...clicks(2), track('kick', first, { [low]: 50 }, drums), track('hat', first, {}, drums)])
    const goOn = () => send(earlier, [track('kick', second, { [low]: 50 }, drums), track('hat', second, {}, drums), group('drums', first, { [low]: 5 }), group('drums', second, { [low]: 5 })])
    expect(levelOf(goOn(), 'kick', low)).toBeCloseTo(-20, 2)
    expect(levelOf(goOn(), 'kick', low)).toBeCloseTo(-20, 2)
  })
  test('and a second that was heard only from the tracks is not compared', () => {
    const seconds = halves(3)
    const model = send(kit, [...clicks(3), ...seconds.flatMap((at, i) => [
      track('hat', at, {}, drums), track('kick', at, { [low]: 50 }, drums), ...(i === 1 ? [] : [group('drums', at, { [low]: 5 })]),
    ])])
    expect(levelOf(model, 'kick', low)).toBeCloseTo(-20, 2)
  })
  test('and a track that moved out of the group no longer hears what it does', () => {
    const [first, second] = halves(2)
    if (!first || !second) throw new Error('nothing to test')
    // The kick moves out while its last second still waits for the group. The group is then heard without it, five times as loud.
    const model = send(kit, [
      ...clicks(2), track('hat', first, { [low]: 1 }, drums), track('kick', first, { [low]: 50 }, drums), group('drums', first, { [low]: 5.1 }), track('kick', second, { [low]: 50 }, drums),
      sources([click_, listed('kick'), listed('hat', { groups: ['drums'] })], [{ id: 'drums', label: 'drums', color: 0 }]), track('hat', second, { [low]: 1 }, drums), group('drums', second, { [low]: 5 }),
    ])
    expect(levelOf(model, 'kick', low)).toBeCloseTo(dbOf(smoothed([5, 5])), 2)
  })
  test('and a list that comes in between makes no sound of the group', () => {
    const [first, second] = halves(2)
    if (!first || !second) throw new Error('nothing to test')
    // The kick is heard, then something is renamed, and then the group is heard.
    const model = send(kit, [
      ...clicks(2), track('hat', first, {}, drums), track('kick', first, { [low]: 50 }, drums), group('drums', first, { [low]: 50 }), track('hat', second, {}, drums), track('kick', second, { [low]: 50 }, drums),
      sources([click_, listed('kick', { groups: ['drums'] }), listed('hat', { groups: ['drums'], label: 'cymbal' })]), group('drums', second, { [low]: 50 }),
    ])
    expect(look(model).sounds.map(({ id }) => id)).toEqual(['click', 'kick'])
    expect(inRow(model, low)).toBeCloseTo(-10, 2)
  })
  test('and after a stop its effects do what they did last, until it is heard again', () => {
    const steadily = { kick: 50, hat: 0, out: { [low]: 5 } }
    const [first] = halves(1)
    if (!first) throw new Error('nothing to test')
    const again = { pass: 2 }
    const model = send(played([steadily, steadily]), [playback(false), playback(true), { ...play('click', 1, 500, { to: 2 }), ...again }, { ...track('kick', first, { [low]: 50 }, drums), ...again }])
    expect(inRow(model, low)).toBeCloseTo(-20, 2)
  })
  test('and after a rest its effects do what they did before it', () => {
    const [sounding, resting] = [{ kick: 50, hat: 0, out: { [low]: 5 } }, { kick: 0, hat: 0, out: {} }]
    const next = halves(3)[2]
    if (!next) throw new Error('nothing to test')
    const model = send(played([sounding, resting]), [play('click', 2, 500, { to: next.to }), track('kick', next, { [low]: 50 }, drums)])
    expect(inRow(model, low)).toBeCloseTo(dbOf(smoothed([5, 0, 5])), 2)
  })
  test('also in LUFS, of the last three seconds', () => {
    const tone = steady[0]
    if (!tone) throw new Error('nothing to test')
    // A bar lasts as long as the tone. In the first one the effects let a tenth of it through, and in the second all of it.
    const slow = send(kit, [song({ tempo: 240 / lasts, end: 40 })])
    const part = (louder: number): ByRow => Object.fromEntries(tone.rows.map((energy, row) => [row, energy * louder]))
    const at = { bar: 1, from: 0, to: 4 }
    const heard = send(slow, [play('click', 1, 1000), track('kick', at, part(1), drums), track('hat', at, {}, drums), group('drums', at, part(0.1))])
    const later = { bar: 2, from: 0, to: 2 }
    const model = send(heard, [track('kick', later, part(0.5), drums), track('hat', later, {}, drums), group('drums', later, part(0.5))])
    const found = look(model).track(named('drums'))
    if (found === 'not heard' || found.loudness === 'silent') throw new Error('the group was not heard')
    expect(inLufs(found.loudness)).toBeCloseTo(tone.lufs, 1)
  })
})

test('rule 19 while the song plays: with a group in a group, whatever goes in and whatever the effects do', async () => {
  const energy = fc.oneof(fc.constant(0), fc.integer({ min: 1, max: 5000 }))
  const inRows = fc.record({ [low]: energy, [high]: energy })
  const second = fc.record({ kick: inRows, hat: inRows, inner: inRows, outer: inRows })
  const knobs = fc.constantFrom(0, -6, 6, -20).map((faderDb) => ({ faderDb }))
  const start = send(set, [
    sources([click_, listed('kick', { groups: ['inner', 'outer'] }), listed('hat', { groups: ['outer'] })], ['inner', 'outer'].map((id) => ({ id, label: id, color: 0 }))),
    mixer('outer'), playback(true),
  ])
  await fc.assert(fc.property(fc.array(second, { minLength: 1, maxLength: 6 }), knobs, knobs, knobs, (seconds, kick, hat, inner) => {
    const outer = { group: 'outer' }
    const model = send(start, [
      mixer('kick', kick), mixer('hat', hat), mixer('inner', inner), ...clicks(seconds.length),
      ...seconds.flatMap((heard, i) => halves(seconds.length).slice(i, i + 1).flatMap((at) => [
        track('kick', at, heard.kick, [{ group: 'inner', ...inner }, outer], kick), track('hat', at, heard.hat, [outer], hat),
        group('inner', at, heard.inner, [outer], inner), group('outer', at, heard.outer),
      ])),
    ])
    const spots = lit(look(model))
    // The click is heard too, so a blank picture does not pass.
    expect(spots.get('row 50, place 50')).toBeTypeOf('number')
    const click = spots.get('row 50, place 50') ?? 0
    for (const row of [low, high] as const) {
      const real = dbOf(smoothed(seconds.map(({ outer }) => outer[row] ?? 0)))
      const shown = (spots.get(`row ${row}, place 50`) ?? -Infinity) - click
      if (real === -Infinity) expect(shown).toBeLessThan(-60)
      else expect(shown).toBeCloseTo(real, 2)
    }
  }))
})

test('rule 19 while the song plays: each sound gets what its groups did to it, in any order and however each is cut', async () => {
  const chain = ['g1', 'g2', 'g3'] as const
  const tracks = ['kick', 'hat', 'bell'] as const
  const names = [...tracks, ...chain]
  const around = { kick: chain, hat: chain.slice(1), bell: chain.slice(2), g1: chain.slice(1), g2: chain.slice(2), g3: [] }
  /** Each group adds sound of its own in a row where no track plays. */
  const ownRows = { g1: 10, g2: 11, g3: 12 } as const
  const all = [low, high, ...Object.values(ownRows)]
  const energy = fc.oneof(fc.constant(0), fc.integer({ min: 1, max: 100 }))
  const played = fc.record({ [low]: energy, [high]: energy }).map((energies): ByRow => energies)
  const effect = fc.record({ turned: fc.array(fc.constantFrom(0, 0.25, 1, 4), { minLength: all.length, maxLength: all.length }), own: energy })
  /** How much of a beat is in each piece of it. The pieces are equally long. */
  const cut = fc.constantFrom([1], [0.5, 0.5], [1, 0], [0, 0.25, 0.75], [0.5, 0, 0, 0.5])
  const beat = fc.record({
    kick: played, hat: played, bell: played, g1: effect, g2: effect, g3: effect,
    cuts: fc.record({ kick: cut, hat: cut, bell: cut, g1: cut, g2: cut, g3: cut }), order: fc.shuffledSubarray(names, { minLength: 6 }), oneByOne: fc.boolean(),
  })
  const fader = fc.constantFrom(0, -6, 6)
  const start = send(set, [
    sources([click_, ...[...tracks].reverse().map((id) => listed(id, { groups: around[id] }))], chain.map((id) => ({ id, label: id, color: 0 }))), playback(true),
  ])
  await fc.assert(fc.property(fc.array(beat, { minLength: 1, maxLength: 6 }), fc.record({ kick: fader, hat: fader, bell: fader, g1: fader, g2: fader, g3: fader }), (beats, faders) => {
    type Name = keyof typeof faders
    const knobs = (id: Name) => ({ faderDb: faders[id] })
    const past = (id: Name) => 10 ** (faders[id] / 10)
    const pieces: { readonly id: string; readonly row: number; readonly energy: number; readonly ago: number; readonly lasts: number }[] = []
    const messages = beats.flatMap((beat, i) => {
      const sent = new Map<Name, ByRow>(tracks.map((id) => [id, beat[id]]))
      // What each sound is at the end of the chain, worked out group by group.
      const now = new Map<Name, Record<number, number>>()
      const at = (id: Name, row: number) => now.get(id)?.[row] ?? 0
      for (const group of chain) {
        const { turned, own } = beat[group]
        for (const id of tracks) if (around[id][0] === group) now.set(id, Object.fromEntries(all.map((row) => [row, (beat[id][row] ?? 0) * past(id)])))
        const mine: Record<number, number> = {}
        const out: Record<number, number> = {}
        all.forEach((row, n) => {
          const gain = turned[n] ?? 1
          const real = tracks.some((id) => at(id, row) > 0)
          // Where no track plays, more than went in is the group's own.
          const kept = real ? gain : Math.min(gain, 1)
          const into = [...now.keys()].reduce((sum, id) => sum + at(id, row), 0)
          mine[row] = into * (gain - kept) + (row === ownRows[group] ? own : 0)
          for (const sound of now.values()) sound[row] = (sound[row] ?? 0) * kept
          out[row] = into * gain + (row === ownRows[group] ? own : 0)
        })
        now.set(group, mine)
        sent.set(group, out)
        for (const sound of now.values()) for (const row of all) sound[row] = (sound[row] ?? 0) * past(group)
      }
      // One of them is in one piece, so nothing can be compared before the end of the beat.
      const of = (id: Name) => (id === beat.order[0] ? [1] : beat.cuts[id]).map((part, n, { length }) => {
        const [from, to] = [n / length, (n + 1) / length]
        for (const row of all) pieces.push({ id, row, energy: at(id, row) * part, ago: (beats.length - i - to) / 2, lasts: 1 / length / 2 })
        const spot = { bar: 1 + Math.floor(i / 4), from: (i % 4) + from, to: (i % 4) + to }
        const energies = Object.fromEntries(Object.entries(sent.get(id) ?? {}).map(([row, energy]) => [row, energy * part]))
        return (tracks.some((one) => one === id) ? track : group)(id, spot, energies, around[id].map((id) => ({ group: id, ...knobs(id) })), knobs(id))
      })
      const lists = beat.order.map(of)
      const inOrder = beat.oneByOne ? [0, 1, 2, 3].flatMap((n) => lists.flatMap((list) => list.slice(n, n + 1))) : lists.flat()
      return [play('click', 1 + Math.floor(i / 4), 250, { from: i % 4, to: (i % 4) + 1 }), ...inOrder]
    })
    const model = send(start, [...names.map((id) => mixer(id, knobs(id))), ...messages])
    const click = levelOf(model, 'click', 50)
    expect(click).toBeTypeOf('number')
    for (const id of names) {
      for (const row of all) {
        // A piece counts by how long ago it was heard, and what is one second older counts 1/e as much.
        const heard = pieces.filter((one) => one.id === id && one.row === row).reduce((sum, { energy, ago, lasts }) => sum + (energy * (Math.exp(-ago) - Math.exp(-ago - lasts))) / lasts, 0)
        const real = dbOf((2 * heard) / (1 - Math.exp(-beats.length / 2)))
        const shown = levelOf(model, id, row) - click
        if (real < -60) expect(shown).toBeLessThan(-59)
        else expect(shown).toBeCloseTo(real, 1)
      }
    }
  }))
})

test('LUFS while the song plays is of the last three seconds, however far apart a group in a group is heard', async () => {
  const tone = steady[0]
  if (!tone) throw new Error('nothing to test')
  // A beat is one second. The groups are heard once for all beats of a part, and of the last part maybe not yet. Then they do what they did last.
  const part = fc.record({ louder: fc.array(fc.constantFrom(0, 0, 0.1, 1, 5), { minLength: 1, maxLength: 5 }), inner: fc.constantFrom(0.1, 0.5, 1), outer: fc.constantFrom(0.1, 0.5, 1) })
  const start = send(set, [
    song({ tempo: 60, end: 40 }), sources([click_, listed('kick', { groups: ['inner', 'outer'] })], ['inner', 'outer'].map((id) => ({ id, label: id, color: 0 }))),
    ...['kick', 'inner', 'outer'].map((id) => mixer(id)), playback(true),
  ])
  const groups = [{ group: 'inner' }, { group: 'outer' }]
  await fc.assert(fc.property(fc.array(part, { minLength: 1, maxLength: 4 }), fc.boolean(), fc.boolean(), (parts, isLate, groupsFirst) => {
    const heard: number[] = []
    const model = parts.reduce((model, { louder, inner, outer }, i) => {
      const last = isLate && i === parts.length - 1
      // Silence says nothing about the effects.
      const before = parts.slice(0, i).filter(({ louder }) => louder.some((one) => one > 0)).pop()
      const effect = last ? (before ? before.inner * before.outer : 1) : inner * outer
      const from = heard.length
      const loud = (louder: number) => Object.fromEntries(tone.rows.map((energy, row) => [row, (energy * louder) / lasts]))
      // Reports stay within a bar, so a part that goes over a bar line is heard in two pieces from the groups too.
      const pieces = louder.map((one, n) => ({ one, at: { bar: 1 + Math.floor((from + n) / 4), from: (from + n) % 4, to: ((from + n) % 4) + 1 } }))
      heard.push(...louder.map((one) => one * effect))
      const bars = [...new Set(pieces.map(({ at }) => at.bar))].map((bar) => pieces.filter(({ at }) => at.bar === bar))
      return bars.reduce((model, inBar) => {
        const [first, latest] = [inBar[0], inBar[inBar.length - 1]]
        if (!first || !latest) throw new Error('nothing to test')
        const all = { ...first.at, to: latest.at.to }
        const sum = inBar.reduce((sum, { one }) => sum + one, 0)
        const tracks = inBar.map(({ one, at }) => track('kick', at, loud(one), groups))
        const both = last ? [] : [group('inner', all, loud(sum * inner), [{ group: 'outer' }]), group('outer', all, loud(sum * inner * outer))]
        return send(model, groupsFirst ? [...both, ...tracks] : [...tracks, ...both])
      }, model)
    }, start)
    const recent = heard.slice(-3)
    const energy = recent.reduce((sum, one) => sum + one, 0) / recent.length
    for (const id of ['kick', 'inner', 'outer']) {
      const found = look(model).track(id === 'kick' ? named(id) : groupId(id))
      if (found === 'not heard') continue
      // A group is heard in one long piece, so what rounding makes its own is a trace of sound in the silent seconds too.
      if (energy === 0) expect(found.loudness === 'silent' ? -Infinity : inLufs(found.loudness)).toBeLessThan(id === 'kick' ? -1000 : -150)
      else if (found.loudness === 'silent') throw new Error('it should be heard')
      else expect(inLufs(found.loudness)).toBeCloseTo(tone.lufs + 10 * Math.log10(energy), 1)
    }
  }))
})

describe('what is turned off or on by hand', () => {
  const homes = { kick: ['drums'], hat: ['cymbals', 'drums'], ride: ['cymbals', 'drums'] } as const
  const start = send(set, [
    sources([click_, ...(['kick', 'hat', 'ride'] as const).map((id) => listed(id, { groups: homes[id] }))], ['cymbals', 'drums'].map((id) => ({ id, label: id, color: 0 }))),
    ...['kick', 'hat', 'ride', 'cymbals', 'drums'].map((id) => mixer(id)), playback(true),
  ])
  const off = { on: false }
  type Played = { readonly row: number; readonly gain: number; readonly isOff?: 'hat' | 'cymbals' | 'drums' | undefined }
  /** What is off sends silence. What is in a group that is off goes on. */
  const reports = (at: Stretch, { row, gain, isOff }: Played) => {
    const knobs = (id: string) => (id === isOff ? off : {})
    const [cymbals, drums] = [{ group: 'cymbals', ...knobs('cymbals') }, { group: 'drums', ...knobs('drums') }]
    const hat = isOff === 'hat' ? 0 : 50
    const [hatOut, rideOut] = isOff === 'cymbals' ? [0, 0] : [hat, 20]
    const all = (kick: number, hat: number, ride: number, gain: number) => (row === high ? { [low]: kick * gain, [high]: (hat + ride) * gain } : { [low]: (kick + hat) * gain, [high]: ride * gain })
    return [
      track('kick', at, { [low]: 50 }, [drums]), track('hat', at, { [row]: hat }, [cymbals, drums], knobs('hat')), track('ride', at, { [high]: 20 }, [cymbals, drums]),
      group('cymbals', at, all(0, hatOut, rideOut, 1), [drums], knobs('cymbals')), group('drums', at, all(50, hatOut, rideOut, isOff === 'drums' ? 0 : gain), [], knobs('drums')),
    ]
  }
  const nameOf = (message: object) => ('group' in message ? message.group : 'source' in message ? message.source : undefined)
  const inOrder = <T>(sent: readonly T[], order: readonly number[]) => order.flatMap((n) => sent.slice(n, n + 1))
  const [rows, gains, orders] = [fc.constantFrom(low, high), fc.constantFrom(0.1, 1, 4), fc.shuffledSubarray([0, 1, 2, 3, 4], { minLength: 5 })]

  // The hat and the ride go if it is the group they are in. Live may leave out the piece that it was switched in, and goes on with silence after it.
  test('is gone at once while the song plays, in whatever order the switch and the reports come', async () => {
    await fc.assert(fc.property(fc.constantFrom('hat', 'cymbals'), rows, gains, orders, fc.integer({ min: 0, max: 20 }), fc.boolean(), fc.boolean(), fc.integer({ min: 0, max: 2 }), (switched, row, gain, order, when, isLeftOut, goesOn, more) => {
      const gone: readonly unknown[] = switched === 'hat' ? ['hat'] : ['hat', 'ride', 'cymbals']
      const all = halves(4 + more)
      const heard = all.flatMap((at, i) => inOrder(reports(at, { row, gain, isOff: i > 2 ? switched : undefined }), order)
        .filter((message) => !gone.includes(nameOf(message)) || (i === 2 ? !isLeftOut : i < 2 || goesOn)))
      // It is switched in the third second. Live says so before, between or after the reports of that second, and maybe before earlier ones.
      const model = send(start, [...clicks(all.length), ...heard.slice(0, when), mixer(switched, off), ...heard.slice(when)])
      expect(look(model).sounds.map(({ id }) => id).filter((id) => gone.includes(id) || id === 'drums' || id === 'cymbals')).toEqual([])
      expect(levelOf(model, 'kick', low)).toBeCloseTo(dbOf(50 * gain * 2), 1)
      expect(lit(look(model)).get(`row ${low}, place 50`)).toBeCloseTo(dbOf(50 * gain * 2), 1)
      if (switched === 'hat') expect(levelOf(model, 'ride', high)).toBeCloseTo(dbOf(20 * gain * 2), 1)
    }))
  })
  test('comes back as it was, also when a group in the middle has not heard all of the one in it', () => {
    const chain = ['inner', 'middle', 'outer']
    const start = send(set, [sources([click_, listed('kick', { groups: chain })], chain.map((id) => ({ id, label: id, color: 0 }))), ...['kick', ...chain].map((id) => mixer(id)), playback(true)])
    // The inner group adds 10 of its own. The others change nothing.
    const sent = (at: Stretch, outer: Knobs = {}) => {
      const around = [{ group: 'inner' }, { group: 'middle' }, { group: 'outer', ...outer }]
      const out = { [low]: 50, [high]: 10 }
      return [track('kick', at, { [low]: 50 }, around), group('middle', at, out, around.slice(2)), group('outer', at, outer.on === false ? {} : out, [], outer), group('inner', at, out, around.slice(1))]
    }
    const again = [...clicks(1), ...halves(1).flatMap((at) => sent(at, off))].map((message) => ({ ...message, pass: 2 }))
    const model = send(start, [...clicks(2), ...halves(2).flatMap((at) => sent(at)), playback(false), mixer('outer', off), playback(true), ...again, mixer('outer')])
    expect(levelOf(model, 'inner', high)).toBeCloseTo(dbOf(20), 2)
    // Rounding leaves a trace.
    expect(levelOf(model, 'middle', high)).toBeLessThan(-150)
  })
  test('comes back as it was, when a group was off before the song started to play', async () => {
    await fc.assert(fc.property(fc.constantFrom('cymbals', 'drums'), rows, gains, orders, fc.integer({ min: 1, max: 3 }), fc.integer({ min: 0, max: 3 }), (switched, row, gain, order, before, after) => {
      const all = halves(before + after)
      const heard = all.map((at, i) => inOrder(reports(at, { row, gain, isOff: i < before ? switched : undefined }), order))
      const again = (messages: readonly object[]) => messages.map((message) => ({ ...message, pass: 2 }))
      const model = send(start, [
        ...clicks(2), ...halves(2).flatMap((at) => reports(at, { row, gain })), playback(false), mixer(switched, off), playback(true),
        ...again([...clicks(all.length), ...heard.slice(0, before).flat()]), mixer(switched), ...again(heard.slice(before).flat()),
      ])
      expect(look(model).sounds.map(({ id }) => id)).toEqual(['click', 'kick', 'hat', 'ride'])
      expect(levelOf(model, 'kick', low)).toBeCloseTo(dbOf(50 * gain * 2), 1)
      expect(levelOf(model, 'hat', row)).toBeCloseTo(dbOf(50 * gain * 2), 1)
      expect(levelOf(model, 'ride', high)).toBeCloseTo(dbOf(20 * gain * 2), 1)
    }))
  })
})
