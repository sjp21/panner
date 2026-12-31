import type { Place, Row } from '../core/types'
import { rows } from '../core/make'
import { lowest, open, paint, sky, type Look } from './color'
import { fieldsOf, fineAcross, inFields, valueAt, type Fields, type Ground } from './ground'
import { between, eased, read, type Numbers } from './numbers'
import { rock, still } from './rock'

export type { Ground } from './ground'

/** Width and height in CSS pixels, and how many screen pixels go into each. */
export type Size = { readonly width: number; readonly height: number; readonly sharpness: number }
/** Red, green, blue and opaque for each screen pixel, row by row from the top: what a canvas takes. */
type Pixels = { readonly width: number; readonly height: number; readonly data: Uint8ClampedArray }

export type Drawn = {
  readonly pixels: Pixels
  /** Where a spot shows on the screen, in CSS pixels. Sound lifts the ground, so this belongs to one picture. */
  readonly at: (row: Row, place: Place) => { readonly x: number; readonly y: number }
}
export type Land = { readonly draw: (ground: Ground) => Drawn }

const pinWidth = 2.9
const rowDepth = 2.25
const lean = 0.36
/** How far the land is read beside where it is, in pan units, so that edges look broken. */
const fray = 1.5
/** Some room behind the highest row, for the ground to fade into the sky. */
const behind = 26

type PinRow = { readonly y: number; readonly left: number; readonly first: number; readonly count: number }

