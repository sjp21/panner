import { describe, expect, test } from 'vitest'
import { pretendGen } from '../tools/device/gen.mjs'
import { listenTo, type Sound } from './pretend-audio'

const sidesAt = (position: number) => [Math.cos((position / 32) * Math.PI / 2), Math.sin((position / 32) * Math.PI / 2)] as const
const at120 = Math.PI
const tone = (hertz: number, beat: number) => 0.2 * Math.sin(at120 * hertz * beat)
const energyOfSeconds = (seconds: number) => 0.2 ** 2 / 2 * seconds
const db = (one: number, other: number) => 10 * Math.log10(one / other)
const total = (sound: readonly number[]) => sound.reduce((sum, energy) => sum + energy, 0)
const across = (sound: readonly number[]) => Array.from({ length: 33 }, (_, position) => total(sound.filter((_, i) => i % 33 === position)) / total(sound))
const shareNear = (sound: readonly number[], row: number, position: number) =>
  total(sound.filter((_, i) => Math.abs(Math.floor(i / 33) - row) <= 1 && i % 33 === position)) / total(sound)

type Heard = ReturnType<typeof listenTo>[number]
function soundsOf(pieces: readonly Heard[]): readonly (readonly number[])[] {
  return pieces.flatMap(({ stretches }) => {
    if (stretches === 'asked too late') throw new Error('This piece was not heard')
    return stretches.map(({ sound }) => sound)
  })
}
function soundBetween(pieces: readonly Heard[], from: number, to: number): readonly number[] {
  const sounds = soundsOf(pieces.filter(({ fromBeat, toBeat }) => fromBeat > from - 0.01 && toBeat < to + 0.01))
  expect(sounds.length).toBeGreaterThan(0)
  return Array.from({ length: 1980 }, (_, at) => total(sounds.map((sound) => sound[at] ?? 0)))
}
function noise(seed: number) {
  let state = seed
  return () => {
    state = (state * 48_271) % 2_147_483_647
    return 0.2 * (state / 1_073_741_824 - 1)
  }
}

describe('a tone lands in its own bar, row and position, as loud as it was', () => {
  test.each([
    { hertz: 1000, position: 8, row: 33, rate: 48_000 },
    { hertz: 1000, position: 32, row: 33, rate: 44_100 },
    { hertz: 65, position: 24, row: 10, rate: 48_000 },
  ])('$hertz Hz at position $position, 100 ms late, at $rate Hz', ({ hertz, position, row, rate }) => {
    const [left, right] = sidesAt(position)
    const inTheSecondBar: Sound = (beat) => {
      const value = beat >= 4 && beat < 8 ? tone(hertz, beat) : 0
      return [value * left, value * right]
    }
    const pieces = listenTo([{ from: 2, to: 10 }], inTheSecondBar, { soundIsLate: rate / 10, rate })
    const [before, during, after] = [soundBetween(pieces, 2, 4), soundBetween(pieces, 4, 8), soundBetween(pieces, 8, 10)]
    expect(Math.abs(db(total(during), energyOfSeconds(2)))).toBeLessThan(0.4)
    expect(shareNear(during, row, position)).toBeGreaterThan(0.97)
    for (const other of [before, after]) expect(total(other)).toBeLessThan(0.06 * total(during))
  })
})

