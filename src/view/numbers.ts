export type Numbers = Float32Array

export const read = (list: ArrayLike<number>, at: number) => list[at] ?? 0
export const between = (x: number, low: number, high: number) => (x < low ? low : x > high ? high : x)
export const eased = (a: number, b: number, x: number) => {
  const t = between((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}
