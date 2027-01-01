import { firstShortRow, positions, rows, type Window } from './sound'

export const short: Window = { samples: 4096, slower: 1, overlap: 4 }
export const long: Window = { samples: 2048, slower: 8, overlap: 8 }
export const steps = short.samples / 2 + long.samples / 2
const secondsToCompareLeftAndRight = 0.25

const audible = { from: 20, to: 20_000 }
const lowestHertz = (row: number) => Math.min(audible.to, audible.from * Math.pow(2, row / 6))
const rowOf = (hertz: number) => (hertz <= audible.from ? 0 : Math.floor(6 * Math.log(hertz / audible.from) / Math.LN2 + 1e-9))

export type StepTable = {
  readonly firstRow: readonly number[]
  readonly shareHere: readonly number[]
  readonly shareAbove: readonly number[]
  readonly positionByShareOnTheRight: readonly number[]
  readonly easeOfAverages: readonly number[]
}

export function stepsFor(sampleRate: number): StepTable {
  const firstRow: number[] = []
  const shareHere: number[] = []
  const shareAbove: number[] = []
  const easeOfAverages: number[] = []
  const add = ({ samples, slower, overlap }: Window, from: number, to: number) => {
    const width = sampleRate / slower / samples
    const secondsBetweenWindows = samples / overlap / (sampleRate / slower)
    for (let i = 0; i < samples / 2; i++) {
      const [low, high] = [(i - 0.5) * width, (i + 0.5) * width]
      const row = Math.max(from, rowOf(low))
      const isHeard = row < to && low < audible.to && high > lowestHertz(row)
      const isSplit = isHeard && row + 1 < to && high > lowestHertz(row + 1)
      firstRow.push(isHeard ? row : -1)
      shareHere.push(isHeard ? (Math.min(high, lowestHertz(row + 1)) - Math.max(low, lowestHertz(row))) / width : 0)
      shareAbove.push(isSplit ? (high - lowestHertz(row + 1)) / width : 0)
      easeOfAverages.push(1 - Math.exp(-secondsBetweenWindows / secondsToCompareLeftAndRight))
    }
  }
  add(short, firstShortRow, rows)
  add(long, 0, firstShortRow)
  const positionByShareOnTheRight = firstRow.map((_, i) => Math.round(Math.asin(Math.sqrt(i / (steps - 1))) / (Math.PI / 2) * (positions - 1)))
  return { firstRow, shareHere, shareAbove, positionByShareOnTheRight, easeOfAverages }
}
