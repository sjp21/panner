import { between } from './numbers'

/** A number from 0 to 1 that is always the same for the same place. */
export const still = (x: number, y: number, kind: number) => {
  const mixed = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(kind | 0, 1274126177)
  const stirred = Math.imul(mixed ^ (mixed >>> 13), 1103515245)
  return ((stirred ^ (stirred >>> 16)) >>> 0) / 4294967296
}

const smooth = (t: number) => t * t * t * (t * (t * 6 - 15) + 10)

/** Hills of one size, about -1 to 1. */
const hills = (x: number, y: number, kind: number) => {
  const left = Math.floor(x)
  const low = Math.floor(y)
  const a = x - left
  const b = y - low
  const slope = (i: number, j: number) => {
    const angle = still(left + i, low + j, kind) * 6.2832
    return Math.cos(angle) * (a - i) + Math.sin(angle) * (b - j)
  }
  const u = smooth(a)
  const v = smooth(b)
  const near = slope(0, 0) * (1 - u) + slope(1, 0) * u
  const far = slope(0, 1) * (1 - u) + slope(1, 1) * u
  return 1.5 * (near * (1 - v) + far * v)
}

/** Broken rock, -1.2 to 1.2: sharp crests that run across the tracks and never along them. x and y in CSS pixels. */
export const rock = (x: number, y: number) => {
  const along = x * 0.82 + y * 0.57
  const over = y * 0.82 - x * 0.57
  const a = along + 26 * hills(along / 90, over / 90, 1)
  const b = over + 26 * hills(along / 70 + 9, over / 70, 2)
  const large = 1 - Math.abs(hills(a / 74, b / 26, 3)) * 2.4
  const small = 1 - Math.abs(hills(a / 34, b / 13, 4)) * 2.4
  return between(0.62 * large + 0.34 * small * (0.5 + 0.5 * large) + 0.22 * hills(a / 13, b / 7, 5) - 0.28, -1.2, 1.2)
}