test.each([44_100, 48_000])('what nobody can hear is not measured: above 20 kHz it is silent, just below it is not, at %i Hz', (rate) => {
  const loudnessOf = (hertz: number) => total(soundBetween(listenTo([{ from: 0, to: 4 }], (beat) => [tone(hertz, beat), 0], { rate }), 0, 4))
  expect(Math.abs(db(loudnessOf(19_800), energyOfSeconds(2)))).toBeLessThan(0.4)
  const clickOfItsStart = 1e-4 * energyOfSeconds(2)
  for (const hertz of [20_200, 20_400, 21_500]) expect(loudnessOf(hertz)).toBeLessThan(clickOfItsStart)
})
test('heard in parts, each eighth of a bar holds its own sound', () => {
  const inTheThirdEighth: Sound = (beat) => [beat >= 1 && beat < 1.5 ? tone(1000, beat) : 0, 0]
  const sounds = soundsOf(listenTo([{ from: 0, to: 4 }], inTheThirdEighth, { isInParts: true }))
  expect(sounds).toHaveLength(8)
  const third = sounds[2] ?? []
  expect(Math.abs(db(total(third), energyOfSeconds(0.25)))).toBeLessThan(0.8)
  expect(shareNear(third, 33, 0)).toBeGreaterThan(0.97)
  for (const other of [0, 4, 5, 6, 7]) expect(total(sounds[other] ?? [])).toBeLessThan(0.01 * total(third))
})
test('each quarter of a bar holds its own sound, for an input that is not heard in parts', () => {
  const inTheSecondQuarter: Sound = (beat) => [beat >= 1 && beat < 2 ? tone(1000, beat) : 0, 0]
  const sounds = soundsOf(listenTo([{ from: 0, to: 4 }], inTheSecondQuarter))
  expect(sounds).toHaveLength(4)
  const second = sounds[1] ?? []
  expect(Math.abs(db(total(second), energyOfSeconds(0.5)))).toBeLessThan(0.4)
  for (const other of [0, 2, 3]) expect(total(sounds[other] ?? [])).toBeLessThan(0.02 * total(second))
})
test('an input that made no sound is silent, whatever its table held before', () => {
  const pieces = listenTo([{ from: 0, to: 8 }], () => [0, 0])
  expect(pieces).toHaveLength(8)
  const nothing = Array.from({ length: 1980 }, () => 0)
  for (const piece of pieces) expect(soundsOf([piece])).toEqual([nothing])
})
test('two unrelated sides are spread, not piled up in the middle', () => {
  const [left, right] = [noise(1), noise(7919)]
  const pieces = listenTo([{ from: 2, to: 8 }], () => [left(), right()])
  const middleFive = total(across(soundBetween(pieces, 4, 8)).slice(14, 19))
  expect(middleFive).toBeLessThan(0.25)
})
test('a sound with one side flipped covers everything, with two thirds at 50L and 50R', () => {
  const value = noise(1)
  const pieces = listenTo([{ from: 0, to: 4 }], () => {
    const now = value()
    return [now, -now]
  })
  across(soundBetween(pieces, 0, 4)).forEach((share, position) => {
    const expected = (position === 0 || position === 32 ? 2 : 3) / 97
    expect(Math.abs(share / expected - 1)).toBeLessThan(0.02)
  })
})
const quietestInThePicture = -45
const dryNote = (beat: number) => Array.from({ length: 20 }, (_, i) => tone(110 * (i + 1), beat) / (i + 1)).reduce((sum, one) => sum + one, 0)
const loudestAwayFrom = (position: number, sound: readonly number[]) =>
  db(Math.max(...sound.filter((_, i) => Math.abs((i % 33) - position) > 2)), Math.max(...sound))
