import { describe, expect, test } from 'vitest'
import { listening } from '../src/live/listening/index'
import { earsAt, pretendTables } from './pretend-audio'

const input = 3
const table = 1
const unitOfShort = 2 / 1.5 / 4096 / 48_000
const unitOfLong = 2 / 1.5 / 2048 / 6000

type Setting = { readonly rate?: number; readonly stamps?: readonly number[] }
function heardFrom(spots: readonly (readonly [at: number, energy: number])[], { rate = 48_000, stamps = [table, table] }: Setting = {}) {
  const { tables } = pretendTables()
  const ears = earsAt(tables, { rate })
  tables.write('tStamp', input, table * 2, stamps)
  for (const [at, energy] of spots) tables.write('tEnergy', input, table * 3960 + at, [energy])
  const heard = ears.heard(input, { fromBeat: 0, toBeat: 4, startsWithJump: true, parts: [{ number: table, fromBeat: 0, toBeat: 4 }] })
  if (heard === 'asked too late') throw new Error(heard)
  return heard[0]?.sound ?? []
}
const alike = (row: number, position: number) => row * 33 + position
const wide = (row: number, position: number) => 1980 + row * 33 + position
const inRow = (sound: readonly number[], row: number) => {
  const unit = row < 22 ? unitOfLong : unitOfShort
  return sound.slice(row * 33, row * 33 + 33).flatMap((energy, position) => (energy > 1e-6 * unit ? [[position, energy / unit] as const] : []))
}
const total = (list: readonly number[]) => list.reduce((sum, energy) => sum + energy, 0)

describe('from a table to a message', () => {
  test('what is the same on the left and the right stays in its own spot', () => {
    const sound = heardFrom([[alike(30, 5), 7], [alike(59, 32), 2], [alike(21, 1), 3]])
    expect(sound).toHaveLength(1980)
    expect(inRow(sound, 30)).toEqual([[5, expect.closeTo(7, 6)]])
    expect(inRow(sound, 59)).toEqual([[32, expect.closeTo(2, 6)]])
    expect(inRow(sound, 21)).toEqual([[1, expect.closeTo(3, 6)]])
    expect(sound.filter((energy) => energy > 0)).toHaveLength(3)
  })
  test('the rest is spread evenly around its spot, as far as there is room, with two thirds at 50R', () => {
    const found = inRow(heardFrom([[wide(40, 27), 32]]), 40)
    expect(found.map(([position]) => position)).toEqual([22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32])
    for (const [position, energy] of found) expect(energy).toBeCloseTo(position === 32 ? 2 : 3, 6)
  })
  test('from C it covers everything, with two thirds at 50L and 50R', () => {
    const found = inRow(heardFrom([[wide(10, 16), 97]]), 10)
    expect(found).toHaveLength(33)
    for (const [position, energy] of found) expect(energy).toBeCloseTo(position === 0 || position === 32 ? 2 : 3, 6)
  })
  test('at 50L and 50R there is no room, so all of it stays there', () => {
    const sound = heardFrom([[wide(3, 0), 5], [wide(4, 32), 6]])
    expect(inRow(sound, 3)).toEqual([[0, expect.closeTo(5, 6)]])
    expect(inRow(sound, 4)).toEqual([[32, expect.closeTo(6, 6)]])
  })
  test('at 44.1 kHz a sample lasts longer, so it counts for more', () => {
    const sound = heardFrom([[alike(10, 5), 1], [alike(30, 5), 1]], { rate: 44_100 })
    expect((sound[alike(10, 5)] ?? 0) / (2 / 1.5 / 2048 / 5512.5)).toBeCloseTo(1, 6)
    expect((sound[alike(30, 5)] ?? 0) / (2 / 1.5 / 4096 / 44_100)).toBeCloseTo(1, 6)
  })
  test.each([
    { window: 'short', stamps: [table, 0], row: 30 },
    { window: 'long', stamps: [0, table], row: 10 },
  ])('when only the $window window heard something, the old rows of the other one are left out', ({ stamps, row }) => {
    const sound = heardFrom([[alike(10, 5), 1], [alike(30, 5), 1]], { stamps })
    expect(sound.flatMap((energy, at) => (energy > 0 ? [at] : []))).toEqual([alike(row, 5)])
  })
  test('a table that is used again while it is read is asked for too late', () => {
    const { tables } = pretendTables()
    const ears = earsAt({
      ...tables,
      read: (name, channel, from, count) => {
        const found = tables.read(name, channel, from, count)
        if (name === 'tEnergy') tables.write('tNow', 0, 4, [table + 32])
        return found
      },
    })
    tables.write('tStamp', input, table * 2, [table, table])
    expect(ears.heard(input, { fromBeat: 0, toBeat: 4, startsWithJump: true, parts: [{ number: table, fromBeat: 0, toBeat: 4 }] })).toBe('asked too late')
  })
  test('sound that is asked for too late is not read at all, so that the script can catch up', () => {
    const { tables } = pretendTables()
    const asked: string[] = []
    const ears = earsAt({ ...tables, read: (name, ...where) => {
      asked.push(name)
      return tables.read(name, ...where)
    } })
    tables.write('tNow', 0, 4, [table + 32])
    asked.length = 0
    expect(ears.heard(input, { fromBeat: 0, toBeat: 4, startsWithJump: true, parts: [{ number: table, fromBeat: 0, toBeat: 4 }] })).toBe('asked too late')
    expect(asked).toEqual(['tNow'])
  })
  test('nothing is lost or made up, and nothing is below zero', () => {
    const full = Array.from({ length: 3960 }, (_, at) => [at, ((at * 7919) % 101) / 10] as const)
    const sound = heardFrom(full)
    for (let row = 0; row < 60; row++) {
      const before = total(full.filter(([at]) => Math.floor((at % 1980) / 33) === row).map(([, energy]) => energy))
      expect(total(inRow(sound, row).map(([, energy]) => energy))).toBeCloseTo(before, 3)
    }
    expect(Math.min(...sound)).toBeGreaterThanOrEqual(0)
  })
})

