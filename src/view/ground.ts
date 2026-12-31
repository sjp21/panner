import type { ShownLevel } from '../core/types'
import { places, rows } from '../core/make'
import { lowest, openBelow } from './color'
import { between, read, type Numbers } from './numbers'

/** What the land is drawn from. Each list has one number for each spot: row by row, the lowest first, and in a row from 50L to 50R. */
export type Ground = {
  /** The level of everything that is heard there, added up. The brightness shows this and nothing else. */
  readonly all: readonly ShownLevel[]
  /** How much of the energy there comes from wide tracks and returns together, 0 to 1. */
  readonly wide: readonly number[]
  /** How much of the energy there comes from returns alone, 0 to 1. */
  readonly returns: readonly number[]
  /** The loudest track at exactly that one place, before anything is added up over the 8 units it is drawn on. It gives the ground its shape, never its brightness. */
  readonly crest: readonly ShownLevel[]
  /** How many tracks are there, counted when within 10 dB of the loudest. */
  readonly tracks: readonly number[]
}

const beside = 10
const beyond = 6
const across = places.length + 2 * beside
const deep = rows.length + 2 * beyond
const size = across * deep

const field = (at: (row: number, place: number) => number): Numbers => Float32Array.from({ length: size }, (_, i) => at(Math.floor(i / across) - beyond, (i % across) - beside))

const inRow = (row: number) => between(row, 0, rows.length - 1)
const inPlace = (place: number) => between(place, 0, places.length - 1)
const nearest = (list: ArrayLike<number>, row: number, place: number) => read(list, inRow(row) * places.length + inPlace(place))
const fallPastTheEnds = (row: number, place: number) => 5 * Math.max(0, row - inRow(row)) + 3 * Math.abs(place - inPlace(place))

const raiseAround = (from: Numbers, dropPerStep: readonly number[], step: number, start: number, isHigh: (level: number) => boolean) => {
  const raised: Numbers = new Float32Array(size).fill(start)
  const line = step === 1 ? across : deep
  from.forEach((level, i) => {
    if (!isHigh(level)) return
    const at = step === 1 ? i % across : Math.floor(i / across)
    for (let d = Math.max(-at, 1 - dropPerStep.length); d < Math.min(line - at, dropPerStep.length); d++) {
      const to = i + d * step
      raised[to] = Math.max(read(raised, to), level - read(dropPerStep, Math.abs(d)))
    }
  })
  return raised
}
const soften = (f: Numbers, step: number): Numbers => f.map((v, i) => (i < step || i >= size - step ? v : (read(f, i - step) + 2 * v + read(f, i + step)) / 4))

const dropInPitch = [0, 2, 5, 9.5, 15, 21, 28]
const dropInPan = Array.from({ length: 31 }, (_, d) => (d < 6 ? 3.2 * d + 0.1 * d * d : 22.8 + 5 * (d - 6)))
const steepestInSight = 0.058

const heightsOf = (level: Numbers, { crest, wide }: Ground): Numbers => {
  const tracks = field((row, place) => (inPlace(place) === place ? nearest(crest, row, place) - fallPastTheEnds(row, place) : -99))
  const ridges = raiseAround(tracks, dropInPitch, across, -99, (at) => at >= openBelow)
  const slopes = soften(soften(raiseAround(ridges, dropInPan, 1, -78, (at) => at >= -70), across), 1)
  const heights = field((row, place) => {
    const i = (row + beyond) * across + place + beside
    const wideLevel = read(level, i) + 10 * Math.log10(nearest(wide, row, place))
    return between((Math.max(read(slopes, i), wideLevel) - openBelow) / -openBelow, 0, 1) ** 1.25
  })
  for (let i = across; i < size; i++) heights[i] = Math.max(read(heights, i), read(heights, i - across) - steepestInSight)
  return heights
}

export type Fields = { readonly level: Numbers; readonly wide: Numbers; readonly reverb: Numbers; readonly height: Numbers; readonly tracks: Numbers }

export const fieldsOf = (ground: Ground): Fields => {
  const { all, wide, returns, crest, tracks } = ground
  for (const list of [all, wide, returns, crest, tracks]) {
    if (list.length !== rows.length * places.length) throw new Error(`A list has ${list.length} spots, not ${rows.length * places.length}`)
  }
  const level = field((row, place) => Math.max(lowest, nearest(all, row, place) - fallPastTheEnds(row, place)))
  return {
    level: finer(level, straight),
    wide: finer(field((row, place) => nearest(wide, row, place)), smooth),
    reverb: finer(field((row, place) => {
      const part = nearest(wide, row, place)
      return part > 0 ? Math.min(1, nearest(returns, row, place) / part) : 0
    }), smooth),
    height: finer(heightsOf(level, ground), smooth),
    tracks: finer(soften(soften(field((row, place) => nearest(tracks, row, place)), 1), across), smooth),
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

const weighed = (list: Numbers, weights: Weights, start: number, step: number, last: number, at: number) => {
  const near = Math.floor(at / times)
  return (weights[at % times] ?? []).reduce((sum, weight, k) => sum + weight * read(list, start + between(near + k - 1, 0, last) * step), 0)
}
const finer = (f: Numbers, weights: Weights): Numbers => {
  const fineRows = Float32Array.from({ length: fineAcross * deep }, (_, i) => weighed(f, weights, Math.floor(i / fineAcross) * across, 1, across - 1, i % fineAcross))
  return Float32Array.from({ length: fineAcross * fineDeep }, (_, i) => weighed(fineRows, weights, i % fineAcross, fineAcross, deep - 1, Math.floor(i / fineAcross)))
}
