import { drawnDarkBelow, rows } from '../core'
import { lowest, paint, sky, type Look } from './color'
import { fieldsOf, fineAcross, highestRow, inFields, valueAt, type Fields, type Ground } from './ground'
import { between, eased, read, type Numbers } from './numbers'
import { rock, still } from './rock'

/** Width and height in CSS pixels, and how many screen pixels go into each. */
export type Size = { readonly width: number; readonly height: number; readonly sharpness: number }
/** Red, green, blue and opaque for each screen pixel, row by row from the top: what a canvas takes. */
type Pixels = { readonly width: number; readonly height: number; readonly data: Uint8ClampedArray<ArrayBuffer> }

export type Drawn = {
  readonly pixels: Pixels
  /** Where a spot shows on the screen, in CSS pixels. Sound lifts the ground, so this belongs to one picture. The land goes on past 50L and 50R. */
  readonly at: (row: number, place: number) => { readonly x: number; readonly y: number }
}
export type Land = { readonly draw: (ground: Ground) => Drawn }

const pinWidth = 2.9
const rowDepth = 2.25
const lean = 0.36
const frayInPan = 0.75
const fadeBehind = 26

type PinRow = { readonly y: number; readonly left: number; readonly first: number; readonly count: number }

export const landOf = ({ width, height, sharpness }: Size): Land => {
  const lift = between(height * 0.2, 44, 140) * 0.3
  const front = height - 5
  const far = lift * 0.52 + 8
  const unit = (width - 2 * Math.max(16, width * 0.022)) / 101
  const small = width < 500 ? 0.8 : 1
  const step = pinWidth * small
  const xOf = (place: number) => width / 2 + (place - 50) * unit
  const yOf = (row: number) => front - ((front - far) * (row + 0.5)) / rows.length

  const pinRows: PinRow[] = []
  let count = 0
  for (let y = height + lift * 0.75; y > far - fadeBehind; y -= rowDepth * small) {
    if (y < yOf(highestRow)) continue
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
      const at = inFields(row + (frayInPan / 2) * rough, x / unit + 50 + frayInPan * rough)
      cell[first + k] = Math.floor(at.y) * fineAcross + Math.floor(at.x)
      partX[first + k] = at.x % 1
      partY[first + k] = at.y % 1
      crag[first + k] = rough
      odd[first + k] = still(k, first, 7) - 0.5
    }
  }

  const tall = numbers()
  const level = numbers()
  const wide = numbers()
  const reverb = numbers()
  const smooth = numbers()
  const light = numbers()
  const around = numbers()

  const stand = (fields: Fields) => {
    for (let i = 0; i < count; i++) {
      const at = cell[i] ?? 0
      const a = read(partX, i)
      const b = read(partY, i)
      const here = (f: Numbers) => valueAt(f, at, a, b)
      const rise = here(fields.height)
      const up = eased(0.01, 0.3, rise)
      const loud = here(fields.level)
      const rough = read(crag, i)
      const grain = read(odd, i)
      const crowd = 1 + 0.3 * between(here(fields.tracks) - 1, 0, 3)
      level[i] = loud + (rough * 2.2 + grain * 2) * eased(drawnDarkBelow - 6, -30, loud)
      wide[i] = eased(0.25, 0.75, here(fields.wide))
      reverb[i] = eased(0.3, 0.7, here(fields.reverb))
      smooth[i] = rise
      tall[i] = Math.max(0, rise + rough * crowd * (0.02 + 0.13 * up) + grain * (0.012 + 0.035 * up))
    }
  }

  const lightPins = () => {
    const near = 9
    for (const { first, count: inRow } of pinRows) {
      let sum = 0
      for (let k = 0; k < inRow; k++) {
        sum += read(tall, first + k) - (k < near ? 0 : read(tall, first + k - near))
        around[first + Math.max(0, k - 4)] = sum / Math.min(near, k + 1)
      }
    }
    pinRows.forEach(({ first, count: inRow }, n) => {
      const before = pinRows[Math.max(0, n - 4)]?.first ?? first
      const after = pinRows[Math.min(pinRows.length - 1, n + 4)]?.first ?? first
      for (let k = 0; k < inRow; k++) {
        const right = first + Math.min(inRow - 1, k + 3)
        const left = first + Math.max(0, k - 4)
        // Only the texture is lit from the side. With whole hills, a sound looked brighter and louder on its left half.
        const sideways = read(tall, right) - read(smooth, right) - read(tall, left) + read(smooth, left)
        const back = read(tall, after + k) - read(tall, before + k)
        const hollow = read(tall, first + k) - (read(around, first + k) * 2 + read(around, before + k) + read(around, after + k)) / 4
        const s = 3.8 * sideways + 3.06 * back + 5.76 * hollow
        light[first + k] = s / Math.sqrt(1 + s * s)
      }
    })
  }

  const pixelsWide = Math.round(width * sharpness)
  const pixelsHigh = Math.round(height * sharpness)

  const skyPixel = new Uint32Array(Uint8ClampedArray.from([...sky, 255]).buffer)[0] ?? 0
  const top = new Int32Array(pixelsWide)
  const color = new Float32Array(3)
  const look: Look = { level: lowest, wide: 0, reverb: 0, light: 0 }
  const [skyRed, skyGreen, skyBlue] = sky

  const paintFrontToBack = (): Pixels => {
    const data = new Uint8ClampedArray(pixelsWide * pixelsHigh * 4)
    new Uint32Array(data.buffer).fill(skyPixel)
    top.fill(pixelsHigh)
    for (const { y, left, first, count: inRow } of pinRows) {
      const fading = eased(far - fadeBehind, far + 4, y)
      for (let k = 0; k < inRow; k++) {
        const from = Math.round((left + k * step) * sharpness)
        const to = Math.round((left + (k + 1) * step) * sharpness)
        if (to <= 0 || from >= pixelsWide) continue
        const i = first + k
        const tip = Math.round((y - read(tall, i) * lift) * sharpness)
        const thick = to - from
        const middle = (from + to) / 2
        let isPainted = false
        for (let x = Math.max(0, from); x < to && x < pixelsWide; x++) {
          const isEdge = x === from || x === to - 1
          const end = Math.max(0, tip + (thick > 3 && isEdge ? 1 : 0))
          const start = (top[x] ?? 0) - 1
          if (start < end) continue
          top[x] = end
          if (!isPainted) {
            isPainted = true
            look.level = read(level, i)
            look.wide = read(wide, i)
            look.reverb = read(reverb, i)
            look.light = read(light, i)
            paint(look, color)
          }
          const red = skyRed + (read(color, 0) - skyRed) * fading
          const green = skyGreen + (read(color, 1) - skyGreen) * fading
          const blue = skyBlue + (read(color, 2) - skyBlue) * fading
          const side = 1.06 - 3 * ((x + 0.5 - middle) / thick) ** 2
          for (let line = start; line >= end; line--) {
            const down = (line - end) / sharpness
            const shine = side * (down < 1.2 ? 1.12 : down < 14 ? 1 - 0.035 * down : 0.5)
            const at = (line * pixelsWide + x) * 4
            data[at] = red * shine
            data[at + 1] = green * shine
            data[at + 2] = blue * shine
          }
        }
      }
    }
    return { width: pixelsWide, height: pixelsHigh, data }
  }

  return {
    draw: (ground) => {
      const fields = fieldsOf(ground)
      stand(fields)
      lightPins()
      return {
        pixels: paintFrontToBack(),
        at: (given, place) => {
          const row = given + 1
          const { x, y } = inFields(row, place)
          const rise = valueAt(fields.height, Math.floor(y) * fineAcross + Math.floor(x), x % 1, y % 1)
          return { x: xOf(place), y: yOf(row) - rise * lift }
        },
      }
    },
  }
}
