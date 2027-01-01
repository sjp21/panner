// Where a sound sits at one place. The rest of it is wide: DESIGN.md, "The look".
import { places, rows, steps } from '../units'
import type { Landing } from './desk'
import { evenAt } from './even'
import type { Mix } from './mixdown'

// Both are guesses, tried on three songs: GAPS.md, "What a second song showed".
/** 6 dB. */
const sticksOut = 10 ** 0.6
/** How much a row counts, by how many rows away it is: half an octave each way. */
const weights = [1, 3 / 4, 1 / 2, 1 / 4]

const across = places.length
const size = rows.length * across

/** The spots where a sound sits at one place. Each is a number in the list of all spots. */
export type Seats = readonly number[]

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

/** Where a sound sits with its pans at one setting, and where it was heard at all: at that place, in that row or those around it. */
type Judged = { readonly seats: Seats; readonly isHeard: (spot: number) => boolean }

function judge(whole: Mix): Judged {
  const shares = sharesOf(whole.amounts())
  const seats: number[] = []
  /** What each place has of its row, added up over the rows around it. */
  const around = new Float64Array(size)
  for (const row of rows) {
    const start = row * across
    for (const other of rows.slice(Math.max(0, row - weights.length + 1), row + weights.length)) {
      const weight = weights[Math.abs(other - row)] ?? 0
      for (let place = 0; place < across; place++) around[start + place] = (around[start + place] ?? 0) + (shares[other * across + place] ?? 0) * weight
    }
    for (let place = 0; place < across; place++) if ((around[start + place] ?? 0) > evenAt(around, start, place) * sticksOut) seats.push(start + place)
  }
  // One byte for each spot, because a sweep is judged at up to a hundred pans, and all of them are kept.
  const heard = new Uint8Array(size)
  for (let spot = 0; spot < size; spot++) heard[spot] = (around[spot] ?? 0) > 0 ? 1 : 0
  return { seats, isHeard: (spot) => heard[spot] === 1 }
}

/** Two pans with the same name are less than one place apart, and both or neither of them silence what is at one end. */
const nameOf = ({ places, gains }: Landing) => [places[16], gains[0] === 0, gains[32] === 0].join()

/**
 * For each place at one pan, the places at another where the same part of the sound is: where the positions that end up there
 * are at the other. A place between two positions stays as far along from one to the other.
 */
function samePart({ places: here }: Landing, { places: there }: Landing): readonly (readonly number[])[] {
  const same = places.map((): number[] => [])
  for (const step of steps) {
    const [from = 0, to = 0, otherFrom = 0, otherTo = 0] = [here[step - 1], here[step], there[step - 1], there[step]]
    for (let place = from + 1; step > 0 && place < to; place++) same[place]?.push(Math.round(otherFrom + ((otherTo - otherFrom) * (place - from)) / (to - from)))
    same[to]?.push(otherTo)
  }
  return same
}
const hasSamePans = (one: Landing, other: Landing) => one === other || one.pans.join() === other.pans.join()

/** The same, carried from one pan to another. */
function carried({ seats, isHeard }: Judged, from: Landing, to: Landing): Judged {
  const same = samePart(to, from)
  const on = places.map((): number[] => [])
  same.forEach((others, place) => { for (const other of others) on[other]?.push(place) })
  return {
    seats: [...new Set(seats.flatMap((seat) => (on[seat % across] ?? []).map((place) => seat - (seat % across) + place)))],
    isHeard: (spot) => (same[spot % across] ?? []).some((other) => isHeard(spot - (spot % across) + other)),
  }
}

/**
 * Where one sound sits, whatever its pans are. Each pan is judged by all that was heard, as if the sliders had been there all
 * along, so a pan that moves does not make a sound wide. For a sweep there are hundreds of them, and each takes about a
 * thousandth of a second. So pans less than one place apart go by the first of them in the song.
 */
export class Seating {
  readonly #wholeAt: (landing: Landing) => Mix
  readonly #first = new Map<string, Landing>()
  readonly #judged = new Map<string, { readonly at: Landing; readonly judged: Judged }>()

  /** Give it where the sound was heard, in the order of the song, and all that was heard, added up, as it is at one pan. */
  constructor(heardAt: Iterable<Landing>, wholeAt: (landing: Landing) => Mix) {
    this.#wholeAt = wholeAt
    for (const landing of heardAt) if (!this.#first.has(nameOf(landing))) this.#first.set(nameOf(landing), landing)
  }

  /** What all that was heard says about each spot, with the pans here. */
  #judgedAt(landing: Landing): Judged {
    const name = nameOf(landing)
    const at = this.#first.get(name) ?? landing
    const last = this.#judged.get(name)
    const judged = last && hasSamePans(last.at, at) ? last.judged : judge(this.#wholeAt(at))
    this.#judged.set(name, { at, judged })
    return hasSamePans(at, landing) ? judged : carried(judged, at, landing)
  }

  seatsAt(landing: Landing): Seats { return this.#judgedAt(landing).seats }

  /** The same for what plays now. Where nothing was heard at a place, in none of the rows that count for it, the moment itself decides. */
  seatsNow(moment: Mix, landing: Landing): Seats {
    const { seats, isHeard } = this.#judgedAt(landing)
    const amounts = moment.amounts()
    let spot = 0
    while (spot < size && ((amounts[spot] ?? 0) === 0 || isHeard(spot))) spot++
    // Judging the moment takes long, and while a song is replayed there is nothing new in it.
    if (spot === size) return seats
    return [...seats, ...judge(moment).seats.filter((seat) => !isHeard(seat))]
  }
}
