import type { Energy, Place, Row } from '../units'
import { applyMixers, AtOnePan, lander, type Stretch } from './desk'
import { weighed } from './loudness'
import { outlineOf, spreadOf } from './outline'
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
  at(row: Row, place: Place): Energy { return this.#total.at(row, place) }
  loudest(): Energy { return this.#total.loudest() }
  outline() { return outlineOf(this.#total) }
  spread() { return spreadOf(this.#total) }
  weight(): number { return weighed(this.#total.addedUp('row')) }
}
export const together = (mixes: readonly Mix[]): Mix => Mix.together(mixes)

/** Everything in these bars through its sliders, added up. `share` is how much each bar counts. With the same `land` for several mixes, each pan is worked out once. */
export function mix(bars: Iterable<readonly Stretch[]>, share = 1, land = lander()): Mix {
  const total = new Total()
  const several = new Map<string, AtOnePan>()
  // Bars at the same pan are added up before they are placed, because placing takes longest.
  let [row, spare] = [new AtOnePan(land([])), new AtOnePan(land([]))]
  let rowPans = ''
  for (const bar of bars) {
    for (const [pans, sound] of applyMixers(bar, land, spare)) {
      const before = several.get(pans)
      if (sound !== spare) {
        if (before) before.addBar(sound)
        else several.set(pans, sound)
      } else if (pans === rowPans) row.addBar(sound)
      else {
        row.addTo(total, share);
        [row, spare, rowPans] = [spare, row, pans]
      }
    }
  }
  row.addTo(total, share)
  for (const sound of several.values()) sound.addTo(total, share)
  return new Mix(total)
}
