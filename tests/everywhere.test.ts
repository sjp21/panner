// Picture.everywhere: what is at every spot at once, and of what kind. The rules: DESIGN.md "Level at a spot" and "The look".
// The answers are worked out by hand here, and for random mixes by a second version at the end that shares nothing with core.
import * as fc from 'fast-check'
import { describe, expect, test } from 'vitest'
import { inDb, look, places, rows, type Everywhere, type Picture } from '../src/core'
import { sourceId } from '../src/core/units'
import { clock, mixer, play, playback, playDrums, playSound, rowOf, set, soloing, song } from './messages'
import { atRest, hear, loop, looping, measuredMessage, picture, send, type Dot, type Knobs, type Take } from './song'

/** Zero dB: a dry track at C with an energy of 1, in a row of its own. */
const loud: Take = { id: 'loud', bars: Object.fromEntries([1, 2, 3].map((bar) => [bar, [{ dots: [{ row: 50, step: 16, energy: 1 }] }]])) }
const dry = (energy: number, row = 20, step = 16): Dot => ({ row, step, energy })
/** Sound that gives each place from 41 to 59 `each`, and every other place a little less or the same. 50L and 50R stand for less width: DESIGN.md, decision 24. */
const even = (each: number, row = 20): readonly Dot[] => Array.from({ length: 33 }, (_, step) => ({ row, step, energy: (step === 0 || step === 32 ? 2 : 3) * each }))
/** More at C than an even sound has there. */
const evenWithMore = (each: number, more: number, row = 20) => even(each, row).map((dot) => (dot.step === 16 ? { ...dot, energy: dot.energy + more } : dot))
/** Equally loud from one of the 33 positions to another. */
const block = (from: number, to: number, row = 20): readonly Dot[] => Array.from({ length: to - from + 1 }, (_, i) => ({ row, step: from + i, energy: from + i === 0 ? 2e-3 : 3e-3 }))
const take = (id: string, bars: readonly (readonly Dot[])[], more: Partial<Take> = {}): Take => ({ id, bars: Object.fromEntries(bars.map((dots, i) => [i + 1, [{ dots }]])), ...more })
const db = (energy: number) => 10 * Math.log10(energy)

const everywhere = (shown: Picture): Everywhere => {
  if (shown.everywhere === 'nothing heard yet') throw new Error('nothing heard yet')
  return shown.everywhere
}
const close = (number: number): unknown => (Number.isFinite(number) ? expect.closeTo(number, 6) : number)
type List = keyof Everywhere
/** One row of a list, where everything that is not named is `otherwise`. */
const expectRow = (shown: Picture, list: List, row: number, want: (place: number) => number) =>
  expect(everywhere(shown)[list].slice(row * 101, row * 101 + 101), `${list} in row ${row}`).toEqual(places.map((place) => close(want(place))))
const at = (shown: Picture, list: List, place: number, row = 20) => everywhere(shown)[list][row * 101 + place]
const isNear = (place: number, other: number) => Math.abs(place - other) <= 4
const within = (...others: readonly number[]) => (place: number) => others.filter((other) => isNear(place, other)).length
/** The rows in which a sound that is faint at C everywhere counts as sitting there. */
const rowsWhereItSits = (shown: Picture) => rows.filter((row) => row < 40 && (at(shown, 'crest', 50, row) ?? NaN) > -Infinity)

describe('one sound', () => {
  test('a dry track is narrow: nothing is wide, and it counts once where it is drawn', () => {
    const shown = picture([loud, take('guitar', [[dry(0.1)]], { now: [{ pan: 20 }] })], 1)
    expectRow(shown, 'all', 20, (place) => (isNear(place, 70) ? -10 : -Infinity))
    expectRow(shown, 'crest', 20, (place) => (place === 70 ? -10 : -Infinity))
    expectRow(shown, 'tracks', 20, within(70))
    for (const list of ['wide', 'returns'] as const) expectRow(shown, list, 20, () => 0)
  })

  test('each list has every spot, the lowest row first, and nothing where nothing sounds', () => {
    const shown = everywhere(picture([loud, take('guitar', [[dry(0.1, 0, 0)]], { now: [{ pan: -50 }] })], 1))
    // At 50L Live makes what is on the left twice as loud.
    expect(shown.crest.flatMap((level, spot) => (level === -Infinity ? [] : [[spot, level]]))).toEqual([[0, close(db(0.2))], [50 * 101 + 50, 0]])
    expect(shown.tracks.flatMap((count, spot) => (count === 0 ? [] : [spot]))).toEqual([0, 1, 2, 3, 4, ...[46, 47, 48, 49, 50, 51, 52, 53, 54].map((place) => 50 * 101 + place)])
    for (const list of Object.values(shown)) expect(list).toHaveLength(60 * 101)
  })

  test('an even sound is wide everywhere, and no track sits there', () => {
    const shown = picture([loud, take('pad', [even(0.001)])], 1)
    expectRow(shown, 'wide', 20, () => 1)
    expectRow(shown, 'returns', 20, () => 0)
    expectRow(shown, 'crest', 20, () => -Infinity)
    expectRow(shown, 'tracks', 20, () => 0)
    expect(at(shown, 'all', 50)).toBeCloseTo(db(0.009), 6)
  })

  test('a drum is narrow in its lows and wide above', () => {
    const shown = picture([loud, take('drum', [[dry(0.1, 10), ...even(0.001, 30)]])], 1)
    expectRow(shown, 'wide', 10, () => 0)
    expectRow(shown, 'crest', 10, (place) => (place === 50 ? -10 : -Infinity))
    expectRow(shown, 'wide', 30, () => 1)
    expectRow(shown, 'crest', 30, () => -Infinity)
  })

  test('what sticks out of its own even sound is narrow, and the rest of it is wide', () => {
    const shown = picture([loud, take('voice', [evenWithMore(0.001, 0.011)])], 1)
    // Within 4 places of C: 9 times 0.001 that is even, and 0.011 on top.
    expectRow(shown, 'wide', 20, (place) => (isNear(place, 50) ? 9 / 20 : 1))
    expectRow(shown, 'crest', 20, (place) => (place === 50 ? db(0.011) : -Infinity))
    expectRow(shown, 'tracks', 20, within(50))
  })
})

