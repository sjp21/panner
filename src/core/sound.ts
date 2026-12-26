import { energy, places, rows, steps } from './make'
import type { Energy, Place, PlacedSound, RawSound, Row } from './types'

/** Sound as Live sends it: the 33 positions of the lowest row, then the next row up. */
export function rawSound(values: readonly Energy[]): RawSound {
  const kept = Float32Array.from(values)
  return { stage: 'before mixer', at: (row, step) => energy(kept[row * steps.length + step]) }
}

/** Adds up energy, spot by spot. It starts out silent. */
export class Total implements PlacedSound {
  readonly stage = 'after mixer'
  readonly #energy = new Float64Array(rows.length * places.length)

  at(row: Row, place: Place): Energy {
    return energy(this.#energy[row * places.length + place])
  }

  add(row: Row, place: Place, amount: Energy): void {
    const spot = row * places.length + place
    this.#energy[spot] = (this.#energy[spot] ?? 0) + amount
  }

  /** Adds a share of another total, such as a quarter of it. */
  addAll(other: Total, share: number): void {
    const from = other.#energy
    const to = this.#energy
    // A plain loop, because a big song goes through it 120 million times. With forEach the picture took half as long again.
    for (let spot = 0; spot < to.length; spot++) to[spot] = (to[spot] ?? 0) + (from[spot] ?? 0) * share
  }

  loudest(): Energy {
    return energy(this.#energy.reduce((loudest, amount) => Math.max(loudest, amount), 0))
  }
}
