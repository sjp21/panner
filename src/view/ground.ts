import { drawnDarkBelow, places, rows } from '../core'
import { lowest } from './color'
import { between, read, readAny, type Numbers } from './numbers'

const beside = 10
const beyond = 6
const across = places.length + 2 * beside
const deep = rows.length + 2 * beyond
const size = across * deep

const field = (at: (row: number, place: number) => number): Numbers => Float32Array.from({ length: size }, (_, i) => at(Math.floor(i / across) - beyond, (i % across) - beside))

const inRow = (row: number) => between(row, 0, rows.length - 1)
const inPlace = (place: number) => between(place, 0, places.length - 1)
const nearest = (list: ArrayLike<number>, row: number, place: number) => readAny(list, inRow(row) * places.length + places.length - 1 - inPlace(place))
const fallPastTheEnds = (row: number, place: number) => 5 * Math.max(0, row - inRow(row)) + 3 * Math.abs(place - inPlace(place))

const raiseAround = (from: Numbers, dropPerStep: readonly number[], step: number, start: number, isHigh: (level: number) => boolean) => {
  const raised: Numbers = new Float32Array(size).fill(start)
  const line = step === 1 ? across : deep
  from.forEach((level, i) => {
    if (!isHigh(level)) return
    const at = step === 1 ? i % across : Math.floor(i / across)
    for (let d = Math.max(-at, 1 - dropPerStep.length); d < Math.min(line - at, dropPerStep.length); d++) {
      const to = i + d * step
      raised[to] = Math.max(read(raised, to), level - readAny(dropPerStep, Math.abs(d)))
    }
  })
  return raised
}
const soften = (f: Numbers, step: number): Numbers => f.map((v, i) => (i < step || i >= size - step ? v : (read(f, i - step) + 2 * v + read(f, i + step)) / 4))

const dropInPitch = [0, 2, 5, 9.5, 15, 21, 28]
const dropInPan = Array.from({ length: 31 }, (_, d) => (d < 6 ? 3.2 * d + 0.1 * d * d : 22.8 + 5 * (d - 6)))
const steepestInSight = 0.058

/** The five lists of Everywhere, or anything between two of them. */
export type Ground = Readonly<Record<'all' | 'wide' | 'returns' | 'crest' | 'tracks', ArrayLike<number>>>

const heightsOf = (level: Numbers, { crest, wide }: Ground): Numbers => {
  const tracks = field((row, place) => (inPlace(place) === place ? nearest(crest, row, place) - fallPastTheEnds(row, place) : -99))
  const ridges = raiseAround(tracks, dropInPitch, across, -99, (at) => at >= drawnDarkBelow)
  const slopes = soften(soften(raiseAround(ridges, dropInPan, 1, -78, (at) => at >= -70), across), 1)
  const heights = field((row, place) => {
    const i = (row + beyond) * across + place + beside
    const wideLevel = read(level, i) + 10 * Math.log10(nearest(wide, row, place))
    return between((Math.max(read(slopes, i), wideLevel) - drawnDarkBelow) / -drawnDarkBelow, 0, 1) ** 1.25
  })
  for (let i = across; i < size; i++) heights[i] = Math.max(read(heights, i), read(heights, i - across) - steepestInSight)
  return heights
}

export type Fields = { readonly level: Numbers; readonly wide: Numbers; readonly reverb: Numbers; readonly height: Numbers; readonly tracks: Numbers }

