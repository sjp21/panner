// A pan that automation moves: each moment is judged as if the pan had been there in all the bars it is judged by. The rule: DESIGN.md, "The look".
import * as fc from 'fast-check'
import { describe, expect, test } from 'vitest'
import { look, places, type Everywhere, type Model, type Picture } from '../src/core'
import { db, expected, mistakes, type Part } from './by-the-rules'
import { mixer, play, playback, playDrums, playSound, rowOf, set } from './messages'
import { hear, loop, measuredMessage, picture, send, type Dot, type Knobs, type Take } from './song'

/** Zero dB, in a row of its own. */
const loud: Take = { id: 'loud', bars: Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8].map((bar) => [bar, [{ dots: [{ row: 50, step: 16, energy: 1 }] }]])) }
const dry = (energy: number, row = 20, step = 16): Dot => ({ row, step, energy })
/** As much everywhere from 50L to 50R. The outer two positions stand for less width: DESIGN.md, decision 24. */
const even = (each: number, row = 20): readonly Dot[] => Array.from({ length: 33 }, (_, step) => dry((step === 0 || step === 32 ? 2 : 3) * each, row, step))

const auto = { panAutomation: 'active' } as const
/** Its pans when a stretch was heard: its own, and then its group's. */
type Heard = { readonly dots: readonly Dot[]; readonly pans: readonly number[] }
const knobs = (pans: readonly number[]): readonly Knobs[] => pans.map((pan) => ({ pan, ...auto }))
/** A track, or what is given, whose pans automation moves. Bar 1 is the first. */
const moved = (bars: readonly (readonly Heard[])[], more: Partial<Take> = {}): Take => ({
  id: 'moved', now: knobs(bars[0]?.[0]?.pans ?? [0]), bars: Object.fromEntries(bars.map((bar, i) => [i + 1, bar.map(({ dots, pans }) => ({ dots, then: knobs(pans) }))])), ...more,
})
/** It goes from one pan to another in equal steps, each as long as the others. */
const sweep = (dots: readonly Dot[], from: number, to: number, bars: number, inEach: number, pansAt = (pan: number): readonly number[] => [pan]) =>
  Array.from({ length: bars }, (_, bar) => Array.from({ length: inEach }, (_, i) => ({ dots, pans: pansAt(from + ((to - from) * (bar * inEach + i)) / (bars * inEach - 1)) })))

const everywhere = (shown: Picture): Everywhere => {
  if (shown.everywhere === 'nothing heard yet') throw new Error('nothing heard yet')
  return shown.everywhere
}
const close = (number: number): unknown => (Number.isFinite(number) ? expect.closeTo(number, 5) : number)
type List = keyof Everywhere
const rowIn = (shown: Picture, list: List, row = 20) => everywhere(shown)[list].slice(row * 101, row * 101 + 101)
const at = (shown: Picture, list: List, place: number, row = 20) => rowIn(shown, list, row)[place]
const expectRow = (shown: Picture, list: List, want: (place: number) => number, row = 20) => {
  expect(rowIn(shown, list, row), `${list} in row ${row}`).toEqual(places.map((place) => close(want(place))))
}
/** One dry track from here to there, and nothing wide. */
const expectPath = (shown: Picture, from: number, to: number, row = 20) => {
  expectRow(shown, 'wide', () => 0, row)
  expectRow(shown, 'tracks', (place) => (place >= from - 4 && place <= to + 4 ? 1 : 0), row)
  expect(places.filter((place) => (at(shown, 'crest', place, row) ?? NaN) > -Infinity), 'where it sits').toEqual(places.filter((place) => place >= from && place <= to))
}
/** It plays this now, in half of a bar that was not heard in full, with its pans here. */
const now = (model: Model, { dots, pans }: Heard, bar = 9) => send(model, [
  playback(true), mixer('moved', knobs(pans)[0]), ...knobs(pans).slice(1).map((group, i) => mixer(`moved: group ${i + 1}`, group)),
  { ...measuredMessage('moved', bar, { dots, then: knobs(pans).map((one, i) => (i === 0 ? one : { ...one, group: `moved: group ${i}` })) }), pass: 2, to: bar * 4 - 2 },
])