describe('an older sound does not judge a new one', () => {
  const [farLeft, farRight] = [5, 27]
  const lowestRow = 0
  const rowOf250Hertz = 22
  const beatsKept = 12
  test.each([
    { seconds: 0.1, beatsApart: 2, notes: 4, from: rowOf250Hertz },
    { seconds: 0.5, beatsApart: 2, notes: 4, from: lowestRow },
    { seconds: 1, beatsApart: 4, notes: 4, from: lowestRow },
    { seconds: 2, beatsApart: 6, notes: 2, from: lowestRow },
    { seconds: 10, beatsApart: 22, notes: 2, from: lowestRow },
  ])('a dry sound by turns far left and far right, $seconds s of silence between: nothing wide, from row $from up', ({ seconds, beatsApart, notes, from }) => {
    const sideOf = (note: number) => (note % 2 === 0 ? farLeft : farRight)
    const beatsOfSound = beatsApart - 2 * seconds
    const sound: Sound = (beat) => {
      const note = Math.floor(beat / beatsApart)
      const [left, right] = sidesAt(sideOf(note))
      const value = note < notes && beat - note * beatsApart < beatsOfSound ? dryNote(beat) : 0
      return [value * left, value * right]
    }
    const pieces = listenTo([{ from: 0, to: (notes - 1) * beatsApart + 2 }], sound)
    for (const note of [notes - 2, notes - 1].filter((one) => (notes - 1 - one) * beatsApart < beatsKept)) {
      const heard = soundBetween(pieces, note * beatsApart, note * beatsApart + 1).slice(from * 33)
      expect(loudestAwayFrom(sideOf(note), heard)).toBeLessThan(quietestInThePicture)
    }
  })
})
test.each([
  { name: 'without a gap, above 250 Hz', seconds: 0, rowsFrom: 22, rowsTo: 60 },
  { name: '0.1 s apart, below 250 Hz', seconds: 0.1, rowsFrom: 0, rowsTo: 22 },
])('two dry sounds so close that one window holds both, $name: what looks wide is soon gone', ({ seconds, rowsFrom, rowsTo }) => {
  const [first, second] = [sidesAt(5), sidesAt(27)]
  const sound: Sound = (beat) => {
    const [left, right] = beat < 4 ? first : second
    const value = beat >= 4 - 2 * seconds && beat < 4 ? 0 : dryNote(beat)
    return [value * left, value * right]
  }
  const halfASecondLater = soundBetween(listenTo([{ from: 0, to: 8 }], sound), 5, 6).slice(rowsFrom * 33, rowsTo * 33)
  expect(loudestAwayFrom(27, halfASecondLater)).toBeLessThan(-30)
})
test('a wide tone 30 dB softer, right after a loud dry one, is less than 6 dB too dark after half a second', () => {
  const soft = 10 ** (-30 / 20)
  const sound: Sound = (beat) => (beat < 4 ? [tone(1900, beat), tone(1900, beat)] : [soft * tone(1900, beat), -soft * tone(1900, beat)])
  const halfASecondLater = soundBetween(listenTo([{ from: 0, to: 8 }], sound), 5, 6)
  const atTheEdges = total(halfASecondLater.filter((_, i) => i % 33 === 0 || i % 33 === 32))
  const ofAllWideSound = 4 / 97
  const right = 2 * energyOfSeconds(0.5) * soft ** 2 * ofAllWideSound
  expect(db(atTheEdges, right)).toBeGreaterThan(-6)
})
test('a dry and a wide sound, equally loud, stay half wide', () => {
  const [dry, left, right] = [noise(1), noise(7919), noise(104_729)]
  const mixed = soundBetween(listenTo([{ from: 0, to: 14 }], () => {
    const middle = dry() * Math.SQRT1_2
    return [middle + left() * Math.SQRT1_2, middle + right() * Math.SQRT1_2]
  }), 2, 14)
  const atTheEdges = total(mixed.filter((_, i) => i % 33 === 0 || i % 33 === 32)) / total(mixed)
  const ofWideSoundAtTheEdges = 4 / 97
  expect(Math.abs(db(atTheEdges, ofWideSoundAtTheEdges / 2))).toBeLessThan(1)
})
describe.each([1, 3])('a sound that ended %s s ago says nothing about the next one', (seconds) => {
  const again = 1 + 2 * seconds
  const lowHum = (beat: number) => tone(100, beat) / 10
  test.each([
    { name: 'while the input sounds elsewhere', under: lowHum },
    { name: 'after the input rested', under: () => 0 },
  ])('two dry tones at different places stay dry, $name', ({ under }) => {
    const [first, second] = [sidesAt(24), sidesAt(8)]
    const sound: Sound = (beat) => {
      const [left, right] = beat < 1 ? first : second
      const value = beat < 1 || beat >= again ? tone(1900, beat) : 0
      return [value * left + under(beat), value * right + under(beat)]
    }
    const atTheTone = soundBetween(listenTo([{ from: 0, to: again + 3 }], sound), again, again + 2).slice(39 * 33, 40 * 33)
    expect(Math.abs(db(total(atTheTone), energyOfSeconds(1)))).toBeLessThan(0.4)
    expect((atTheTone[8] ?? 0) / total(atTheTone)).toBeGreaterThan(0.999)
  })
  test.each([
    { name: 'while the input sounds elsewhere', under: lowHum },
    { name: 'after the input rested', under: () => 0 },
  ])('a quiet wide tone after a loud dry one is heard at the sides from its start, $name', ({ under }) => {
    const sound: Sound = (beat) => {
      if (beat < 1) return [tone(1900, beat), tone(1900, beat)]
      const value = beat >= again ? tone(1900, beat) / 10 : 0
      return [value + under(beat), under(beat) - value]
    }
    const row = soundBetween(listenTo([{ from: 0, to: again + 3 }], sound), again, again + 1).slice(39 * 33, 40 * 33)
    row.forEach((energy, position) => {
      const expected = (position === 0 || position === 32 ? 2 : 3) / 97
      expect(Math.abs(energy / total(row) / expected - 1)).toBeLessThan(0.05)
    })
  })
})
test.each([5.5, 8.5, 9.5, 10.5, 17.9])('two dry tones at different places stay dry after %s seconds of silence', (seconds) => {
  const [[left, right], [otherLeft, otherRight]] = [sidesAt(24), sidesAt(8)]
  const again = 1 + 2 * seconds
  const sound: Sound = (beat) => (beat < 1 ? [tone(1900, beat) * left, tone(1900, beat) * right] : beat >= again ? [tone(1900, beat) * otherLeft, tone(1900, beat) * otherRight] : [0, 0])
  const atTheTone = soundBetween(listenTo([{ from: 0, to: again + 3 }], sound), again, again + 2).slice(39 * 33, 40 * 33)
  expect((atTheTone[8] ?? 0) / total(atTheTone)).toBeGreaterThan(0.999)
})
test('an input rests after a second of silence, and wakes at the first sound', () => {
  const run = pretendGen('src/live/listening/audio/awake.genexpr', {}, { samplerate: 100 })
  const isAwake = (left: number, right: number, times: number) => Array.from({ length: times }, () => run(left, right)).pop()
  expect(isAwake(0, -0.5, 1)).toBe(1)
  expect(isAwake(0, 0, 99)).toBe(1)
  expect(isAwake(0, 0, 1)).toBe(0)
  expect(isAwake(0.5, 0, 1)).toBe(1)
})
