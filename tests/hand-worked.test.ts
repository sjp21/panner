import { expect, test } from 'vitest'
import {
  averageBars,
  energyAt,
  livePanGains,
  loudestEnergy,
  mixBars,
  panAt,
  roundedSongDb,
  spotAt,
} from '../src/core/heard-mix.js'
import { gainNumber } from '../src/core/make.js'
import {
  expected,
  heardAfterGuitarMove,
  heardBeforeMove,
  mistakes,
} from './fixtures/hand-worked.js'

function level(
  grid: Map<string, number>,
  row: string,
  at: string,
  peak: number,
): number | 'silent' {
  const spot = spotAt(grid, row, at, peak)
  if (spot.state === 'silent') return 'silent'
  if (spot.state === 'nothing heard yet') return 'silent'
  return roundedSongDb(spot.level)
}

test('hand-worked example: bass, guitar and reverb', () => {
  const bars = mixBars(heardBeforeMove, 2)
  const peak = loudestEnergy(bars)
  const bar1 = bars[0]
  const bar2 = bars[1]
  if (bar1 === undefined || bar2 === undefined) {
    throw new Error('expected two mixed bars')
  }
  const average = averageBars(bars)

  expect(peak).toBe(100)
  expect(level(bar1, '50-57 Hz', 'C', peak)).toBe(expected.bassC.bar1)
  expect(level(bar2, '50-57 Hz', 'C', peak)).toBe(expected.bassC.bar2)
  expect(level(average, '50-57 Hz', 'C', peak)).toBe(expected.bassC.average)

  expect(level(bar1, '806-905 Hz', '25R', peak)).toBe(expected.guitar25R.bar1)
  expect(level(bar2, '806-905 Hz', '25R', peak)).toBe(expected.guitar25R.bar2)
  expect(level(average, '806-905 Hz', '25R', peak)).toBe(expected.guitar25R.average)

  expect(level(bar1, '806-905 Hz', 'C', peak)).toBe(expected.guitarC.bar1)
  expect(level(bar2, '806-905 Hz', 'C', peak)).toBe(expected.guitarC.bar2)
  expect(level(average, '806-905 Hz', 'C', peak)).toBe(expected.guitarC.average)

  expect(level(bar1, '806-905 Hz', '25L', peak)).toBe(expected.guitar25L.bar1)
  expect(level(bar2, '806-905 Hz', '25L', peak)).toBe(expected.guitar25L.bar2)
  expect(level(average, '806-905 Hz', '25L', peak)).toBe(expected.guitar25L.average)

  expect(level(bar1, '50-57 Hz', '25R', peak)).toBe('silent')
  expect(level(bar1, '806-905 Hz', '35R', peak)).toBe('silent')
  expect(level(bar1, '806-905 Hz', '50L', peak)).toBe('silent')
  expect(level(bar2, '50-57 Hz', '25L', peak)).toBe('silent')

  expect(level(bar1, '806-905 Hz', '25R', peak)).not.toBe(mistakes.averagingDecibels)
  expect(level(bar1, '806-905 Hz', '25R', peak)).not.toBe(mistakes.faderAsAmplitude)
  expect(level(bar1, '806-905 Hz', '25R', peak)).not.toBe(mistakes.ignoringFader)
  expect(level(average, '806-905 Hz', '25R', peak)).not.toBe(mistakes.averagingDecibels)
})

test('hand-worked example: guitar moves to 35R, return stays', () => {
  const bars = mixBars(heardAfterGuitarMove, 2)
  const peak = loudestEnergy(bars)
  const bar1 = bars[0]
  if (bar1 === undefined) throw new Error('expected bar 1')

  expect(level(bar1, '806-905 Hz', '35R', peak)).toBe(expected.afterMove.guitar35RBar1)
  expect(level(bar1, '806-905 Hz', '25R', peak)).toBe(expected.afterMove.guitar25RBar1)
  expect(level(bar1, '806-905 Hz', 'C', peak)).toBe(-20)
  expect(level(bar1, '806-905 Hz', '25L', peak)).toBe(-20)
})

test('hand-worked example: hard left and right', () => {
  const leftOnly = energyAt(10)
  const atC = mixBars(
    [
      {
        row: 'hard',
        pan: panAt(0),
        faderDb: 0,
        stereo: 'left-only',
        energyByBar: [[{ at: '50L', energy: leftOnly }]],
      },
    ],
    1,
  )
  const at50L = mixBars(
    [
      {
        row: 'hard',
        pan: panAt(-50),
        faderDb: 0,
        stereo: 'left-only',
        energyByBar: [[{ at: '50L', energy: leftOnly }]],
      },
    ],
    1,
  )
  const at50R = mixBars(
    [
      {
        row: 'hard',
        pan: panAt(50),
        faderDb: 0,
        stereo: 'left-only',
        energyByBar: [[{ at: '50L', energy: leftOnly }]],
      },
    ],
    1,
  )

  const gridC = atC[0]
  const gridL = at50L[0]
  const gridR = at50R[0]
  if (gridC === undefined || gridL === undefined || gridR === undefined) {
    throw new Error('expected one mixed bar')
  }

  expect(gridC.get('hard|50L')).toBe(expected.hardLeft.atC)
  expect(gridL.get('hard|50L')).toBe(expected.hardLeft.at50L)
  expect(gridR.get('hard|50L') ?? 0).toBe(expected.hardLeft.at50R)

  const centerGains = livePanGains(panAt(0))
  expect(gainNumber(centerGains.left)).toBeCloseTo(1, 5)
  expect(gainNumber(centerGains.right)).toBeCloseTo(1, 5)
})
