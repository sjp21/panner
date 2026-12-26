import { energy, places, rows, steps } from './make'
import type { Energy, Place, PlacedSound, RawSound, Row } from './types'

/** Sound as Live sends it: the 33 positions of the lowest row, then the next row up. */
export function rawSound(values: readonly Energy[]): RawSound {
  const kept = Float32Array.from(values)
  return { stage: 'before mixer', at: (row, step) => energy(kept[row * steps.length + step]) }
}

/** Two stretches of the same sound, one after the other. */
export const joined = (one: RawSound, next: RawSound): RawSound =>
  rawSound(rows.flatMap((row) => steps.map((step) => energy(one.at(row, step) + next.at(row, step)))))

/** Adds each number in one list to the same one in another. */
export function addList(to: Float64Array, from: Float64Array): void {
  // A plain loop, because a big song goes through it 40 million times. With forEach the picture took much longer.
  for (let spot = 0; spot < to.length; spot++) to[spot] = (to[spot] ?? 0) + (from[spot] ?? 0)
}

/** Adds up energy, spot by spot. It starts out silent. */
export class Total implements PlacedSound {
  readonly stage = 'after mixer'
  readonly #energy = new Float64Array(rows.length * places.length)

  at(row: Row, place: Place): Energy {
    return energy(this.#energy[row * places.length + place])
  }

  /**
   * Adds sound kept at the 33 positions, each at its own place. Positions are further apart than places, so wide sound
   * would show as stripes. What two neighbors share is spread evenly over the gap between them, half from each, with
   * half as much at its two ends. A dry sound has no neighbors and stays thin.
   */
  addPositions(at: readonly Place[], amounts: Float64Array, sharedWithLeft: Float64Array, share: number): void {
    // Plain loops, because this is where most of the time goes: a big song has 10,000 bars to place.
    const total = this.#energy
    let position = 0
    for (const row of rows) {
      const start = row * places.length
      let left = start
      for (let step = 0; step < at.length; step++) {
        const spot = start + (at[step] ?? 0)
        const shared = sharedWithLeft[position] ?? 0
        const sharedWithRight = sharedWithLeft[position + 1] ?? 0
        // At the smallest numbers there are, half of a number can round up, which would leave less than nothing.
        const alone = Math.max(0, (amounts[position] ?? 0) - shared / 2 - sharedWithRight / 2)
        const each = shared / Math.max(1, spot - left)
        total[spot] = (total[spot] ?? 0) + (alone + each / 2) * share
        total[left] = (total[left] ?? 0) + (each / 2) * share
        for (let between = left + 1; between < spot; between++) total[between] = (total[between] ?? 0) + each * share
        left = spot
        position++
      }
    }
  }

  addAll(other: Total): void {
    addList(this.#energy, other.#energy)
  }

  loudest(): Energy {
    return energy(this.#energy.reduce((loudest, amount) => Math.max(loudest, amount), 0))
  }
}
