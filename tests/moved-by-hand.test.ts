// A slider that is moved by hand while the song plays is not something the effects of a group did: INVARIANTS.md rule 19, GAPS.md "Groups".
// Each stretch is saved with one place of each slider, seen a little after its middle, and comes in a little after it was played. Seen in Live on 2027-01-01.
import * as fc from 'fast-check'
import { describe, expect, test } from 'vitest'
import { look, start, type Picture } from '../src/core'
import { changeBetween, noEffect } from '../src/core/mixer'
import { rows } from '../src/core/units'
import { click_, clock, mixer, named, playback, song } from './messages'
import { listed, lit, loop, measuredMessage, send, type Dot, type Knobs } from './song'

const row = 20
const middle = 16
const farLeft = 0
const gain = (db: number) => 10 ** (db / 10)
const dB = (energy: number) => 10 * Math.log10(energy)

type Slider = 'drum' | 'inner' | 'outer'
/** From one place to the other in so many equal steps of 0.1 beat, each told at once. */
type Move = { readonly of: Slider; readonly at: number; readonly to: Knobs; readonly steps: number }
type Way = {
  readonly start?: Partial<Record<Slider, Knobs>>
  /** What the effects of each group do, in dB. The outer one can be a compressor, which goes by how loud each beat comes in, in dB. */
  readonly effects: { readonly inner: number; readonly outer: number | ((loud: number) => number) }
  /** The part of each beat in which the drum sounds, for a short hit. Without it, it sounds all the time. */
  readonly hit?: { readonly at: number; readonly lasts: number }
  /** The beat in which the drum comes in. Nothing in its groups plays before that. */
  readonly comesIn?: number
  /** Where in a beat the sliders are saved, and how many beats after its end a stretch comes in. */
  readonly savedAt: number
  readonly late: number
  readonly order: readonly number[]
  readonly step?: number
  /** How many beats there are in each stretch of the outermost group. */
  readonly outerBeats?: 1 | 2
}
const beats = Array.from({ length: 16 }, (_, i) => i)
const faderOf = ({ faderDb = 0 }: Knobs) => (faderDb === '-inf' ? -Infinity : faderDb)

/** A click, and a drum in a group in a group, as Live plays and reports them. The drum is 20 dB below the click before any slider or effect. */
function playedInLive(moves: readonly Move[], { start: atStart = {}, effects, savedAt, late, order, step = middle, outerBeats = 1, hit = { at: 0, lasts: 1 }, comesIn = 0 }: Way) {
  const places: readonly { readonly of: Slider; readonly at: number; readonly knobs: Knobs }[] = moves.reduce<{ of: Slider; at: number; knobs: Knobs }[]>((made, { of, at, to, steps }) => {
    const from = made.filter((one) => one.of === of).at(-1)?.knobs ?? atStart[of] ?? {}
    const between = (i: number): Knobs => i === steps ? to : ({ ...to, faderDb: faderOf(from) + ((faderOf(to) - faderOf(from)) * i) / steps })
    return [...made, ...Array.from({ length: steps }, (_, i) => ({ of, at: at + i / 10, knobs: between(i + 1) }))]
  }, [])
  const placeAt = (of: Slider, beat: number) => places.filter((one) => one.of === of && one.at <= beat).at(-1)?.knobs ?? atStart[of] ?? {}
  // All the way left, a pan doubles what is on the left. In the middle it changes nothing about how much there is.
  const letsThrough = (knobs: Knobs) => gain(faderOf(knobs)) * (step === farLeft && knobs.pan === -50 ? 2 : 1)
  /** What gets past these sliders in one beat, as they really moved. */
  const past = (sliders: readonly Slider[], beat: number) => {
    if (beat < comesIn) return 0
    const [first, last] = [beat + hit.at, beat + hit.at + hit.lasts]
    const edges = [first, ...places.map(({ at }) => at).filter((at) => at > first && at < last), last]
    return edges.slice(1).reduce((sum, to, i) => {
      const from = edges[i] ?? first
      return sum + ((to - from) / hit.lasts) * sliders.reduce((product, of) => product * letsThrough(placeAt(of, from)), 1)
    }, 0)
  }
  const stretch = (id: string, beat: number, energy: number, sliders: readonly Slider[], at = step) => {
    const dots: readonly Dot[] = energy > 0 ? [{ row: id === 'click' ? 2 : row, step: at, energy }] : []
    const then = sliders.map((of, i): Knobs => ({ ...placeAt(of, beat + savedAt), ...(i > 0 ? { group: of } : {}) }))
    return { ...measuredMessage(id, 1 + Math.floor(beat / 4), { dots, then: then.length > 0 ? then : [{}] }), from: beat, to: beat + 1 }
  }
  /** What the outer group does to a beat in which this much energy comes in. At its loudest the drum is 2.5. */
  const outerDb = (into: number) => (into === 0 ? 0 : typeof effects.outer === 'number' ? effects.outer : effects.outer(dB(into / 2.5)))
  const ofGroup = (id: 'inner' | 'outer', message: object) => ({ ...message, kind: 'group measured', group: id })
  const arriving = beats.map((beat) => {
    const intoOuter = (beat: number) => 2.5 * past(['drum', 'inner'], beat) * gain(effects.inner)
    const first = beat + 1 - outerBeats
    const outer = beats.filter((one) => one >= first && one <= beat).reduce((sum, one) => sum + intoOuter(one) * gain(outerDb(intoOuter(one))), 0)
    const three: readonly (readonly object[])[] = [
      [stretch('drum', beat, beat < comesIn ? 0 : 2.5, ['drum', 'inner', 'outer'])],
      [ofGroup('inner', stretch('inner', beat, 2.5 * past(['drum'], beat) * gain(effects.inner), ['inner', 'outer']))],
      (beat + 1) % outerBeats === 0 ? [{ ...ofGroup('outer', stretch('outer', first, outer, ['outer'])), to: beat + 1 }] : [],
    ]
    return { at: beat + 1 + late, messages: [clock((beat + 1 + late) * 500), stretch('click', beat, 250, [], middle), ...order.flatMap((i) => three[i] ?? [])] }
  })
  const told = places.map(({ of, at, knobs }) => ({ at, messages: [mixer(of, knobs)] }))
  const inOrder = [...told, ...arriving].sort((one, other) => one.at - other.at)
  const rightAt = (beat: number) => {
    const into = letsThrough(placeAt('drum', beat)) * letsThrough(placeAt('inner', beat)) * gain(effects.inner)
    return dB(0.01 * into * letsThrough(placeAt('outer', beat))) + outerDb(2.5 * into)
  }
  const opening = send(start(), [
    clock(0), song(), { kind: 'sources', list: [click_, listed('drum', { groups: ['inner', 'outer'] })], groups: ['inner', 'outer'].map((id) => ({ id, label: id, color: 0 })) },
    mixer('click'), ...(['drum', 'inner', 'outer'] as const).map((of) => mixer(of, atStart[of])), playback(true),
  ])
  return { opening, inOrder, rightAt }
}

