import { describe, expect, test } from 'vitest'
import { fullBars, loudest, many, openSet, quarters, spans, tone } from './listening-set'
import { silence, type Played, type Sound } from './pretend-audio'
import type { Track } from './pretend-live'

function takesOf(messages: readonly unknown[], { id }: Track) {
  return messages.flatMap((message) => {
    if (typeof message !== 'object' || message === null || !('sound' in message && 'pass' in message && 'bar' in message && 'from' in message && 'to' in message && 'edit' in message)) return []
    if (('source' in message ? message.source : 'group' in message && message.group) !== id) return []
    const all = Array.isArray(message.sound) ? message.sound.map(Number) : []
    const [pass, bar, from, to, edit] = [Number(message.pass), Number(message.bar), Number(message.from), Number(message.to), Number(message.edit)]
    return [{ pass, bar, from, to, edit, sound: Array.from({ length: 60 }, (_, row) => all.slice(row * 33, (row + 1) * 33)) }]
  })
}

describe('a set that is too much for the computer', () => {
  function playedBy(count: number, played: readonly Played[], readingTakes = 40, isAutomated = false) {
    const { tracks, group, tools, setUp, play, status } = openSet((live) => {
      const tracks = Array.from({ length: count }, (_, i) => live.addTrack({ name: `Track ${i + 1}` }))
      const group = live.makeGroup('Group', tracks)
      if (isAutomated) live.automate(group.fader, (beat) => 0.85 - 0.0001 * beat)
      return { tracks, group }
    }, { readingTakes })
    setUp()
    const all = [...tracks, group]
    let mostBehind = 0
    const messages = play(played, new Map(all.map((track) => [track, silence])), { meanwhile: (beat) => {
      const lastSent = tools[0]?.playthrough().filter((line) => line.includes('"group measured"')).pop() ?? '"to":0'
      mostBehind = Math.max(mostBehind, beat - Number(/"to":([\d.]+)/.exec(lastSent)?.[1]))
    } })
    const cuts = all.map((track) => takesOf(messages, track).map(({ from, to }) => `${from} to ${to}`))
    return { cuts, lengths: takesOf(messages, group).map(({ from, to }) => to - from), mostBehind, bars: fullBars(takesOf(messages, group)).map(({ bar }) => bar), status }
  }
  test('is heard in quarters of a bar as long as it is not too much', () => {
    const { lengths, bars, status } = playedBy(6, [{ from: 0, to: 16 }])
    expect(new Set(lengths)).toEqual(new Set([1]))
    expect(bars).toEqual([1, 2, 3, 4])
    expect(status()).toMatch(/ 4 full bars heard\.$/)
  })
  test('is heard in halves of a bar when quarters are too much, all tracks alike, and stays current', () => {
    const { cuts, lengths, mostBehind, bars, status } = playedBy(10, [{ from: 0, to: 40 }])
    expect(lengths.slice(-8)).toEqual([2, 2, 2, 2, 2, 2, 2, 2])
    expect(new Set(cuts.map((cut) => cut.join())).size).toBe(1)
    expect(mostBehind).toBeLessThanOrEqual(6)
    expect(bars.length).toBeGreaterThanOrEqual(8)
    expect(status()).toMatch(/ \d+ full bars heard, some only in halves of a bar to keep up, \d+ pieces left out to keep up\.$/)
  })
  test('stays as current when everything in it is moved by automation', () => {
    const { mostBehind, bars } = playedBy(19, [{ from: 0, to: 48 }], 12, true)
    expect(mostBehind).toBeLessThanOrEqual(6)
    expect(bars.length).toBeGreaterThanOrEqual(10)
  })
  test('still cuts a track where automation switches it, in longer pieces too', () => {
    const { tracks, setUp, play } = openSet((live) => {
      const { tracks } = many(11)(live)
      if (tracks[0]) live.automate(tracks[0].switch, (beat) => Number(beat % 2 < 1))
      return { tracks }
    }, { readingTakes: 40 })
    setUp()
    const [switched, plain] = tracks
    if (!switched || !plain) throw new Error('there are 11 tracks')
    const messages = play([{ from: 0, to: 24 }], new Map(tracks.map((track) => [track, track === switched ? tone(1000) : silence])))
    const longOnes = takesOf(messages, plain).filter(({ from, to }) => to - from > 1)
    expect(longOnes.length).toBeGreaterThan(1)
    for (const { from, to } of longOnes) {
      const cut = takesOf(messages, switched).filter((take) => take.from >= from && take.to <= to)
      expect(spans(cut)).toEqual(quarters(from, to))
      expect(cut.map(({ sound }) => loudest(sound).level > -60)).toEqual(cut.map((take) => take.from % 2 === 0))
    }
  })
  test('says what it left out in a loop of one beat, where longer pieces are not possible', () => {
    const { lengths, status } = playedBy(19, Array.from({ length: 16 }, () => ({ from: 0, to: 1 })), 60)
    expect(new Set(lengths)).toEqual(new Set([1]))
    expect(status()).toMatch(/ 0 full bars heard, \d+ pieces left out to keep up\.$/)
  })
  test('is not what a set is whose pieces come late because a copy was deleted', () => {
    const { first, remove, setUp, play, status } = openSet((live) => ({ first: Array.from({ length: 33 }, (_, i) => live.addTrack({ name: `Track ${i + 1}x` }))[0] }), { copies: 2 })
    if (!first) throw new Error('there are 33 tracks')
    setUp()
    let isDone = false
    const messages = play([{ from: 0, to: 24 }], new Map([[first, silence]]), { meanwhile: (beat) => {
      if (isDone || beat < 8) return
      isDone = true
      remove(1)
    } })
    expect(spans(takesOf(messages, first))).toEqual(quarters(0, 24))
    expect(status()).not.toMatch(/keep up/)
  })
  test('is not what a set is in which Live stood still once', () => {
    const { tracks, live, setUp, play, status } = openSet((live) => ({ tracks: Array.from({ length: 20 }, (_, i) => live.addTrack({ name: `Track ${i + 1}x` })) }), { readingTakes: 5 })
    setUp()
    let isDone = false
    const messages = play([{ from: 0, to: 32 }], new Map(tracks.map((track) => [track, silence])), { meanwhile: (beat) => {
      if (isDone || beat < 8.6) return
      isDone = true
      live.freeze(2000)
    } })
    const [first] = tracks
    expect(new Set(spans(first ? takesOf(messages, first) : []).map(([from = 0, to = 0]) => to - from))).toEqual(new Set([1]))
    expect(status()).not.toMatch(/keep up/)
  })
  test('is heard in quarters of a bar again after the song was stopped', () => {
    const { lengths, status } = playedBy(10, [{ from: 0, to: 16, thenStopsFor: 2 }, { from: 16, to: 18 }])
    expect(status()).toMatch(/some only in halves of a bar/)
    expect(lengths).toEqual([1, 1])
  })
  test('is heard in whole bars when halves are too much as well, and leaves out bars before it falls behind', () => {
    const { cuts, lengths, mostBehind, bars, status } = playedBy(19, [{ from: 0, to: 64 }], 100)
    expect(lengths.slice(-5)).toEqual([4, 4, 4, 4, 4])
    expect(new Set(cuts.map((cut) => cut.join())).size).toBe(1)
    expect(mostBehind).toBeLessThanOrEqual(16)
    expect(bars.length).toBeGreaterThanOrEqual(7)
    expect(status()).toMatch(/, some only as a whole to keep up, \d+ pieces left out to keep up\.$/)
  })
})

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
