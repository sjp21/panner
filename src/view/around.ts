import { places, rows, type Picture } from '../core'
import { between, read, readAny, type Numbers } from './numbers'
import type { Drawn } from './land'

export type Point = { readonly x: number; readonly y: number }

const [across, deep] = [places.length, rows.length]

/** Where a frequency lies among the rows. Row 0 is centered half a row above 20 Hz. */
export const rowOfHz = (hz: number) => 6 * Math.log2(hz / 20) - 0.5

/** Where every spot shows, as x and y, row by row from the lowest. */
export const whereOf = ({ at }: Drawn): Numbers => Float32Array.from(rows.flatMap((r) => places.flatMap((p) => {
  const { x, y } = at(r, p)
  return [x, y]
})))

/** How high each row is where the picture ends, on the left and on the right. */
export function endsOf({ at }: Drawn, width: number): Numbers {
  const [middle, beside] = [at(0, 50).x, at(0, 51).x]
  const reach = width / 2 / (beside - middle)
  return Float32Array.from(rows.flatMap((r) => [at(r, 50 - reach).y, at(r, 50 + reach).y]))
}

/** Where any point shows, also between the spots and past the ends, where the land goes on as it was at the end. Below the lowest row it is the floor, because the front of the land shows. `flat` is the land where nothing sounds. */
export function placesOn(where: Numbers, flat: Numbers) {
  const spot = (r: number, p: number, axis: 0 | 1) => read(where, (r * across + p) * 2 + axis)
  const rowHeight = (read(flat, 1) - read(flat, (deep - 1) * across * 2 + 1)) / (deep - 1)
  const placeWidth = spot(0, 1, 0) - spot(0, 0, 0)
  const flatHeight = (row: number) => read(flat, 1) - row * rowHeight
  return {
    flatHeight,
    /** How high a row is at both ends of the picture. */
    endHeights: (ends: Numbers, row: number): readonly [left: number, right: number] => {
      const inRow = between(row, 0, deep - 1)
      const r = Math.min(deep - 2, Math.floor(inRow))
      const height = (side: 0 | 1) => read(ends, r * 2 + side) * (1 - inRow + r) + read(ends, r * 2 + 2 + side) * (inRow - r) - (row - inRow) * rowHeight
      return [height(0), height(1)]
    },
    at: (row: number, place: number): Point => {
      const [inRow, inPlace] = [between(row, 0, deep - 1), between(place, 0, across - 1)]
      const [r, p] = [Math.min(deep - 2, Math.floor(inRow)), Math.min(across - 2, Math.floor(inPlace))]
      const [up, right] = [inRow - r, inPlace - p]
      const mixed = (axis: 0 | 1) => (spot(r, p, axis) * (1 - right) + spot(r, p + 1, axis) * right) * (1 - up) + (spot(r + 1, p, axis) * (1 - right) + spot(r + 1, p + 1, axis) * right) * up
      return { x: mixed(0) + (place - inPlace) * placeWidth, y: row < 0 ? flatHeight(row) : mixed(1) - (row - inRow) * rowHeight }
    },
  }
}

type Track = Exclude<ReturnType<Picture['track']>, string>
/** For each spot, 1 inside the outline and 0 outside, row by row from the lowest. */
export const insideOf = ({ outline }: Track): Uint8Array => Uint8Array.from(rows.flatMap((r) => places.map((p) => (outline.at(p, r) === 'inside' ? 1 : 0))))

type Corner = readonly [row: number, place: number]
const rounder = (ring: readonly Corner[]): readonly Corner[] => ring.flatMap(([row, place], i) => {
  const [nextRow, nextPlace] = ring[(i + 1) % ring.length] ?? [row, place]
  return [[row * 0.75 + nextRow * 0.25, place * 0.75 + nextPlace * 0.25], [row * 0.25 + nextRow * 0.75, place * 0.25 + nextPlace * 0.75]] as const
})

/** The edge around the spots that are inside, halfway to the spots that are not, as closed rings of rows and places. */
export function ringsAround(inside: ArrayLike<number>): readonly (readonly Corner[])[] {
  const isIn = (row: number, place: number) => row >= 0 && place >= 0 && row < deep && place < across && readAny(inside, row * across + place) === 1
  const next = new Map<string, readonly [Corner, Corner]>()
  const nameOf = ([row, place]: Corner) => `${row} ${place}`
  for (let row = -1; row < deep; row++) {
    for (let place = -1; place < across; place++) {
      const [below, belowRight, aboveRight, above] = [isIn(row, place), isIn(row, place + 1), isIn(row + 1, place + 1), isIn(row + 1, place)]
      const sides = [
        { at: [row, place + 0.5], before: below, after: belowRight },
        { at: [row + 0.5, place + 1], before: belowRight, after: aboveRight },
        { at: [row + 1, place + 0.5], before: aboveRight, after: above },
        { at: [row + 0.5, place], before: above, after: below },
      ] as const
      sides.forEach(({ at, before, after }, i) => {
        if (before || !after) return
        const end = [1, 2, 3].map((steps) => sides[(i + steps) % 4]).find((side) => side?.before && !side.after)
        if (end) next.set(nameOf(at), [at, end.at])
      })
    }
  }
  const rings: (readonly Corner[])[] = []
  for (const [first] of next.values()) {
    const ring: Corner[] = []
    for (let name = nameOf(first), side = next.get(name); side; name = nameOf(side[1]), side = next.get(name)) {
      next.delete(name)
      ring.push(side[0])
    }
    rings.push(rounder(rounder(ring)))
  }
  return rings
}
