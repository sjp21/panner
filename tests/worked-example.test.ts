// "Example worked by hand" from WALKTHROUGHS.md. The numbers were written down before any math exists.
// Rows count from 0 at 20 Hz, six to an octave. Places count from 0 at 50L to 100 at 50R, so C is 50.
import { describe, expect, test } from 'vitest'
import { differences, lit, nearby, picture, type Take } from './song'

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
  readonly loudest: number
  readonly average: number
}

// In dB below the loudest spot. Every spot that is not listed is silent.
const answers: readonly Answer[] = [
  { row: 8, place: 50, bar1: 0, bar2: 0, loudest: 0, average: 0 },
  { row: 32, place: 75, bar1: -9.6, bar2: -20, loudest: -9.6, average: -12.2 },
  { row: 32, place: 50, bar1: -20, bar2: -20, loudest: -20, average: -20 },
  { row: 32, place: 25, bar1: -20, bar2: -20, loudest: -20, average: -20 },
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

  test.each(answers)('row $row, place $place: $bar1, $bar2, loudest $loudest, average $average dB', ({ row, place, bar1, bar2, loudest, average }) => {
    const first = energyAt(song, 0, row, place)
    const second = energyAt(song, 1, row, place)
    expect(belowBass(first)).toBeCloseTo(bar1, 1)
    expect(belowBass(second)).toBeCloseTo(bar2, 1)
    expect(belowBass(Math.max(first, second))).toBeCloseTo(loudest, 1)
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

// The real first test of the math. A position here is one of 33, so C is 16, 25L is 8 and 25R is 24.
const stepOf: Readonly<Record<number, number>> = { 25: 8, 50: 16, 75: 24 }
const takes = (sounds: readonly Sound[]): readonly Take[] =>
  sounds.map(({ name, row, energy, places, pan, faderDb }) => {
    const heard = (amount: number) =>
      [{ dots: places.map((place) => ({ row, step: stepOf[place] ?? NaN, energy: amount })) }]
    const kind = name === 'Reverb return' ? 'return' : 'track'
    return { id: name, kind, now: [{ pan, faderDb }], bars: { 1: heard(energy[0]), 2: heard(energy[1]) } }
  })
/** The answers are given to a tenth of a decibel. Any spot that is lit and is not within 4 places of an answer is a mistake. */
const rounded = (shown: Map<string, number>) => new Map([...shown].map(([spot, db]) => [spot, Math.round(db * 10) / 10]))
const expected = (list: readonly { row: number; place: number; db: number }[]) =>
  nearby(new Map(list.map(({ row, place, db }) => [`row ${row}, place ${place}`, db])))

describe('core gives the answers worked out by hand', () => {
  test.each([
    { name: 'bar 1', from: 1, to: 1, pick: 'bar1' },
    { name: 'bar 2', from: 2, to: 2, pick: 'bar2' },
    { name: 'the loudest bar of both', from: 1, to: 2, pick: 'loudest' },
  ] as const)('$name, at every spot, with silence everywhere else', ({ from, to, pick }) => {
    const want = expected(answers.map((answer) => ({ ...answer, db: answer[pick] })))
    expect(differences(rounded(lit(picture(takes(song), from, to))), want)).toEqual([])
  })

  test('bar 1 after the guitar moves to 35R', () => {
    const untouched = answers.filter(({ place }) => place !== 75).map((answer) => ({ ...answer, db: answer.bar1 }))
    const want = expected([...untouched, ...barOneAfterMove])
    expect(differences(rounded(lit(picture(takes(guitarAt35R), 1))), want)).toEqual([])
  })

  // Energy 10 on another row at C gives something to measure against: 0 dB is 10 or 20, whichever is louder.
  test.each([
    { pan: -50, want: [['row 32, place 0', 0], ['row 8, place 50', -3]] },
    { pan: 0, want: [['row 32, place 0', 0], ['row 8, place 50', 0]] },
    { pan: 50, want: [['row 8, place 50', 0]] },
  ] as const)('a sound only in the left channel, at pan $pan', ({ pan, want }) => {
    const left = { id: 'left', now: [{ pan }], bars: { 1: [{ dots: [{ row: 32, step: 0, energy: 10 }] }] } }
    const center = { id: 'center', bars: { 1: [{ dots: [{ row: 8, step: 16, energy: 10 }] }] } }
    expect(differences(rounded(lit(picture([left, center], 1))), nearby(new Map(want)))).toEqual([])
  })
})