describe('a dry track whose pan is swept', () => {
  test('sits on its whole path, and counts once', () => {
    // 40 places in 8 bars, in steps of one place: 5 in each bar, and every step has an energy of 0.1.
    const shown = picture([loud, moved(sweep([dry(0.1)], -20, 19, 8, 5))], 1, 8)
    expectPath(shown, 30, 69)
    expectRow(shown, 'crest', (place) => (place >= 30 && place <= 69 ? -10 : -Infinity))
    // Every place on the path has all 5 places of one of the bars within reach.
    expectRow(shown, 'all', (place) => {
      const beyond = Math.max(0, 30 - place, place - 69)
      return beyond <= 4 ? db(0.1 * (5 - beyond)) : -Infinity
    })
  })

  test.each([[20, 8, 16], [40, 8, 16], [40, 1, 16], [40, 1, 64], [100, 8, 16], [100, 2, 50], [17, 8, 3]])('%i places over %i bars, in %i stretches each', (span, bars, inEach) => {
    const swept = sweep([dry(1 / inEach)], -span / 2, span / 2, bars, inEach)
    const shown = picture([loud, moved(swept)], 1, 8)
    expectRow(shown, 'wide', () => 0)
    const path = places.filter((place) => Math.abs(place - 50) <= span / 2 + 4)
    expect(new Set(path.map((place) => at(shown, 'tracks', place)))).toEqual(new Set([1]))
    expect(Math.max(...rowIn(shown, 'tracks'))).toBe(1)
    // The other way round, and in one bar of it.
    const back = picture([loud, moved([...swept].reverse())], 1, 8)
    expect(everywhere(back).tracks).toEqual(everywhere(shown).tracks)
    expectRow(back, 'wide', () => 0)
    expectRow(picture([loud, moved(swept)], bars), 'wide', () => 0)
  })

  test('sits only where it is while it plays: the first time, and every time after that', () => {
    const swept = sweep([dry(0.1)], -20, 20, 8, 16)
    for (const before of [0, 1, 4, 8]) {
      const model = hear([loud, moved(swept.slice(0, before))])
      for (const pan of [-20, -7.3, 0, 12.5, 20]) {
        const shown = look(now(model, { dots: [dry(0.05)], pans: [pan] }))
        expect(shown.shows.kind).toBe('right now')
        const there = 50 + Math.sign(pan) * Math.round(Math.abs(pan))
        expectPath(shown, there, there)
        expect(at(shown, 'crest', there)).toBeCloseTo(-10, 5)
      }
    }
  })

  test('sits there too when its group is swept, or both at once', () => {
    const group = sweep([dry(0.1)], -20, 20, 8, 16, (pan) => [0, pan])
    expectPath(picture([loud, moved(group)], 1, 8), 30, 70)
    expectPath(look(now(hear([loud, moved(group)]), { dots: [dry(0.05)], pans: [0, 12] })), 62, 62)
    // 10L into 10R is C again, whatever either of them does.
    const against = sweep([dry(0.1)], -20, 20, 8, 16, (pan) => [pan, -pan])
    expectPath(picture([loud, moved(against)], 1, 8), 50, 50)
    // Each slider turns the sound by as much as it would alone, near enough: 10R twice is 19R or 20R.
    const shown = picture([loud, moved(sweep([dry(0.1)], -10, 10, 8, 16, (pan) => [pan, pan]))], 1, 8)
    expectRow(shown, 'wide', () => 0)
    expect(Math.max(...rowIn(shown, 'tracks'))).toBe(1)
    expect([at(shown, 'tracks', 31), at(shown, 'tracks', 69)]).toEqual([1, 1])
  })

  test('the own sound of a group too', () => {
    // The drum plays in its row. The group adds a dry sound in row 40, and its pan goes over 32 places in one bar.
    const then = (pan: number) => ({ group: 'drums', pan, ...auto })
    const pans = Array.from({ length: 32 }, (_, i) => i - 16)
    const model = send(set, [play('click', 1, 1000), mixer('drums', { pan: 0, ...auto }), ...pans.flatMap((pan, i) => {
      const part = { from: i / 8, to: (i + 1) / 8 }
      return [play('drum', 1, 10, { ...part, then: [{}, then(pan)] }), { ...playDrums(1, { ...part, then: [{ pan, ...auto }] }), sound: playSound('drum', 1, [dry(10, rowOf.drum), dry(100, 40)]).sound }]
    })])
    const shown = loop(model, 1)
    expect(shown.sounds.map(({ id }) => id)).toEqual(['click', 'drum', 'drums'])
    for (const row of [rowOf.drum, 40]) {
      expectRow(shown, 'wide', () => 0, row)
      expectRow(shown, 'tracks', (place) => (place >= 34 - 4 && place <= 65 + 4 ? 1 : 0), row)
      expect(places.filter((place) => (at(shown, 'crest', place, row) ?? NaN) > -Infinity)).toEqual(pans.map((pan) => 50 + pan))
    }
  })

  const out = { faderDb: '-inf', faderAutomation: 'active' } as const
  const off = { on: false, onAutomation: 'active' } as const
  test.each<[string, Knobs, Knobs]>([
    ['its own fader', out, {}], ['its own switch', off, {}], ["its group's fader", {}, out], ["its group's switch", {}, off],
  ])('a loud pad right after it, kept out of the mix by %s, does not make it wide', (_, own, group) => {
    const swept = sweep([dry(0.1)], -20, 20, 3, 16, (pan) => [pan, 0])
    const verse = moved(swept)
    const automated = { ...auto, faderAutomation: 'active', onAutomation: 'active' } as const
    const pad = (own: Knobs, group: Knobs) => ({ ...verse, now: [automated, automated], bars: { ...verse.bars, 4: [{ dots: even(100), then: [{ pan: 20, ...auto, ...own }, { ...auto, ...group }] }] } })
    expectPath(picture([loud, pad(own, group)], 1, 3), 30, 70)
    // With the pad in the mix, the bar beside it is wide.
    expect(Math.max(...rowIn(picture([loud, pad({}, {})], 1, 3), 'wide'))).toBeGreaterThan(-20)
  })

  test("a loud pad right after it that its group's effects take out does not make it wide", () => {
    const played = (bar: number, i: number, dots: readonly Dot[], pan: number, past: readonly Dot[]) => {
      const part = { from: i / 4, to: (i + 1) / 4 }
      return [
        playSound('drum', bar, dots, { ...part, then: [{ pan, ...auto }, { group: 'drums' }] }),
        { ...playDrums(bar, part), sound: playSound('drum', bar, past).sound },
      ]
    }
    const pans = Array.from({ length: 48 }, (_, i) => -20 + (40 * i) / 47)
    const shown = (past: readonly Dot[]) => loop(send(set, [
      ...[1, 2, 3, 4].map((bar) => play('click', bar, 1000)), mixer('drum', { ...auto }),
      ...pans.flatMap((pan, i) => played(1 + Math.floor(i / 16), i % 16, [dry(10)], pan, [dry(10)])),
      ...Array.from({ length: 16 }, (_, i) => played(4, i, even(100), 0, past)).flat(),
    ]), 1, 3)
    expectPath(shown([]), 30, 70)
    expect(Math.max(...rowIn(shown(even(100)), 'wide'))).toBeGreaterThan(-20)
  })

  test('another track on its path makes two, and only within reach of it', () => {
    const shown = picture([loud, moved(sweep([dry(0.1)], -20, 19, 8, 5)), { id: 'parked', now: [{ pan: 10 }], bars: { 1: [{ dots: [dry(0.1)] }] } }], 1, 8)
    expectRow(shown, 'tracks', (place) => (Math.abs(place - 60) <= 4 ? 2 : place >= 26 && place <= 73 ? 1 : 0))
    expectRow(shown, 'wide', () => 0)
  })

  test('two sounds in one track both sit where they are', () => {
    // At C they are at 19L and 19R. The steps are finer than one place.
    const shown = picture([loud, moved(sweep([dry(0.01, 20, 10), dry(0.01, 20, 22)], -12, 12, 4, 50))], 1, 4)
    expectRow(shown, 'wide', () => 0)
    expect([places.filter((place) => at(shown, 'tracks', place) === 1).length > 2 * 24, Math.max(...rowIn(shown, 'tracks'))]).toEqual([true, 1])
  })
})

