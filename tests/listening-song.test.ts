import { describe, expect, test } from 'vitest'
import { listening, waitsToWake, type QuartersPerPiece, type PlayedPiece } from '../src/live/listening/index'
import { pretendGen } from '../tools/device/gen.mjs'
import { pretendSong, pretendTables, type How, type Played } from './pretend-audio'

const rate = 8000

function played(songs: readonly Played[], how: How = {}): readonly PlayedPiece[] {
  const { ears, play } = pretendSong({ rate, ...how })
  const pieces: PlayedPiece[] = []
  play(songs, (_, sample) => { if (sample % 997 === 0) pieces.push(...ears.finishedSinceLastAsked()) })
  return pieces.concat(ears.finishedSinceLastAsked())
}
const span = ({ fromBeat, toBeat }: { readonly fromBeat: number; readonly toBeat: number }): readonly unknown[] => [expect.closeTo(fromBeat, 2), expect.closeTo(toBeat, 2)]
const spans = (pieces: readonly PlayedPiece[]) => pieces.map(({ fromBeat, toBeat }) => [Math.round(fromBeat * 100) / 100, Math.round(toBeat * 100) / 100])
const afterJumps = (pieces: readonly PlayedPiece[]) => spans(pieces.filter(({ startsWithJump }) => startsWithJump)).map(([from]) => from)
const quarters = (from: number, to: number, long = 1) => Array.from({ length: Math.round((to - from) / long) }, (_, i) => [from + i * long, from + (i + 1) * long])

