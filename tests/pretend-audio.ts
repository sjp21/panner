import { listening, type Listening, type PlayedPiece, type TableName, type Tables } from '../src/live/listening/index'
import { pretendBuffer, pretendGen, type PretendBuffer } from '../tools/device/gen.mjs'

const audio = 'src/live/listening/audio'
export const waitsToWake = 1024
const longWindow = 16_384

export function pretendTables() {
  const buffers: Buffers = {}
  const of = (name: TableName) => {
    const buffer = buffers[name]
    if (!buffer) throw new Error(`${name} was never given a size`)
    return buffer
  }
  const tables: Tables = {
    makeEmpty: (name, frames, channels) => { buffers[name] = pretendBuffer(frames, channels) },
    read: (name, channel, from, count) => Array.from({ length: count }, (_, i) => of(name).peek(from + i, channel)),
    write: (name, channel, from, values) => { values.forEach((value, i) => { of(name).poke(value, from + i, channel) }) },
  }
  return { buffers, tables }
}
export function earsAt(tables: Tables, { rate = 48_000, perBar = 4, soundIsLate = 0 }: How = {}): Listening {
  const ears = listening(tables, rate)
  if (typeof ears === 'string') throw new Error(ears)
  ears.follow({ beatsPerBar: perBar, samplesTheSoundIsLate: soundIsLate })
  return ears
}
export type Played = { readonly from: number; readonly to: number; readonly tempo?: number }
export type How = {
  readonly rate?: number
  readonly perBar?: number
  readonly soundIsLate?: number
  readonly beatIsToldLate?: number
  readonly phaseWobbles?: boolean
}

export type Buffers = Partial<Record<TableName, PretendBuffer>>

function songThrough(copies: readonly Buffers[], { rate = 48_000, soundIsLate = 0, beatIsToldLate = 0, phaseWobbles = false }: How) {
  const params: Record<string, number> = { pPlaying: 0 }
  const runs = copies.map((buffers) => pretendGen(`${audio}/song.genexpr`, buffers, params))
  const told: (number | undefined)[] = []
  return (played: readonly Played[], each: (numbers: readonly number[], sample: number, beat: number | undefined) => void) => {
    const next = (beat: number | undefined) => {
      const sample = told.push(beat) - 1
      const known = told[sample - beatIsToldLate]
      params['pPlaying'] = known === undefined ? 0 : 1
      params['pBeatsToldLate'] = known ?? 0
      const isShakyBlock = phaseWobbles && Math.floor(sample / 64) % 10 === 9
      const phaseAt = (isShakyBlock ? told[sample - 64] : beat) ?? 0
      each(runs.map((run) => run(phaseAt % 1)), sample, beat)
    }
    for (const { from, to, tempo = 120 } of played) {
      const beatsPerSample = tempo / 60 / rate
      const length = Math.round((to - from) / beatsPerSample)
      for (let i = 0; i < length; i++) next(from + i * beatsPerSample)
    }
    for (let i = 0; i < soundIsLate + beatIsToldLate + waitsToWake + longWindow; i++) next(undefined)
  }
}

const playOne = (play: ReturnType<typeof songThrough>) => (played: readonly Played[], each: (number: number, sample: number, beat: number | undefined) => void) => {
  play(played, ([number = 0], sample, beat) => { each(number, sample, beat) })
}
export function pretendSong(how: How = {}) {
  const { buffers, tables } = pretendTables()
  const ears = earsAt(tables, how)
  return { ears, play: playOne(songThrough([buffers], how)) }
}

