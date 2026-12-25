// "Example worked by hand" from WALKTHROUGHS.md. The numbers were written down before any math exists.
// Rows count from 0 at 20 Hz, six to an octave. Places count from 0 at 50L to 100 at 50R, so C is 50.
import { describe, expect, test } from 'vitest'

type Sound = {
  readonly name: string
  readonly hz: number
  readonly row: number
  readonly energy: readonly [bar1: number, bar2: number]
  readonly places: readonly number[]
  readonly pan: number
  readonly faderDb: number
}

const song: readonly Sound[] = [
  { name: 'Bass', hz: 55, row: 8, energy: [100, 100], places: [50], pan: 0, faderDb: 0 },
  { name: 'Guitar', hz: 880, row: 32, energy: [100, 0], places: [50], pan: 25, faderDb: -10 },
  { name: 'Reverb return', hz: 880, row: 32, energy: [1, 1], places: [25, 50, 75], pan: 0, faderDb: 0 },
]
const guitarAt35R = song.map((sound) => (sound.name === 'Guitar' ? { ...sound, pan: 35 } : sound))

type Answer = {
  readonly row: number
  readonly place: number
  readonly bar1: number
  readonly bar2: number
  readonly average: number
}

// In dB below the loudest spot. Every spot that is not listed is silent.
const answers: readonly Answer[] = [
  { row: 8, place: 50, bar1: 0, bar2: 0, average: 0 },
  { row: 32, place: 75, bar1: -9.6, bar2: -20, average: -12.2 },
  { row: 32, place: 50, bar1: -20, bar2: -20, average: -20 },
  { row: 32, place: 25, bar1: -20, bar2: -20, average: -20 },
]
const barOneAfterMove = [
  { row: 32, place: 85, db: -10 },
  { row: 32, place: 75, db: -20 },
]
// Energy 10 in the left channel only, heard at 50L.
const hardLeft = [
  { pan: -50, energy: 20 },
  { pan: 0, energy: 10 },
  { pan: 50, energy: 0 },
]

/** The sums from "Working", done straight from the table above. Sounds here are single points, so a pan just moves them. */
function energyAt(sounds: readonly Sound[], bar: 0 | 1, row: number, place: number): number {
  return sounds
    .filter((sound) => sound.row === row && sound.places.some((at) => at + sound.pan === place))
    .reduce((total, sound) => total + sound.energy[bar] * 10 ** (sound.faderDb / 10), 0)
}
const belowBass = (energy: number) => 10 * Math.log10(energy / 100)

// These check the example itself, so that a slip in it cannot become the standard for core.
describe('the example agrees with its own working', () => {
  test.each(song)('$name, $hz Hz, is in row $row', ({ hz, row }) => {
    expect(Math.floor(6 * Math.log2(hz / 20))).toBe(row)
  })

  test.each(answers)('row $row, place $place: $bar1, $bar2, average $average dB', ({ row, place, bar1, bar2, average }) => {
    const first = energyAt(song, 0, row, place)
    const second = energyAt(song, 1, row, place)
    expect(belowBass(first)).toBeCloseTo(bar1, 1)
    expect(belowBass(second)).toBeCloseTo(bar2, 1)
    expect(belowBass((first + second) / 2)).toBeCloseTo(average, 1)
  })

  test('every other spot is silent', () => {
    const lit = []
    for (let row = 0; row < 60; row++) {
      for (let place = 0; place <= 100; place++) {
        if (energyAt(song, 0, row, place) + energyAt(song, 1, row, place) > 0) lit.push([row, place])
      }
    }
    expect(lit).toHaveLength(answers.length)
  })

  test.each(barOneAfterMove)('guitar moved to 35R: place $place is $db dB in bar 1', ({ row, place, db }) => {
    expect(belowBass(energyAt(guitarAt35R, 0, row, place))).toBeCloseTo(db, 1)
  })

  test.each(hardLeft)('left channel only, pan $pan: energy $energy', ({ pan, energy }) => {
    const leftGain = Math.SQRT2 * Math.cos((((pan + 50) / 100) * Math.PI) / 2)
    expect(10 * leftGain ** 2).toBeCloseTo(energy, 6)
  })
})

// The real first test of the math. It waits for core, which is the next step.
describe('core gives the answers worked out by hand', () => {
  test.todo('bar 1, bar 2 and the average of both, at every spot, with silence everywhere else')
  test.todo('bar 1 after the guitar moves to 35R')
  test.todo('a sound only in the left channel, at pan 50L, C and 50R')
})
