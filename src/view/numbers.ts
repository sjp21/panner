export type Numbers = Float32Array

/** For one kind of list only: the browser runs a function several times slower once it has been given several kinds. */
export const read = (list: Numbers, at: number) => list[at] ?? 0
export const readAny = (list: ArrayLike<number>, at: number) => list[at] ?? 0
export const between = (x: number, low: number, high: number) => (x < low ? low : x > high ? high : x)
export const eased = (a: number, b: number, x: number) => {
  const t = between((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}
