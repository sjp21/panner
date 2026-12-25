import { energy, panSetting } from '../../src/core/make.js'
import type { HeardSource } from '../../src/core/heard-mix.js'

/** Inputs from WALKTHROUGHS.md "Example worked by hand". Energy is in made-up units. */
export const heardBeforeMove: readonly HeardSource[] = [
  {
    row: '50-57 Hz',
    pan: panSetting(0),
    faderDb: 0,
    stereo: 'centered',
    energyByBar: [
      [{ at: 'C', energy: energy(100) }],
      [{ at: 'C', energy: energy(100) }],
    ],
  },
  {
    row: '806-905 Hz',
    pan: panSetting(25),
    faderDb: -10,
    stereo: 'centered',
    energyByBar: [
      [{ at: 'C', energy: energy(100) }],
      [],
    ],
  },
  {
    row: '806-905 Hz',
    pan: panSetting(0),
    faderDb: 0,
    stereo: 'spread',
    energyByBar: [
      [
        { at: '25L', energy: energy(1) },
        { at: 'C', energy: energy(1) },
        { at: '25R', energy: energy(1) },
      ],
      [
        { at: '25L', energy: energy(1) },
        { at: 'C', energy: energy(1) },
        { at: '25R', energy: energy(1) },
      ],
    ],
  },
]

function sourceAt(index: number): HeardSource {
  const source = heardBeforeMove[index]
  if (source === undefined) {
    throw new Error(`missing heard source ${String(index)}`)
  }
  return source
}

export const heardAfterGuitarMove: readonly HeardSource[] = [
  sourceAt(0),
  {
    row: '806-905 Hz',
    pan: panSetting(35),
    faderDb: -10,
    stereo: 'centered',
    energyByBar: [
      [{ at: 'C', energy: energy(100) }],
      [],
    ],
  },
  sourceAt(2),
]

/** Expected answers written down in WALKTHROUGHS.md before the math existed. */
export const expected = {
  bassC: { bar1: 0, bar2: 0, average: 0 },
  guitar25R: { bar1: -9.6, bar2: -20, average: -12.2 },
  guitarC: { bar1: -20, bar2: -20, average: -20 },
  guitar25L: { bar1: -20, bar2: -20, average: -20 },
  afterMove: { guitar35RBar1: -10, guitar25RBar1: -20 },
  hardLeft: { atC: 10, at50L: 20, at50R: 0 },
} as const

export const mistakes = {
  averagingDecibels: -14.8,
  faderAsAmplitude: -4.9,
  ignoringFader: 0,
} as const