describe('where a sound sits', () => {
  test('it has to stick out by more than 6 dB, which is 3.98 times as much', () => {
    expect(at(picture([loud, take('voice', [evenWithMore(0.001, 0.00297)])], 1), 'crest', 50)).toBe(-Infinity)
    expect(at(picture([loud, take('voice', [evenWithMore(0.001, 0.00299)])], 1), 'crest', 50)).toBeCloseTo(db(0.00299), 6)
  })

  test('even means over 17 places, 8 on either side', () => {
    // Positions 14 to 19 fill the places 44 to 59, which is 16 of them. Positions 16 to 21 fill 50 to 66, which is 17.
    const [narrow, wide] = [block(14, 19), block(16, 21)].map((dots) => picture([loud, take('synth', [dots])], 1))
    for (const place of places.slice(44, 60)) expect(narrow && at(narrow, 'wide', place)).toBe(0)
    for (const place of places.slice(50, 67)) expect(wide && at(wide, 'wide', place)).toBe(1)
  })

  test('at the two ends the 17 places are cut off', () => {
    // 10 places at 50L are even there. 10 places in the middle are not.
    const [left, right, middle] = [block(0, 3), block(0, 3).map((dot) => ({ ...dot, step: 32 - dot.step })), block(14, 17)].map((dots) => picture([loud, take('synth', [dots])], 1))
    expect([left && at(left, 'wide', 2), right && at(right, 'wide', 98), middle && at(middle, 'wide', 48)]).toEqual([1, 1, 0])
  })

  test('at an end, 9 places are enough to be even, if they start at the very end', () => {
    /** The places that are filled, and how much of it is wide, for these positions at 32L. Mirrored it has to be the same. */
    const atTheEnd = (from: number, to: number) => {
      const sides = [-1, 1].map((side) => everywhere(picture([loud, take('synth', [block(from, to).map((dot) => ({ row: 20, step: side < 0 ? dot.step : 32 - dot.step, energy: 3e-3 }))], { now: [{ pan: 32 * side }] })], 1)))
      const [left = [], right = []] = sides.map(({ all, wide }, i) => {
        const row = places.map((place) => 20 * 101 + (i === 0 ? place : 100 - place))
        return [row.filter((spot) => all[spot] !== -Infinity).length - 4, wide[row[1] ?? NaN]]
      })
      expect(right).toEqual(left)
      return left
    }
    // What is drawn reaches 4 places further in than what is filled.
    expect(atTheEnd(0, 8)).toEqual([9, 1])
    expect(atTheEnd(0, 7)).toEqual([8, 0])
    // From 49L to 40L, with nothing at 50L.
    expect(atTheEnd(1, 10)).toEqual([11, 0])
  })

  test.each([[5, [15]], [8, [14, 15, 16]], [15, [13, 14, 15, 16, 17]], [40, [12, 13, 14, 15, 16, 17, 18]], [1e5, [12, 13, 14, 15, 16, 17, 18]]])('the three rows above and below count for less and less: %i times as much in row 15', (more, want) => {
    // Every row is even, and row 15 has more at C. An even row has 1/97 of its energy at C, because 31 positions have 3 and two have 2.
    // Row 15 has (1 + 3 * more) / (97 + 3 * more) there. Weighed by 1, 3/4, 1/2 or 1/4, next to all the other rows with their
    // own weights, that is 6 dB above even from 4.4, 6.1, 10.1 and 29.5 times as much, for the rows at 0, 1, 2 and 3 from it.
    const first = [...rows.slice(0, 40).filter((row) => row !== 15).flatMap((row) => even(0.001, row)), ...evenWithMore(0.001, 0.003 * more, 15)]
    // The second bar is so faint that it changes nothing about the first. It shows where the sound sits.
    const second = rows.slice(0, 40).map((row) => dry(1e-9, row))
    expect(rowsWhereItSits(picture([loud, take('drum', [first, second])], 2))).toEqual(want)
  })

  test('a row counts by how its sound is spread, and not by how loud it is', () => {
    // Row 21 is a thousand times as loud and even. Row 20 still says that it sits at C.
    const shown = picture([loud, take('bass', [[...evenWithMore(1e-6, 1e-4), ...even(1e-3, 21)]])], 1)
    expect(at(shown, 'crest', 50)).toBeCloseTo(-40, 6)
  })

  test('is judged in each bar with the ones before and after it, in the section or not', () => {
    // On its own, bar 2 sticks out by less than 6 dB.
    const second = evenWithMore(0.001, 0.0015)
    const shown = picture([loud, take('voice', [[dry(0.1)], second])], 2)
    expect(at(shown, 'crest', 50)).toBeCloseTo(db(0.0015), 5)
    expect(at(shown, 'wide', 50)).toBeCloseTo(9 / 10.5, 5)
    const alone = picture([loud, take('voice', [[], second])], 2)
    expect([at(alone, 'crest', 50), at(alone, 'wide', 50)]).toEqual([-Infinity, 1])
    // And the other way round: a pad that is narrow for one bar is still a pad.
    const pad = picture([loud, take('pad', [even(0.1), [dry(0.01)]])], 2)
    expect([at(pad, 'crest', 50), at(pad, 'wide', 50), at(pad, 'all', 50)]).toEqual([-Infinity, 1, close(-20)])
  })

  test('a bar further away says nothing, also when the one in between was not heard', () => {
    const second = evenWithMore(0.001, 0.0015)
    const silentOrNotHeard: readonly Take['bars'][] = [{ 2: [{ dots: [] }] }, {}]
    for (const between of silentOrNotHeard) {
      for (const dryBar of [1, 5]) {
        const voice = { id: 'voice', bars: { [dryBar]: [{ dots: [dry(0.1)] }], ...between, 3: [{ dots: second }] } }
        expect(at(picture([loud, voice], 3), 'crest', 50)).toBe(-Infinity)
        expect(at(picture([loud, { ...voice, bars: { ...voice.bars, [dryBar === 1 ? 2 : 4]: [{ dots: [dry(0.1)] }] } }], 3), 'crest', 50)).toBeCloseTo(db(0.0015), 5)
      }
    }
  })

  test('a dry verse stays narrow when the same track is wide and 12 dB louder after it', () => {
    const verse = Array.from({ length: 4 }, () => [dry(0.1)])
    const chorus = Array.from({ length: 16 }, () => even(0.1 * 10 ** 1.2 / 97))
    const model = hear([{ ...loud, bars: { 1: loud.bars[1] ?? [], 20: loud.bars[1] ?? [] } }, take('voice', [...verse, ...chorus])])
    for (const [from, to] of [[1, 4], [1, 1], [4, 4]] as const) {
      const shown = loop(model, from, to)
      expectRow(shown, 'wide', 20, () => 0)
      expectRow(shown, 'crest', 20, (place) => (place === 50 ? -10 : -Infinity))
      expectRow(shown, 'tracks', 20, within(50))
    }
    expectRow(loop(model, 6, 20), 'wide', 20, () => 1)
    expectRow(loop(model, 6, 20), 'tracks', 20, () => 0)
    // In the whole song both show. At every spot the loudest bar is wide, and what sat there in the verse is no part of that bar.
    expectRow(loop(model, 1, 20), 'wide', 20, () => 1)
    expect([at(loop(model, 1, 20), 'crest', 50), at(loop(model, 1, 20), 'tracks', 50)]).toEqual([close(-10), 1])
  })

  test('what sat in one bar is no part of a louder one after it, where it does not sit', () => {
    // With its neighbors, bar 2 has (0.2 + 0.04) / 0.04 as much at C as is even, which is over 6 dB. Bar 3 has (0.1 + 0.08) / 0.08.
    const shown = picture([loud, take('voice', [[dry(0.1)], [dry(0.1)], even(0.04), even(0.04)])], 1, 4)
    expectRow(shown, 'wide', 20, () => 1)
    expectRow(shown, 'crest', 20, (place) => (place === 50 ? -10 : -Infinity))
  })

  test('a bar that is heard anew says something about the one before it and the one after it', () => {
    // Bars 9 and 10, and 19 and 20, are in different parts of the song, as core adds it up.
    const second = evenWithMore(0.001, 0.0015)
    for (const [bar, next] of [[9, 10], [10, 9], [19, 20], [20, 19], [14, 15]] as const) {
      const before = looping(atRest(hear([loud, { id: 'voice', bars: { [bar]: [{ dots: second }], [next]: [{ dots: [] }] } }])), bar)
      expect([at(look(before), 'crest', 50), at(look(before), 'wide', 50)]).toEqual([-Infinity, 1])
      const after = look(send(before, [{ ...measuredMessage('voice', next, { dots: [dry(0.1)] }), pass: 2 }]))
      expect([at(after, 'crest', 50), at(after, 'wide', 50)]).toEqual([expect.closeTo(db(0.0015), 5), expect.closeTo(9 / 10.5, 5)])
    }
  })

  test('a bar past the end of the song no longer counts, unless the section shows it', () => {
    const heard = atRest(hear([loud, take('pad', [[dry(0.01)], even(0.1)])]))
    expect(at(loop(heard, 1), 'crest', 50)).toBe(-Infinity)
    const trimmed = send(heard, [song({ end: 4 })])
    expect(at(loop(trimmed, 1), 'crest', 50)).toBeCloseTo(-20, 6)
    expect(at(loop(trimmed, 1, 2), 'crest', 50)).toBe(-Infinity)
  })
})

