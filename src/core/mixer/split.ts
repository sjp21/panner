// Takes a sound apart into what sits at one place and the rest of it, which is wide: DESIGN.md, "The look".
import { places, rows, type Place, type Row } from '../units'
import type { Landing } from './desk'
import { evenAt } from './even'
import { together, type AtPan } from './mixdown'
import type { Seats } from './seating'
import { addNearby } from './sound'

const across = places.length
const size = rows.length * across

/** What one sound has within reach of each spot, and how much of that sits at one place. The lists are energy, spot by spot. */
export class Split {
  /** In the bar where it is most, and the first of those. */
  readonly all = new Float64Array(size)
  /** How much of it is narrow in that same bar. */
  readonly narrow = new Float64Array(size)
  /** The narrow part alone, in the bar where that is most. */
  readonly mostNarrow = new Float64Array(size)
  /** The narrow part at exactly that spot, in the bar where that is most. */
  readonly crest = new Float64Array(size)

  /** Give it the bars in the order of the song, each with its pans apart, and where it sits at each of those. */
  constructor(bars: Iterable<readonly AtPan[]>, seatsAt: (landing: Landing) => Seats) {
    const [alone, near, narrowNear] = [new Float64Array(size), new Float64Array(size), new Float64Array(size)]
    for (const bar of bars) {
      alone.fill(0)
      const seats = bar.map(({ landing, mix }) => {
        const [amounts, here] = [mix.amounts(), seatsAt(landing)]
        for (const seat of here) alone[seat] = (alone[seat] ?? 0) + (amounts[seat] ?? 0) - evenAt(amounts, seat - (seat % across), seat % across)
        return here
      })
      for (const here of seats) for (const seat of here) this.crest[seat] = Math.max(this.crest[seat] ?? 0, alone[seat] ?? 0)
      near.fill(0)
      narrowNear.fill(0)
      addNearby(near, together(bar.map(({ mix }) => mix)).amounts())
      addNearby(narrowNear, alone)
      this.#raiseTo(near, narrowNear)
    }
  }

  #raiseTo(near: Float64Array, narrowNear: Float64Array): void {
    const { all, narrow, mostNarrow } = this
    for (let spot = 0; spot < size; spot++) {
      const there = near[spot] ?? 0
      const narrowThere = narrowNear[spot] ?? 0
      if (there > (all[spot] ?? 0)) {
        all[spot] = there
        narrow[spot] = narrowThere
      }
      if (narrowThere > (mostNarrow[spot] ?? 0)) mostNarrow[spot] = narrowThere
    }
  }

  at(row: Row, place: Place): number { return this.all[row * across + place] ?? 0 }
  isSilent(): boolean { return this.all.every((amount) => amount === 0) }
}
