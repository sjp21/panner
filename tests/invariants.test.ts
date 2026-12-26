// The rules from INVARIANTS.md that step 1 of core can keep, each tried on many random mixes.
// A blank picture would pass most of them, so every mix also holds a known sound that has to show up.
import * as fc from 'fast-check'
import { expect, test } from 'vitest'
import { differences, lit, picture, type Dot, type Knobs, type Stretch, type Take } from './song'

const dot = fc.record({
  row: fc.integer({ min: 0, max: 58 }),
  step: fc.integer({ min: 0, max: 32 }),
  energy: fc.double({ min: 0.001, max: 1000, noNaN: true }),
})
const dots = fc.uniqueArray(dot, { maxLength: 12, selector: ({ row, step }) => `${row} ${step}` })
const pan = fc.oneof(fc.constantFrom(-50, 0, 50), fc.double({ min: -50, max: 50, noNaN: true }))
const knobs: fc.Arbitrary<Knobs> = fc.record({ pan, faderDb: fc.oneof(fc.constant('-inf' as const), fc.double({ min: -60, max: 6, noNaN: true })) })
const sliders = fc.array(knobs, { minLength: 1, maxLength: 3 })
const bars = fc.dictionary(fc.constantFrom('1', '2', '3'), dots.map((dots) => [{ dots }]))
const mix = fc.array(fc.record({ now: sliders, bars }), { maxLength: 5 })
  .map((takes) => takes.map((take, i): Take => ({ ...take, id: `take ${i}` })))

// Row 59 is kept free for it, at C, in every bar. It is the loudest there can be, so it is 0 dB.
const known: Take = {
  id: 'known',
  bars: Object.fromEntries([1, 2, 3].map((bar) => [bar, [{ dots: [{ row: 59, step: 16, energy: 1e9 }] }]])),
}
const knownSpot = 'row 59, place 50'
const show = (takes: readonly Take[]) => {
  const shown = lit(picture(takes, 1, 3))
  expect(shown.get(knownSpot)).toBeCloseTo(0, 9)
  return shown
}
const change = (take: Take, each: (dot: Dot) => Dot): Take => ({
  ...take,
  bars: Object.fromEntries(Object.entries(take.bars).map(([bar, stretches]: [string, readonly Stretch[]]) =>
    [bar, stretches.map((stretch) => ({ ...stretch, dots: stretch.dots.map(each) }))])),
})
const rowsOf = (spots: Iterable<string>) => new Set([...spots].map((spot) => spot.split(',')[0]))

test('rule 2: loudness is added as energy, so two tracks at -12 dB make about -9 dB', () => {
  const quiet = (id: string): Take => ({ id, bars: { 1: [{ dots: [{ row: 30, step: 16, energy: 10 ** -1.2 }] }] } })
  const loud: Take = { id: 'loud', bars: { 1: [{ dots: [{ row: 10, step: 16, energy: 1 }] }] } }
  expect(lit(picture([loud, quiet('a')], 1)).get('row 30, place 50')).toBeCloseTo(-12, 4)
  expect(lit(picture([loud, quiet('a'), quiet('b')], 1)).get('row 30, place 50')).toBeCloseTo(-8.99, 2)
})

test('rule 8: panning never creates a frequency or moves it', async () => {
  await fc.assert(fc.property(dots, sliders, (heard, now) => {
    const shown = show([known, { id: 'moved', now, bars: { 1: [{ dots: heard }] } }])
    const allowed = new Set(['row 59', ...heard.map(({ row }) => `row ${row}`)])
    expect([...rowsOf(shown.keys())].filter((row) => row === undefined || !allowed.has(row))).toEqual([])
  }))
})

test('rule 10: track order does not change the picture', async () => {
  const shuffled = mix.chain((takes) => fc.tuple(fc.constant(takes), fc.shuffledSubarray(takes, { minLength: takes.length })))
  await fc.assert(fc.property(shuffled, ([takes, reordered]) => {
    expect(differences(show([known, ...takes]), show([...reordered, known]))).toEqual([])
  }))
})

test('rule 11: swapping left and right mirrors the picture', async () => {
  const swap = (take: Take): Take => ({
    ...change(take, (dot) => ({ ...dot, step: 32 - dot.step })),
    now: (take.now ?? []).map((knobs) => ({ ...knobs, pan: -(knobs.pan ?? 0) })),
  })
  await fc.assert(fc.property(mix, (takes) => {
    const mirrored = new Map([...show([known, ...takes])].map(([spot, db]) => {
      const [row, place] = spot.split(', place ')
      return [`${row}, place ${100 - Number(place)}`, db]
    }))
    expect(differences(show([known, ...takes.map(swap)]), mirrored)).toEqual([])
  }))
})

test('rule 12: everything louder by the same amount gives the same picture', async () => {
  await fc.assert(fc.property(mix, fc.double({ min: 0.01, max: 100, noNaN: true }), (takes, times) => {
    const louder = [known, ...takes].map((take) => change(take, (dot) => ({ ...dot, energy: dot.energy * times })))
    expect(differences(show(louder), show([known, ...takes]))).toEqual([])
  }))
})

test('rule 17: every track and return is drawn once, or named if it cannot be drawn', async () => {
  const drawable = fc.constantFrom('yes', 'split pan', 'goes to another track')
  const kind = fc.constantFrom('track', 'return')
  // Each track gets a row of its own, so its place in the picture gives it away.
  await fc.assert(fc.property(fc.uniqueArray(fc.record({ row: fc.integer({ min: 0, max: 58 }), drawable, kind }), { selector: ({ row }) => row, maxLength: 20 }), (tracks) => {
    const takes = tracks.map(({ row, drawable, kind }): Take => ({
      id: `track on row ${row}`, drawable, kind, bars: { 2: [{ dots: [{ row, step: 16, energy: 1e8 }] }] },
    }))
    const shown = picture([known, ...takes], 1, 3)
    const named = tracks.filter(({ drawable }) => drawable !== 'yes')
    expect(shown.cannotShow).toEqual(named.map(({ row, drawable }) => ({ source: `track on row ${row}`, why: drawable })))
    // 1e8 is 10 dB below the known sound. Drawn twice it would be 7.
    const drawn = tracks.filter(({ drawable }) => drawable === 'yes').map(({ row }): [string, number] => [`row ${row}, place 50`, -10])
    expect(differences(lit(shown), new Map([[knownSpot, 0], ...drawn]))).toEqual([])
  }))
})

test('filling the gaps between positions adds no energy and takes none away', async () => {
  // At pan C the mixer changes nothing, so what goes in must come out.
  await fc.assert(fc.property(fc.array(fc.double({ min: 0, max: 1000, noNaN: true }), { minLength: 33, maxLength: 33 }), (energies) => {
    const wide: Take = { id: 'wide', bars: { 1: [{ dots: energies.map((energy, step) => ({ row: 30, step, energy })) }] } }
    const shown = lit(picture([known, wide], 1))
    const total = [...shown].filter(([spot]) => spot !== knownSpot).reduce((sum, [, db]) => sum + 1e9 * 10 ** (db / 10), 0)
    const before = energies.reduce((sum, energy) => sum + energy, 0)
    expect(Math.abs(total - before)).toBeLessThanOrEqual(1e-6 * before)
  }))
})