describe('returns', () => {
  const delay = (dots: readonly Dot[], pan = 0) => take('delay', [dots], { kind: 'return', now: [{ pan }] })

  test('all of a return is a return, also where it sits at one place', () => {
    const shown = picture([loud, delay([dry(0.1)])], 1)
    for (const list of ['wide', 'returns'] as const) expectRow(shown, list, 20, (place) => (isNear(place, 50) ? 1 : 0))
    expectRow(shown, 'all', 20, (place) => (isNear(place, 50) ? -10 : -Infinity))
    expectRow(shown, 'crest', 20, () => -Infinity)
    expectRow(shown, 'tracks', 20, () => 0)
  })

  test('next to a track, it counts for its share of the energy', () => {
    const shown = picture([loud, take('guitar', [[dry(0.1)]]), delay([dry(0.3)], 3)], 1)
    for (const list of ['wide', 'returns'] as const) expectRow(shown, list, 20, (place) => (isNear(place, 50) ? (isNear(place, 53) ? 0.75 : 0) : isNear(place, 53) ? 1 : 0))
    expectRow(shown, 'crest', 20, (place) => (place === 50 ? -10 : -Infinity))
    expectRow(shown, 'tracks', 20, within(50))
  })

  test('a wide track is wide and not a return', () => {
    const shown = picture([loud, take('guitar', [[dry(0.018)]]), take('pad', [even(0.001)]), delay([dry(0.009)])], 1)
    expect([at(shown, 'wide', 50), at(shown, 'returns', 50)]).toEqual([close(0.5), close(0.25)])
    expect([at(shown, 'wide', 70), at(shown, 'returns', 70)]).toEqual([1, 0])
  })

  test('each sound says whether it is a return', () => {
    expect(picture([loud, delay([dry(0.1)])], 1).sounds.map(({ id, isReturn }) => [id, isReturn])).toEqual([['loud', false], ['delay', true]])
  })
})

