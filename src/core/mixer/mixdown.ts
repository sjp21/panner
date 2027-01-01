import type { Energy } from '../units'
import { applyMixers, AtOnePan, lander, type Stretch } from './desk'
import { weighed } from './loudness'
import { spreadOf } from './spread'
import { Total } from './sound'

/** Sound after its sliders, ready to be asked about. */
export class Mix {
  readonly #total: Total
  constructor(total: Total) {
    this.#total = total
  }
  static readonly together = (mixes: readonly Mix[]): Mix => {
    const total = new Total()
    for (const one of mixes) total.addAll(one.#total)
    return new Mix(total)
  }
  /** What each spot has with everything nearby added up. */
  nearby(): Total { return this.#total.nearby() }
  /** The energy at every spot as one list, row by row. */
  amounts(): ArrayLike<number> { return this.#total.amounts() }
  loudest(): Energy { return this.#total.loudest() }
  spread() { return spreadOf(this.#total) }
  weight(): number { return weighed(this.#total.addedUp('row')) }
}
export const together = (mixes: readonly Mix[]): Mix => Mix.together(mixes)

/** Everything in these bars through its sliders, added up. `share` is how much each bar counts. With the same `land` for several mixes, each pan is worked out once. */
export function mix(bars: readonly (readonly Stretch[])[], share = 1, land = lander()): Mix {
  const total = new Total()
  const several = new Map<string, AtOnePan>()
  // Bars at the same pan are added up before they are placed, because placing takes longest.
  let row: AtOnePan | undefined
  let spare: AtOnePan | undefined
  let rowPans = ''
  for (const bar of bars) {
    const [first, ...others] = applyMixers(bar, land, spare)
    if (first) {
      const [pans, sound] = first
      if (row && pans === rowPans) {
        row.addBar(sound)
        spare = sound
      } else {
        row?.addTo(total, share);
        [row, spare, rowPans] = [sound, row, pans]
      }
    }
    for (const [pans, sound] of others) {
      const before = several.get(pans)
      if (before) before.addBar(sound)
      else several.set(pans, sound)
    }
  }
  row?.addTo(total, share)
  for (const sound of several.values()) sound.addTo(total, share)
  return new Mix(total)
}

/** Each of these bars by itself. They come one at a time, so that a whole song of them is never in memory at once. */
export function* mixEach(bars: readonly (readonly Stretch[])[]): Iterable<Mix> {
  const land = lander()
  for (const bar of bars) yield mix([bar], 1, land)
}
