// The special numbers cannot hold a value that makes no sense, wherever it comes from.
import { expect, test } from 'vitest'
import { place, row } from '../src/core'
import { bar, energy, gain, liveColor, panSetting, songDb } from '../src/core/units'

test.each([
  { name: 'place', make: place, good: [0, 50, 100], bad: [-1, 101, 2.5, NaN], range: 'a whole number from 0 to 100' },
  { name: 'row', make: row, good: [0, 59], bad: [-1, 60, 0.5], range: 'a whole number from 0 to 59' },
  { name: 'Live color', make: liveColor, good: [0, 0xffffff], bad: [-1, 0x1000000, 0.5], range: 'a whole number from 0 to 16777215' },
  { name: 'bar', make: bar, good: [1, 400], bad: [0, 1.5, Infinity], range: 'a whole number from 1' },
  { name: 'pan setting', make: panSetting, good: [-50, 0.25, 50], bad: [-50.01, 50.01, NaN], range: 'from -50 to 50' },
  { name: 'energy', make: energy, good: [0, 1e-30, 1e30], bad: [-1e-30, NaN, Infinity], range: '0 or more' },
  { name: 'gain', make: gain, good: [0, 4], bad: [-1, NaN, Infinity], range: '0 or more' },
  { name: 'level', make: songDb, good: [-300, 0, 3], bad: [NaN, Infinity, -Infinity], range: 'a level' },
])('$name', ({ make, good, bad, range }) => {
  for (const value of good) expect(make(value)).toBe(value)
  for (const value of bad) expect(() => make(value)).toThrow(`should be ${range}, not ${value}`)
  // What reading past the end of a list gives. It must not pass for silence.
  expect(() => make(undefined)).toThrow(`should be ${range}, not undefined`)
})
