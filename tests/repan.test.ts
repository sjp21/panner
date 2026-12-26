// Rule 7: moving a track by math gives the same picture as really panning it and listening again.
// The expected answers were measured from re-panned audio, not worked out by core.
import { describe, expect, test } from 'vitest'
import { places } from '../src/core/make'
import { repanned } from './repan-audio'
import { lit, picture } from './song'

describe.each(repanned)('$name, row $row', ({ name, row, kept, moved }) => {
  test.each(moved)('panned to $pan', ({ pan, energy, passed }) => {
    const sound = { id: 'sound', now: [{ pan }], bars: { 1: [{ dots: kept.map((energy, step) => ({ row, step, energy })) }] } }
    // Louder than the sound anywhere, so 0 dB is an energy of 10.
    const reference = { id: 'reference', bars: { 1: [{ dots: [{ row: 0, step: 16, energy: 10 }] }] } }
    const shown = lit(picture([sound, reference], 1))
    const heard = places.map((place) => 10 * 10 ** ((shown.get(`row ${row}, place ${place}`) ?? -Infinity) / 10))
    const total = heard.reduce((sum, amount) => sum + amount, 0)
    expect(Math.abs(10 * Math.log10(total / energy))).toBeLessThan(0.05)

    // How far the energy is from where it should be, on average, in pan units. Positions are kept 3 apart, so 1.5 is half
    // a step. Reverb on its own is a little less exact: GAPS.md, "Known limits".
    const off = passed.map((share, i) => 10 * Math.abs(heard.slice(0, 10 * i + 6).reduce((sum, amount) => sum + amount, 0) / total - share))
    expect(off.reduce((sum, distance) => sum + distance, 0)).toBeLessThan(name === 'reverb alone' ? 2 : 1.5)
  })
})
