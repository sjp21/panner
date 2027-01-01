import { describe, expect, test } from 'vitest'
import { fullBars, loudest, many, openSet, spans, takesOf, tone } from './listening-set'
import { silence, type Sound } from './pretend-audio'
import type { Track } from './pretend-live'

describe('looks that come late or are not exact', () => {
  test.each([20, 50])('no bar is lost when Live tells a position that is up to %s ms old', (positionIsOldByUpTo) => {
    const { lead, live, setUp, play, status } = openSet((live) => ({ lead: live.addTrack({ name: 'Lead' }) }), { manners: { positionIsOldByUpTo } })
    live.setTempo(113)
    setUp()
    const messages = play([{ from: 0, to: 64, tempo: 113 }], new Map([[lead, silence]]))
    expect(fullBars(takesOf(messages, lead))).toHaveLength(16)
    expect(status()).toMatch(/ 16 full bars heard\.$/)
  })
  test('a copy whose pieces are seen one look later is still matched, in short quarters of a bar too', () => {
    const { tracks, live, setUp, play } = openSet((live) => ({ tracks: Array.from({ length: 33 }, (_, i) => live.addTrack({ name: `Track ${i + 1}x` })) }), { copies: 2, othersAnswerLate: true })
    live.setSignature(2, 4)
    live.setTempo(160)
    setUp()
    const [first, last] = [tracks[0], tracks[32]]
    if (!first || !last) throw new Error('there are 33 tracks')
    const messages = play([{ from: 0, to: 12, tempo: 160 }], new Map([[first, tone(1000)], [last, tone(1000)]]))
    expect(spans(takesOf(messages, first))).toHaveLength(24)
    expect(spans(takesOf(messages, last))).toEqual(spans(takesOf(messages, first)))
  })
  test.each([4, 1])('a copy that joins during a loop of %s beats is matched to the round that it heard', (to) => {
    const { tracks: [first, last], live, tools, setUp, play } = openSet((live) => {
      const { tracks } = many(33)(live)
      return { tracks: [tracks[0], tracks[32]] }
    }, { copies: 2 })
    if (!first || !last) throw new Error('two tracks are needed')
    setUp()
    const tempo = 240
    live.setTempo(tempo)
    let [round, before] = [0, Infinity]
    const loudEveryOtherRound: Sound = (beat) => tone(1000, round % 2 === 0 ? -10 : -40)(beat)
    const messages = play(Array.from({ length: 36 / to }, () => ({ from: 0, to, tempo })), new Map([[first, loudEveryOtherRound], [last, loudEveryOtherRound]]), { meanwhile: (beat) => {
      if (beat < before) round++
      before = beat
      if (round === 8 / to) tools[1]?.setSampleRate(96_000)
      if (round === 16 / to) tools[1]?.setSampleRate(48_000)
    } })
    const isLoud = (track: Track) => new Map(takesOf(messages, track).map(({ pass, from, sound }) => [`${pass} ${from}`, loudest(sound).level > -31]))
    const [ofFirst, ofLast] = [isLoud(first), isLoud(last)]
    expect(ofLast.size).toBeGreaterThan(3 * 4)
    expect([...ofLast].filter(([piece, loud]) => ofFirst.get(piece) !== loud)).toEqual([])
  })
  test.each([[0.5, 160, 4], [0.375, 200, 3]])('the copy in charge that hears again during a loop of %s beats at %s is matched to the round that the others heard', (to, tempo, eighthsInABar) => {
    const { tracks: [first, last], live, tools, setUp, play } = openSet((live) => {
      const { tracks } = many(33)(live)
      return { tracks: [tracks[0], tracks[32]] }
    }, { copies: 2 })
    if (!first || !last) throw new Error('two tracks are needed')
    live.setSignature(eighthsInABar, 8)
    live.setTempo(tempo)
    setUp()
    let [round, before] = [0, Infinity]
    const loudEveryOtherRound: Sound = (beat) => {
      if (beat < before) round++
      before = beat
      return tone(1000, round % 2 === 0 ? -10 : -40)(beat)
    }
    const messages = play(Array.from({ length: 44 }, () => ({ from: 0, to, tempo })), new Map([[first, loudEveryOtherRound], [last, loudEveryOtherRound]]), { meanwhile: () => {
      if (round === 6) tools[0]?.setSampleRate(96_000)
      if (round === 17) tools[0]?.setSampleRate(48_000)
    } })
    const levels = (track: Track) => new Map(takesOf(messages, track).map(({ pass, from, sound }) => [`${pass} ${from}`, loudest(sound).level]))
    const [ofFirst, ofLast] = [levels(first), levels(last)]
    expect(ofLast.size).toBeGreaterThan(20)
    expect([...ofLast].filter(([piece, level]) => Math.abs((ofFirst.get(piece) ?? level) - level) > 6)).toEqual([])
  })
})