describe('which rows a step of the analysis belongs to, at 48 kHz', () => {
  const hertzOfShortStep = 11.718_75
  const hertzOfLongStep = 2.929_687_5
  const { tables } = pretendTables()
  earsAt(tables)
  const channel = (at: number) => tables.read('tRows', at, 0, 3072)
  const [firstRow, shareHere, shareAbove, position] = [channel(0), channel(1), channel(2), channel(3)]
  const at = (step: number) => [firstRow[step], shareHere[step], shareAbove[step]]
  const long = (step: number) => at(2048 + step)

  test('a step inside a row belongs there, and one across an edge is split', () => {
    const row33EndsAt = 1015.94
    expect(at(85)).toEqual([33, 1, 0])
    expect(at(87)).toEqual([33, expect.closeTo((row33EndsAt - 1013.67) / hertzOfShortStep, 3), expect.closeTo((1025.39 - row33EndsAt) / hertzOfShortStep, 3)])
    const row10StartsAt = 63.5
    expect(long(22)).toEqual([9, expect.closeTo((row10StartsAt - 62.99) / hertzOfLongStep, 2), expect.closeTo((65.92 - row10StartsAt) / hertzOfLongStep, 2)])
  })
  test('the two windows meet at row 22, and the rows end at 20 Hz and 20 kHz', () => {
    const row22StartsAt = 253.98
    expect(at(21)).toEqual([-1, 0, 0])
    expect(at(22)).toEqual([22, expect.closeTo((263.67 - row22StartsAt) / hertzOfShortStep, 3), 0])
    expect(long(87)).toEqual([21, expect.closeTo((row22StartsAt - 253.42) / hertzOfLongStep, 2), 0])
    expect(long(88)).toEqual([-1, 0, 0])
    expect(long(6)).toEqual([-1, 0, 0])
    expect(long(7)).toEqual([0, expect.closeTo((21.97 - 20) / hertzOfLongStep, 2), 0])
    expect(at(1706)).toEqual([59, 1, 0])
    expect(at(1707)).toEqual([59, expect.closeTo((20_000 - 19_998.05) / hertzOfShortStep, 3), 0])
    expect(at(1708)).toEqual([-1, 0, 0])
  })
  test('every row gets as much as it is wide', () => {
    const width = Array.from({ length: 61 }, () => 0)
    firstRow.forEach((row, step) => {
      if (row < 0) return
      const hertz = step < 2048 ? hertzOfShortStep : hertzOfLongStep
      width[row] = (width[row] ?? 0) + (shareHere[step] ?? 0) * hertz
      width[row + 1] = (width[row + 1] ?? 0) + (shareAbove[step] ?? 0) * hertz
    })
    width.slice(0, 59).forEach((wide, row) => { expect(wide / (20 * 2 ** (row / 6) * (2 ** (1 / 6) - 1))).toBeCloseTo(1, 4) })
    expect(width[59]).toBeCloseTo(20_000 - 18_245.6, 0)
    expect(width[60]).toBe(0)
  })
  test('the share on the right gives the position of equal power', () => {
    expect([position[0], position[3071]]).toEqual([0, 32])
    const [half, quarter] = [1536, Math.round(0.25 * 3071)]
    expect(position[half]).toBe(16)
    expect(position[quarter]).toBe(Math.round(32 / 3))
  })
})
test('at 44.1 kHz the rows stay where they are', () => {
  const { tables } = pretendTables()
  earsAt(tables, { rate: 44_100 })
  const rowOfStep = (step: number) => tables.read('tRows', 0, step, 1)[0]
  expect(rowOfStep(85)).toBe(33)
  expect(rowOfStep(94)).toBe(33)
  expect(rowOfStep(95)).toBe(34)
  expect(rowOfStep(2048 + 23)).toBe(9)
  expect(rowOfStep(2048 + 25)).toBe(10)
})
test.each([44_100, 48_000])('at %i Hz every step counts for exactly what it has between 20 Hz and 20 kHz', (rate) => {
  const { tables } = pretendTables()
  earsAt(tables, { rate })
  const [here, above] = [1, 2].map((channel) => tables.read('tRows', channel, 0, 3072))
  const within = (width: number, step: number, from: number, to: number) =>
    Math.max(0, Math.min((step + 0.5) * width, to) - Math.max((step - 0.5) * width, from)) / width
  const whereTheWindowsMeet = 20 * 2 ** (22 / 6)
  for (let step = 0; step < 3072; step++) {
    const expected = step < 2048 ? within(rate / 4096, step, whereTheWindowsMeet, 20_000) : within(rate / 16_384, step - 2048, 20, whereTheWindowsMeet)
    expect((here?.[step] ?? NaN) + (above?.[step] ?? NaN), `step ${step}`).toBeCloseTo(expected, 4)
  }
})
test.each([48_001, 88_200, 96_000, 192_000])('a set at %i Hz is refused, and nothing is measured', (rate) => {
  const { buffers, tables } = pretendTables()
  expect(listening(tables, rate)).toBe('sample rate too high')
  expect(buffers).toEqual({})
})
