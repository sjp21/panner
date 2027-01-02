import { listening, type Listening, type QuartersPerPiece, type PlayedPiece, type TableName, type Tables, waitsToWake, windows as kinds } from '../src/live/listening/index'
import { pretendBuffer, pretendGen, type PretendBuffer } from '../tools/device/gen.mjs'

const audio = 'src/live/listening/audio'
const longWindow = 16_384
const longestFade = 8192
const blockOfSamples = 64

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
export function earsAt(tables: Tables, { rate = 48_000, perBar = 4, soundIsLate = 0, quartersPerPiece = 1, tempo = 120 }: How = {}): Listening {
  const ears = listening(tables, rate)
  if (typeof ears === 'string') throw new Error(ears)
  ears.follow({ tempo, beatsPerBar: perBar, quartersPerPiece, samplesLate: { ofEachInput: Array.from({ length: 32 }, () => soundIsLate), latestOfAll: soundIsLate } })
  return ears
}
export type Played = { readonly from: number; readonly to: number; readonly tempo?: number; readonly thenStopsFor?: number }
export type How = {
  readonly tempo?: number
  readonly rate?: number
  readonly perBar?: number
  readonly soundIsLate?: number
  readonly quartersPerPiece?: QuartersPerPiece
  readonly beatIsToldLate?: number
  readonly phaseWobbles?: boolean
}

export type Buffers = Partial<Record<TableName, PretendBuffer>>

type Running = { readonly params: Record<string, number>; readonly run: ReturnType<typeof pretendGen> }
const running = new WeakMap<Buffers, Record<string, Running | undefined>>()
/** In Live the audio code never starts again, so a second play goes on counting where the first one stopped. */
function runningIn(buffers: Buffers, file: string, params: Readonly<Record<string, number>>): Running {
  const all = running.get(buffers) ?? {}
  running.set(buffers, all)
  const which = JSON.stringify([file, params])
  const own = { ...params }
  return all[which] ??= { params: own, run: pretendGen(`${audio}/${file}.genexpr`, buffers, own) }
}

