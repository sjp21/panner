// Rule 7: moving a track by math gives the same picture as really panning it and listening again.
// The expected answers were measured from re-panned audio, not worked out by core.
// They go by the balance of left and right alone. Where the two disagree, positions are less exact: GAPS.md, "Known limits".
import { describe, expect, test } from 'vitest'
import { places } from '../src/core/make'
import { repanned } from './repan-audio'
import { lit, picture } from './song'

describe.each(repanned)('a guitar with reverb, row $row', ({ row, kept, moved }) => {
  test.each(moved)('panned to $pan', ({ pan, energy, points }) => {
    const guitar = { id: 'guitar', now: [{ pan }], bars: { 1: [{ dots: kept.map((energy, step) => ({ row, step, energy })) }] } }
    // Louder than the guitar anywhere, so 0 dB is an energy of 10.
    const reference = { id: 'reference', bars: { 1: [{ dots: [{ row: 0, step: 16, energy: 10 }] }] } }
    const shown = lit(picture([guitar, reference], 1))
    const heard = places.map((place) => 10 * 10 ** ((shown.get(`row ${row}, place ${place}`) ?? -Infinity) / 10))
    const total = heard.reduce((sum, amount) => sum + amount, 0)
    expect(Math.abs(10 * Math.log10(total / energy))).toBeLessThan(0.05)

    // Where 10%, 50% and 90% of the energy has passed. Positions are kept 3 pan units apart, so 1.5 is half a step.
    points.forEach((point, i) => {
      const share = [0.1, 0.5, 0.9][i] ?? NaN
      let passed = 0
      const found = heard.findIndex((amount) => (passed += amount) >= share * total)
      expect(Math.abs(found - point)).toBeLessThan(1.5)
    })
  })
})
