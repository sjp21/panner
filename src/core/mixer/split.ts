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

/** Where one sound sits, judged by this much of it. */
export function seatsOf(heard: Mix): Seats {
  const shares = sharesOf(heard.amounts())
  const seats: number[] = []
  /** What each place has of its row, added up over the rows around it. */
  const around = new Float64Array(across)
  for (const row of rows) {
    around.fill(0)
    for (const other of rows.slice(Math.max(0, row - weights.length + 1), row + weights.length)) {
      const weight = weights[Math.abs(other - row)] ?? 0
      for (let place = 0; place < across; place++) around[place] = (around[place] ?? 0) + (shares[other * across + place] ?? 0) * weight
    }
    for (let place = 0; place < across; place++) if ((around[place] ?? 0) > evenAt(around, 0, place) * sticksOut) seats.push(row * across + place)
  }
  return seats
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

  /** Give it the bars in the order of the song, each with where it sits in that bar. */
  constructor(bars: Iterable<{ readonly heard: Mix; readonly seats: Seats }>) {
    const [alone, near, narrowNear] = [new Float64Array(size), new Float64Array(size), new Float64Array(size)]
    for (const { heard, seats } of bars) {
      const amounts = heard.amounts()
      alone.fill(0)
      for (const seat of seats) alone[seat] = (amounts[seat] ?? 0) - evenAt(amounts, seat - (seat % across), seat % across)
      near.fill(0)
      narrowNear.fill(0)
      addNearby(near, amounts)
      addNearby(narrowNear, alone)
      this.#raiseTo({ all: near, narrow: narrowNear, mostNarrow: narrowNear, crest: alone })
    }
  }

  /** The same as all of their bars taken apart together. Give them in the order of the song too. */
  static readonly together = (parts: readonly Split[]): Split => {
    const split = new Split([])
    for (const part of parts) split.#raiseTo(part)
    return split
  }

  #raiseTo(later: Pick<Split, 'all' | 'narrow' | 'mostNarrow' | 'crest'>): void {
    const { all, narrow, mostNarrow, crest } = this
    for (let spot = 0; spot < size; spot++) {
      const there = later.all[spot] ?? 0
      if (there > (all[spot] ?? 0)) {
        all[spot] = there
        narrow[spot] = later.narrow[spot] ?? 0
      }
      mostNarrow[spot] = Math.max(mostNarrow[spot] ?? 0, later.mostNarrow[spot] ?? 0)
      crest[spot] = Math.max(crest[spot] ?? 0, later.crest[spot] ?? 0)
    }
  }

  at(row: Row, place: Place): number { return this.all[row * across + place] ?? 0 }
  isSilent(): boolean { return this.all.every((amount) => amount === 0) }
}