const loudest = (picture: Picture, id: string) => {
  const sound = picture.sounds.find((one) => one.id === named(id))
  return sound ? Math.max(...lit(sound).values()) : -Infinity
}
const names = (picture: Picture) => picture.sounds.map(({ id }) => String(id))

/** Goes through the whole song. Once the first two beats came in, the drum has to be right at every moment. After the stop, each bar has to be right, or named. */
function check(moves: readonly Move[], way: Way): { readonly notNamed: readonly number[] } {
  const { opening, inOrder, rightAt } = playedInLive(moves, way)
  let model = opening
  for (const { at, messages } of inOrder) {
    model = send(model, messages)
    if (at < 2 + way.late) continue
    const picture = look(model)
    // While a pan is being moved, its sound is left out of the picture.
    if (picture.moving.length > 0) continue
    expect(names(picture), `at beat ${at}`).toEqual(['click', 'drum'])
    expect(loudest(picture, 'drum'), `at beat ${at}`).toBeCloseTo(rightAt(at), 1)
  }
  model = send(model, [playback(false)])
  const notNamed = [1, 2, 3, 4].filter((bar) => {
    const picture = loop(model, bar)
    const isNamed = picture.changed.length > 0
    // Automation does the same again in each bar. What the user holds stays where it is now.
    const as = rightAt(moves.some(({ to }) => [to.faderAutomation, to.panAutomation].includes('active')) ? bar * 4 - 0.1 : 99)
    if (!isNamed) expect([bar, names(picture), loudest(picture, 'drum').toFixed(1)]).toEqual([bar, ['click', 'drum'], as.toFixed(1)])
    return !isNamed
  })
  return { notNamed }
}

const noEffects = { effects: { inner: 0, outer: 0 }, savedAt: 0.55, late: 0.65, order: [2, 1, 0] }
const halving = { ...noEffects, effects: { inner: -3, outer: -6 } }

