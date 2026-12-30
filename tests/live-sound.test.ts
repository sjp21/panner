// From one table of the audio to the 1980 numbers of a message. The answers are worked out by hand, or measured on real samples.
import { describe, expect, test } from 'vitest'
import { soundIn, unitOf } from '../src/live/sound'

const agrees = (row: number, position: number) => row * 33 + position
const differs = (row: number, position: number) => 1980 + row * 33 + position
const table = (...spots: readonly (readonly [at: number, energy: number])[]) => {
  const all = Array.from({ length: 3960 }, () => 0)
  for (const [at, energy] of spots) all[at] = energy
  return all
}
/** What is there, by position, of one row. */
const inRow = (sound: readonly number[], row: number) =>
  sound.slice(row * 33, row * 33 + 33).flatMap((energy, position) => (energy > 1e-12 ? [[position, energy] as const] : []))
const total = (sound: readonly number[]) => sound.reduce((sum, energy) => sum + energy, 0)

describe('where the sound goes', () => {
  test('what is the same on the left and the right stays in its own spot', () => {
    const sound = soundIn(table([agrees(30, 5), 7], [agrees(59, 32), 2]), 1, 1)
    expect(sound).toHaveLength(1980)
    expect(inRow(sound, 30)).toEqual([[5, 7]])
    expect(inRow(sound, 59)).toEqual([[32, 2]])
    expect(total(sound)).toBe(9)
  })
  test('the rest is spread evenly around its spot, as far as there is room', () => {
    // From 27: five positions each way, up to 32, which gets two thirds. So 10 whole parts and two thirds of one.
    const found = inRow(soundIn(table([differs(40, 27), 32]), 1, 1), 40)
    expect(found.map(([position]) => position)).toEqual([22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32])
    for (const [position, energy] of found) expect(energy).toBeCloseTo(position === 32 ? 2 : 3, 9)
  })
  test('from C it covers everything, with two thirds at 50L and 50R', () => {
    // 31 whole parts and twice two thirds: 97 thirds.
    const found = inRow(soundIn(table([differs(10, 16), 97]), 1, 1), 10)
    expect(found).toHaveLength(33)
    for (const [position, energy] of found) expect(energy).toBeCloseTo(position === 0 || position === 32 ? 2 : 3, 9)
  })
  test('at 50L and 50R there is no room, so all of it stays there', () => {
    const sound = soundIn(table([differs(3, 0), 5], [differs(4, 32), 6]), 1, 1)
    expect(inRow(sound, 3)).toEqual([[0, 5]])
    expect(inRow(sound, 4)).toEqual([[32, 6]])
  })
  test('nothing is lost or made up, and nothing is below zero', () => {
    const full = Array.from({ length: 3960 }, (_, i) => ((i * 7919) % 101) / 10)
    const sound = soundIn(full, 1, 1)
    expect(total(sound)).toBeCloseTo(total(full), 6)
    for (let row = 0; row < 60; row++) {
      const before = total(full.slice(row * 33, row * 33 + 33)) + total(full.slice(1980 + row * 33, 1980 + row * 33 + 33))
      expect(total(sound.slice(row * 33, row * 33 + 33))).toBeCloseTo(before, 8)
    }
    expect(Math.min(...sound)).toBeGreaterThanOrEqual(0)
  })
})

describe('how loud it is', () => {
  test('the low rows have a unit of their own', () => {
    const sound = soundIn(table([agrees(21, 1), 1], [agrees(22, 1), 1]), 10, 1000)
    expect(inRow(sound, 21)).toEqual([[1, 10]])
    expect(inRow(sound, 22)).toEqual([[1, 1000]])
  })
  /** What the audio adds up for a tone at full scale in both channels, with a plain Fourier transform of Hann windows. */
  function heard(tone: number, rate: number, samples: number): number {
    const seconds = 1
    let energy = 0
    for (let start = 0; start + samples <= rate * seconds + samples; start += samples / 4) {
      // Only the steps around the tone hold anything worth counting.
      const middle = Math.round((tone / rate) * samples)
      for (let step = middle - 6; step <= middle + 6; step++) {
        let [re, im] = [0, 0]
        for (let n = 0; n < samples; n++) {
          const value = Math.sin((2 * Math.PI * tone * (start + n)) / rate) * (0.5 - 0.5 * Math.cos((2 * Math.PI * n) / samples))
          re += value * Math.cos((2 * Math.PI * step * n) / samples)
          im -= value * Math.sin((2 * Math.PI * step * n) / samples)
        }
        energy += 2 * (re * re + im * im)
      }
    }
    // A window starts every quarter of one, so this many windows stand for one second.
    return energy * ((rate * seconds) / (samples / 4)) / (Math.floor((rate * seconds) / (samples / 4)) + 1)
  }
  test('a tone at full scale in both channels gives 1 for each second, through either window', () => {
    expect(heard(1000, 48_000, 4096) * unitOf({ samples: 4096, slower: 1 }, 48_000)).toBeCloseTo(1, 2)
    expect(heard(1000, 44_100, 4096) * unitOf({ samples: 4096, slower: 1 }, 44_100)).toBeCloseTo(1, 2)
    expect(heard(100, 6000, 2048) * unitOf({ samples: 2048, slower: 8 }, 48_000)).toBeCloseTo(1, 2)
  })
})