function spectraOfBoth(left: Float64Array, right: Float64Array): readonly [lr: Float64Array, li: Float64Array, rr: Float64Array, ri: Float64Array] {
  const n = left.length
  const [re, im] = [Float64Array.from(left), Float64Array.from(right)]
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) [re[i], re[j], im[i], im[j]] = [re[j] ?? 0, re[i] ?? 0, im[j] ?? 0, im[i] ?? 0]
  }
  for (let size = 2; size <= n; size *= 2) {
    for (let k = 0; k < size / 2; k++) {
      const [c, s] = [Math.cos((-2 * Math.PI * k) / size), Math.sin((-2 * Math.PI * k) / size)]
      for (let i = k; i < n; i += size) {
        const j = i + size / 2
        const [a, b] = [(re[j] ?? 0) * c - (im[j] ?? 0) * s, (re[j] ?? 0) * s + (im[j] ?? 0) * c]
        re[j] = (re[i] ?? 0) - a
        im[j] = (im[i] ?? 0) - b
        re[i] = (re[i] ?? 0) + a
        im[i] = (im[i] ?? 0) + b
      }
    }
  }
  const half = () => new Float64Array(n / 2)
  const [lr, li, rr, ri] = [half(), half(), half(), half()]
  for (let k = 0; k < n / 2; k++) {
    const m = (n - k) % n
    const [a, b, c, d] = [re[k] ?? 0, im[k] ?? 0, re[m] ?? 0, im[m] ?? 0]
    lr[k] = (a + c) / 2
    li[k] = (b - d) / 2
    rr[k] = (b + d) / 2
    ri[k] = (c - a) / 2
  }
  return [lr, li, rr, ri]
}

export type Sound = (beat: number) => readonly [left: number, right: number]
export type Heard = { readonly buffers: Buffers; readonly input: number; readonly sound: Sound }
export function playInto(all: readonly Heard[], played: readonly Played[], how: How, everyTenthOfASecond: (beat: number | undefined) => void) {
  const { rate = 48_000, soundIsLate = 0 } = how
  const lines = all.map((): (readonly [number, number])[] => [])
  const windows = all.flatMap(({ buffers, input }, i) => [{ samples: 4096, slower: 1 }, { samples: 2048, slower: 8 }].map(({ samples, slower }, which) => ({
    line: lines[i] ?? [],
    samples, slower, hop: (samples / 4) * slower,
    place: pretendGen(`${audio}/place.genexpr`, buffers, { pSource: input, pWindow: which }),
    hann: Float64Array.from({ length: samples }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / samples)),
  })))
  songThrough([...new Set(all.map(({ buffers }) => buffers))], how)(played, (_, sample, beat) => {
    all.forEach(({ sound }, i) => { (lines[i] ?? [])[sample + soundIsLate + waitsToWake] = beat === undefined ? [0, 0] : sound(beat) })
    for (const { line, samples, slower, hop, place, hann } of windows) {
      if ((sample + 1) % hop > 0) continue
      const [left, right] = [new Float64Array(samples), new Float64Array(samples)]
      let isSilent = true
      for (let n = 0; n < samples; n++) {
        const [l, r] = line[sample - (samples - 1 - n) * slower] ?? [0, 0]
        if (l !== 0 || r !== 0) isSilent = false
        left[n] = l * (hann[n] ?? 0)
        right[n] = r * (hann[n] ?? 0)
      }
      const [lr, li, rr, ri] = isSilent ? [left, left, right, right] : spectraOfBoth(left, right)
      const stepsThatDoAnything = isSilent ? 1 : samples / 2
      for (let step = 0; step < stepsThatDoAnything; step++) place(lr[step] ?? 0, li[step] ?? 0, rr[step] ?? 0, ri[step] ?? 0, step)
    }
    if (sample % Math.round(rate / 10) === 0) everyTenthOfASecond(beat)
  })
}

export function listenTo(played: readonly Played[], sound: Sound, { input = 5, isInParts = false, ...how }: How & { readonly input?: number; readonly isInParts?: boolean } = {}) {
  const { buffers, tables } = pretendTables()
  const ears = earsAt(tables, how)
  ears.hearInPartsFromNextPiece(input, isInParts)
  const leftFromLongAgo = 1e9
  tables.write('tEnergy', input, 0, Array.from({ length: buffers.tEnergy?.frames ?? 0 }, () => leftFromLongAgo))

  const pieces: PlayedPiece[] = []
  const collect = () => { pieces.push(...ears.finishedSinceLastAsked()) }
  playInto([{ buffers, input, sound }], played, how, collect)
  collect()
  return pieces.map((piece) => ({ ...piece, stretches: ears.heard(input, piece) }))
}