describe('counting tracks', () => {
  const two = (one: number, other: number, apart = 0) => picture([loud, take('one', [[dry(one)]]), take('other', [[dry(other)]], { now: [{ pan: apart }] })], 1)

  test('a track counts down to 10 dB below the loudest one there', () => {
    expect(at(two(10, 1), 'tracks', 50)).toBe(2)
    expect(at(two(1, 10), 'tracks', 50)).toBe(2)
    expect(at(two(10, 0.99), 'tracks', 50)).toBe(1)
    expect(at(two(0.99, 10), 'tracks', 50)).toBe(1)
  })

  test.each([[-44.9, 1], [-45, 1], [-45.1, 0]])('at %f dB it counts just as the outline does', (faderDb, count) => {
    const shown = picture([loud, take('guitar', [[dry(1)]], { now: [{ faderDb }] })], 1)
    const guitar = shown.track(sourceId('guitar'))
    expect(at(shown, 'tracks', 50)).toBe(count)
    expect(guitar !== 'not heard' && rows.slice(20, 21).flatMap((row) => places.slice(50, 51).map((place) => guitar.outline.at(place, row)))).toEqual([count === 1 ? 'inside' : 'outside'])
  })

  test('two that are each too faint do not count together', () => {
    const shown = two(10 ** -4.6, 10 ** -4.6)
    expect(at(shown, 'all', 50)).toBeGreaterThan(-45)
    expect(at(shown, 'tracks', 50)).toBe(0)
  })

  test('only its narrow part has to be that loud', () => {
    // All of the voice is louder than 10 dB below the guitar, and its narrow part is not.
    const shown = picture([loud, take('guitar', [[dry(0.1)]]), take('voice', [evenWithMore(0.001, 0.009)])], 1)
    expect(at(shown, 'tracks', 50)).toBe(1)
    expect(at(picture([loud, take('guitar', [[dry(0.1)]]), take('voice', [evenWithMore(0.001, 0.0101)])], 1), 'tracks', 50)).toBe(2)
  })

  test('a track reaches 4 places, and its crest does not', () => {
    for (const apart of [4, 5]) {
      const shown = two(0.1, 0.1, apart)
      expectRow(shown, 'tracks', 20, within(50, 50 + apart))
      expectRow(shown, 'crest', 20, (place) => (place === 50 || place === 50 + apart ? -10 : -Infinity))
    }
  })

  test('the narrow part of one track is added up over its neighbors', () => {
    // Two sounds in one track, 6 places apart, 3 dB too faint for the line on their own.
    const shown = picture([loud, take('guitar', [[dry(10 ** -4.7), dry(10 ** -4.7, 20, 18)]])], 1)
    expectRow(shown, 'tracks', 20, (place) => (place >= 52 && place <= 54 ? 1 : 0))
  })

  test('the crest is the loudest track, and not all of them together', () => {
    const shown = two(0.1, 0.2)
    expect(at(shown, 'crest', 50)).toBeCloseTo(db(0.2), 6)
    expect(at(shown, 'all', 50)).toBeCloseTo(db(0.3), 6)
  })
})

describe('the loudest bar', () => {
  /** The voice is narrow in bar 1, and louder but even in bar 2. The guitar plays only in bar 1. */
  const mix = [loud, take('voice', [[dry(0.01)], even(0.002)]), take('guitar', [[dry(0.006)], []])]

  test('each sound goes by its own', () => {
    const shown = picture(mix, 1, 2)
    expect(at(shown, 'wide', 50)).toBeCloseTo(18 / 24, 6)
    // Neither bar has both, so there is less in all.
    expect(at(shown, 'all', 50)).toBeCloseTo(db(0.018), 6)
    expect([at(picture(mix, 1), 'wide', 50), at(picture(mix, 2), 'wide', 50)]).toEqual([0, 1])
  })

  test('the crest and the count go by the loudest bar of the narrow part', () => {
    const shown = picture(mix, 1, 2)
    expect([at(shown, 'crest', 50), at(shown, 'tracks', 50)]).toEqual([close(-20), 2])
    expect([at(picture(mix, 2), 'crest', 50), at(picture(mix, 2), 'tracks', 50)]).toEqual([-Infinity, 0])
  })

  test('neighbors are added up in each bar, not after it', () => {
    const shown = picture([loud, take('guitar', [[dry(0.1), dry(0.01, 20, 17)], [dry(0.01), dry(0.1, 20, 17)]])], 1, 2)
    expect(at(shown, 'all', 50)).toBeCloseTo(db(0.11), 6)
    const faint = picture([loud, take('guitar', [[dry(10 ** -4.6)], [dry(10 ** -4.6, 20, 17)]])], 1, 2)
    expect(at(faint, 'tracks', 50)).toBe(0)
  })

  test('of two that are equally loud, the first in the song, whichever was heard first', () => {
    // From 46 to 54 both bars are the very same. Only in bar 1 does the even part go on for 17 places.
    const first = evenWithMore(0.001, 0.02)
    const bars = [first, first.filter(({ step }) => step >= 14 && step <= 18)]
    const message = (bar: number) => measuredMessage('voice', bar, { dots: bars[bar - 1] ?? [] })
    for (const order of [[1, 2], [2, 1]]) {
      const shown = loop(send(hear([loud, take('voice', [])]), order.map(message)), 1, 2)
      expect(at(shown, 'wide', 50)).toBeCloseTo(9 / 29, 6)
      expect(at(loop(send(hear([loud, take('voice', [])]), order.map(message)), 2), 'wide', 50)).toBeCloseTo(8 / 29, 6)
    }
  })
})

