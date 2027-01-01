export const rows = 60
export const positions = 33
export const firstShortRow = 22
const last = positions - 1
const outerShare = 2 / 3

export type Window = { readonly samples: number; readonly slower: number; readonly overlap: number }

export function energyOfOneUnit({ samples, slower, overlap }: Window, sampleRate: number): number {
  const overlappingHannSquares = overlap * 0.375
  const bothHalvesOfTheSpectrum = 2
  return bothHalvesOfTheSpectrum / (overlappingHannSquares * samples) / (sampleRate / slower)
}

function spreadEvenly(wide: readonly number[]): number[] {
  const change = wide.map(() => 0).concat(0)
  for (let at = 1; at < last; at++) {
    const energy = wide[at] ?? 0
    if (energy === 0) continue
    const room = Math.min(at, last - at)
    const [from, to] = [at - room, at + room]
    const shares = 2 * room + 1 - (from === 0 ? 1 - outerShare : 0) - (to === last ? 1 - outerShare : 0)
    change[from] = (change[from] ?? 0) + energy / shares
    change[to + 1] = (change[to + 1] ?? 0) - energy / shares
  }
  let share = 0
  return wide.map((energy, at) => {
    share = Math.max(0, share + (change[at] ?? 0))
    return at === 0 || at === last ? share * outerShare + energy : share
  })
}

export function soundIn(table: readonly number[], unitOfLong: number, unitOfShort: number): number[] {
  const sound: number[] = []
  for (let row = 0; row < rows; row++) {
    const unit = row < firstShortRow ? unitOfLong : unitOfShort
    const alike = row * positions
    const wide = alike + rows * positions
    const spread = spreadEvenly(table.slice(wide, wide + positions))
    spread.forEach((energy, at) => { sound.push(((table[alike + at] ?? 0) + energy) * unit) })
  }
  return sound
}
