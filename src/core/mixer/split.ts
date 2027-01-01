// Takes a sound apart into what sits at one place and the rest of it, which is wide: DESIGN.md, "The look".
import { places, rows, type Place, type Row } from '../units'
import type { Mix } from './mixdown'
import { addNearby } from './sound'

// These three are guesses, tried on three songs: GAPS.md, "What a second song showed".
/** How many places on either side a sound has to go on for, to be even there. */
const side = 8
/** 6 dB. */
const sticksOut = 10 ** 0.6
/** How much a row counts, by how many rows away it is: half an octave each way. */
const weights = [1, 3 / 4, 1 / 2, 1 / 4]

const across = places.length
const size = rows.length * across

/** The spots where a sound sits at one place. Each is a number in the list of all spots. */
export type Seats = readonly number[]

/** What a row has at a place. The 17 places may go up to 8 past an end, where nothing holds them back, and no further. */
function amountAt(list: ArrayLike<number>, start: number, place: number): number {
  if (place >= 0 && place < across) return list[start + place] ?? 0
  return place >= -side && place < across + side ? Infinity : -1
}

/**
 * How much of a row is even at a place. Of all the 17 places in a row that it is one of, these are the ones that all have the
 * most, and this is what each of them has at least. They are found by growing from the place towards the louder side.
 */
function evenAt(list: ArrayLike<number>, start: number, place: number): number {
  let first = place
  let last = place
  let lowest = amountAt(list, start, place)
  while (last - first < 2 * side && lowest > 0) {
    const left = amountAt(list, start, first - 1)
    const right = amountAt(list, start, last + 1)
    if (left > right) first--
    else last++
    lowest = Math.min(lowest, Math.max(left, right))
  }
  return lowest
}

/** How much of its row each spot has, so that a quiet row says as much as a loud one. */
function sharesOf(amounts: ArrayLike<number>): Float64Array {
  const shares = new Float64Array(size)
  for (let start = 0; start < size; start += across) {
    let total = 0
    for (let spot = start; spot < start + across; spot++) total += amounts[spot] ?? 0
    if (total > 0) for (let spot = start; spot < start + across; spot++) shares[spot] = (amounts[spot] ?? 0) / total
  }
  return shares
}

/** Where one sound sits, judged by this much of it. Give it all that was heard, added up, so that it is the same in every bar. */
export class Seating {
  readonly seats: Seats
  /** What each place has of its row, added up over the rows around it. */
  readonly #around = new Float64Array(size)

  constructor(whole: Mix) {
    const shares = sharesOf(whole.amounts())
    const seats: number[] = []
    for (const row of rows) {
      const start = row * across
      for (const other of rows.slice(Math.max(0, row - weights.length + 1), row + weights.length)) {
        const weight = weights[Math.abs(other - row)] ?? 0
        for (let place = 0; place < across; place++) this.#around[start + place] = (this.#around[start + place] ?? 0) + (shares[other * across + place] ?? 0) * weight
      }
      for (let place = 0; place < across; place++) if ((this.#around[start + place] ?? 0) > evenAt(this.#around, start, place) * sticksOut) seats.push(start + place)
    }
    this.seats = seats
  }

  /** The same for what plays now. Where nothing was heard at a place, in none of the rows that count for it, the moment itself decides. */
  seatsNow(moment: Mix): Seats {
    const amounts = moment.amounts()
    // Judging the moment takes long, and while a song is replayed there is nothing new in it.
    if (!this.#around.some((around, spot) => around === 0 && (amounts[spot] ?? 0) > 0)) return this.seats
    return [...this.seats, ...new Seating(moment).seats.filter((seat) => this.#around[seat] === 0)]
  }
}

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

  /** Give it the bars in the order of the song. */
  constructor(bars: Iterable<Mix>, seats: Seats) {
    const [alone, near, narrowNear] = [new Float64Array(size), new Float64Array(size), new Float64Array(size)]
    for (const bar of bars) {
      const amounts = bar.amounts()
      for (const seat of seats) {
        const place = seat % across
        const narrow = (amounts[seat] ?? 0) - evenAt(amounts, seat - place, place)
        alone[seat] = narrow
        this.crest[seat] = Math.max(this.crest[seat] ?? 0, narrow)
      }
      near.fill(0)
      narrowNear.fill(0)
      addNearby(near, amounts)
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