/** The land at one size. The pins stand still, so where they are is worked out once. */
export const landOf = ({ width, height, sharpness }: Size): Land => {
  const lift = between(height * 0.2, 44, 140) * 0.47
  const front = height - 5
  const far = lift * 0.52 + 8
  const unit = (width - 2 * Math.max(16, width * 0.022)) / 101
  const small = width < 500 ? 0.8 : 1
  const step = pinWidth * small
  const xOf = (place: number) => width / 2 + (place - 50) * unit
  const yOf = (row: number) => front - ((front - far) * (row + 0.5)) / rows.length

  const pinRows: PinRow[] = []
  let count = 0
  for (let y = height + lift * 0.75; y > far - behind; y -= rowDepth * small) {
    if (y < yOf(rows.length + 4.8)) continue
    const inRow = Math.ceil(width / step) + 2
    pinRows.push({ y, left: (((pinRows.length * lean) % 1) - 1) * step, first: count, count: inRow })
    count += inRow
  }

  const numbers = () => new Float32Array(count)
  const crag = numbers()
  const odd = numbers()
  const partX = numbers()
  const partY = numbers()
  const cell = new Int32Array(count)
  for (const { y, left, first, count: inRow } of pinRows) {
    const row = ((front - y) / (front - far)) * rows.length - 0.5
    for (let k = 0; k < inRow; k++) {
      const x = left + (k + 0.5) * step - width / 2
      const rough = rock(x + 2000, y * 1.25 + 900)
      const at = inFields(row + (fray / 2) * rough, x / unit + 50 + fray * rough)
      cell[first + k] = Math.floor(at.y) * fineAcross + Math.floor(at.x)
      partX[first + k] = at.x % 1
      partY[first + k] = at.y % 1
      crag[first + k] = rough
      odd[first + k] = still(k, first, 7) - 0.5
    }
  }

  /** How tall each pin stands, 0 to about 1. */
  const tall = numbers()
  const level = numbers()
  const wide = numbers()
  const reverb = numbers()
  const light = numbers()
  const around = numbers()

  const stand = (fields: Fields) => {
    for (let i = 0; i < count; i++) {
      const at = read(cell, i)
      const a = read(partX, i)
      const b = read(partY, i)
      const here = (f: Numbers) => valueAt(f, at, a, b)
      const rise = here(fields.height)
      const up = eased(0.01, 0.3, rise)
      const loud = here(fields.level)
      const rough = read(crag, i)
      const grain = read(odd, i)
      const crowd = 1 + 0.3 * between(here(fields.tracks) - 1, 0, 3)
      level[i] = loud + (rough * 2.2 + grain * 2) * eased(open - 6, -30, loud)
      wide[i] = eased(0.25, 0.75, here(fields.wide))
      reverb[i] = eased(0.3, 0.7, here(fields.reverb))
      tall[i] = Math.max(0, rise + rough * crowd * (0.02 + 0.13 * up) + grain * (0.012 + 0.035 * up))
    }
  }

  /** Light from the left and the front. A pin lower than the ones around it stands in the shade. */
  const shine = () => {
    const window = 9
    for (const { first, count: inRow } of pinRows) {
      let sum = 0
      for (let k = 0; k < inRow; k++) {
        sum += read(tall, first + k) - (k < window ? 0 : read(tall, first + k - window))
        around[first + Math.max(0, k - 4)] = sum / Math.min(window, k + 1)
      }
    }
    pinRows.forEach(({ first, count: inRow }, n) => {
      const before = pinRows[Math.max(0, n - 4)]?.first ?? first
      const after = pinRows[Math.min(pinRows.length - 1, n + 4)]?.first ?? first
      for (let k = 0; k < inRow; k++) {
        const sideways = read(tall, first + Math.min(inRow - 1, k + 3)) - read(tall, first + Math.max(0, k - 4))
        const back = read(tall, after + k) - read(tall, before + k)
        const hollow = read(tall, first + k) - (read(around, first + k) * 2 + read(around, before + k) + read(around, after + k)) / 4
        const s = 3.4 * sideways + 3.06 * back + 5.76 * hollow
        light[first + k] = s / Math.sqrt(1 + s * s)
      }
    })
  }

  const pixelsWide = Math.round(width * sharpness)
  const pixelsHigh = Math.round(height * sharpness)

  /** Paints the pins from the front to the back, each only where nothing in front of it stands. */
  const picture = (): Pixels => {
    const data = new Uint8ClampedArray(pixelsWide * pixelsHigh * 4)
    for (let i = 0; i < data.length; i++) data[i] = i % 4 === 3 ? 255 : read(sky, i % 4)
    const top = new Int32Array(pixelsWide).fill(pixelsHigh)
    const color = new Float32Array(3)
    const look: Look = { level: lowest, wide: 0, reverb: 0, light: 0 }
    for (const { y, left, first, count: inRow } of pinRows) {
      const fading = eased(far - behind, far + 4, y)
      for (let k = 0; k < inRow; k++) {
        const from = Math.round((left + k * step) * sharpness)
        const to = Math.round((left + (k + 1) * step) * sharpness)
        if (to <= 0 || from >= pixelsWide) continue
        const i = first + k
        look.level = read(level, i)
        look.wide = read(wide, i)
        look.reverb = read(reverb, i)
        look.light = read(light, i)
        paint(look, color)
        const tip = Math.round((y - read(tall, i) * lift) * sharpness)
        const thick = to - from
        for (let x = Math.max(0, from); x < to && x < pixelsWide; x++) {
          const isEdge = x === from || x === to - 1
          const end = Math.max(0, tip + (thick > 3 && isEdge ? 1 : 0))
          const start = read(top, x) - 1
          if (start < end) continue
          const side = thick < 3 ? (x === from ? 1 : 0.8) : x === to - 1 ? 0.5 : 1.06 - (0.34 * (x - from)) / thick
          for (let line = start; line >= end; line--) {
            const down = (line - end) / sharpness
            const shine = side * (down < 1.2 ? 1.12 : down < 14 ? 1 - 0.035 * down : 0.5)
            const at = (line * pixelsWide + x) * 4
            for (let c = 0; c < 3; c++) data[at + c] = (read(sky, c) + (read(color, c) - read(sky, c)) * fading) * shine
          }
          top[x] = end
        }
      }
    }
    return { width: pixelsWide, height: pixelsHigh, data }
  }

  return {
    draw: (ground) => {
      const fields = fieldsOf(ground)
      stand(fields)
      shine()
      return {
        pixels: picture(),
        at: (row, place) => {
          const { x, y } = inFields(row, place)
          const rise = valueAt(fields.height, Math.floor(y) * fineAcross + Math.floor(x), x % 1, y % 1)
          return { x: xOf(place), y: yOf(row) - rise * lift }
        },
      }
    },
  }
}
