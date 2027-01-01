import { places } from '../units'

/** How many places on either side a sound has to go on for, to be even there. A guess, tried on three songs: GAPS.md, "What a second song showed". */
const side = 8
const across = places.length

/** What a row has at a place. The 17 places may go up to 8 past an end, where nothing holds them back, and no further. */
function amountAt(list: ArrayLike<number>, start: number, place: number): number {
  if (place >= 0 && place < across) return list[start + place] ?? 0
  return place >= -side && place < across + side ? Infinity : -1
}

/**
 * How much of a row is even at a place. Of all the 17 places in a row that it is one of, these are the ones that all have the
 * most, and this is what each of them has at least. They are found by growing from the place towards the louder side.
 */
export function evenAt(list: ArrayLike<number>, start: number, place: number): number {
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