/** `all` is the brightness, and nothing else is. `crest` only gives the ground its shape. */
export const fieldsOf = (ground: Ground): Fields => {
  const { all, wide, returns, crest, tracks } = ground
  for (const list of [all, wide, returns, crest, tracks]) {
    if (list.length !== rows.length * places.length) throw new Error(`A list has ${list.length} spots, not ${rows.length * places.length}`)
  }
  const level = field((row, place) => Math.max(lowest, nearest(all, row, place) - fallPastTheEnds(row, place)))
  return {
    level: finer(level, straightOn),
    wide: finer(field((row, place) => nearest(wide, row, place)), smoothly),
    reverb: finer(field((row, place) => {
      const part = nearest(wide, row, place)
      return part > 0 ? Math.min(1, nearest(returns, row, place) / part) : 0
    }), smoothly),
    height: finer(heightsOf(level, ground), smoothly),
    tracks: finer(soften(soften(field((row, place) => nearest(tracks, row, place)), 1), across), smoothly),
  }
}

const times = 3
export const fineAcross = (across - 1) * times + 1
const fineDeep = (deep - 1) * times + 1

export const highestRow = rows.length + beyond - 1.2
export const inFields = (row: number, place: number) => ({
  x: between((place + beside) * times, 0, fineAcross - 1.01),
  y: between((row + beyond) * times, 0, fineDeep - 1.01),
})
export const valueAt = (f: Numbers, at: number, a: number, b: number) =>
  (read(f, at) * (1 - a) + read(f, at + 1) * a) * (1 - b) + (read(f, at + fineAcross) * (1 - a) + read(f, at + fineAcross + 1) * a) * b

type Weights = readonly (readonly number[])[]
const weightsAt = (weigh: (t: number) => readonly number[]): Weights => Array.from({ length: times }, (_, k) => weigh(k / times))
/** Cubic B-spline: https://en.wikipedia.org/wiki/B-spline#Cubic_B-splines */
const smooth = weightsAt((t) => [(1 - t) ** 3 / 6, (3 * t * t * t - 6 * t * t + 4) / 6, (-3 * t * t * t + 3 * t * t + 3 * t + 1) / 6, (t * t * t) / 6])
const straight = weightsAt((t) => [0, 1 - t, t, 0])

/** For each fine step along a line of `length`, the four steps around it and how much each counts. */
const aroundEach = (length: number, weights: Weights) => {
  const steps = Array.from({ length: (length - 1) * times + 1 }, (_, at) => [0, 1, 2, 3].map((k) => ({ from: between(Math.floor(at / times) + k - 1, 0, length - 1), weight: readAny(weights[at % times] ?? [], k) })))
  return { from: Int32Array.from(steps.flat(), ({ from }) => from), weight: Float64Array.from(steps.flat(), ({ weight }) => weight) }
}
const grids = (weights: Weights) => ({ sideways: aroundEach(across, weights), upwards: aroundEach(deep, weights) })
const [smoothly, straightOn] = [grids(smooth), grids(straight)]

const finer = (f: Numbers, { sideways, upwards }: ReturnType<typeof grids>): Numbers => {
  const fineRows = new Float32Array(fineAcross * deep)
  for (let line = 0; line < deep; line++) {
    for (let at = 0; at < fineAcross; at++) {
      let sum = 0
      for (let k = at * 4; k < at * 4 + 4; k++) sum += readAny(sideways.weight, k) * read(f, line * across + readAny(sideways.from, k))
      fineRows[line * fineAcross + at] = sum
    }
  }
  const fine = new Float32Array(fineAcross * fineDeep)
  for (let line = 0; line < fineDeep; line++) {
    const k = line * 4
    const [a, b, c, d] = [readAny(upwards.weight, k), readAny(upwards.weight, k + 1), readAny(upwards.weight, k + 2), readAny(upwards.weight, k + 3)]
    const [first, second, third, fourth] = [readAny(upwards.from, k) * fineAcross, readAny(upwards.from, k + 1) * fineAcross, readAny(upwards.from, k + 2) * fineAcross, readAny(upwards.from, k + 3) * fineAcross]
    for (let at = 0; at < fineAcross; at++) fine[line * fineAcross + at] = a * read(fineRows, first + at) + b * read(fineRows, second + at) + c * read(fineRows, third + at) + d * read(fineRows, fourth + at)
  }
  return fine
}
