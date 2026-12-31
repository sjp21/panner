import type { ShownLevel } from '../core/types'
import { places, rows } from '../core/make'
import { lowest, open } from './color'
import { between, read, type Numbers } from './numbers'

/** What the land is drawn from. Each list has one level for each spot: row by row, the lowest first, and in a row from 50L to 50R. */
export type Ground = {
  /** Everything that is heard there, added up. The brightness shows this and nothing else. */
  readonly all: readonly ShownLevel[]
  /** The part of it that comes from wide tracks and returns. */
  readonly wide: readonly ShownLevel[]
  /** The part of it that comes from returns. */
  readonly returns: readonly ShownLevel[]
  /** The loudest track that sits at exactly that place, not 4 units beside it. */
  readonly crest: readonly ShownLevel[]
  /** How many tracks share the spot. */
  readonly tracks: readonly number[]
}

// The ground runs on a little past both ends, so that nothing is cut off inside the picture.
const beside = 10
const beyond = 6
const across = places.length + 2 * beside
const deep = rows.length + 2 * beyond
const size = across * deep

type Field = Numbers
const field = (at: (row: number, place: number) => number): Field => Float32Array.from({ length: size }, (_, i) => at(Math.floor(i / across) - beyond, (i % across) - beside))

const inRow = (row: number) => between(row, 0, rows.length - 1)
const inPlace = (place: number) => between(place, 0, places.length - 1)
const spotAt = (row: number, place: number) => inRow(row) * places.length + inPlace(place)
const isInside = (row: number, place: number) => inRow(row) === row && inPlace(place) === place

/** Raises the ground around each spot. `falls` says how far it has dropped 0, 1, 2 and more steps away. */
const spread = (from: Field, falls: readonly number[], step: number, start: number, isHigh: (level: number) => boolean) => {
  const raised: Field = new Float32Array(size).fill(start)
  const line = step === 1 ? across : deep
  from.forEach((level, i) => {
    if (!isHigh(level)) return
    const at = step === 1 ? i % across : Math.floor(i / across)
    for (let d = Math.max(-at, 1 - falls.length); d < Math.min(line - at, falls.length); d++) {
      const to = i + d * step
      raised[to] = Math.max(read(raised, to), level - read(falls, Math.abs(d)))
    }
  })
  return raised
}
const soften = (f: Field, step: number): Field => f.map((v, i) => (i < step || i >= size - step ? v : (read(f, i - step) + 2 * v + read(f, i + step)) / 4))

/** A track is as good as flat over the 8 units it is drawn on, and gone two units later. */
const edge = [0, 0.2, 0.8, 1.8, 3.4, 15, 40]
const slopeInPitch = [0, 2, 5, 9.5, 15, 21, 28]
const slopeInPan = Array.from({ length: 31 }, (_, d) => (d < 6 ? 3.2 * d + 0.1 * d * d : 22.8 + 5 * (d - 6)))
/** Ground that falls away faster than this from one row to the next would hide what is behind it. */
const steepest = 0.058

const isDrawn = (level: number) => level >= lowest

/** The lie of the land, 0 to 1. It only gives the shape: how loud a spot is shows in its brightness. */
const heights = ({ crest, wide }: Ground): Field => {
  const track = field((row, place) => {
    const level = isInside(inRow(row), place) ? read(crest, spotAt(row, place)) : -99
    return isDrawn(level) ? level - 5 * Math.max(0, row - rows.length + 1) : -99
  })
  const ridges = spread(track, slopeInPitch, across, -99, (level) => level >= open)
  const slopes = soften(soften(spread(ridges, slopeInPan, 1, -78, (level) => level >= -70), across), 1)
  const rise = field((row, place) => {
    const level = Math.max(read(slopes, (row + beyond) * across + place + beside), wideAt(wide, row, place))
    return between((level - open) / -open, 0, 1) ** 1.25
  })
  for (let i = across; i < size; i++) rise[i] = Math.max(read(rise, i), read(rise, i - across) - steepest)
  return rise
}

/** Wide sound fades out past the ends, slower to the sides than up. */
const wideAt = (wide: readonly ShownLevel[], row: number, place: number) =>
  read(wide, spotAt(row, place)) - 5 * Math.max(0, row - inRow(row)) - 3 * Math.abs(place - inPlace(place))

/** How much of the whole a part of it is, from two levels. */
const share = (part: number, whole: number) => Math.min(1, 10 ** ((part - whole) / 10))

/** The ground as smooth fields, three times finer than the spots. */
export type Fields = { readonly level: Numbers; readonly wide: Numbers; readonly reverb: Numbers; readonly height: Numbers; readonly tracks: Numbers }

export const fieldsOf = (ground: Ground): Fields => {
  const feet = spread(field((row, place) => (isInside(inRow(row), place) && row < rows.length ? read(ground.crest, spotAt(row, place)) : -99)), edge, 1, -99, isDrawn)
  const whole = field((row, place) => Math.max(
    read(feet, (row + beyond) * across + place + beside),
    isInside(inRow(row), place) && row < rows.length ? read(ground.all, spotAt(row, place)) : wideAt(ground.wide, row, place),
  ))
  return {
    level: finer(whole.map((level) => Math.max(lowest, level))),
    wide: finer(whole.map((level, i) => share(wideAt(ground.wide, Math.floor(i / across) - beyond, (i % across) - beside), level))),
    reverb: finer(field((row, place) => share(read(ground.returns, spotAt(row, place)), read(ground.wide, spotAt(row, place))))),
    height: finer(heights(ground)),
    tracks: finer(soften(soften(field((row, place) => read(ground.tracks, spotAt(row, place))), 1), across)),
  }
}

const times = 3
/** How many numbers a row of the fine fields has. */
export const fineAcross = (across - 1) * times + 1
const fineDeep = (deep - 1) * times + 1

/** Where a spot is in the fine fields. In between counts too. */
export const inFields = (row: number, place: number) => ({
  x: between((place + beside) * times, 0, fineAcross - 1.01),
  y: between((row + beyond) * times, 0, fineDeep - 1.01),
})

/** What a fine field says part of the way from one number to the next: `a` along the row and `b` up. */
export const valueAt = (f: Numbers, at: number, a: number, b: number) =>
  (read(f, at) * (1 - a) + read(f, at + 1) * a) * (1 - b) + (read(f, at + fineAcross) * (1 - a) + read(f, at + fineAcross + 1) * a) * b

/** The weights of the four numbers around a point, for a smooth curve near them (cubic B-spline). */
const weights = Array.from({ length: times }, (_, k) => {
  const t = k / times
  const u = 1 - t
  return [(u * u * u) / 6, (3 * t * t * t - 6 * t * t + 4) / 6, (-3 * t * t * t + 3 * t * t + 3 * t + 1) / 6, (t * t * t) / 6]
})
const curve = (list: ArrayLike<number>, start: number, step: number, last: number, at: number) => {
  const near = Math.floor(at / times)
  return (weights[at % times] ?? []).reduce((sum, weight, k) => sum + weight * read(list, start + between(near + k - 1, 0, last) * step), 0)
}
const finer = (f: Field): Numbers => {
  const wideRows = Float32Array.from({ length: fineAcross * deep }, (_, i) => curve(f, Math.floor(i / fineAcross) * across, 1, across - 1, i % fineAcross))
  return Float32Array.from({ length: fineAcross * fineDeep }, (_, i) => curve(wideRows, i % fineAcross, fineAcross, deep - 1, Math.floor(i / fineAcross)))
}
