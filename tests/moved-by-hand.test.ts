// A slider that is moved by hand while the song plays is not something the effects of a group did: INVARIANTS.md rule 19, GAPS.md "Groups".
// Each stretch is saved with one place of each slider, seen a little after its middle, and comes in a little after it was played. Seen in Live on 2027-01-01.
import * as fc from 'fast-check'
import { describe, expect, test } from 'vitest'
import { look, start, type Picture } from '../src/core'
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
  /** What the effects of each group do, in dB. */
  readonly effects: { readonly inner: number; readonly outer: number }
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
function playedInLive(moves: readonly Move[], { start: atStart = {}, effects, savedAt, late, order, step = middle, outerBeats = 1 }: Way) {
  const places: readonly { readonly of: Slider; readonly at: number; readonly knobs: Knobs }[] = moves.reduce<{ of: Slider; at: number; knobs: Knobs }[]>((made, { of, at, to, steps }) => {
    const from = made.filter((one) => one.of === of).at(-1)?.knobs ?? atStart[of] ?? {}
    const between = (i: number): Knobs => ({ ...to, faderDb: faderOf(from) + ((faderOf(to) - faderOf(from)) * i) / steps })
    return [...made, ...Array.from({ length: steps }, (_, i) => ({ of, at: at + i / 10, knobs: between(i + 1) }))]
  }, [])
  const placeAt = (of: Slider, beat: number) => places.filter((one) => one.of === of && one.at <= beat).at(-1)?.knobs ?? atStart[of] ?? {}
  // All the way left, a pan doubles what is on the left. In the middle it changes nothing about how much there is.
  const letsThrough = (knobs: Knobs) => gain(faderOf(knobs)) * (step === farLeft && knobs.pan === -50 ? 2 : 1)
  /** What gets past these sliders in one beat, as they really moved. */
  const past = (sliders: readonly Slider[], beat: number) => {
    const edges = [beat, ...places.map(({ at }) => at).filter((at) => at > beat && at < beat + 1), beat + 1]
    return edges.slice(1).reduce((sum, to, i) => {
      const from = edges[i] ?? beat
      return sum + (to - from) * sliders.reduce((product, of) => product * letsThrough(placeAt(of, from)), 1)
    }, 0)
  }
  const stretch = (id: string, beat: number, energy: number, sliders: readonly Slider[], at = step) => {
    const dots: readonly Dot[] = [{ row: id === 'click' ? 2 : row, step: at, energy }]
    const then = sliders.map((of, i): Knobs => ({ ...placeAt(of, beat + savedAt), ...(i > 0 ? { group: of } : {}) }))
    return { ...measuredMessage(id, 1 + Math.floor(beat / 4), { dots, then: then.length > 0 ? then : [{}] }), from: beat, to: beat + 1 }
  }
  const ofGroup = (id: 'inner' | 'outer', message: object) => ({ ...message, kind: 'group measured', group: id })
  const arriving = beats.map((beat) => {
    const intoOuter = (beat: number) => 2.5 * past(['drum', 'inner'], beat) * gain(effects.inner)
    const first = beat + 1 - outerBeats
    const outer = beats.filter((one) => one >= first && one <= beat).reduce((sum, one) => sum + intoOuter(one), 0) * gain(effects.outer)
    const three: readonly (readonly object[])[] = [
      [stretch('drum', beat, 2.5, ['drum', 'inner', 'outer'])],
      [ofGroup('inner', stretch('inner', beat, 2.5 * past(['drum'], beat) * gain(effects.inner), ['inner', 'outer']))],
      (beat + 1) % outerBeats === 0 ? [{ ...ofGroup('outer', stretch('outer', first, outer, ['outer'])), to: beat + 1 }] : [],
    ]
    return { at: beat + 1 + late, messages: [clock((beat + 1 + late) * 500), stretch('click', beat, 250, [], middle), ...order.flatMap((i) => three[i] ?? [])] }
  })
  const told = places.map(({ of, at, knobs }) => ({ at, messages: [mixer(of, knobs)] }))
  const inOrder = [...told, ...arriving].sort((one, other) => one.at - other.at)
  const rightAt = (beat: number) => {
    const sliders: readonly Slider[] = ['drum', 'inner', 'outer']
    return dB(0.01 * sliders.reduce((product, of) => product * letsThrough(placeAt(of, beat)), 1)) + effects.inner + effects.outer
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
  /** How far off the drum is each time that sound comes in, by beat. */
  const offAt = (moves: readonly Move[], way: Way) => {
    const { opening, inOrder, rightAt } = playedInLive(moves, way)
    let model = opening
    return inOrder.flatMap(({ at, messages }) => {
      model = send(model, messages)
      return messages.length > 1 ? [{ at, off: Math.abs(loudest(look(model), 'drum') - rightAt(at)) }] : []
    })
  }
  const fromTo = (from: number, to: number, steps: number) => offAt([{ of: 'drum', at: 0.3, to: { faderDb: to }, steps }], { ...halving, start: { drum: { faderDb: from } } })
  // While it moves, a stretch is saved with one place of the fader, so it is not exact. It is half a dB at most in a ride this slow.
  test.each([[0, -16], [-16, 0]])('a ride from %i to %i dB that starts with the song, before anything is known about the groups', (from, to) => {
    const off = fromTo(from, to, 60)
    expect(off).toHaveLength(beats.length)
    for (const one of off) expect(one.off, `at beat ${one.at}`).toBeLessThan(0.5)
  })
  test('a pan that is ridden from the start', () => {
    const moves = Array.from({ length: 30 }, (_, i): Move => ({ of: 'drum', at: 0.3 + i / 5, to: { pan: -i - 1 }, steps: 1 }))
    // While the pan moves, the drum is left out of the picture.
    const after = offAt(moves, { ...halving, step: 8 }).filter(({ at }) => at > 8)
    expect(after).not.toHaveLength(0)
    for (const one of after) expect(one.off, `at beat ${one.at}`).toBeLessThan(1)
  })
  test.each([[0, -16], [-16, 0]])('a jump from %i to %i dB in the first beat is taken for an effect only until the next beat is heard', (from, to) => {
    const late = fromTo(from, to, 1).filter(({ at }) => at > 10)
    expect(late).not.toHaveLength(0)
    for (const one of late) expect(one.off, `at beat ${one.at}`).toBeLessThan(0.5)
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
  /** One beat of a track in a group, and of the click. */
  const inGroup = (id: string, beat: number, dots: readonly Dot[], faderDb = 0) =>
    ({ ...measuredMessage(id, 1 + Math.floor(beat / 4), { dots, then: [{ faderDb }, { group: 'outer' }] }), from: beat, to: beat + 1 })
  const ofTheGroup = (beat: number, dots: readonly Dot[]) =>
    ({ ...inGroup('outer', beat, dots), kind: 'group measured', group: 'outer', mixers: measuredMessage('outer', 1, { dots: [], then: [{}] }).mixers })
  const click = (beat: number) => ({ ...measuredMessage('click', 1 + Math.floor(beat / 4), { dots: [{ row: 2, step: middle, energy: 250 }], then: [{}] }), from: beat, to: beat + 1 })
  const kickAndHat = [
    clock(0), song(), { kind: 'sources', list: [click_, listed('kick', { groups: ['outer'] }), listed('hat', { groups: ['outer'] })], groups: [{ id: 'outer', label: 'outer', color: 0 }] },
    ...['click', 'kick', 'hat', 'outer'].map((of) => mixer(of)), playback(true),
  ]
  const at = (row: number, energy: number): Dot => ({ row, step: middle, energy })
  test('while the track is silent, it does not hold up what the group does to the others', () => {
    // The group starts to turn the kick down by 10 dB, while the fader of the silent hat is dragged.
    const model = send(start(), [...kickAndHat, ...beats.flatMap((beat) => [
      mixer('hat', { faderDb: -beat }), click(beat), inGroup('kick', beat, [at(row, 2.5)]), inGroup('hat', beat, [], -beat), ofTheGroup(beat, [at(row, beat < 4 ? 2.5 : 0.25)]),
    ])])
    // A little of the second before the change is still in it.
    expect(loudest(look(model), 'kick')).toBeCloseTo(-30, 0)
  })
  test('of a track that comes in while it is ridden, when only another track in its group was heard before', () => {
    // The group turns everything down by 10 dB. The kick is silent for two bars, and its fader goes down 1 dB in each beat after that.
    const model = send(start(), [...kickAndHat, ...beats.flatMap((beat) => {
      const faderDb = Math.min(0, 7 - beat)
      const kick = beat < 8 ? 0 : 2.5
      return [
        mixer('kick', { faderDb }), click(beat), inGroup('kick', beat, [at(row, kick)], faderDb), inGroup('hat', beat, [at(40, 2.5)]),
        ofTheGroup(beat, [at(row, 0.1 * kick * gain(faderDb)), at(40, 0.25)]),
      ]
    })])
    // A little of the silence before it came in is still in it.
    expect(loudest(look(model), 'kick')).toBeCloseTo(-20 - 10 - 8, 0)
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
      // What the groups do has to be known before the first move: no one can tell a jump in the very first sound from an effect.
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
})