describe('a swept track that is dry in one part of the song and wide in another', () => {
  // Dry in bars 1 to 4, and 12 dB louder and wide in bars 6 to 8. Its pan goes on from bar to bar.
  const verse = sweep([dry(0.01)], -30, 0, 4, 8)
  const chorus = sweep(even(0.0002), 5, 30, 3, 8)
  const model = hear([loud, moved([...verse, [], ...chorus])])

  test('is a track in the one, and wide in the other', () => {
    expectPath(loop(model, 1, 4), 20, 50)
    for (const bar of [6, 7, 8]) for (const place of [20, 50, 80]) expect([bar, at(loop(model, bar), 'wide', place), at(loop(model, bar), 'tracks', place)]).toEqual([bar, 1, 0])
  })

  test('also when the dry part is played again, with its pan where the chorus had it', () => {
    expectPath(look(now(model, { dots: [dry(0.005)], pans: [20] })), 70, 70)
  })
})

describe('what is wide stays wide under a swept pan', () => {
  const isLit = (shown: Picture, place: number, row: number) => (at(shown, 'all', place, row) ?? NaN) > -45

  test.each([[20], [40], [60]])('a pad, and a drum that is narrow in its lows, over %i places', (span) => {
    const swept = sweep([...even(0.0005, 30), dry(0.05, 10)], -span / 2, span / 2, 8, 8)
    const model = hear([loud, moved(swept)])
    for (const shown of [loop(model, 1, 8), loop(model, 3), look(now(model, { dots: [...even(0.005, 30), dry(0.05, 10)], pans: [span / 4] }))]) {
      const lit = places.filter((place) => isLit(shown, place, 30))
      expect(lit.length).toBeGreaterThan(95)
      for (const place of lit) expect([place, at(shown, 'wide', place, 30), at(shown, 'tracks', place, 30)]).toEqual([place, 1, 0])
      expectRow(shown, 'wide', () => 0, 10)
      expect(Math.max(...rowIn(shown, 'tracks', 10))).toBe(1)
    }
  })

  test('a bar that goes from 50L to 50R and back', () => {
    const jumps = (dots: readonly Dot[], pans: readonly number[]) => picture([loud, moved([1, 2].map(() => pans.map((pan) => ({ dots, pans: [pan] }))))], 1, 2)
    const track = jumps([dry(0.05)], [-50, 50, -50, 50])
    expectRow(track, 'wide', () => 0)
    expectRow(track, 'tracks', (place) => (place <= 4 || place >= 96 ? 1 : 0))
    // It is at each end twice in a bar.
    expectRow(track, 'crest', (place) => (place === 0 || place === 100 ? db(0.1) : -Infinity))
    // A pad that is at C in between is wide there, and at one place at either end, as it is with a slider that stays there.
    const pad = jumps(even(0.001), [-50, 0, 50, 0])
    expect([10, 30, 50, 70, 90].map((place) => at(pad, 'wide', place))).toEqual([1, 1, 1, 1, 1])
    expect(places.filter((place) => (at(pad, 'crest', place) ?? NaN) > -Infinity)).toEqual([0, 100])
    const still = (pan: number, place: number) => at(jumps(even(0.001), [pan]), 'crest', place) ?? NaN
    expect([at(pad, 'crest', 0), at(pad, 'crest', 100)]).toEqual([still(-50, 0), still(50, 100)].map(close))
  })

  // In GAPS.md, "Where a sound sits, while it changes".
  test('an Auto Pan device moves the sound before the slider, so once it goes far enough it is a wide sound to core', () => {
    // In each bar it is at so many of the 33 positions, each for as long as the others, and it moves on by one in every bar.
    const around = (count: number) => picture([loud, moved(Array.from({ length: 16 }, (_, bar) => [{ dots: Array.from({ length: count }, (_, i) => dry(0.01, 20, bar + i)), pans: [0] }]))], 8)
    expect([at(around(17), 'wide', 50), at(around(17), 'tracks', 50)]).toEqual([1, 0])
    expect([at(around(2), 'wide', 25), at(around(2), 'tracks', 25)]).toEqual([0, 1])
  })
})