describe('a slider moved by hand while the song plays', () => {
  test.each([
    { name: 'pulled down just after the bar line', from: 0, to: -16, at: 8.3, right: [1, 4] },
    { name: 'pushed up in the middle of a beat', from: -16, to: 0, at: 8.5, right: [1, 4] },
    { name: 'pushed up late in a beat', from: -16, to: 0, at: 8.7, right: [1, 2, 4] },
    { name: 'pushed up a little', from: -6, to: 0, at: 8.7, right: [1, 2, 4] },
  ])('a fader $name does not make the sound jump, and no bar stays wrong without a line', ({ from, to, at, right }) => {
    for (const way of [noEffects, halving]) {
      expect(check([{ of: 'drum', at, to: { faderDb: to }, steps: 1 }], { ...way, start: { drum: { faderDb: from } } }).notNamed).toEqual(right)
    }
  })
  test('the same for the fader of a group inside the group', () => {
    expect(check([{ of: 'inner', at: 8.3, to: { faderDb: -16 }, steps: 1 }], halving).notNamed).toEqual([1, 4])
  })
  test('the same for a pan', () => {
    expect(check([{ of: 'drum', at: 8.3, to: { pan: -50 }, steps: 1 }], { ...halving, step: farLeft }).notNamed).toEqual([1, 4])
  })
  test('a slow drag over two beats', () => {
    expect(check([{ of: 'drum', at: 9.05, to: { faderDb: -16 }, steps: 20 }], halving).notNamed).toEqual([1, 2, 4])
  })
  test('in the first beat after the start', () => {
    expect(check([{ of: 'drum', at: 0.3, to: { faderDb: -16 }, steps: 1 }], noEffects).notNamed).toEqual([2, 3, 4])
  })
  test('the fader of the outermost group changes nothing about what its effects did', () => {
    expect(check([{ of: 'outer', at: 8.3, to: { faderDb: -16 }, steps: 1 }], halving).notNamed).toEqual([1, 2, 3, 4])
  })

  const slidersOf = (automation: 'active' | 'overridden') => ({ faderAutomation: automation, panAutomation: automation })
  test.each([{ name: 'fader', to: { faderDb: -16 } }, { name: 'pan', to: { pan: -50 } }])('a $name that the user takes over from its automation, or gives back to it', ({ to }) => {
    for (const [before, after] of [['active', 'overridden'], ['overridden', 'active']] as const) {
      const { notNamed } = check([{ of: 'drum', at: 8.3, to: { ...to, ...slidersOf(after) }, steps: 1 }], { ...halving, step: farLeft, start: { drum: slidersOf(before) } })
      expect(notNamed).not.toContain(3)
      expect(notNamed).toContain(4)
    }
  })
  test.each([{ name: 'fader', to: { faderDb: -16 } }, { name: 'pan', to: { pan: -50 } }])('a $name that its automation moves costs the group no bar', ({ to }) => {
    const { notNamed } = check([{ of: 'drum', at: 8, to: { ...to, ...slidersOf('active') }, steps: 1 }], { ...halving, step: farLeft, start: { drum: slidersOf('active') } })
    expect(notNamed).toEqual([1, 2, 3, 4])
  })
  test('just after the start of a solo', () => {
    const { opening, inOrder, rightAt } = playedInLive([{ of: 'drum', at: 4.3, to: { faderDb: -16 }, steps: 1 }], halving)
    const isInSolo = (message: object | undefined) => message !== undefined && 'from' in message && Number(message.from) >= 4
    let model = opening
    for (const { at, messages } of [...inOrder, { at: 4, messages: [{ kind: 'solo', soloed: [named('outer')] }] }].sort((one, other) => one.at - other.at)) {
      model = send(model, messages.map((message) => (isInSolo(message) ? { ...message, soloed: ['outer'] } : message)))
      if (at > 5) expect(loudest(look(model), 'drum'), `at beat ${at}`).toBeCloseTo(rightAt(at), 1)
    }
  })
  test('just after one track is soloed, which the compressor of its group leaves alone without the others', () => {
    const stretch = (id: string, beat: number, energy: number, faderDb = 0) => ({
      ...measuredMessage(id, 1 + Math.floor(beat / 4), { dots: [{ row: id === 'hat' ? 40 : row, step: middle, energy }], then: [{ faderDb }, { group: 'outer' }] }), from: beat, to: beat + 1,
    })
    const ofGroup = (beat: number, kick: number, hat: number) => {
      const [low, high] = [stretch('kick', beat, kick), stretch('hat', beat, hat)]
      return { ...low, sound: low.sound.map((energy, i) => energy + (high.sound[i] ?? 0)), kind: 'group measured', group: 'outer', mixers: measuredMessage('outer', 1, { dots: [], then: [{}] }).mixers }
    }
    const inSolo = (messages: readonly object[]) => messages.map((message) => ({ ...message, soloed: ['hat'] }))
    // With the kick, the compressor turns everything down by 10 dB. Then the hat plays alone, and its fader goes down 1 dB in each beat.
    const model = send(start(), [
      clock(0), song(), { kind: 'sources', list: [listed('kick', { groups: ['outer'] }), listed('hat', { groups: ['outer'] })], groups: [{ id: 'outer', label: 'outer', color: 0 }] },
      ...['kick', 'hat', 'outer'].map((of) => mixer(of)), playback(true),
      ...[0, 1, 2, 3].flatMap((beat) => [stretch('kick', beat, 250), stretch('hat', beat, 2.5), ofGroup(beat, 25, 0.25)]), { kind: 'solo', soloed: [named('hat')] },
      ...[4, 5, 6, 7].flatMap((beat) => [mixer('hat', { faderDb: 3 - beat }), ...inSolo([stretch('hat', beat, 2.5, 3 - beat), ofGroup(beat, 0, 2.5 * gain(3 - beat))])]),
    ])
    // The loudest in the full mix is the kick at 25, and 2.5 is 10 dB below that.
    expect(loudest(look(model), 'hat')).toBeCloseTo(-10 - 4, 1)
    expect(names(look(model))).toEqual(['hat'])
  })
  test('while the track is silent, it does not hold up what the group does to the others', () => {
    // The group starts to turn the kick down by 10 dB, while the fader of the silent hat is dragged.
    const inGroup = (id: string, beat: number, energy: number, faderDb = 0) =>
      ({ ...measuredMessage(id, 1 + Math.floor(beat / 4), { dots: [{ row, step: middle, energy }], then: [{ faderDb }, { group: 'outer' }] }), from: beat, to: beat + 1 })
    const click = (beat: number) => ({ ...measuredMessage('click', 1 + Math.floor(beat / 4), { dots: [{ row: 2, step: middle, energy: 250 }], then: [{}] }), from: beat, to: beat + 1 })
    const played = (hatAt: (beat: number) => number) => send(start(), [
      clock(0), song(), { kind: 'sources', list: [click_, listed('kick', { groups: ['outer'] }), listed('hat', { groups: ['outer'] })], groups: [{ id: 'outer', label: 'outer', color: 0 }] },
      ...['click', 'kick', 'hat', 'outer'].map((of) => mixer(of)), playback(true),
      ...beats.flatMap((beat) => [
        mixer('hat', { faderDb: hatAt(beat + 1) }), click(beat), inGroup('kick', beat, 2.5), inGroup('hat', beat, 0, hatAt(beat)),
        { ...inGroup('outer', beat, beat < 4 ? 2.5 : 0.25), kind: 'group measured', group: 'outer', mixers: measuredMessage('outer', 1, { dots: [], then: [{}] }).mixers },
      ]),
    ])
    // A little of the second before the change is still in it.
    expect(loudest(look(played((beat) => -beat)), 'kick')).toBeCloseTo(-30, 0)
    // Moved once, after the last place that was saved in the second bar: the third bar of the group counts.
    const stopped = send(played((beat) => (beat < 8 ? 0 : -6)), [playback(false)])
    expect([3, 4].map((bar) => loop(stopped, bar).changed)).toEqual([[], []])
  })
  test('whatever is moved, whenever it is saved and told, and whatever the groups do', async () => {
    const fader = fc.constantFrom(-20, -6, -1, 0)
    const order = fc.shuffledSubarray([0, 1, 2], { minLength: 3, maxLength: 3 })
    const way = fc.record({
      start: fc.record({ drum: fc.record({ faderDb: fader }), inner: fc.record({ faderDb: fader }) }),
      effects: fc.record({ inner: fc.constantFrom(-10, -3, 0, 3), outer: fc.constantFrom(-10, -3, 0, 3) }),
      savedAt: fc.constantFrom(0.01, 0.35, 0.55, 0.85, 0.99), late: fc.constantFrom(0.02, 0.45, 0.65, 0.95, 1.4), order, outerBeats: fc.constantFrom<1 | 2>(1, 2),
    })
    const move = fc.record({ of: fc.constantFrom<Slider>('drum', 'inner', 'outer'), after: fc.integer({ min: 110, max: 500 }), faderDb: fader, steps: fc.constantFrom(1, 7, 20) })
    await fc.assert(fc.property(way, fc.array(move, { minLength: 1, maxLength: 3 }), (way, chosen) => {
      // What the groups do has to be known before the first move.
      let end = way.outerBeats + way.late - 1.1
      const moves = chosen.map(({ of, after, faderDb, steps }): Move => {
        const at = end + after / 100 + 0.003
        end = at + steps / 10
        return { of, at, to: { faderDb }, steps }
      }).filter(({ at, steps }) => at + steps / 10 < 15)
      const { notNamed } = check(moves, way)
      // Nothing is named without a reason: a bar with no move in it, nor in the beat before or the two after it, counts.
      const isFree = (bar: number) => moves.every(({ at, steps }) => at + steps / 10 < bar * 4 - 5 || at > bar * 4 + 2)
      expect(notNamed).toEqual(expect.arrayContaining([1, 2, 3, 4].filter(isFree)))
    }))
  })

  /** How far off the drum is at each moment from here on, in dB. */
  function offs(moves: readonly Move[], way: Way, from = (way.comesIn ?? 0) + 1 + way.late): readonly number[] {
    const { opening, inOrder, rightAt } = playedInLive(moves, way)
    let model = opening
    return inOrder.flatMap(({ at, messages }) => {
      model = send(model, messages)
      const picture = look(model)
      // What was played goes in the picture when it comes in, so that is when to look. While a pan is being moved, its sound is left out.
      return at >= from && messages.length > 1 && picture.moving.length === 0 && rightAt(at) > -99 ? [loudest(picture, 'drum') - rightAt(at)] : []
    })
  }
  const furthest = (all: readonly number[]) => Math.max(...all.map(Math.abs))
  /** It starts at -20 dB, and turns down half of what is above that. */
  const compressor = (loud: number) => -Math.max(0, loud + 20) / 2

  describe('from the moment that a group is first heard', () => {
    test.each([
      { name: 'a gentle ride down', from: 0, to: -3, beats: 6 },
      { name: 'a gentle ride up', from: -6, to: 0, beats: 8 },
      { name: 'a long ride down', from: 0, to: -16, beats: 6 },
      { name: 'a long ride up', from: -16, to: 0, beats: 6 },
    ])('$name shows what the effects of the group leave of the sound', ({ from, to, beats }) => {
      const ride = (at: number): readonly Move[] => [{ of: 'drum', at, to: { faderDb: to }, steps: beats * 10 }]
      const way = { ...noEffects, effects: { inner: -9, outer: 0 }, start: { drum: { faderDb: from } } }
      expect(furthest(offs(ride(0.3), way))).toBeLessThan(0.25)
      // The same as it comes in later, where nothing in the group played before. Any sound that starts fades in over a second, so it is held against the same ride in a group without effects.
      const without = offs(ride(6.3), { ...way, comesIn: 6, effects: noEffects.effects })
      expect(without[0]).toBeCloseTo(-3.9, 0)
      expect(furthest(offs(ride(6.3), { ...way, comesIn: 6 }).map((off, i) => off - (without[i] ?? NaN)))).toBeLessThan(0.25)
      // Of the 3 dB of the inner group, a ride can explain as much as it moves in two beats. Those of the outer one are known.
      expect(furthest(offs(ride(0.3), { ...way, effects: halving.effects }))).toBeLessThan(Math.abs(to - from) > 6 ? 3.05 : 0.25)
      // The same with a group that turns up.
      expect(furthest(offs(ride(0.3), { ...way, effects: { inner: 6, outer: 0 } }))).toBeLessThan(0.25)
      for (const at of [0, 0.45, 0.9]) expect(furthest(offs(ride(0.3), { ...way, hit: { at, lasts: 0.1 } }))).toBeLessThan(1.5)
    })
    test('a guess is gone with the next piece, so a compressor that lets go is followed', () => {
      // 4 dB in each beat. From where the last piece was saved until this one came in, a move explains 4.4 dB more or less than what was saved.
      const ride: Move = { of: 'inner', at: 0.3, to: { faderDb: -16 }, steps: 40 }
      expect(furthest(offs([ride], { ...noEffects, effects: { inner: 0, outer: compressor } }))).toBeLessThan(4.4)
    })
    test('a pan shows what they leave of it as soon as it is let go', () => {
      const all = offs([{ of: 'drum', at: 0.3, to: { pan: -50 }, steps: 1 }], { ...halving, step: farLeft })
      expect(all.length).toBeGreaterThan(10)
      // It moved 0.3 into the beat, and all the way left doubles the sound. So that beat had 0.7 dB less than where it was saved says, and no stretch can tell.
      expect(furthest(all)).toBeLessThan(0.7)
    })
    test('a short dip by automation does not hide what they leave of it while a pan is moved by hand', () => {
      const automated = { faderAutomation: 'active' } as const
      const moves = beats.flatMap((beat): readonly Move[] => [{ at: 0.1, faderDb: -20 }, { at: 0.15, faderDb: 0 }, ...(beat === 0 ? [{ at: 0.3, faderDb: 0 }] : [])]
        .map(({ at, faderDb }) => ({ of: 'drum', at: beat + at, to: { ...automated, faderDb, pan: beat + at < 0.3 ? 0 : -50 }, steps: 1 })))
      const all = offs(moves, { ...noEffects, effects: { inner: -9, outer: 0 }, start: { drum: automated } })
      expect(all.length).toBeGreaterThan(10)
      // A dip of a twentieth of a beat takes away 0.2 dB.
      expect(furthest(all)).toBeLessThan(0.3)
    })
    test('where automation had a fader just before a hand takes it over is a place that it was in', () => {
      // The hit is at -3.5 dB. It was saved at 0, and before that at -2.1.
      const all = offs([
        { of: 'drum', at: 1.05, to: { faderDb: -3.5, faderAutomation: 'active' }, steps: 1 }, { of: 'drum', at: 1.2, to: { faderDb: 0, faderAutomation: 'overridden' }, steps: 1 },
      ], { ...noEffects, savedAt: 0.3, comesIn: 1, hit: { at: 0.08, lasts: 0.1 }, start: { drum: { faderDb: -2.1, faderAutomation: 'active' } } })
      // It sounded in the last of the two beats so far, half a second each, and a second ago counts 1/e as much as now. That is 2.1 dB less than a sound that was there in both.
      expect(all[0]).toBeCloseTo(dB((1 - Math.exp(-0.5)) / (1 - Math.exp(-1))), 1)
      expect(Math.min(...all)).toBe(all[0])
    })
    const sliders = fc.constantFrom<number | '-inf'>(-20, -6, -1, 0)
    const first = fc.record({
      start: fc.record({ drum: fc.record({ faderDb: sliders }), inner: fc.record({ faderDb: sliders }) }), savedAt: fc.double({ min: 0.01, max: 0.99, noNaN: true }), late: fc.double({ min: 0.02, max: 1.4, noNaN: true }),
      order: fc.shuffledSubarray([0, 1, 2], { minLength: 3, maxLength: 3 }), outerBeats: fc.constantFrom<1 | 2>(1, 2), hit: fc.record({ at: fc.double({ min: 0, max: 0.9, noNaN: true }), lasts: fc.constantFrom(0.02, 0.1) }),
    })
    const move = fc.record({ of: fc.constantFrom<Slider>('drum', 'inner', 'outer'), after: fc.integer({ min: 0, max: 300 }), faderDb: fc.constantFrom<number | '-inf'>(-20, -6, -1, 0, '-inf'), steps: fc.constantFrom(1, 7, 20, 60) })
    const inTurn = (chosen: readonly { readonly of: Slider; readonly after: number; readonly faderDb: number | '-inf'; readonly steps: number }[]) => {
      let end = 0
      const isAllDown = chosen.some(({ faderDb }) => faderDb === '-inf')
      return chosen.map(({ of, after, faderDb, steps: slowly }): Move => {
        // There is no halfway between all the way down and something.
        const steps = isAllDown ? 1 : slowly
        const at = end + after / 100 + 0.003
        end = at + steps / 10
        return { of, at, to: { faderDb }, steps }
      }).filter(({ at, steps }) => at + steps / 10 < 15)
    }
    const many = fc.array(move, { minLength: 1, maxLength: 3 })
    test('a move is never taken for an effect, also with short hits and quick moves', async () => {
      await fc.assert(fc.property(first, many, (way, chosen) => {
        expect(furthest(offs(inTurn(chosen), { ...way, effects: { inner: 0, outer: 0 } }, way.outerBeats + way.late))).toBeLessThan(0.01)
      }))
    })
    test('a move never makes it further off than the effects themselves, also with a compressor', async () => {
      const does = fc.constantFrom(-12, -5, -0.5, 4)
      const effects = fc.oneof(does.map((inner) => ({ inner, outer: 0 })), does.map((outer) => ({ inner: 0, outer })), fc.constant({ inner: 0, outer: compressor }))
      await fc.assert(fc.property(first, many, effects, (way, chosen, effects) => {
        // The most that this compressor does is 10 dB.
        const most = typeof effects.outer === 'number' ? Math.abs(effects.inner + effects.outer) : 10
        expect(furthest(offs(inTurn(chosen), { ...way, effects }, way.outerBeats + way.late))).toBeLessThan(most + 0.01)
      }))
    })
    test('what an outer group does is known while a track in the inner one is moved, also if they do the opposite', async () => {
      await fc.assert(fc.property(first, many, fc.constantFrom(-9, -3, 0, 6), fc.constantFrom(-12, -5, 0, 4), (way, chosen, inner, outer) => {
        const moves = inTurn(chosen.map((one) => ({ ...one, of: 'drum' })))
        // If it is all the way down in the first beat, nothing may have come through yet. Then nothing is known.
        fc.pre(!moves.some(({ at, to }) => at < way.outerBeats && to.faderDb === '-inf'))
        expect(furthest(offs(moves, { ...way, effects: { inner, outer } }, way.outerBeats + way.late))).toBeLessThan(Math.abs(inner) + 0.01)
      }))
    })
    test('a dip by hand is no effect either while automation moves the pan', () => {
      const swept = Array.from({ length: 140 }, (_, i) => ({ at: 0.03 + i * 0.07, pan: Math.round(20 * Math.sin(i)) }))
      const faderAt = (at: number) => (at < 4.6 ? 0 : at < 5.15 ? -1 : at < 5.55 ? -12 : -3)
      const hands = [4.6, 5.15, 5.55].map((at) => ({ at, pan: swept.filter((one) => one.at <= at).at(-1)?.pan ?? 0 }))
      const moves = [...swept, ...hands].sort((one, other) => one.at - other.at).map(({ at, pan }): Move => ({ of: 'drum', at, to: { faderDb: faderAt(at), pan, panAutomation: 'active' }, steps: 1 }))
      const way = { ...noEffects, savedAt: 0.8, comesIn: 5, hit: { at: 0.3, lasts: 0.1 }, start: { drum: { panAutomation: 'active' } } } as const
      const all = offs(moves, way)
      // It fades in over a second, like any sound that starts.
      expect(all[0]).toBeCloseTo(-3.9, 0)
      expect(Math.min(...all)).toBeGreaterThan(-4)
    })
    test('the groups inside a group are worked out from the inside out, whatever their order in the list', () => {
      const [bass, hat] = [{ row, energy: 250 }, { row: 30, energy: 0.005 }]
      const around = (groups: readonly string[]) => [{}, ...groups.map((group) => ({ group }))]
      const heard = (id: string, dots: readonly { readonly row: number; readonly energy: number }[], groups: readonly string[]) => ({ ...measuredMessage(id, 1, { dots: dots.map((dot) => ({ ...dot, step: middle })), then: around(groups) }), from: 0, to: 1 })
      const ofGroup = (id: string, message: object) => ({ ...message, kind: 'group measured', group: id })
      // The innermost group takes 60 dB off the bass. So next to the hat there is nothing loud in the one around it, which turns the hat up by 4 dB.
      const [quiet, louder] = [{ ...bass, energy: bass.energy * gain(-60) }, { ...hat, energy: hat.energy * gain(4) }]
      const model = send(start(), [
        clock(0), song(), { kind: 'sources', list: [click_, listed('hat', { groups: ['inner', 'outer'] }), listed('bass', { groups: ['innermost', 'inner', 'outer'] })], groups: ['outer', 'inner', 'innermost'].map((id) => ({ id, label: id, color: 0 })) },
        ...['click', 'hat', 'bass', 'innermost', 'inner', 'outer'].map((of) => mixer(of)), playback(true), clock(500),
        heard('click', [{ row: 2, energy: 250 }], []), heard('hat', [hat], ['inner', 'outer']), heard('bass', [bass], ['innermost', 'inner', 'outer']),
        ofGroup('innermost', heard('innermost', [quiet], ['inner', 'outer'])), ofGroup('inner', heard('inner', [quiet, louder], ['outer'])), ofGroup('outer', heard('outer', [quiet, louder], [])),
      ])
      expect(loudest(look(model), 'hat') - loudest(look(model), 'click')).toBeCloseTo(dB(0.005 / 250) + 4, 1)
    })
    test('a fader in a group that is all the way down changes nothing for the others', () => {
      const list = [click_, listed('drum', { groups: ['inner', 'outer'] }), listed('hat', { groups: ['outer'] })]
      let model = send(start(), [
        clock(0), song(), { kind: 'sources', list, groups: ['inner', 'outer'].map((id) => ({ id, label: id, color: 0 })) },
        ...['click', 'drum', 'hat', 'outer'].map((of) => mixer(of)), mixer('inner', { faderDb: '-inf' }), playback(true),
      ])
      for (const beat of beats) {
        const own = { faderDb: -Math.max(0, beat - 3) }
        const inner = { group: 'inner', faderDb: '-inf' } as const
        const heard = (id: string, energy: number, then: readonly Knobs[]) => ({ ...measuredMessage(id, 1 + Math.floor(beat / 4), { dots: [{ row: id === 'drum' || id === 'inner' ? row : 30, step: middle, energy }], then }), from: beat, to: beat + 1 })
        const ofGroup = (id: string, message: object) => ({ ...message, kind: 'group measured', group: id })
        model = send(model, [
          clock((beat + 1) * 500), ...(beat > 3 ? [mixer('drum', own)] : []), heard('click', 250, [{}]), heard('drum', 250, [own, inner, { group: 'outer' }]), heard('hat', 0.005, [{}, { group: 'outer' }]),
          ofGroup('inner', heard('inner', 250 * gain(own.faderDb), [inner, { group: 'outer' }])), ofGroup('outer', heard('outer', 0.005 * gain(4), [{}])),
        ])
        // The hat is 47 dB below the click, and its group turns it up by 4.
        expect([beat, (loudest(look(model), 'hat') - loudest(look(model), 'click')).toFixed(1)]).toEqual([beat, (dB(0.005 / 250) + 4).toFixed(1)])
      }
    })
    test('a move is no effect either on a track at the same pitch that is not moved', () => {
      let model = send(start(), [
        clock(0), song(), { kind: 'sources', list: [click_, ...['kick', 'hat'].map((id) => listed(id, { groups: ['outer'] }))], groups: [{ id: 'outer', label: 'outer', color: 0 }] },
        ...['click', 'kick', 'hat', 'outer'].map((of) => mixer(of)), playback(true),
      ])
      for (const beat of beats) {
        // The hat is hit before its fader drops in the first beat, and saved after that.
        const dropped = { faderDb: -12 }
        const heard = (id: string, energy: number, then: readonly Knobs[]) => ({ ...measuredMessage(id, 1 + Math.floor(beat / 4), { dots: [{ row: id === 'click' ? 2 : row, step: middle, energy }], then }), from: beat, to: beat + 1 })
        model = send(model, [
          clock((beat + 1) * 500), ...(beat === 0 ? [mixer('hat', dropped)] : []), heard('click', 250, [{}]), heard('kick', 2.5, [{}, { group: 'outer' }]), heard('hat', 2.5, [dropped, { group: 'outer' }]),
          { ...heard('outer', 2.5 + 2.5 * (beat === 0 ? 1 : gain(-12)), [{}]), kind: 'group measured', group: 'outer' },
        ])
        expect([beat, loudest(look(model), 'kick').toFixed(2)]).toEqual([beat, '-20.00'])
      }
    })
    test('a sound that comes in while it is moved, where only the group itself had sound, is a track and not the group', () => {
      const inRows = (energies: Readonly<Record<number, number>>) => Float64Array.from(rows, (_, i) => energies[i] ?? 0)
      const [here, loud] = [rows[row], rows[2]]
      if (here === undefined || loud === undefined) throw new Error('no such row')
      const before = changeBetween(inRows({ 2: 1 }), inRows({ 2: 1 }), inRows({ 2: 1, [row]: 0.1 }))
      expect([before.boost(here), before.left(here)]).toEqual([1, 1])
      const into = inRows({ 2: 1, [row]: 1 })
      // A quarter came out of what was saved, and the slider let through at least half of that and at most twice as much.
      const guess = changeBetween(into, into, inRows({ 2: 1, [row]: 0.25 }), before, { least: inRows({ 2: 1, [row]: 0.5 }), most: inRows({ 2: 1, [row]: 2 }) })
      expect([guess.boost(here), guess.left(here), guess.boost(loud), guess.left(loud)]).toEqual([0.25, 0, 1, 0])
      // Half of it was the group's own. That explains it if as much went in as when that was learned.
      const half = changeBetween(inRows({ [row]: 1 }), inRows({ [row]: 1 }), inRows({ [row]: 20 * 10 ** 1.2 / 10 }))
      const same = changeBetween(inRows({ [row]: 1.5 }), inRows({ [row]: 1.5 }), inRows({ [row]: 20 * 10 ** 1.2 / 10 }), half, { least: inRows({ [row]: 0.9 }), most: inRows({ [row]: 1.6 }) })
      expect(half.left(here)).toBeCloseTo(0.5, 9)
      expect([same.boost(here), same.left(here)]).toEqual([half.boost(here), half.left(here)])
      // New frequencies, 60 dB below the rest, from the move itself.
      const quiet = (energy: number) => inRows({ 2: 1, [row]: energy })
      const noise = changeBetween(quiet(1e-6), quiet(1e-6), quiet(1e-5), noEffect, { least: quiet(1e-7), most: quiet(1e-6) })
      expect([noise.boost(here), noise.left(here)]).toEqual([1, 0])
    })
  })
})