describe('while playing', () => {
  const guitar = rowOf.guitar
  /** Half a bar, which is never heard in full. The click is zero dB. */
  const half = (bar: number, dots: readonly Dot[]) => [playback(true), { ...playSound('guitar', bar, dots, { pass: 2, to: 2 }) }]
  const before = send(set, [play('click', 1, 1000)])
  const row = (shown: Picture, list: List) => at(shown, list, 50, guitar)

  test('before any bar of a sound was heard, the current moment says where it sits', () => {
    const narrow = look(send(before, half(1, [dry(50, guitar)])))
    expect(narrow.shows.kind).toBe('right now')
    expect([row(narrow, 'all'), row(narrow, 'wide'), row(narrow, 'crest'), row(narrow, 'tracks')]).toEqual([close(-10), 0, close(-10), 1])
    const wide = look(send(before, half(1, even(1, guitar))))
    expect([row(wide, 'wide'), row(wide, 'crest')]).toEqual([1, -Infinity])
  })

  test('after that it still does, and what was heard before plays no part', () => {
    const pad = send(before, [playSound('guitar', 1, even(100, guitar))])
    const shown = look(send(pad, half(2, [dry(50, guitar)])))
    expect([row(shown, 'all'), row(shown, 'wide'), row(shown, 'crest'), row(shown, 'tracks')]).toEqual([close(-10), 0, close(-10), 1])
    const voice = send(before, [playSound('guitar', 1, [dry(100, guitar)])])
    const bump = look(send(voice, half(2, evenWithMore(1, 1, guitar))))
    expect([row(bump, 'crest'), row(bump, 'wide')]).toEqual([-Infinity, 1])
  })

  test('faint noise in a bar that was heard before does not make a new dry note wide', () => {
    const hiss = send(before, [playSound('guitar', 1, even(1e-9, guitar))])
    const shown = look(send(hiss, half(2, [dry(50, guitar)])))
    expectRow(shown, 'wide', guitar, () => 0)
    expectRow(shown, 'crest', guitar, (place) => (place === 50 ? -10 : -Infinity))
    expectRow(shown, 'tracks', guitar, within(50))
  })

  describe('after other notes', () => {
    /** A dry bass was heard in the guitar's row, and now half of bar 2 plays this. */
    const then = (...dots: readonly Dot[]) => look(send(send(before, [playSound('guitar', 1, [dry(100, guitar)])]), half(2, dots)))

    test('a new note is narrow and counts before its bar is full, however far it is from what was heard', () => {
      for (const up of [0, 3, 4, 12]) {
        const shown = then(dry(50, guitar + up))
        expectRow(shown, 'wide', guitar + up, () => 0)
        expectRow(shown, 'crest', guitar + up, (place) => (place === 50 ? -10 : -Infinity))
        expectRow(shown, 'tracks', guitar + up, within(50))
      }
    })

    test('so is a dry track at a place where it was never heard', () => {
      // Position 24 is 25R. In the same row, C was heard.
      const shown = then(dry(50, guitar, 24))
      expectRow(shown, 'wide', guitar, () => 0)
      expectRow(shown, 'crest', guitar, (place) => (place === 75 ? -10 : -Infinity))
      expectRow(shown, 'tracks', guitar, within(75))
    })

    test('a wide sound in new rows is wide', () => {
      const shown = then(...even(1, guitar + 4))
      expectRow(shown, 'wide', guitar + 4, () => 1)
      expectRow(shown, 'crest', guitar + 4, () => -Infinity)
      expectRow(shown, 'tracks', guitar + 4, () => 0)
    })

    test('two notes at once are narrow, also where a pad was heard', () => {
      const pad = send(before, [playSound('guitar', 1, even(1, guitar))])
      const shown = look(send(pad, half(2, [dry(50, guitar), dry(50, guitar + 12)])))
      for (const at of [guitar, guitar + 12]) {
        expectRow(shown, 'wide', at, () => 0)
        expectRow(shown, 'crest', at, (place) => (place === 50 ? -10 : -Infinity))
      }
    })

    test('once its bar is full, the new note is heard like any other, and a stop changes nothing', () => {
      const heard = send(before, [playSound('guitar', 1, [dry(100, guitar)]), playback(true), playSound('guitar', 2, [dry(100, guitar + 12)], { pass: 2 })])
      for (const shown of [look(heard), loop(send(heard, [playback(false)]), 1, 2)]) expectRow(shown, 'crest', guitar + 12, (place) => (place === 50 ? -10 : -Infinity))
    })
  })

  test('the current moment is the only bar there is', () => {
    const shown = look(send(send(before, [playSound('guitar', 1, [dry(100, guitar), dry(100, 40)])]), half(2, [dry(50, guitar)])))
    expect([at(shown, 'all', 50, 40), at(shown, 'crest', 50, 40), at(shown, 'tracks', 50, 40)]).toEqual([-Infinity, -Infinity, 0])
  })

  test('so it does after bars in which it only rested', () => {
    const rested = send(before, [playSound('guitar', 1, [])])
    const shown = look(send(rested, half(2, [dry(50, guitar)])))
    expect([row(shown, 'wide'), row(shown, 'crest')]).toEqual([0, close(-10)])
  })

  test('it follows a slider, and a bar that was just heard', () => {
    let model = send(before, [playSound('guitar', 1, [dry(100, guitar)]), ...half(1, [dry(50, guitar)])])
    expect(row(look(model), 'crest')).toBeCloseTo(-10, 6)
    model = send(model, [mixer('guitar', { pan: 30 }), clock(1e6)])
    expectRow(look(model), 'crest', guitar, (place) => (place === 80 ? -10 : -Infinity))
    expectRow(look(model), 'wide', guitar, () => 0)
    // Then it plays a pad for a whole bar, and after a second of a dry sound a third of what counts is still the pad.
    model = send(model, [playSound('guitar', 1, even(1000, guitar), { pass: 3 })])
    expectRow(look(model), 'crest', guitar, () => -Infinity)
    expectRow(look(send(model, [playSound('guitar', 2, [dry(1000, guitar)], { pass: 3, to: 2 })])), 'crest', guitar, () => -Infinity)
    expect(at(look(send(model, [playSound('guitar', 2, [dry(1e5, guitar)], { pass: 3, to: 2 })])), 'crest', 80, guitar)).toBeGreaterThan(0)
  })

  test('a return is a return', () => {
    const shown = look(send(before, [playback(true), play('reverb', 1, 50, { pass: 2, to: 2 })]))
    expect([at(shown, 'returns', 50, rowOf.reverb), at(shown, 'tracks', 50, rowOf.reverb)]).toEqual([1, 0])
    expect(shown.sounds.map(({ id, isReturn }) => [id, isReturn])).toEqual([['reverb', true]])
  })
})

