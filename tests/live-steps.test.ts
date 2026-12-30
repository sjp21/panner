// Which rows each step of the analysis belongs to, at 48 kHz: a step of the short window is 11.71875 Hz wide, one of the long window 2.9296875.
import { expect, test } from 'vitest'
import { stepsFor } from '../src/live/steps'

const [first = [], here = [], above = [], position = []] = stepsFor(48_000)
const at = (step: number) => [first[step], here[step], above[step]]

test('a step inside a row belongs there, and one across an edge is split', () => {
  // Row 33 is from 905.10 to 1015.94 Hz. Step 85 is from 990.23 to 1001.95, and step 87 from 1013.67 to 1025.39.
  expect(at(85)).toEqual([33, 1, 0])
  expect(at(87)).toEqual([33, expect.closeTo(0.1931, 3), expect.closeTo(0.8069, 3)])
  // The long window: row 10 is from 63.50 to 71.27 Hz. Its step 22 is from 62.99 to 65.92.
  expect(at(2048 + 22)).toEqual([9, expect.closeTo(0.173, 2), expect.closeTo(0.827, 2)])
})
test('the two windows meet at row 22, and nothing outside 20 Hz to 20 kHz counts', () => {
  // Row 22 starts at 253.98 Hz, inside step 22 of the short window (251.95 to 263.67).
  expect(at(21)).toEqual([-1, 0, 0])
  expect(at(22)).toEqual([22, expect.closeTo(0.8269, 3), 0])
  // The same edge is inside step 87 of the long window (253.42 to 256.35). What is above it is left to the other.
  expect(at(2048 + 87)).toEqual([21, expect.closeTo(0.1925, 2), 0])
  expect(at(2048 + 88)).toEqual([-1, 0, 0])
  // 20 Hz is inside step 7 of the long window (19.04 to 21.97).
  expect(at(2048 + 6)).toEqual([-1, 0, 0])
  expect(at(2048 + 7)).toEqual([0, expect.closeTo(0.6731, 2), 0])
  // Row 59 ends at 20480 Hz, inside step 1748 (20478.5 to 20490.2).
  expect(first[1747]).toBe(59)
  expect(at(1749)).toEqual([-1, 0, 0])
})
test('every row gets as much as it is wide', () => {
  const wide = Array.from({ length: 60 }, () => 0)
  first.forEach((row, step) => {
    if (row < 0) return
    const hertz = step < 2048 ? 11.718_75 : 2.929_687_5
    wide[row] = (wide[row] ?? 0) + (here[step] ?? 0) * hertz
    if ((above[step] ?? 0) > 0) wide[row + 1] = (wide[row + 1] ?? 0) + (above[step] ?? 0) * hertz
  })
  wide.forEach((width, row) => { expect(width).toBeCloseTo(20 * 2 ** (row / 6) * (2 ** (1 / 6) - 1), 6) })
})
test('the share on the right gives the position of equal power', () => {
  expect(position).toHaveLength(3072)
  expect([position[0], position[3071]]).toEqual([0, 32])
  // Half on each side is C. A quarter on the right is a third of the way: 60 degrees of 90 between them, so position 10.67.
  expect(position[1536]).toBe(16)
  expect(position[Math.round(0.25 * 3071)]).toBe(11)
})
