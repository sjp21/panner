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
describe('a sound that ended three seconds ago says nothing about the next one', () => {
  const quarterSecondsOfSilence = 12
  const lowHum = (beat: number) => tone(100, beat) / 10
  test.each([
    { name: 'while the input sounds elsewhere', under: lowHum },
    { name: 'after the input rested', under: () => 0 },
  ])('two dry tones at different places stay dry, $name', ({ under }) => {
    const [first, second] = [sidesAt(24), sidesAt(8)]
    const sound: Sound = (beat) => {
      const [left, right] = beat < 1 ? first : second
      const value = beat < 1 || beat >= 1 + quarterSecondsOfSilence / 2 ? tone(1900, beat) : 0
      return [value * left + under(beat), value * right + under(beat)]
    }
    const atTheTone = soundBetween(listenTo([{ from: 0, to: 10 }], sound), 7, 9).slice(39 * 33, 40 * 33)
    expect(Math.abs(db(total(atTheTone), energyOfSeconds(1)))).toBeLessThan(0.4)
    expect((atTheTone[8] ?? 0) / total(atTheTone)).toBeGreaterThan(0.999)
  })
  test.each([
    { name: 'while the input sounds elsewhere', under: lowHum },
    { name: 'after the input rested', under: () => 0 },
  ])('a quiet wide tone after a loud dry one is heard at the sides from its start, $name', ({ under }) => {
    const sound: Sound = (beat) => {
      if (beat < 1) return [tone(1900, beat), tone(1900, beat)]
      const value = beat >= 1 + quarterSecondsOfSilence / 2 ? tone(1900, beat) / 10 : 0
      return [value + under(beat), under(beat) - value]
    }
    const row = soundBetween(listenTo([{ from: 0, to: 10 }], sound), 7, 8).slice(39 * 33, 40 * 33)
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