describe('what is in it', () => {
  test('nothing heard yet is not silence', () => {
    expect(look(set).everywhere).toBe('nothing heard yet')
    expect(loop(hear([loud]), 5).everywhere).toBe('nothing heard yet')
    const silent = everywhere(picture([take('guitar', [[]])], 1))
    expect(new Set([...silent.all, ...silent.crest])).toEqual(new Set([-Infinity]))
    expect(new Set([...silent.wide, ...silent.returns, ...silent.tracks])).toEqual(new Set([0]))
  })

  test('a track whose pan is being moved is left out, until it is let go', () => {
    const heard = send(hear([loud, take('guitar', [[dry(0.1)]])]), [clock(10_000)])
    expect(at(look(heard), 'tracks', 50)).toBe(1)
    const moving = send(heard, [mixer('guitar', { pan: 20 })])
    expect(everywhere(look(moving))).toEqual(everywhere(picture([loud], 1)))
    const still = send(moving, [clock(11_000)])
    expectRow(look(still), 'crest', 20, (place) => (place === 70 ? -10 : -Infinity))
  })

  test('the group itself counts as one more sound', () => {
    // The effects of the group leave the drum as it is, and add a dry sound in row 40 and an even one in row 45.
    const added = { ...playDrums(1), sound: playSound('drum', 1, [dry(10, rowOf.drum), dry(100, 40), ...even(1, 45)]).sound }
    const shown = loop(send(set, [play('click', 1, 1000), play('drum', 1, 10, { then: [{}, { group: 'drums' }] }), added]), 1)
    expect([at(shown, 'crest', 50, 40), at(shown, 'tracks', 50, 40), at(shown, 'wide', 50, 40)]).toEqual([close(-10), 1, 0])
    expect([at(shown, 'crest', 50, 45), at(shown, 'tracks', 50, 45), at(shown, 'wide', 50, 45)]).toEqual([-Infinity, 0, 1])
    expect(shown.sounds.map(({ id, isReturn }) => [id, isReturn])).toEqual([['click', false], ['drum', false], ['drums', false]])
  })

  test('a track is as loud as the last that was heard of the effects of its group', () => {
    const heard = (bus: number, pass: number) => [play('click', 1, 1000, { pass }), play('drum', 1, 100, { pass, then: [{}, { group: 'drums' }] }), playDrums(1, { pass }, bus)]
    let model = atRest(set)
    const levels = [...heard(100, 1), ...heard(10, 2)].map((message) => {
      model = send(model, [message])
      return at(loop(model, 1), 'crest', 50, rowOf.drum)
    })
    expect(levels.slice(2)).toEqual([-10, -10, -10, -20].map(close))
  })

  test('a solo shows only what is soloed, on the scale of the full mix, and judges it by what was heard in the solo', () => {
    const { guitar, reverb } = rowOf
    const solo = { pass: 2, soloed: ['guitar'] }
    const mix = send(set, [playback(true), play('click', 1, 1000), playSound('guitar', 1, even(100, guitar)), play('reverb', 1, 100), playback(false)])
    const soloed = loop(send(mix, [soloing('guitar'), playback(true), play('click', 1, 1000, solo), play('guitar', 1, 100, solo), play('reverb', 1, 10, solo), playback(false)]), 1)
    expectRow(soloed, 'crest', guitar, (place) => (place === 50 ? -10 : -Infinity))
    expectRow(soloed, 'wide', guitar, () => 0)
    expectRow(soloed, 'returns', reverb, (place) => (isNear(place, 50) ? 1 : 0))
    expect(at(soloed, 'all', 50, reverb)).toBeCloseTo(-20, 6)
    expectRow(soloed, 'all', rowOf.click, () => -Infinity)
    expectRow(loop(mix, 1), 'wide', guitar, () => 1)
  })

  test('the level is the one that pointing gives', () => {
    const shown = picture([loud, take('pad', [evenWithMore(0.001, 0.01), even(0.002)]), take('reverb', [[], even(0.001)], { kind: 'return' })], 1, 2)
    expect(everywhere(shown).all).toEqual(rows.flatMap((row) => places.map((place) => {
      const spot = shown.at(place, row)
      return spot.state === 'heard' ? inDb(spot.level) : -Infinity
    })))
  })
})

/** Everything that decides a picture, worked out again the slow and simple way. */
type Made = { readonly isReturn: boolean; readonly bars: readonly (readonly Dot[])[] }
const sum = (list: readonly number[]) => list.reduce((total, one) => total + one, 0)
const inReach = (list: readonly number[], place: number, reach: number) => list.slice(Math.max(0, place - reach), place + reach + 1)
/** DESIGN.md, decisions 24 and 29: what two neighbors share is spread evenly over the gap between them. */
function placed(dots: readonly Dot[], row: number): number[] {
  const amounts = Array.from({ length: 33 }, (_, step) => sum(dots.filter((dot) => dot.row === row && dot.step === step).map(({ energy }) => Math.fround(energy))))
  const isOuter = (step: number) => step === 0 || step === 32
  const where = amounts.map((_, step) => 50 + Math.sign(step - 16) * Math.round(Math.abs(step - 16) * 3.125 + 1e-9))
  const on = Array.from({ length: 101 }, () => 0)
  const put = (place: number | undefined, energy: number) => { if (place !== undefined) on[place] = (on[place] ?? 0) + energy }
  amounts.forEach((energy, step) => { put(where[step], energy) })
  for (let step = 1; step < 33; step++) {
    const [left = 0, right = 0] = [step - 1, step].map((one) => (amounts[one] ?? 0) * (isOuter(one) ? 1.5 : 1))
    const shared = Math.min(left, right)
    const [from = 0, to = 0] = [where[step - 1], where[step]]
    const given = [step - 1, step].map((one) => shared * (isOuter(one) ? 2 / 3 : 1 / 2))
    put(from, -(given[0] ?? 0))
    put(to, -(given[1] ?? 0))
    // A place where two gaps meet gets half of what the places between have, from each of them.
    const parts = Array.from({ length: to - from + 1 }, (_, i) => ((i === 0 && step !== 1) || (i === to - from && step !== 32) ? 0.5 : 1))
    parts.forEach((part, i) => { put(from + i, (sum(given) * part) / sum(parts)) })
  }
  // Taking away and adding leaves traces that are not there.
  return on.map((energy) => (energy < 1e-15 ? 0 : energy))
}
const evenOf = (list: readonly number[]) => {
  const lows = list.map((_, place) => Math.min(...inReach(list, place, 8)))
  return lows.map((_, place) => Math.max(...inReach(lows, place, 8)))
}
/** By row, and then the 101 places. Everything that is not in one of these rows is silent. Shown are these bars, or what each sound plays at this moment. */
function expected(made: readonly Made[], among: readonly number[], what: { readonly from: number; readonly to: number } | { readonly now: readonly (readonly Dot[])[] }) {
  const sounds = made.map(({ isReturn, bars }, i) => {
    const inBars = bars.map((dots) => among.map((row) => placed(dots, row)))
    /** Whether each place sticks out, by its share of the row, added up over the rows around it. */
    const sitsIn = (sound: readonly (readonly number[])[]) => {
      const shares = sound.map((list) => list.map((energy) => (sum(list) === 0 ? 0 : energy / sum(list))))
      return among.map((row) => {
        const u = places.map((place) => sum(among.map((other, r) => Math.max(0, 1 - Math.abs(other - row) / 4) * (shares[r]?.[place] ?? NaN))))
        const even = evenOf(u)
        return u.map((share, place) => !isReturn && share > (even[place] ?? NaN) * 10 ** 0.6)
      })
    }
    const added = (sounds: readonly (readonly (readonly number[])[])[]) => among.map((_, r) => places.map((place) => sum(sounds.map((sound) => sound[r]?.[place] ?? NaN))))
    const inSight = 'now' in what ? [among.map((row) => placed(what.now[i] ?? [], row))] : inBars.slice(what.from - 1, what.to)
    const judgedFrom = (n: number) => ('now' in what ? inSight : inBars.slice(Math.max(0, what.from + n - 2), what.from + n + 1))
    const narrow = inSight.map((bar, n) => {
      const sits = sitsIn(added(judgedFrom(n)))
      return bar.map((list, r) => { const even = evenOf(list); return list.map((energy, place) => (sits[r]?.[place] === true ? energy - (even[place] ?? NaN) : 0)) })
    })
    return { isReturn, inBars: inSight, narrow, heard: inBars }
  })
  const allBars = made[0]?.bars ?? []
  const zero = Math.max(...allBars.flatMap((_, bar) => among.flatMap((_, r) => places.map((place) => sum(sounds.map(({ heard }) => heard[bar]?.[r]?.[place] ?? 0))))))
  const near = (list: readonly number[] | undefined, place: number) => sum(inReach(list ?? [], place, 4))
  return among.map((_, r) => places.map((place) => {
    const each = sounds.map(({ isReturn, inBars, narrow }) => {
      const loudness = inBars.map((bar) => near(bar[r], place))
      const bar = loudness.indexOf(Math.max(...loudness))
      const all = loudness[bar] ?? NaN
      return { isReturn, all, wide: all - near(narrow[bar]?.[r], place), narrow: Math.max(...narrow.map((one) => near(one[r], place))), crest: Math.max(...narrow.map((one) => one[r]?.[place] ?? NaN)) }
    })
    const bars = sounds[0]?.inBars ?? []
    const total = sum(each.map(({ all }) => all))
    const loudest = Math.max(...each.map(({ narrow }) => narrow))
    return {
      all: db(Math.max(...bars.map((_, bar) => sum(sounds.map(({ inBars }) => near(inBars[bar]?.[r], place))))) / zero),
      wide: total === 0 ? 0 : sum(each.map(({ wide }) => wide)) / total,
      returns: total === 0 ? 0 : sum(each.filter(({ isReturn }) => isReturn).map(({ all }) => all)) / total,
      crest: db(Math.max(...each.map(({ crest }) => crest)) / zero),
      tracks: each.filter(({ narrow }) => narrow > 0 && db(narrow / zero) >= -45 && narrow >= loudest / 10).length,
    }
  }))
}

