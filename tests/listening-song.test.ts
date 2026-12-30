import { describe, expect, test } from 'vitest'
import type { PlayedBar } from '../src/live/listening/index'
import { pretendSong, waitsToWake, type How, type Played } from './pretend-audio'

const rate = 8000

function played(songs: readonly Played[], how: How = {}): readonly PlayedBar[] {
  const { ears, play } = pretendSong({ rate, ...how })
  const bars: PlayedBar[] = []
  play(songs, (_, sample) => { if (sample % 997 === 0) bars.push(...ears.finishedSinceLastAsked()) })
  return bars.concat(ears.finishedSinceLastAsked())
}
const span = ({ fromBeat, toBeat }: { readonly fromBeat: number; readonly toBeat: number }): readonly unknown[] => [expect.closeTo(fromBeat, 2), expect.closeTo(toBeat, 2)]
const spans = (bars: readonly PlayedBar[]) => bars.map(({ fromBeat, toBeat }) => [Math.round(fromBeat * 100) / 100, Math.round(toBeat * 100) / 100])
const jumps = (bars: readonly PlayedBar[]) => bars.map(({ startsWithJump }) => startsWithJump)

describe('which bars were played', () => {
  test('two bars, each in eight equal parts', () => {
    const bars = played([{ from: 8, to: 16 }])
    expect(spans(bars)).toEqual([[8, 12], [12, 16]])
    expect(jumps(bars)).toEqual([true, false])
    for (const { fromBeat, parts } of bars) {
      expect(parts).toHaveLength(8)
      parts.forEach((part, i) => { expect([part.fromBeat, part.toBeat]).toEqual(span({ fromBeat: fromBeat + i / 2, toBeat: fromBeat + (i + 1) / 2 })) })
    }
  })
  test('a loop, played one and a half times, jumps once', () => {
    const bars = played([{ from: 4, to: 12 }, { from: 4, to: 8 }])
    expect(spans(bars)).toEqual([[4, 8], [8, 12], [4, 8]])
    expect(jumps(bars)).toEqual([true, false, true])
  })
  test('a click further on and one back, both into the middle of a bar', () => {
    const bars = played([{ from: 0, to: 1.25 }, { from: 9.1, to: 12 }, { from: 9.2, to: 10 }])
    expect(spans(bars)).toEqual([[0, 1.25], [9.1, 12], [9.2, 10]])
    expect(jumps(bars)).toEqual([true, true, true])
  })
  test.each([[4.1, 4.4], [4.05, 4.95]])('a click further on by less than two eighths, from %s to %s', (leaves, lands) => {
    const bars = played([{ from: 4, to: leaves }, { from: lands, to: 8 }])
    expect(spans(bars)).toEqual([[4, leaves], [lands, 8]])
    expect(jumps(bars)).toEqual([true, true])
  })
  test('a click back within the same eighth', () => {
    const bars = played([{ from: 4, to: 4.4 }, { from: 4.1, to: 4.6 }])
    expect(spans(bars)).toEqual([[4, 4.4], [4.1, 4.6]])
  })
  test.each([3, 3.5])('bars of %s beats have eight parts too', (perBar) => {
    const bars = played([{ from: 0, to: perBar * 2 }], { perBar })
    expect(spans(bars)).toEqual([[0, perBar], [perBar, perBar * 2]])
    expect(bars.map(({ parts }) => parts.length)).toEqual([8, 8])
  })
  test('the first bar is handed out only once its sound is in', () => {
    const { ears, play } = pretendSong({ rate, soundIsLate: 700 })
    const halfOfTheLongWindow = 8192
    let firstAt = 0
    play([{ from: 0, to: 24 }], (_, sample) => { if (firstAt === 0 && ears.finishedSinceLastAsked().length > 0) firstAt = sample })
    expect(firstAt).toBe(4 * rate / 2 + 700 + waitsToWake + halfOfTheLongWindow)
  })
  test('a phase that now and then falls back by 64 samples is no jump', () => {
    const { ears, play } = pretendSong({ phaseWobbles: true })
    play([{ from: 0, to: 8 }], () => undefined)
    const bars = ears.finishedSinceLastAsked()
    expect(spans(bars)).toEqual([[0, 4], [4, 8]])
    expect(jumps(bars)).toEqual([true, false])
    expect(bars.map(({ parts }) => parts.length)).toEqual([8, 8])
  })
  test('a bar cannot be asked for once its table was used again', () => {
    const { ears, play } = pretendSong({ rate })
    let first: PlayedBar | undefined
    const answers = new Set<string>()
    play([{ from: 0, to: 24 }], (number, sample) => {
      first = first ?? ears.finishedSinceLastAsked()[0]
      if (first && sample % 499 === 0) answers.add(`${number < 33} ${ears.heard(0, first) === 'asked too late' ? 'too late' : 'in time'}`)
    })
    expect([...answers].sort()).toEqual(['false too late', 'true in time'])
  })
  test('bars are still known when nobody asked for six bars', () => {
    const { ears, play } = pretendSong({ rate })
    play([{ from: 0, to: 24 }], () => undefined)
    expect(spans(ears.finishedSinceLastAsked())).toEqual([[0, 4], [4, 8], [8, 12], [12, 16], [16, 20], [20, 24]])
  })
  test.each([{ isWanted: true, stretches: [1, 1, 8] }, { isWanted: false, stretches: [8, 8, 1] }])('in parts or not ($isWanted) counts from the next bar', ({ isWanted, stretches }) => {
    const { ears, play } = pretendSong({ rate })
    ears.hearInPartsFromNextBar(0, !isWanted)
    play([{ from: 0, to: 12 }], (_, __, beat) => { if (beat === 6) ears.hearInPartsFromNextBar(0, isWanted) })
    expect(ears.finishedSinceLastAsked().map((bar) => ears.heard(0, bar).length)).toEqual(stretches)
  })
})

describe('told late', () => {
  test('a beat told a fifth of a second late still starts every part on its own sample', () => {
    const tempo = 140
    const { ears, play } = pretendSong({ rate, beatIsToldLate: rate / 5 })
    const starts: number[] = []
    let known = 0
    play([{ from: 4, to: 12, tempo }], (number, sample) => {
      if (number !== known) starts.push(sample)
      known = number
    })
    const samplesPerPart = rate * 60 / tempo / 2
    const [toldAt, ...others] = starts
    expect(toldAt).toBe(rate / 5)
    expect(others.length).toBeGreaterThanOrEqual(15)
    others.forEach((start, i) => { expect(Math.abs(start - (i + 1) * samplesPerPart)).toBeLessThan(2) })
    expect(spans(ears.finishedSinceLastAsked()).slice(0, 2)).toEqual([[4.47, 8], [8, 12]])
  })
  test('a jump or a stop that is told 10 ms late leaves a bar of 10 ms past the end, which is never a whole one', () => {
    const bars = played([{ from: 4, to: 12 }, { from: 4, to: 8 }], { beatIsToldLate: rate / 100 })
    expect(spans(bars)).toEqual([[4.02, 8], [8, 12], [12, 12.02], [4.02, 8], [8, 8]])
    expect(jumps(bars)).toEqual([true, false, false, true, false])
  })
})
