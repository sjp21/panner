import { energy, places, rows, steps } from './make'
import type { Energy, PanStep, Place, PlacedSound, RawSound, Row } from './types'

/** Sound as Live sends it: the 33 positions of the lowest row, then the next row up. */
class Kept implements RawSound {
  readonly stage = 'before mixer'
  readonly amounts: Float32Array

  constructor(amounts: Float32Array) {
    this.amounts = amounts
  }
  at(row: Row, step: PanStep): Energy {
    return energy(this.amounts[row * steps.length + step])
  }
}
export const rawSound = (values: readonly Energy[]): RawSound => new Kept(Float32Array.from(values))

/** All of a sound as one list. Asking for each spot on its own takes several times as long, and a big song has 20 million. */
export const amountsIn = (sound: RawSound): ArrayLike<number> =>
  sound instanceof Kept ? sound.amounts : rows.flatMap((row) => steps.map((step) => sound.at(row, step)))

/** Some of one sound and some of another. */
export function mixed(one: RawSound, ofOne: number, other: RawSound, ofOther: number): RawSound {
  const [from, more] = [amountsIn(one), amountsIn(other)]
  const total = new Float32Array(from.length)
  // A plain loop, as in addList: every stretch of every track goes through it.
  for (let spot = 0; spot < total.length; spot++) total[spot] = (from[spot] ?? 0) * ofOne + (more[spot] ?? 0) * ofOther
  return new Kept(total)
}

/** Two stretches of the same sound, one after the other. */
export const joined = (one: RawSound, next: RawSound): RawSound => mixed(one, 1, next, 1)

/** The same sound, with each row turned up or down. */
export const turned = (sound: RawSound, level: (row: Row) => number): RawSound => {
  const from = amountsIn(sound)
  const total = new Float32Array(from.length)
  let spot = 0
  for (const row of rows) {
    const inRow = level(row)
    for (let step = 0; step < steps.length; step++, spot++) total[spot] = (from[spot] ?? 0) * inRow
  }
  return new Kept(total)
}

/** Adds each number in one list to the same one in another. */
export function addList(to: Float64Array, from: Float64Array): void {
  // A plain loop, because a big song goes through it 40 million times. With forEach the picture took much longer.
  for (let spot = 0; spot < to.length; spot++) to[spot] = (to[spot] ?? 0) + (from[spot] ?? 0)
}

/** The outer two positions stand for less width than the others. An even sound has this much of what the others have there: DESIGN.md, decision 24. */
const outerShare = 2 / 3
const last = steps.length - 1
/** How much a position gives to each gap next to it, of what it shares over that gap. */
const given = (step: number) => (step === 0 || step === last ? outerShare : 0.5)

/** Where the 33 positions of a sound end up, and how the gap on the left of each one is filled. */
export type Placing = { readonly places: readonly Place[]; readonly gaps: ReturnType<typeof gapsBetween> }
/**
 * What two neighbors share is spread evenly over the gap between them, half from each, with half as much at its two ends,
 * because the next gap adds the other half. At 50L and 50R there is no next gap, so the outer position gives all that it
 * shares, and its end gets a whole part.
 */
export function gapsBetween(at: readonly Place[]) {
  const list = (of: (step: number) => number) => Float64Array.from(at, (_, step) => of(step))
  const leftEnd = (step: number) => (step === 1 ? 1 : 0.5)
  const rightEnd = (step: number) => (step === last ? 1 : 0.5)
  const between = (step: number) => Math.max(0, (at[step] ?? 0) - (at[step - 1] ?? 0) - 1)
  return {
    leftEnds: list(leftEnd), rightEnds: list(rightEnd), gives: list(given),
    each: list((step) => (given(step - 1) + given(step)) / (leftEnd(step) + between(step) + rightEnd(step))),
  }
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
   * would show as stripes. What two neighbors share, which `evenWith` says, is spread over the gap between them. A dry
   * sound has no neighbors and stays thin.
   */
  addPositions({ places: at, gaps }: Placing, amounts: Float64Array, sharedWithLeft: Float64Array, share: number): void {
    const { leftEnds, rightEnds, each, gives } = gaps
    // Plain loops, because this is where most of the time goes: a big song has 10,000 bars to place.
    const total = this.#energy
    let position = 0
    for (let start = 0; start < total.length; start += places.length) {
      let left = start
      let shared = 0
      for (let step = 0; step <= last; step++) {
        const spot = start + (at[step] ?? 0)
        const sharedWithRight = sharedWithLeft[position + 1] ?? 0
        // Rounding can make this a trace less than nothing.
        const alone = Math.max(0, (amounts[position] ?? 0) - (shared + sharedWithRight) * (gives[step] ?? 0))
        total[spot] = (total[spot] ?? 0) + alone * share
        if (shared > 0) {
          const part = shared * (each[step] ?? 0) * share
          total[left] = (total[left] ?? 0) + part * (leftEnds[step] ?? 0)
          total[spot] = (total[spot] ?? 0) + part * (rightEnds[step] ?? 0)
          for (let between = left + 1; between < spot; between++) total[between] = (total[between] ?? 0) + part
        }
        left = spot
        shared = sharedWithRight
        position++
      }
    }
  }

  addAll(other: Total): void {
    addList(this.#energy, other.#energy)
  }

  loudest(): Energy {
    let loudest = 0
    for (let spot = 0; spot < this.#energy.length; spot++) loudest = Math.max(loudest, this.#energy[spot] ?? 0)
    return energy(loudest)
  }

  /** The energy in each row, or at each place. */
  addedUp(by: 'row' | 'place'): readonly number[] {
    const sums: number[] = []
    this.#energy.forEach((amount, spot) => {
      const i = by === 'row' ? Math.floor(spot / places.length) : spot % places.length
      sums[i] = (sums[i] ?? 0) + amount
    })
    return sums
  }
}

/** How much a position has in common with the one on its left, as a full share: what each of them would have if the sound were even. The first has 0 on its left. */
export const evenWith = (left: number, amount: number, step: number): number =>
  Math.min(step === 1 ? left / outerShare : left, step === last ? amount / outerShare : amount)