function songThrough(copies: readonly Buffers[], { rate = 48_000, soundIsLate = 0, beatIsToldLate = 0, phaseWobbles = false }: How) {
  const songs = copies.map((buffers) => runningIn(buffers, 'song', { pPlaying: 0 }))
  const told: (number | undefined)[] = []
  return (played: readonly Played[], each: (numbers: readonly number[], sample: number, beat: number | undefined) => void) => {
    const next = (beat: number | undefined) => {
      const sample = told.push(beat) - 1
      const known = told[sample - beatIsToldLate]
      for (const { params } of songs) {
        params['pPlaying'] = known === undefined ? 0 : 1
        params['pBeatsToldLate'] = known ?? 0
      }
      const isShakyBlock = phaseWobbles && Math.floor(sample / 64) % 10 === 9
      const phaseAt = (isShakyBlock ? told[sample - 64] : beat) ?? 0
      each(songs.map(({ run }) => run(phaseAt % 1)), sample, beat)
    }
    for (const { from, to, tempo = 120, thenStopsFor = 0 } of played) {
      const beatsPerSample = tempo / 60 / rate
      const length = Math.round((to - from) / beatsPerSample)
      for (let i = 0; i < length; i++) next(from + i * beatsPerSample)
      for (let i = 0; i < thenStopsFor * rate; i++) next(undefined)
    }
    for (let i = 0; i < soundIsLate + beatIsToldLate + waitsToWake + longWindow + longestFade; i++) next(undefined)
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

function madeOnce<T>(make: (samples: number) => T): (samples: number) => T {
  const made = new Map<number, T>()
  return (samples) => {
    const one = made.get(samples) ?? make(samples)
    made.set(samples, one)
    return one
  }
}
const hannOf = madeOnce((samples) => Float64Array.from({ length: samples }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / samples)))
const turnsOf = madeOnce((samples) => {
  const angles = Array.from({ length: samples / 2 }, (_, k) => (-2 * Math.PI * k) / samples)
  return { cos: Float64Array.from(angles, Math.cos), sin: Float64Array.from(angles, Math.sin) }
})
const shuffledOf = madeOnce((samples) => {
  const bits = Math.log2(samples)
  return Uint32Array.from({ length: samples }, (_, i) => parseInt([...i.toString(2).padStart(bits, '0')].reverse().join(''), 2))
})

function spectraOfBoth(left: Float64Array, right: Float64Array): readonly [lr: Float64Array, li: Float64Array, rr: Float64Array, ri: Float64Array] {
  const n = left.length
  const { cos, sin } = turnsOf(n)
  const [re, im] = [new Float64Array(n), new Float64Array(n)]
  shuffledOf(n).forEach((from, to) => {
    re[to] = left[from] ?? 0
    im[to] = right[from] ?? 0
  })
  for (let half = 1; half < n; half *= 2) {
    const apart = n / 2 / half
    for (let start = 0; start < n; start += 2 * half) {
      for (let k = 0; k < half; k++) {
        const i = start + k
        const j = i + half
        const c = cos[k * apart] ?? 0
        const s = sin[k * apart] ?? 0
        const x = re[j] ?? 0
        const y = im[j] ?? 0
        const here = re[i] ?? 0
        const there = im[i] ?? 0
        const a = x * c - y * s
        const b = x * s + y * c
        re[j] = here - a
        im[j] = there - b
        re[i] = here + a
        im[i] = there + b
      }
    }
  }
  const half = () => new Float64Array(n / 2)
  const [lr, li, rr, ri] = [half(), half(), half(), half()]
  for (let k = 0; k < n / 2; k++) {
    const m = (n - k) % n
    const a = re[k] ?? 0
    const b = im[k] ?? 0
    const c = re[m] ?? 0
    const d = im[m] ?? 0
    lr[k] = (a + c) / 2
    li[k] = (b - d) / 2
    rr[k] = (b + d) / 2
    ri[k] = (c - a) / 2
  }
  return [lr, li, rr, ri]
}

export type Sound = (beat: number) => readonly [left: number, right: number]
export const silence: Sound = () => [0, 0]
export type Heard = { readonly buffers: Buffers; readonly input: number; readonly sound: Sound; readonly late?: number }
const taps = 96
const low = (() => { const h = Float64Array.from({ length: taps }, (_, k) => { const x = k - (taps - 1) / 2; return (Math.sin(2 * Math.PI * 2200 / 48000 * x) / (Math.PI * x)) * (0.42 - 0.5 * Math.cos(2 * Math.PI * k / (taps - 1)) + 0.08 * Math.cos(4 * Math.PI * k / (taps - 1))) }); const sum = h.reduce((a, b) => a + b, 0); return h.map((v) => v / sum) })()
export function playInto(all: readonly Heard[], played: readonly Played[], how: How, everyTenthOfASecond: (beat: number | undefined) => void) {
  const { rate = 48_000, soundIsLate = 0 } = how
  const latest = all.reduce((most, { late = 0 }) => Math.max(most, late), soundIsLate)
  const lines = all.map(({ late = soundIsLate }): { readonly late: number; readonly left: number[]; readonly right: number[]; readonly lowL: number[]; readonly lowR: number[]; lastLoud: number } => ({ late, left: [], right: [], lowL: [], lowR: [], lastLoud: -Infinity }))
  const heard = all.flatMap(({ sound }, i) => { const line = lines[i]; return line && sound !== silence ? [{ sound, line }] : [] })
  const windows = all.flatMap(({ buffers, input }, i) => [kinds.short, kinds.long].map(({ samples, slower, overlap }, which) => ({
    line: lines[i],
    samples, slower, hop: (samples / overlap) * slower, startsAt: which === 0 ? (input % 16) * blockOfSamples : input * 8 * slower,
    place: runningIn(buffers, 'place', { pSource: input, pWindow: which }).run,
    hann: hannOf(samples),
  })))
  songThrough([...new Set(all.map(({ buffers }) => buffers))], { ...how, soundIsLate: latest })(played, (_, sample, beat) => {
    if (beat !== undefined) {
      for (const { sound, line } of heard) {
        const arrives = sample + line.late + waitsToWake
        const [left, right] = sound(beat)
        line.left[arrives] = left
        line.right[arrives] = right
        if ((arrives + 1) % kinds.long.slower === 0) {
          let a = 0, b = 0
          for (let k = 0; k < taps; k++) { a += (low[k] ?? 0) * (line.left[arrives - k] ?? 0); b += (low[k] ?? 0) * (line.right[arrives - k] ?? 0) }
          line.lowL[arrives] = a
          line.lowR[arrives] = b
        }
        if (left !== 0 || right !== 0) line.lastLoud = arrives
      }
    }
    if ((sample + 1) % blockOfSamples === 0) {
      for (const { line, samples, slower, hop, startsAt, place, hann } of windows) {
        if ((sample + 1 - startsAt) % hop !== 0) continue
        if (!line || line.lastLoud < sample - samples * slower) {
          const hasSounded = line !== undefined && line.lastLoud > -Infinity
          const isResting = hasSounded && line.lastLoud - waitsToWake <= sample - rate
          const stepsOfSilence = hasSounded ? samples / 2 : 1
          if (!isResting) for (let step = 0; step < stepsOfSilence; step++) place(0, 0, 0, 0, step)
          continue
        }
        const [left, right] = [new Float64Array(samples), new Float64Array(samples)]
        for (let n = 0; n < samples; n++) {
          const at = sample - (samples - 1 - n) * slower
          left[n] = ((slower > 1 ? line.lowL : line.left)[at] ?? 0) * (hann[n] ?? 0)
          right[n] = ((slower > 1 ? line.lowR : line.right)[at] ?? 0) * (hann[n] ?? 0)
        }
        const [lr, li, rr, ri] = spectraOfBoth(left, right)
        for (let step = 0; step < samples / 2; step++) place(lr[step] ?? 0, li[step] ?? 0, rr[step] ?? 0, ri[step] ?? 0, step)
      }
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