// Steps of 0.7 dB, so that nothing is exactly 10 or 45 dB apart, where rounding would decide.
const energyOf = (steps: number) => 10 ** (-0.07 * steps)
const level = fc.integer({ min: 2, max: 70 }).map(energyOf)
const from20 = fc.integer({ min: 20, max: 23 })
const spikesIn = (inRow: fc.Arbitrary<number>) => fc.array(fc.record({ row: inRow, step: fc.oneof(fc.integer({ min: 0, max: 32 }), fc.integer({ min: 15, max: 17 })), energy: fc.oneof(level, fc.integer({ min: 2, max: 25 }).map(energyOf)) }), { maxLength: 6 })
const spreadIn = (inRow: fc.Arbitrary<number>) => fc.array(fc.record({ row: inRow, from: fc.integer({ min: 0, max: 32 }), length: fc.integer({ min: 2, max: 33 }), energy: level }), { maxLength: 4 })
  .map((all) => all.flatMap(({ row, from, length, energy }) => Array.from({ length: Math.min(length, 33 - from) }, (_, i) => ({ row, step: from + i, energy }))))
const inRows = (row: fc.Arbitrary<number>) => fc.oneof({ weight: 1, arbitrary: fc.constant([]) }, { weight: 5, arbitrary: fc.tuple(spikesIn(row), spreadIn(row)).map((dots) => dots.flat()) })
  // Two dots at one spot would be one in the message.
  .map((dots) => [...new Map(dots.map((dot) => [`${dot.row} ${dot.step}`, dot])).values()])
const inOneBar = inRows(from20)
const made = fc.record({ isReturn: fc.integer({ min: 0, max: 3 }).map((n) => n === 0), bars: fc.tuple(inOneBar, inOneBar, inOneBar) })
const sections = fc.constantFrom({ from: 1, to: 1 }, { from: 2, to: 2 }, { from: 3, to: 3 }, { from: 1, to: 2 }, { from: 2, to: 3 }, { from: 1, to: 3 })

const mistakes = (shown: Everywhere, want: ReturnType<typeof expected>, among: readonly number[], rounding = 1e-7) => (['all', 'wide', 'returns', 'crest', 'tracks'] as const).flatMap((list) => rows.flatMap((row) => places.flatMap((place) => {
  const [is = NaN, should = NaN] = [shown[list][row * 101 + place], want[among.indexOf(row)]?.[place]?.[list] ?? (list === 'all' || list === 'crest' ? -Infinity : 0)]
  // Rounding can leave a trace of a narrow part where there is none.
  return is === should || Math.abs(is - should) < rounding || (list === 'crest' && Math.max(is, should) < -120) ? [] : [`${list}, row ${row}, place ${place}: ${is}, not ${should}`]
})))

