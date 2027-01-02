import type { RawSound } from '../shapes'
import type { Energy } from '../units'
import { applyMixers, AtOnePan, lander, type Land, type Landing, type Stretch } from './desk'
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
    if (mixes[0] && mixes.length === 1) return mixes[0]
    const total = new Total()
    for (const one of mixes) total.addAll(one.#total)
    return new Mix(total)
  }
  /** What is left without some of the sounds in it. */
  without(some: readonly Mix[]): Mix {
    const total = new Total()
    total.addAll(this.#total)
    for (const one of some) total.takeAway(one.#total)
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

/** Everything in these bars through its sliders, added up. `share` is how much each bar counts. */
export function mix(bars: readonly (readonly Stretch[])[], share = 1): Mix {
  const land = lander()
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

/** What plays at one pan, and where that puts it. */
export type AtPan = { readonly landing: Landing; readonly mix: Mix }
/** A bar with what was heard at different pans apart. */
export const mixApart = (bar: readonly Stretch[], land: Land): readonly AtPan[] => [...applyMixers(bar, land).values()].map((sound) => {
  const total = new Total()
  sound.addTo(total, 1)
  return { landing: sound.landing, mix: new Mix(total) }
})

/** What these bars have before their pans, one bar after the other, if all of them were at one pan. */
export function mixAt(bars: readonly RawSound[], landing: Landing): Mix {
  const total = new Total()
  const [all, one] = [new AtOnePan(landing), new AtOnePan(landing)]
  for (const bar of bars) {
    one.reuse(landing).add(bar, () => 1)
    all.addBar(one)
  }
  all.addTo(total, 1)
  return new Mix(total)
}
