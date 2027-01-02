import { energyOfOneUnit, positions, rows, soundIn } from './sound'
import { long, short, steps, stepsFor } from './steps'

const inputs = 32
export const windows = { short, long }
const highestSampleRate = 48_000
const longestDelay = 370_000
const samplesKept = 400_000
export const waitsToWake = 1024
const windowsInOrder = [{ middle: short.samples / 2, longestFade: short.samples }, { middle: (long.samples * long.slower) / 2, longestFade: (long.samples * long.slower) / 2 }] as const
const numbersKept = 32
const numbersLogged = 64
const tableSize = 2 * rows * positions
const partsPerBar = 8
const partsPerQuarter = 2

export const tableSizes = {
  tNow: { frames: 5, channels: 1 },
  tPast: { frames: samplesKept, channels: 3 },
  tHeard: { frames: inputs, channels: 2 },
  tLog: { frames: numbersLogged, channels: 5 },
  tWanted: { frames: inputs, channels: 1 },
  tSong: { frames: 6, channels: 1 },
  tKind: { frames: numbersKept, channels: inputs },
  tEnergy: { frames: numbersKept * tableSize, channels: inputs },
  tStamp: { frames: numbersKept * 2, channels: inputs },
  tRows: { frames: steps, channels: 5 },
  tBlend: { frames: inputs * steps, channels: 3 },
} as const
export type TableName = keyof typeof tableSizes
const tableNames: readonly TableName[] = ['tNow', 'tPast', 'tHeard', 'tLog', 'tWanted', 'tSong', 'tKind', 'tEnergy', 'tStamp', 'tRows', 'tBlend']

export type Tables = {
  readonly makeEmpty: (table: TableName, frames: number, channels: number) => void
  readonly read: (table: TableName, channel: number, fromFrame: number, count: number) => readonly number[]
  readonly write: (table: TableName, channel: number, fromFrame: number, values: readonly number[]) => void
}

type Part = { readonly number: number; readonly fromBeat: number; readonly toBeat: number }
export type QuartersPerPiece = 1 | 2 | 4
export type PlayedPiece = { readonly fromBeat: number; readonly toBeat: number; readonly startsWithJump: boolean; readonly parts: readonly [Part, ...Part[]] }
type Stretch = { readonly fromBeat: number; readonly toBeat: number; readonly sound: readonly number[] }

export type Listening = {
  readonly follow: (song: { readonly tempo: number; readonly beatsPerBar: number; readonly quartersPerPiece: QuartersPerPiece; readonly samplesLate: { readonly ofEachInput: readonly number[]; readonly latestOfAll: number } }) => void
  readonly finishedSinceLastAsked: () => readonly PlayedPiece[]
  readonly hearInPartsFromNextPiece: (input: number, isWanted: boolean) => void
  readonly heard: (input: number, piece: PlayedPiece) => readonly Stretch[] | 'asked too late'
}

export function listening(tables: Tables, sampleRate: number): Listening | 'sample rate too high' {
  if (sampleRate > highestSampleRate) return 'sample rate too high'
  for (const table of tableNames) tables.makeEmpty(table, tableSizes[table].frames, tableSizes[table].channels)
  const { firstRow, shareHere, shareAbove, positionByShareOnTheRight, easeOfAverages } = stepsFor(sampleRate)
  const byChannel = [firstRow, shareHere, shareAbove, positionByShareOnTheRight, easeOfAverages]
  byChannel.forEach((list, channel) => { tables.write('tRows', channel, 0, list) })
  const [unitOfLong, unitOfShort] = [energyOfOneUnit(long, sampleRate), energyOfOneUnit(short, sampleRate)]
  const silence: readonly number[] = firstRow.slice(0, rows * positions).map(() => 0)
  let lastHandedOut = 0

  const lastFinished = () => {
    const [piece = 0, stoppedAfter = 0] = tables.read('tNow', 0, 2, 2)
    return piece > 0 ? piece - 1 : -stoppedAfter
  }
  const newest = () => tables.read('tNow', 0, 0, 1)[0] ?? 0
  const logOf = (number: number) => {
    const [found = 0, fromBeat = 0, toBeat = 0, jump = 0, piece = 0] = [0, 1, 2, 3, 4].map((channel) => tables.read('tLog', channel, number % numbersLogged, 1)[0])
    return found === number ? { part: { number, fromBeat, toBeat }, isJump: jump > 0, piece } : undefined
  }
  const soundOf = (input: number, number: number) => {
    const table = number % numbersKept
    const [inShort, inLong] = tables.read('tStamp', input, table * 2, 2)
    if (inShort !== number && inLong !== number) return silence
    const energy = tables.read('tEnergy', input, table * tableSize, tableSize)
    return soundIn(energy, inLong === number ? unitOfLong : 0, inShort === number ? unitOfShort : 0)
  }

  return {
    follow: ({ tempo, beatsPerBar, quartersPerPiece, samplesLate }) => {
      const samplesInAPart = Math.floor(((beatsPerBar / partsPerBar) * 60 * sampleRate) / tempo)
      const fades = windowsInOrder.map(({ longestFade }) => Math.min(samplesInAPart, longestFade))
      const untilFadedIn = windowsInOrder.map(({ middle }, i) => (late: number) => Math.min(longestDelay, late) + waitsToWake + middle - Math.floor((fades[i] ?? 0) / 2))
      const untilAllIsHeard = Math.max(...untilFadedIn.map((until, i) => until(samplesLate.latestOfAll) + (fades[i] ?? 0)))
      untilFadedIn.forEach((until, i) => { tables.write('tHeard', i, 0, samplesLate.ofEachInput.map(until)) })
      tables.write('tSong', 0, 0, [beatsPerBar, partsPerQuarter * quartersPerPiece, untilAllIsHeard, samplesKept, ...fades])
    },
    finishedSinceLastAsked: () => {
      const last = lastFinished()
      const pieces: PlayedPiece[] = []
      for (let number = Math.max(lastHandedOut + 1, last - numbersLogged + 1); number <= last; number++) {
        const log = logOf(number)
        if (!log) continue
        const { part, isJump, piece } = log
        if (piece === number) {
          pieces.push({ fromBeat: part.fromBeat, toBeat: part.toBeat, startsWithJump: isJump, parts: [part] })
          continue
        }
        const before = pieces[pieces.length - 1]
        if (before) pieces[pieces.length - 1] = { ...before, toBeat: part.toBeat, parts: [...before.parts, part] }
      }
      lastHandedOut = Math.max(lastHandedOut, last)
      return pieces
    },
    hearInPartsFromNextPiece: (input, isWanted) => { tables.write('tWanted', 0, input, [isWanted ? 1 : 0]) },
    heard: (input, { fromBeat, toBeat, parts }) => {
      const first = parts[0].number
      const isTooLate = () => newest() >= first + numbersKept
      if (isTooLate()) return 'asked too late'
      const isInParts = tables.read('tKind', input, first % numbersKept, 1)[0] === 1
      const stretches = isInParts
        ? parts.map((part) => ({ fromBeat: part.fromBeat, toBeat: part.toBeat, sound: soundOf(input, part.number) }))
        : [{ fromBeat, toBeat, sound: soundOf(input, first) }]
      return isTooLate() ? 'asked too late' : stretches
    },
  }
}