describe('which pieces were played', () => {
  test('two bars, each in four equal pieces of two parts', () => {
    const pieces = played([{ from: 8, to: 16 }])
    expect(spans(pieces)).toEqual(quarters(8, 16))
    expect(afterJumps(pieces)).toEqual([8])
    for (const { fromBeat, parts } of pieces) {
      expect(parts).toHaveLength(2)
      parts.forEach((part, i) => { expect([part.fromBeat, part.toBeat]).toEqual(span({ fromBeat: fromBeat + i / 2, toBeat: fromBeat + (i + 1) / 2 })) })
    }
  })
  test('a loop, played one and a half times, jumps once', () => {
    const pieces = played([{ from: 4, to: 12 }, { from: 4, to: 8 }])
    expect(spans(pieces)).toEqual([...quarters(4, 12), ...quarters(4, 8)])
    expect(pieces.map(({ startsWithJump }) => startsWithJump).lastIndexOf(true)).toBe(8)
    expect(afterJumps(pieces)).toEqual([4, 4])
  })
  test('a click further on and one back, both into the middle of a piece', () => {
    const pieces = played([{ from: 0, to: 1.25 }, { from: 9.1, to: 12 }, { from: 9.2, to: 10 }])
    expect(spans(pieces)).toEqual([[0, 1], [1, 1.25], [9.1, 10], [10, 11], [11, 12], [9.2, 10]])
    expect(afterJumps(pieces)).toEqual([0, 9.1, 9.2])
  })
  test.each([[4.1, 4.4], [4.05, 4.95]])('a click further on by less than two eighths, from %s to %s', (leaves, lands) => {
    const pieces = played([{ from: 4, to: leaves }, { from: lands, to: 8 }])
    expect(spans(pieces)).toEqual([[4, leaves], [lands, 5], ...quarters(5, 8)])
    expect(afterJumps(pieces)).toEqual([4, lands])
  })
  test('a click back within the same eighth', () => {
    const pieces = played([{ from: 4, to: 4.4 }, { from: 4.1, to: 4.6 }])
    expect(spans(pieces)).toEqual([[4, 4.4], [4.1, 4.6]])
  })
  test.each([3, 3.5])('bars of %s beats have four pieces too', (perBar) => {
    const pieces = played([{ from: 0, to: perBar * 2 }], { perBar })
    expect(pieces.map(({ fromBeat, toBeat }) => [fromBeat, toBeat])).toEqual(quarters(0, perBar * 2, perBar / 4).map(([fromBeat = 0, toBeat = 0]) => span({ fromBeat, toBeat })))
    expect(pieces.map(({ parts }) => parts.length)).toEqual(pieces.map(() => 2))
  })
  test('the first piece is handed out only once its sound is in, and not later', () => {
    const { ears, play } = pretendSong({ rate, soundIsLate: 700 })
    const [halfOfTheLongWindow, halfTheFade] = [8192, rate / 8]
    let firstAt = 0
    play([{ from: 0, to: 24 }], (_, sample) => { if (firstAt === 0 && ears.finishedSinceLastAsked().length > 0) firstAt = sample })
    expect(firstAt).toBe(rate / 2 + 700 + waitsToWake + halfOfTheLongWindow + halfTheFade)
  })
  test('a phase that now and then falls back by 64 samples is no jump', () => {
    const { ears, play } = pretendSong({ phaseWobbles: true })
    play([{ from: 0, to: 8 }], () => undefined)
    const pieces = ears.finishedSinceLastAsked()
    expect(spans(pieces)).toEqual(quarters(0, 8))
    expect(afterJumps(pieces)).toEqual([0])
    expect(pieces.map(({ parts }) => parts.length)).toEqual(pieces.map(() => 2))
  })
  test.each([2, 4] as const)('pieces of %s quarters of a bar are that long, and a jump starts one at once', (long) => {
    const pieces = played([{ from: 4, to: 12 }, { from: 1, to: 8 }], { quartersPerPiece: long })
    expect(spans(pieces)).toEqual([...quarters(4, 12, long), [1, long], ...quarters(long, 8, long)])
    expect(afterJumps(pieces)).toEqual([4, 1])
    expect(pieces[0]?.parts).toHaveLength(long * 2)
  })
  test('longer or shorter pieces begin with the next bar, or with a jump', () => {
    const { ears, play } = pretendSong({ rate })
    const follow = (quartersPerPiece: QuartersPerPiece) => { ears.follow({ tempo: 120, beatsPerBar: 4, quartersPerPiece, samplesLate: { ofEachInput: [], latestOfAll: 0 } }) }
    play([{ from: 0, to: 9 }, { from: 13, to: 16 }], (_, __, beat) => {
      if (beat === 1.5) follow(4)
      if (beat === 8.5) follow(1)
    })
    expect(spans(ears.finishedSinceLastAsked())).toEqual([...quarters(0, 4), [4, 8], [8, 9], ...quarters(13, 16)])
  })
  test('a piece cannot be asked for once its table was used again', () => {
    const { ears, play } = pretendSong({ rate })
    let first: PlayedPiece | undefined
    const answers = new Set<string>()
    play([{ from: 0, to: 24 }], (number, sample) => {
      first = first ?? ears.finishedSinceLastAsked()[0]
      if (first && sample % 499 === 0) answers.add(`${number < 33} ${ears.heard(0, first) === 'asked too late' ? 'too late' : 'in time'}`)
    })
    expect([...answers].sort()).toEqual(['false too late', 'true in time'])
  })
  test('pieces are still known when nobody asked for six bars', () => {
    const { ears, play } = pretendSong({ rate })
    play([{ from: 0, to: 24 }], () => undefined)
    expect(spans(ears.finishedSinceLastAsked())).toEqual(quarters(0, 24))
  })
  test.each([{ isWanted: true, stretches: [1, 1, 1, 2, 2, 2, 2, 2] }, { isWanted: false, stretches: [2, 2, 2, 1, 1, 1, 1, 1] }])('in parts or not ($isWanted) counts from the next piece', ({ isWanted, stretches }) => {
    const { ears, play } = pretendSong({ rate })
    ears.hearInPartsFromNextPiece(0, !isWanted)
    play([{ from: 0, to: 8 }], (_, __, beat) => { if (beat === 2.5) ears.hearInPartsFromNextPiece(0, isWanted) })
    expect(ears.finishedSinceLastAsked().map((piece) => ears.heard(0, piece).length)).toEqual(stretches)
  })
})

test('the audio may run before anything is known of the song', () => {
  const { buffers, tables } = pretendTables()
  const ears = listening(tables, rate)
  const song = pretendGen('src/live/listening/audio/song.genexpr', buffers, { pPlaying: 1 })
  for (let sample = 0; sample < 100; sample++) expect(song(0)).toBe(0)
  expect(ears === 'sample rate too high' || ears.finishedSinceLastAsked()).toEqual([])
  expect(tables.read('tNow', 0, 0, 4).every((one) => one === 0)).toBe(true)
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
    expect(spans(ears.finishedSinceLastAsked()).slice(0, 2)).toEqual([[4.47, 5], [5, 6]])
  })
  test('a jump or a stop that is told 10 ms late leaves a piece of 10 ms past the end, which is never a whole one', () => {
    const pieces = played([{ from: 4, to: 12 }, { from: 4, to: 8 }], { beatIsToldLate: rate / 100 })
    expect(spans(pieces)).toEqual([[4.02, 5], ...quarters(5, 12), [12, 12.02], [4.02, 5], ...quarters(5, 8), [8, 8]])
    expect(afterJumps(pieces)).toEqual([4.02, 4.02])
  })
})
