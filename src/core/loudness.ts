import { lufs, rows } from './make'
import type { Lufs } from './types'

/** How much a filter of the second order turns a frequency up or down, as energy. `b` and `a` are as BS.1770 prints them. */
function filter(b: readonly [number, number, number], a: readonly [number, number, number], turn: number): number {
  const size = ([now, last, before]: readonly [number, number, number]) =>
    (now + last * Math.cos(turn) + before * Math.cos(2 * turn)) ** 2 + (last * Math.sin(turn) + before * Math.sin(2 * turn)) ** 2
  return size(b) / size(a)
}

/**
 * How much the ear weighs each row: the two filters of ITU-R BS.1770 at 48 kHz, in the middle of the row.
 * Within 0.05 dB on six steady sounds: `studies/loudness_from_rows.py`.
 */
const weights = rows.map((row) => {
  const turn = (2 * Math.PI * 20 * 2 ** ((row + 0.5) / 6)) / 48000
  return filter([1.53512485958697, -2.69169618940638, 1.19839281085285], [1, -1.69065929318241, 0.73248077421585], turn)
    * filter([1, -2, 1], [1, -1.99004745483398, 0.99007225036621], turn)
})

/** All the energy of a sound, as the ear weighs it. */
export const weighed = (inRows: ArrayLike<number>): number => weights.reduce((sum, weight, row) => sum + weight * (inRows[row] ?? 0), 0)

/** LUFS, from that energy for each second. */
export const loudness = (eachSecond: number): Lufs | 'silent' => (eachSecond > 0 ? lufs(10 * Math.log10(eachSecond) - 0.691) : 'silent')