/** Steps of 0.7 dB, so that nothing is exactly 10 or 45 dB apart, where rounding would decide. */
const level = fc.integer({ min: 2, max: 50 }).map((steps) => 10 ** (-0.07 * steps))
const row = fc.integer({ min: 20, max: 22 })
const dots = fc.tuple(
  fc.array(fc.record({ row, step: fc.oneof(fc.integer({ min: 0, max: 32 }), fc.constant(16)), energy: level }), { maxLength: 3 }),
  fc.array(fc.record({ row, from: fc.integer({ min: 0, max: 32 }), length: fc.integer({ min: 2, max: 33 }), energy: level }), { maxLength: 2 }),
).map(([spikes, blocks]) => {
  const all = [...blocks.flatMap(({ row, from, length, energy }) => Array.from({ length: Math.min(length, 33 - from) }, (_, i) => ({ row, step: from + i, energy }))), ...spikes]
  return [...new Map(all.map((dot) => [`${dot.row} ${dot.step}`, dot])).values()]
})
// Also pans between two places, pans that are almost the same, and the far ends.
const pan = fc.oneof(fc.integer({ min: -50, max: 50 }), fc.integer({ min: -497, max: 497 }).map((n) => n / 10), fc.integer({ min: 0, max: 9 }).map((n) => n / 10), fc.constantFrom(-50, 50))
const pans = (count: number) => fc.tuple(...Array.from({ length: count }, () => pan))
const swept = fc.record({ isReturn: fc.integer({ min: 0, max: 5 }).map((n) => n === 0), groups: fc.integer({ min: 0, max: 2 }) }).chain(({ isReturn, groups }) => {
  const part = fc.record({ dots, pans: pans(groups + 1) })
  const bar = fc.array(part, { minLength: 1, maxLength: 3 })
  // A bar is often the one before it, somewhere else.
  const sameSound = fc.tuple(dots, fc.array(pans(groups + 1), { minLength: 3, maxLength: 6 })).map(([dots, all]) => [0, 1, 2].map((bar) => all.filter((_, i) => i % 3 === bar).map((pans): Part => ({ dots, pans }))))
  return fc.record({ isReturn: fc.constant(isReturn), bars: fc.oneof(sameSound, fc.array(bar, { minLength: 3, maxLength: 3 })), now: part })
})
const among = [20, 21, 22, 40]
const still: Part = { dots: [dry(1, 40)], pans: [0] }
const asTakes = (all: readonly { readonly isReturn: boolean; readonly bars: readonly (readonly Part[])[] }[]) =>
  all.map(({ isReturn, bars }, i) => moved(bars, { id: `sound ${i}`, kind: isReturn ? 'return' : 'track', now: knobs(bars[0]?.[0]?.pans ?? []) }))

