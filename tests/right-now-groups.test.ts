// How loud the sounds in a group are while the song plays, when its effects change what comes out: rule 19, DESIGN.md decisions 9 and 22.
// The answer never comes from core. A group is heard after its effects, so what was sent for it is how loud everything in it has to be.
import * as fc from 'fast-check'
import { describe, expect, test } from 'vitest'
import { inLufs } from '../src/core/make'
import { look, type Model } from '../src/core/model'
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
    expect(inRow(send(kit, [mixer('hat', { on: false }), ...heard]), low)).toBeCloseTo(-20, 2)
    expect(inRow(send(kit, heard), low)).toBeCloseTo(-10, 2)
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