describe('on random mixes', () => {
  test('every number is what the rules say', async () => {
    const found = { narrow: 0, wide: 0, both: 0, several: 0 }
    await fc.assert(fc.property(fc.array(made, { minLength: 1, maxLength: 4 }), sections, (random, { from, to }) => {
      const all = [{ isReturn: false, bars: [1, 2, 3].map(() => [dry(1, 40)]) }, ...random]
      const among = [20, 21, 22, 23, 40]
      const shown = everywhere(picture(all.map(({ isReturn, bars }, i) => take(`sound ${i}`, bars, { kind: isReturn ? 'return' : 'track' })), from, to))
      const want = expected(all, among, { from, to })
      expect(mistakes(shown, want, among)).toEqual([])
      shown.wide.forEach((wide, spot) => {
        const returns = shown.returns[spot] ?? NaN
        if (!(0 <= returns && returns <= wide && wide <= 1)) throw new Error(`${returns} and ${wide} at spot ${spot}`)
        if ((shown.all[spot] ?? NaN) === -Infinity) return
        found[wide === 0 ? 'narrow' : wide === 1 ? 'wide' : 'both']++
        if ((shown.tracks[spot] ?? NaN) > 1) found.several++
      })
    }))
    // Each of these has to come up often, or the test above says little.
    for (const count of Object.values(found)) expect(count).toBeGreaterThan(20)
  })

  test('while playing, every number is what the rules say', async () => {
    /** What was heard before says nothing about it. */
    const played = fc.record({ isReturn: fc.integer({ min: 0, max: 3 }).map((n) => n === 0), bars: fc.array(inOneBar, { maxLength: 2 }), now: inRows(fc.integer({ min: 20, max: 28 })) })
    const among = [20, 21, 22, 23, 24, 25, 26, 27, 28, 40]
    const found = { narrow: 0, wide: 0 }
    await fc.assert(fc.property(fc.array(played, { minLength: 1, maxLength: 3 }), (random) => {
      const all = [{ isReturn: false, bars: [[dry(1, 40)], [dry(1, 40)]], now: [dry(1, 40)] }, ...random]
      const heard = hear(all.map(({ isReturn, bars }, i) => take(`sound ${i}`, bars, { kind: isReturn ? 'return' : 'track' })))
      // Half a bar with half of the energy is as loud as a whole one.
      const moment = all.map(({ now }, i) => ({ ...measuredMessage(`sound ${i}`, 3, { dots: now.map((dot) => ({ ...dot, energy: dot.energy / 2 })) }), to: 10, pass: 2 }))
      const shown = look(send(heard, [playback(true), ...moment]))
      expect(shown.shows.kind).toBe('right now')
      // What plays now is smoothed in numbers of four bytes, so it is a little less exact.
      expect(mistakes(everywhere(shown), expected(all, among, { now: all.map(({ now }) => now) }), among, 1e-5)).toEqual([])
      for (const row of [20, 28]) for (const place of places) if (at(shown, 'all', place, row) !== -Infinity) found[at(shown, 'wide', place, row) === 1 ? 'wide' : 'narrow']++
    }))
    for (const count of Object.values(found)) expect(count).toBeGreaterThan(20)
  })

  test('after any changes it is the same as when everything starts there', async () => {
    const knobs = fc.record({ pan: fc.integer({ min: -50, max: 50 }), faderDb: fc.integer({ min: -30, max: 6 }), on: fc.integer({ min: 0, max: 4 }).map((n) => n > 0) })
    const move = fc.oneof(
      fc.record({ which: fc.nat({ max: 2 }), knobs }),
      fc.record({ which: fc.nat({ max: 2 }), bar: fc.integer({ min: 1, max: 3 }), dots: inOneBar }),
      fc.record({ section: sections }),
    )
    await fc.assert(fc.property(fc.array(made, { minLength: 3, maxLength: 3 }), fc.array(move, { minLength: 1, maxLength: 6 }), (random, moves) => {
      const now: { bars: (readonly Dot[])[]; knobs: Knobs }[] = random.map(({ bars }) => ({ bars: [...bars], knobs: {} }))
      let section = { from: 1, to: 3 }
      const takes = () => [loud, ...now.map(({ bars, knobs }, i) => take(`sound ${i}`, bars, { now: [knobs], kind: random[i]?.isReturn === true ? 'return' : 'track' }))]
      let model = looping(atRest(hear(takes())), section.from, section.to)
      for (const [i, move] of moves.entries()) {
        if ('section' in move) section = move.section
        else {
          const one = now[move.which]
          if (one && 'knobs' in move) one.knobs = move.knobs
          else if (one && 'bar' in move) one.bars[move.bar - 1] = move.dots
          // Something that is off by hand is never heard, so it is turned on first.
          if ('bar' in move && one?.knobs.on === false) one.knobs = { ...one.knobs, on: true }
          const then = [one?.knobs ?? {}]
          model = send(model, [mixer(`sound ${move.which}`, then[0]), ...('bar' in move ? [{ ...measuredMessage(`sound ${move.which}`, move.bar, { dots: move.dots, then }), pass: i + 2 }] : [])])
          // While the pan is held, this is another picture.
          everywhere(look(model))
        }
        model = looping(send(model, [clock(2e12 + i * 1e4)]), section.from, section.to)
        everywhere(look(model))
      }
      const [followed, fresh] = [everywhere(look(model)), everywhere(loop(hear(takes()), section.from, section.to))]
      for (const list of ['all', 'wide', 'returns', 'crest', 'tracks'] as const) {
        expect(followed[list].flatMap((is, spot) => { const should = fresh[list][spot] ?? NaN; return is === should || Math.abs(is - should) < 1e-7 ? [] : [`${list} at ${spot}: ${is}, not ${should}`] })).toEqual([])
      }
    }))
  })

  test('they follow zero dB when another track turns out to be 50 dB louder in a bar that is not shown', () => {
    const before = looping(atRest(hear([take('guitar', [[dry(0.1)]]), take('drum', [[dry(0.001)]], { now: [{ pan: 20 }] }), take('bass', [])])), 1)
    expect([at(look(before), 'all', 50), at(look(before), 'crest', 50), at(look(before), 'tracks', 50), at(look(before), 'tracks', 70)]).toEqual([0, 0, 1, 1].map(close))
    const after = look(send(before, [measuredMessage('bass', 5, { dots: [dry(1e4, 40)] })]))
    expect([at(after, 'all', 50), at(after, 'crest', 50), at(after, 'tracks', 50), at(after, 'tracks', 70)]).toEqual([-50, -50, 0, 0].map(close))
    expect([at(after, 'all', 70), at(after, 'crest', 70)]).toEqual([-70, -70].map(close))
  })

  test('asking twice gives the very same lists, until something changes', () => {
    const model = looping(atRest(hear([loud, take('guitar', [[dry(0.1)]])])), 1)
    const first = everywhere(look(model))
    expect(everywhere(look(send(model, [clock(2e12)])))).toBe(first)
    expect(everywhere(look(send(model, [mixer('guitar', { faderDb: -1 }), clock(3e12)])))).not.toBe(first)
  })
})