describe('on random sweeps', () => {
  test('every number is what the rules say', async () => {
    const found = { narrow: 0, wide: 0, both: 0 }
    await fc.assert(fc.property(fc.array(swept, { minLength: 1, maxLength: 3 }), fc.constantFrom({ from: 1, to: 3 }, { from: 2, to: 2 }, { from: 2, to: 3 }), (random, { from, to }) => {
      const all = [{ isReturn: false, bars: [[still], [still], [still]] }, ...random]
      const shown = everywhere(picture(asTakes(all), from, to))
      expect(mistakes(shown, expected(all, among, { from, to }), among, 1e-6)).toEqual([])
      for (const wide of shown.wide.filter((_, spot) => shown.all[spot] !== -Infinity)) found[wide === 0 ? 'narrow' : wide === 1 ? 'wide' : 'both']++
    }))
    for (const count of Object.values(found)) expect(count).toBeGreaterThan(20)
  })

  test('while playing too', async () => {
    await fc.assert(fc.property(fc.array(swept, { minLength: 1, maxLength: 3 }), (random) => {
      const all = [{ isReturn: false, bars: [[still], [still], [still]], now: still }, ...random]
      const moment = all.flatMap(({ now: { dots, pans } }, i) => {
        const [own, ...groups] = knobs(pans)
        const named = groups.map((group, n) => ({ ...group, group: `sound ${i}: group ${n + 1}` }))
        return [mixer(`sound ${i}`, own), ...named.map(({ group, ...knobs }) => mixer(group, knobs)), { ...measuredMessage(`sound ${i}`, 4, { dots: dots.map((dot) => ({ ...dot, energy: dot.energy / 2 })), then: [own ?? {}, ...named] }), to: 14, pass: 2 }]
      })
      const shown = look(send(hear(asTakes(all)), [playback(true), ...moment]))
      expect(shown.shows.kind).toBe('right now')
      // What plays now is smoothed in numbers of four bytes, so it is a little less exact.
      expect(mistakes(everywhere(shown), expected(all, among, { now: all.map(({ now }) => now) }), among, 1e-5)).toEqual([])
    }))
  })

  test('a bar looks as it would if the sliders had stayed there in every bar', async () => {
    const bar = fc.record({ dots, pan: fc.integer({ min: -50, max: 50 }) })
    // So loud that it is zero dB whatever the pans do, because what is open goes by that.
    const loudest = { ...loud, bars: { 1: [{ dots: [dry(1000, 50)] }] } }
    await fc.assert(fc.property(fc.array(bar, { minLength: 3, maxLength: 3 }), (bars) => {
      const model = hear([loudest, moved(bars.map(({ dots, pan }) => [{ dots, pans: [pan] }]))])
      bars.forEach(({ pan }, i) => {
        const stayed = hear([loudest, { id: 'moved', now: [{ pan }], bars: Object.fromEntries(bars.map(({ dots }, i) => [i + 1, [{ dots }]])) }])
        const [one, other] = [everywhere(loop(model, i + 1)), everywhere(loop(stayed, i + 1))]
        expect([one.wide, one.tracks]).toEqual([other.wide.map((wide) => close(wide)), other.tracks])
      })
    }))
  })
})
