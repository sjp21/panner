// The table that tells the audio which rows each step of the analysis belongs to. Filled once the sample rate is known.
import { firstShortRow, positions, rows, type Window } from './sound'

export const short: Window = { samples: 4096, slower: 1 }
export const long: Window = { samples: 2048, slower: 8 }
/** The steps of the short window, then those of the long one. */
const steps = short.samples / 2 + long.samples / 2

/** Where a row begins: 20 Hz and up, six rows to the octave. */
const edge = (row: number) => 20 * Math.pow(2, row / 6)

/** One list for each channel of tRows. A step that crosses an edge is split between two rows. No row is -1. */
export function stepsFor(sampleRate: number): readonly (readonly number[])[] {
  const first: number[] = []
  const here: number[] = []
  const above: number[] = []
  const add = ({ samples, slower }: Window, from: number, to: number) => {
    const width = sampleRate / slower / samples
    for (let i = 0; i < samples / 2; i++) {
      const [low, high] = [(i - 0.5) * width, (i + 0.5) * width]
      const row = Math.max(from, low <= 20 ? 0 : Math.floor(6 * Math.log(low / 20) / Math.LN2 + 1e-9))
      const isHeard = row < to && high > edge(row)
      const isSplit = isHeard && row + 1 < to && high > edge(row + 1)
      first.push(isHeard ? row : -1)
      here.push(isHeard ? (Math.min(high, edge(row + 1)) - Math.max(low, edge(row))) / width : 0)
      above.push(isSplit ? (high - edge(row + 1)) / width : 0)
    }
  }
  add(short, firstShortRow, rows)
  add(long, 0, firstShortRow)
  // From the share of the energy that is on the right, to one of the 33 positions.
  const position: number[] = []
  for (let i = 0; i < steps; i++) position.push(Math.round(Math.asin(Math.sqrt(i / (steps - 1))) / (Math.PI / 2) * (positions - 1)))
  return [first, here, above, position]
}
