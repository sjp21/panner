import type { Split } from '../mixer'
import type { ShownLevel } from '../units'
import type { Everywhere } from './types'

/** 10 dB. */
const standsBelow = 10

type Scale = { readonly shown: (energy: number) => ShownLevel; readonly isInSight: (energy: number) => boolean }

/** Puts the sounds together, each from its own loudest bar at every spot. `all` is the level of everything together, which no single sound knows. */
export function everywhereFrom(all: Everywhere['all'], sounds: readonly { readonly isReturn: boolean; readonly split: Split }[], { shown, isInSight }: Scale): Everywhere {
  const empty = () => new Float64Array(all.length)
  const [total, wide, returns, crest, loudest] = [empty(), empty(), empty(), empty(), empty()]
  const tracks = all.map(() => 0)
  // Plain loops, because every sound in the song goes through them each time that one of them changes.
  for (const { isReturn, split } of sounds) {
    for (let spot = 0; spot < all.length; spot++) {
      const there = split.all[spot] ?? 0
      if (there === 0) continue
      total[spot] = (total[spot] ?? 0) + there
      wide[spot] = (wide[spot] ?? 0) + (there - (split.narrow[spot] ?? 0))
      if (isReturn) returns[spot] = (returns[spot] ?? 0) + there
      crest[spot] = Math.max(crest[spot] ?? 0, split.crest[spot] ?? 0)
      loudest[spot] = Math.max(loudest[spot] ?? 0, split.mostNarrow[spot] ?? 0)
    }
  }
  for (const { split } of sounds) {
    for (let spot = 0; spot < all.length; spot++) {
      const narrow = split.mostNarrow[spot] ?? 0
      if (narrow > 0 && narrow * standsBelow >= (loudest[spot] ?? 0) && isInSight(narrow)) tracks[spot] = (tracks[spot] ?? 0) + 1
    }
  }
  const shareOf = (part: Float64Array) => Array.from(part, (energy, spot) => (energy === 0 ? 0 : energy / (total[spot] ?? 0)))
  return { all, wide: shareOf(wide), returns: shareOf(returns), crest: Array.from(crest, shown), tracks }
}
