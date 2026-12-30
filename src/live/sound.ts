// Turns one table from the audio into the 1980 numbers that core wants: INTERFACE.md, "Messages for now".

export const rows = 60
export const positions = 33
/** The rows below this one are heard through the long window. */
export const firstShortRow = 22
const last = positions - 1
/** 50L and 50R get this much of what the other positions get of a wide sound: DESIGN.md, decision 24. */
const outerShare = 2 / 3

/** The analysis: how many samples a window has, and how much slower than Live its sound is. A window starts every quarter of one. */
export type Window = { readonly samples: number; readonly slower: number }
/** What one unit in the table stands for, so that a tone at full scale in both channels gives 1 for each second. */
export function unitOf({ samples, slower }: Window, sampleRate: number): number {
  // Four Hann windows over each other count every squared sample one and a half times, and the table holds one half of the spectrum.
  const squares = 2 / (1.5 * samples)
  return squares / (sampleRate / slower)
}

/**
 * `table` holds 60 rows of 33 positions where left and right agree, then the same again where they do not. What agrees stays
 * where it is. The rest is spread evenly around its spot, as far each way as there is room.
 */
export function soundIn(table: readonly number[], long: number, short: number): number[] {
  const sound: number[] = []
  for (let row = 0; row < rows; row++) {
    const unit = row < firstShortRow ? long : short
    const first = row * positions
    const wide = first + rows * positions
    // How much more, or less, each position gets than the one before it.
    const step: number[] = []
    for (let at = 0; at <= positions; at++) step.push(0)
    for (let at = 1; at < last; at++) {
      const energy = table[wide + at] ?? 0
      if (energy === 0) continue
      const room = Math.min(at, last - at)
      const [from, to] = [at - room, at + room]
      const shares = 2 * room + 1 - (from === 0 ? 1 - outerShare : 0) - (to === last ? 1 - outerShare : 0)
      step[from] = (step[from] ?? 0) + energy / shares
      step[to + 1] = (step[to + 1] ?? 0) - energy / shares
    }
    let even = 0
    for (let at = 0; at < positions; at++) {
      even += step[at] ?? 0
      const isOuter = at === 0 || at === last
      // At the very edge there is no room to spread.
      const spread = isOuter ? even * outerShare + (table[wide + at] ?? 0) : even
      // What is added and taken off again can leave a little less than nothing.
      sound.push(((table[first + at] ?? 0) + Math.max(0, spread)) * unit)
    }
  }
  return sound
}
