import { describe, expect, test } from 'vitest'
import { pretendGen } from '../tools/device/gen.mjs'
import { earsAt, pretendTables } from './pretend-audio'

const step = 85
const sameBeforeAndAfter = (number: number) => [number, number, 1, number, number]
const windows = [
  { name: 'short', which: 0, samples: 4096, row: 33, secondsApart: 1024 / 48_000 },
  { name: 'long', which: 1, samples: 2048, row: 21, secondsApart: 256 / 6000 },
]

function analysis() {
  const { buffers, tables } = pretendTables()
  earsAt(tables)
  const isNow = (number: number) => { tables.write('tNow', 0, 0, [number, ...sameBeforeAndAfter(number), ...sameBeforeAndAfter(number)]) }
  isNow(1)
  const total = (input: number, from: number) => tables.read('tEnergy', input, 3960 + from, 33).reduce((sum, energy) => sum + energy, 0)
  return {
    isNow,
    window: (input: number, which: number) => {
      const place = pretendGen('src/live/listening/audio/place.genexpr', buffers, { pSource: input, pWindow: which })
      return (left: number, right: number, at = step) => {
        place(0, 0, 0, 0, 0)
        place(left, 0, right, 0, at)
      }
    },
    alike: (input: number, row: number) => total(input, row * 33),
    wide: (input: number, row: number) => total(input, 1980 + row * 33),
  }
}

describe.each(windows)('the $name window', ({ which, samples, row, secondsApart }) => {
  test('hears from 100 dB below a full tone, and nothing below that', () => {
    const { window, alike, wide } = analysis()
    const hear = window(0, which)
    const fullTone = samples / 4
    hear(fullTone * 10 ** (-101 / 20), 0)
    expect(alike(0, row)).toBe(0)
    hear(fullTone * 10 ** (-99 / 20), 0)
    expect(alike(0, row) + wide(0, row)).toBeGreaterThan(0)
  })
  test('compares left and right over a quarter of a second, so a side that flips is no longer the same after 0.17 s', () => {
    const { window, alike } = analysis()
    const hear = window(0, which)
    for (let i = 0; i < 200; i++) hear(100, 100)
    let stillTheSame = -1
    let before = 0
    while (alike(0, row) > before) {
      before = alike(0, row)
      stillTheSame++
      hear(100, -100)
    }
    expect(stillTheSame).toBe(Math.floor(0.25 * Math.LN2 / secondsApart))
  })
  test('compares left and right for each input alone', () => {
    const { window, alike, wide } = analysis()
    const [same, flipped] = [window(0, which), window(1, which)]
    for (let i = 0; i < 50; i++) {
      same(100, 100)
      flipped(100, -100)
    }
    expect(wide(0, row) / alike(0, row)).toBeLessThan(1e-6)
    expect(alike(1, row) / wide(1, row)).toBeLessThan(1e-6)
  })
  test('adds nothing once playback has stopped', () => {
    const { isNow, window, alike } = analysis()
    const hear = window(0, which)
    hear(100, 100)
    const played = alike(0, row)
    expect(played).toBeGreaterThan(0)
    isNow(-1)
    hear(100, 100)
    expect(alike(0, row)).toBe(played)
  })
})
test('wide sound across the edge of a row is split over both rows', () => {
  const { window, wide } = analysis()
  window(0, 0)(100, -100, 87)
  const row33EndsAt = 1015.94
  expect(wide(0, 34) / (wide(0, 33) + wide(0, 34))).toBeCloseTo((1025.39 - row33EndsAt) / 11.718_75, 3)
})
