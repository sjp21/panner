import { describe, expect, test } from 'vitest'
import { rows, steps } from '../src/core/make'
import { start } from '../src/core/model'
import { parse } from '../src/core/parse'
import type { FromLive } from '../src/core/types'
import { fullBars, loudest, many, openSet, quarters, spans, tone, type Setting } from './listening-set'
import { silence, type Sound } from './pretend-audio'
import type { Manners, PretendLive, Track } from './pretend-live'
import { send } from './song'

const middle = 16
const rowOf = (hertz: number) => Math.floor(6 * Math.log2(hertz / 20))
const twoSecondsOnBothSides = 10 * Math.log10(2)
const levelOfAFullBar = (level: number) => level + twoSecondsOnBothSides

function open<Set extends object>(build: (live: PretendLive) => Set, setting?: Setting) {
  const set = openSet(build, setting)
  return {
    ...set,
    play: (...given: Parameters<typeof set.play>) => {
      const messages = set.play(...given)
      send(start(), messages)
      return messages.map((raw) => {
        const message = parse(raw)
        if ('refused' in message) throw new Error(message.refused)
        return message
      })
    },
  }
}

function takesOf(messages: readonly FromLive[], { id }: Track) {
  return messages.flatMap((message) => {
    if (message.kind !== 'measured' && message.kind !== 'group measured') return []
    if ((message.kind === 'measured' ? message.source : message.group) !== id) return []
    const { sound, ...rest } = message
    return [{ ...rest, sound: rows.map((row) => steps.map((step): number => sound.at(row, step))) }]
  })
}
const fullBarsOf = (messages: readonly FromLive[], track: Track) => fullBars(takesOf(messages, track))
const faderOf = ({ mixers: { own } }: ReturnType<typeof takesOf>[number]) => Math.round(10 * Math.log10(own.fader))

describe('from the inputs to messages', () => {
  test('a plain track, a group and a return are heard in quarters of a bar, each in its place', () => {
    const { bass, drums, hall, setUp, play } = open((live) => {
      const bass = live.addTrack({ name: 'Bass' })
      const drums = live.makeGroup('Drums', [live.addTrack({ name: 'Kick' })])
      return { bass, drums, hall: live.addReturn('Hall') }
    })
    setUp()
    const messages = play([{ from: 0, to: 12 }], new Map([[bass, tone(100)], [drums, tone(1000, -20)], [hall, tone(5000, -30)]]))
    for (const [track, hertz, level] of [[bass, 100, -12], [drums, 1000, -20], [hall, 5000, -30]] as const) {
      const bars = fullBarsOf(messages, track)
      expect(bars.map(({ bar, takes }) => [bar, spans(takes)])).toEqual([[1, quarters(0, 4)], [2, quarters(4, 8)], [3, quarters(8, 12)]])
      const { row, position, level: heard } = loudest(bars[1]?.sound ?? [])
      expect({ row, position }).toEqual({ row: rowOf(hertz), position: middle })
      expect(heard).toBeCloseTo(levelOfAFullBar(level), 0)
    }
  })

  test('sliders that automation moves are matched to the sound of that moment', () => {
    const { lead, setUp, play } = open((live) => {
      const lead = live.addTrack({ name: 'Lead' })
      live.automate(lead.fader, (beat) => (beat < 6 ? 0.85 : 0.6))
      live.automate(lead.pan, (beat) => (beat < 9 ? -0.5 : 0.5))
      return { lead }
    })
    setUp()
    const loudFrom = 6
    const takes = takesOf(play([{ from: 0, to: 12 }], new Map([[lead, (beat) => tone(1000, beat < loudFrom ? -40 : -10)(beat)]])), lead)
    expect(takes.map((take) => [take.from, take.to, Math.round(take.mixers.own.pan), faderOf(take)]))
      .toEqual(quarters(0, 12).map(([from = 0, to]) => [from, to, from < 9 ? -25 : 25, from < 6 ? 0 : -10]))
    expect(takes.map(({ sound }) => loudest(sound).level > -26)).toEqual(quarters(0, 12).map(([from = 0]) => from >= loudFrom))
  })
  test('an automated slider that moves within a quarter of a bar cuts it in two', () => {
    const { lead, setUp, play } = open((live) => {
      const lead = live.addTrack({ name: 'Lead' })
      live.automate(lead.fader, (beat) => (beat < 1.5 ? 0.85 : 0.6))
      return { lead }
    })
    setUp()
    expect(takesOf(play([{ from: 0, to: 4 }], new Map([[lead, tone(1000)]])), lead).map((take) => [take.from, take.to, faderOf(take)]))
      .toEqual([[0, 1, 0], [1, 1.5, 0], [1.5, 2, -10], [2, 3, -10], [3, 4, -10]])
  })
  test('while a slider stays close, every piece of a bar is sent with the same values, so that core keeps one', () => {
    const { lead, setUp, play } = open((live) => {
      const lead = live.addTrack({ name: 'Lead' })
      live.automate(lead.fader, (beat) => (beat < 4 ? 0.85 : 0.835) - 0.005 * (beat % 4))
      return { lead }
    })
    setUp()
    const bars = fullBarsOf(play([{ from: 0, to: 8 }], new Map([[lead, tone(1000)]])), lead)
    expect(bars.map(({ takes }) => [takes.length, new Set(takes.map(({ mixers }) => JSON.stringify(mixers))).size])).toEqual([[4, 1], [4, 1]])
    expect(bars.map(({ mixers: { own } }) => Math.round(2 * 10 * Math.log10(own.fader)) / 2)).toEqual([-0, -0.5])
  })
  test('longer pieces, when the computer cannot keep up, are full bars to core as well', () => {
    const { tracks, setUp, play } = open(many(11), { readingTakes: 40 })
    const [first, ...others] = tracks
    if (!first) throw new Error('there are 11 tracks')
    setUp()
    const bars = fullBarsOf(play([{ from: 0, to: 24 }], new Map([[first, tone(1000)], ...others.map((track) => [track, silence] as const)])), first)
    expect(bars.map(({ takes }) => takes.length)).toEqual(expect.arrayContaining([4, 2]))
    for (const { sound } of bars) expect(loudest(sound).level).toBeCloseTo(levelOfAFullBar(-12), 0)
  })
  test('each piece is told within half a second after it ended', () => {
    const { lead, tools, setUp, play } = open((live) => ({ lead: live.addTrack({ name: 'Lead' }) }))
    setUp()
    const toldAt: number[] = []
    play([{ from: 0, to: 8 }], new Map([[lead, tone(1000)]]), { meanwhile: (beat) => {
      const told = tools[0]?.playthrough().filter((line) => line.startsWith('{"kind":"measured"')).length ?? 0
      while (toldAt.length < told) toldAt.push(beat)
    } })
    expect(toldAt.length).toBeGreaterThanOrEqual(7)
    toldAt.forEach((beat, i) => { expect(beat - (i + 1)).toBeLessThanOrEqual(1) })
  })
  test.each([[0, 0], [0.1, 1]])('in a fast song with short bars, played from beat %s, every whole piece is still heard', (start, firstWhole) => {
    const { lead, live, setUp, play } = open((live) => ({ lead: live.addTrack({ name: 'Lead' }) }))
    setUp()
    const [tempo, length] = [200, 0.375]
    live.setSignature(3, 8)
    live.setTempo(tempo)
    const messages = play([{ from: start, to: 16 * length, tempo }], new Map([[lead, tone(1000)]]))
    expect(spans(takesOf(messages, lead))).toEqual(quarters(firstWhole, 16).map((piece) => piece.map((at) => at * length)))
  })
  test('a loop of half a bar is heard in every round, though it never fills a bar', () => {
    const { lead, setUp, play } = open((live) => ({ lead: live.addTrack({ name: 'Lead' }) }))
    setUp()
    const round = { from: 0, to: 2 }
    const messages = play([round, round, round, round], new Map([[lead, tone(1000)]]))
    expect(takesOf(messages, lead).map(({ pass, from }) => [Number(pass), from])).toEqual([1, 2, 3, 4].flatMap((pass) => [[pass, 0], [pass, 1]]))
    expect(fullBarsOf(messages, lead)).toEqual([])
  })
  test('sound that comes late because of slow devices still lands in its bar', () => {
    const soundIsLate = 2355
    const { lead, setUp, play } = open((live) => {
      const [lead, slow] = [live.addTrack({ name: 'Lead' }), live.addTrack({ name: 'Slow' })]
      const group = live.makeGroup('Group', [slow])
      const rack = live.addDevice(slow)
      for (const latency of [300, 2000]) live.addDeviceTo(live.addChain(rack), latency)
      live.setLatency(live.addDevice(group), 300)
      live.setLatency(live.addDevice(live.addReturn('Hall')), 55)
      return { lead }
    })
    setUp()
    const takes = fullBarsOf(play([{ from: 0, to: 12 }], new Map([[lead, (beat) => (beat >= 4 && beat < 8 ? tone(5000)(beat) : [0, 0])]]), { soundIsLate }), lead)
    const levels = takes.map(({ sound }) => loudest(sound).level)
    expect(levels[1]).toBeCloseTo(levelOfAFullBar(-12), 0)
    expect(Math.max(levels[0] ?? 0, levels[2] ?? 0)).toBeLessThan(levelOfAFullBar(-12) - 20)
  })
  test('what is off is silent, by hand and by automation, though its input still hears it', () => {
    const { byHand, automated, setUp, play } = open((live) => {
      const [byHand, automated] = [live.addTrack({ name: 'By hand' }), live.addTrack({ name: 'Automated' })]
      live.turn(byHand.switch, 0)
      live.automate(automated.switch, (beat) => (beat >= 4 && beat < 6 ? 0 : 1))
      return { byHand, automated }
    })
    setUp()
    const messages = play([{ from: 0, to: 12 }], new Map([[byHand, tone(1000)], [automated, tone(1000)]]))
    const heard = (track: Track) => takesOf(messages, track).map(({ from, to, sound, mixers }) => [from, to, mixers.own.on, loudest(sound).level > -60])
    expect(heard(byHand)).toEqual(quarters(0, 12).map(([from, to]) => [from, to, false, false]))
    expect(heard(automated)).toEqual(quarters(0, 12).map(([from = 0, to]) => [from, to, from < 4 || from >= 6, from < 4 || from >= 6]))
  })
  test('a loop gives each round its own number, and a bar that was joined halfway is not a full one', () => {
    const { lead, setUp, play, status } = open((live) => ({ lead: live.addTrack({ name: 'Lead' }) }))
    setUp()
    const rounds = [{ from: 2, to: 8 }, { from: 4, to: 8 }, { from: 4, to: 8 }]
    const takes = fullBarsOf(play(rounds, new Map([[lead, tone(1000)]])), lead)
    expect(takes.map(({ bar }) => bar)).toEqual([2, 2, 2])
    const [first = 0, second = 0, third = 0] = takes.map(({ pass }) => pass)
    expect([second - first, third - second]).toEqual([1, 1])
    expect(status()).toMatch(/ 3 full bars heard\.$/)
  })
  test.each<[string, (live: PretendLive, lead: Track) => void]>([
    ['the tempo', (live) => { live.setTempo(121) }], ['the time signature', (live) => { live.setSignature(3, 4) }], ['a solo', (live, lead) => { live.setSolo(lead, true) }],
  ])('a bar in which %s changed is not a full one', (_, change) => {
    const { lead, live, setUp, play, status } = open((live) => ({ lead: live.addTrack({ name: 'Lead' }) }))
    setUp()
    let isDone = false
    const messages = play([{ from: 0, to: 8 }], new Map([[lead, tone(1000)]]), { meanwhile: (beat) => {
      if (isDone || beat < 5.5) return
      isDone = true
      change(live, lead)
    } })
    expect(fullBarsOf(messages, lead).map(({ bar }) => bar)).toEqual([1])
    expect(status()).toMatch(/ 1 full bars heard\.$/)
  })
  test('a bar that begins after the time signature changed is counted, and the ones with a hole are not', () => {
    const { lead, live, setUp, play, status } = open((live) => ({ lead: live.addTrack({ name: 'Lead' }) }))
    setUp()
    let isDone = false
    play([{ from: 0, to: 18 }], new Map([[lead, tone(1000)]]), { meanwhile: (beat) => {
      if (isDone || beat < 4.7) return
      isDone = true
      live.setSignature(3, 4)
    } })
    expect(status()).toMatch(/ 5 full bars heard\.$/)
  })
  test('a track that moves to another group in the middle of a bar is sent with its new group from then on', () => {
    const { lead, two, live, setUp, play } = open((live) => {
      const [lead, a, b] = [live.addTrack({ name: 'Lead' }), live.addTrack({ name: 'Aa' }), live.addTrack({ name: 'Bb' })]
      live.makeGroup('One', [lead, a])
      return { lead, two: live.makeGroup('Two', [b]) }
    })
    setUp()
    let isDone = false
    const messages = play([{ from: 0, to: 12 }], new Map([[lead, tone(1000)]]), { meanwhile: (beat) => {
      if (isDone || beat < 5.3) return
      isDone = true
      live.moveToGroup(lead, two)
    } })
    expect(takesOf(messages, lead).slice(-6).map(({ from, mixers }) => [from, mixers.groups.map(({ id }) => id).join()])).toEqual([6, 7, 8, 9, 10, 11].map((from) => [from, two.id]))
  })
  test('when a solo comes in the middle of a bar, only the piece that has some of both is left out', () => {
    const { lead, live, setUp, play } = open((live) => ({ lead: live.addTrack({ name: 'Lead' }) }))
    setUp()
    let isDone = false
    const messages = play([{ from: 0, to: 8 }], new Map([[lead, tone(1000)]]), { meanwhile: (beat) => {
      if (isDone || beat < 5.5) return
      isDone = true
      live.setSolo(lead, true)
    } })
    expect(takesOf(messages, lead).map(({ from, soloed }) => [from, soloed.length])).toEqual([[0, 0], [1, 0], [2, 0], [3, 0], [4, 0], [6, 1], [7, 1]])
  })
  test('a bar heard during a solo says what was soloed', () => {
    const { lead, live, setUp, play } = open((live) => ({ lead: live.addTrack({ name: 'Lead' }) }))
    setUp()
    live.setSolo(lead, true)
    expect(takesOf(play([{ from: 0, to: 4 }], new Map([[lead, tone(1000)]])), lead).map(({ soloed }) => soloed)).toEqual(quarters(0, 4).map(() => [lead.id]))
  })
  test('an edit while a piece plays leaves that piece with its old number, and the next one gets the new number', () => {
    const { lead, live, setUp, play } = open((live) => ({ lead: live.addTrack({ name: 'Lead' }) }))
    setUp()
    let isDone = false
    const messages = play([{ from: 0, to: 12 }], new Map([[lead, tone(1000)]]), { meanwhile: (beat) => {
      if (isDone || beat < 5) return
      isDone = true
      live.addDevice(lead)
    } })
    expect(takesOf(messages, lead).map(({ from, edit }) => [from, edit])).toEqual(quarters(0, 12).map(([from = 0]) => [from, from < 6 ? 0 : 1]))
  })

  test('Live being busy at the end of one round costs the two bars around it, and nothing later', () => {
    const { lead, live, setUp, play } = open((live) => {
      const lead = live.addTrack({ name: 'Lead' })
      live.automate(lead.fader, (beat) => (beat < 4 ? 0.85 : 0.6))
      return { lead }
    })
    setUp()
    let isDone = false
    const messages = play([{ from: 0, to: 8 }, { from: 0, to: 8 }, { from: 0, to: 8 }], new Map([[lead, tone(1000)]]), { meanwhile: (beat) => {
      if (isDone || beat < 7.7) return
      isDone = true
      live.freeze(280)
    } })
    expect(fullBarsOf(messages, lead).map((bar) => [bar.pass, bar.bar, bar.takes.map(faderOf)])).toEqual([
      [1, 1, [0, 0, 0, 0]], [2, 2, [-10, -10, -10, -10]], [3, 1, [0, 0, 0, 0]], [3, 2, [-10, -10, -10, -10]],
    ])
    expect(takesOf(messages, lead)).toHaveLength(6 * 4 - 2)
  })
  test('a bar in which Live was too busy to be looked at is left out', () => {
    const { lead, live, setUp, play, status } = open((live) => {
      const lead = live.addTrack({ name: 'Lead' })
      live.automate(lead.fader, (beat) => (beat < 8 ? 0.85 : 0.6))
      return { lead }
    })
    setUp()
    let isDone = false
    const messages = play([{ from: 0, to: 16 }], new Map([[lead, tone(1000)]]), { meanwhile: (beat) => {
      if (isDone || beat < 7) return
      isDone = true
      live.freeze(2000)
    } })
    expect(fullBarsOf(messages, lead).map((bar) => [bar.bar, faderOf(bar)])).toEqual([[1, 0], [4, -10]])
    expect(status()).toMatch(/2 full bars heard, 2 left out because Live was busy\.$/)
  })
  test('the report says what the work on the sounds took, without the silent ones', () => {
    const { lead, setUp, play, report } = open((live) => {
      live.addTrack({ name: 'Silent' })
      const moving = live.addTrack({ name: 'Moving' })
      live.automate(moving.fader, (beat) => (beat < 6 ? 0.85 : 0.6))
      return { moving, lead: live.addTrack({ name: 'Lead' }) }
    }, { readingTakes: 5 })
    setUp()
    play([{ from: 0, to: 12 }], new Map([[lead, tone(1000)]]))
    expect(report()).toContain('Work on what was heard: 60 ms for 12 sounds, one input at most 5 ms')
    const [, average, longest] = /^Sent after its piece of the bar ended: (\d+) ms on average, (\d+) at most$/m.exec(report().join('\n'))?.map(Number) ?? []
    const [theWaitAndHalfOfTheLongWindowAndItsFade, betweenTwoLooks] = [(1024 + 8192 + 4096) / 48, 100]
    expect(average).toBeGreaterThan(theWaitAndHalfOfTheLongWindowAndItsFade - betweenTwoLooks)
    expect(longest).toBeLessThan(500)
    expect(average).toBeLessThanOrEqual(longest ?? 0)
  })
  test('a playthrough survives Live standing still for ten seconds', () => {
    const { lead, live, tools, setUp, play } = open((live) => ({ lead: live.addTrack({ name: 'Lead' }) }), { copies: 3 })
    setUp()
    play([{ from: 0, to: 8 }], new Map([[lead, tone(1000)]]))
    const before = tools[0]?.playthrough().length ?? 0
    live.freeze(10_000)
    live.wait(15_000)
    expect(tools[0]?.playthrough().length).toBeGreaterThanOrEqual(before)
    expect(tools.map((tool) => tool.screen().length > 1)).toEqual([true, false, false])
  })
  test('after the sample rate was changed and changed back, the tool still hears', () => {
    const { lead, live, tools, setUp, play } = open((live) => ({ lead: live.addTrack({ name: 'Lead' }) }))
    setUp()
    for (const rate of [96_000, 48_000]) {
      tools[0]?.setSampleRate(rate)
      live.wait(3000)
    }
    expect(fullBarsOf(play([{ from: 0, to: 8 }], new Map([[lead, tone(1000)]])), lead).map(({ bar }) => bar)).toEqual([1, 2])
  })
  test('hours in a loop do not fill the memory', () => {
    const { live, tools } = open((live) => ({ lead: live.addTrack({ name: 'Lead' }) }))
    const [lead] = live.tracks().filter(({ name }) => name === 'Lead')
    if (lead) live.automate(lead.fader, (beat) => 0.6 + 0.2 * Math.sin(beat))
    live.play()
    live.wait(20 * 60_000)
    expect(tools[0]?.playthrough().length).toBeLessThanOrEqual(20_001)
  })
})

describe('a group and everything in it', () => {
  const hit = (hertz: number, isOn: (beat: number) => boolean): Sound => (beat) => {
    const since = beat % 1
    const value = isOn(Math.floor(beat)) ? 0.5 * Math.exp(-12 * since) * Math.sin(Math.PI * hertz * since) : 0
    return [value, value]
  }
  const newNoteEachBeat: Sound = (beat) => tone([55, 73.4, 82.4, 98][Math.floor(beat) % 4] ?? 55)(beat)
  test.each([
    { name: 'a new bass note on each beat', sound: newNoteEachBeat },
    { name: 'a kick on 1 and 3', sound: hit(60, (beat) => beat % 2 === 0) },
    { name: 'a clap on 2 and 4', sound: hit(1500, (beat) => beat % 2 === 1) },
  ])('without effects, a group sounds in every piece like the only track with sound in it: $name', ({ sound }) => {
    const { track, group, setUp, play } = open((live) => {
      const others = Array.from({ length: 14 }, (_, i) => live.addTrack({ name: `Other ${i}x` }))
      const track = live.addTrack({ name: 'Heard' })
      return { track, group: live.makeGroup('Group', [...others, track]) }
    })
    setUp()
    const messages = play([{ from: 0, to: 8 }], new Map([[track, sound], [group, sound]]))
    const inRows = (one: Track) => takesOf(messages, one).map(({ sound }) => sound.map((row) => row.reduce((sum, energy) => sum + energy, 0)))
    const [alone, inGroup] = [inRows(track), inRows(group)]
    expect(alone).toHaveLength(8)
    const apart = alone.flatMap((piece, i) => {
      const heard = 0.01 * Math.max(...alone.flat())
      return piece.flatMap((energy, row) => (energy > heard ? [Math.abs(10 * Math.log10((inGroup[i]?.[row] ?? 0) / energy))] : []))
    })
    expect(apart.length).toBeGreaterThan(8)
    expect(Math.max(...apart)).toBeLessThan(0.3)
  })
  const band = () => open((live) => {
    const [moving, plain, silent] = [live.addTrack({ name: 'Moving' }), live.addTrack({ name: 'Plain' }), live.addTrack({ name: 'Silent' })]
    const [off, deep] = [live.addTrack({ name: 'Off' }), live.addTrack({ name: 'Deep' })]
    live.automate(moving.fader, (beat) => (beat % 4 < 1.5 ? 0.85 : 0.6))
    live.turn(off.switch, 0)
    const inner = live.makeGroup('Inner', [deep])
    live.automate(inner.pan, (beat) => (beat % 4 < 3 ? -0.5 : 0.5))
    return { plain, moving, outer: live.makeGroup('Outer', [moving, plain, silent, off, inner]), all: [moving, plain, silent, off, deep, inner] }
  })
  const piecesOf = (messages: readonly FromLive[], track: Track) => {
    const pieces = new Map<string, { from: number; to: number; joined: boolean }>()
    for (const { pass, from, to } of takesOf(messages, track)) {
      const quarter = `${pass} ${Math.floor(from)}`
      const before = pieces.get(quarter)
      pieces.set(quarter, before ? { from: before.from, to, joined: before.joined && before.to === from } : { from, to, joined: true })
    }
    return Object.fromEntries(pieces)
  }
  const expected = (pass: number, from: number, to: number) => Object.fromEntries(quarters(from, to).map(([from = 0, to]) => [`${pass} ${from}`, { from, to, joined: true }]))
  test('all are heard from the same beat to the same beat in every quarter of a bar and every round, silent and off ones too', () => {
    const { all, outer, moving, plain, setUp, play } = band()
    setUp()
    const messages = play([{ from: 0, to: 12 }, { from: 4, to: 12 }], new Map([[moving, tone(1000)], [plain, tone(200)], [outer, tone(1000)]]))
    expect(takesOf(messages, moving).length).toBeGreaterThan(takesOf(messages, outer).length)
    for (const track of [outer, ...all]) expect(piecesOf(messages, track), track.name).toEqual({ ...expected(1, 0, 12), ...expected(2, 4, 12) })
  })
  test('a track that is switched by hand misses only the piece in which that was', () => {
    const { all, outer, plain, live, setUp, play } = band()
    setUp()
    let isDone = false
    const messages = play([{ from: 0, to: 12 }], new Map([[plain, tone(200)], [outer, tone(200)]]), { meanwhile: (beat) => {
      if (isDone || beat < 6) return
      isDone = true
      live.turn(plain.switch, 0)
    } })
    for (const track of [outer, ...all].filter((track) => track !== plain)) expect(piecesOf(messages, track), track.name).toEqual(expected(1, 0, 12))
    expect(piecesOf(messages, plain)).toEqual({ ...expected(1, 0, 6), ...expected(1, 7, 12) })
  })
})

describe('Set up and several copies', () => {
  const heardIn = (live: PretendLive) => live.listensTo().filter((what) => what.endsWith(', Post FX'))

  test.each<Manners>([{}, { namesGroups: 'with a number', tool: 'in racks' }])('one press fills the inputs after the effects, and a second press changes nothing', (manners) => {
    const { live, tracks, setUp, status } = open(many(40), { copies: 2, manners })
    expect(status()).toBe('Hears 0 of 40 tracks, groups and returns. Stop playback and press Set up.')
    setUp()
    expect(heardIn(live).sort()).toEqual(tracks.map(({ name }) => `${name}, Post FX`).sort())
    expect(status()).toBe('Hears all 40 tracks, groups and returns. 0 full bars heard.')
    const before = live.choices()
    setUp()
    expect(live.choices()).toBe(before)
    expect(live.problems).toEqual([])
  })
  test('after a track is added and one is deleted, only the inputs of those two change', () => {
    const { live, tracks, setUp } = open(many(34), { copies: 2 })
    setUp()
    const before = live.listensTo()
    if (tracks[4]) live.remove(tracks[4])
    live.addTrack({ name: 'New' })
    live.wait(5000)
    setUp()
    const after = live.listensTo()
    expect(after.filter((what, i) => what !== before[i])).toEqual(['New, Post FX'])
  })
  test('three copies on a big set ask Live little while nothing happens', () => {
    const { live, setUp } = open(many(81), { copies: 3 })
    setUp()
    const before = live.asked()
    live.wait(60_000)
    expect((live.asked() - before) / 60).toBeLessThan(60)
  })
  test('says how many do not fit, and asks for another copy', () => {
    const { setUp, status } = open(many(35))
    setUp()
    expect(status()).toBe('4 tracks, groups and returns do not fit. Add another copy of Panner next to this one, and press Set up again.')
  })
  test('while the song plays, Set up changes nothing and says so', () => {
    const { live, setUp, status } = open(many(3))
    live.play()
    live.wait(1000)
    setUp()
    expect(live.choices()).toBe(0)
    expect(status()).toBe('Stop playback first. Then press Set up.')
  })
  test('when playback starts in the middle of it, Set up stops', () => {
    const { live, tools } = open(many(20))
    tools[0]?.setUp()
    live.wait(300)
    live.play()
    live.wait(5000)
    expect(live.problems).toEqual([])
    expect(heardIn(live).length).toBeGreaterThan(0)
    expect(heardIn(live).length).toBeLessThan(20)
  })
  test('tracks with the same name each get an input of their own', () => {
    const { live, tools, setUp, status } = open((live) => ({ twins: [live.addTrack({ name: 'Vox' }), live.addTrack({ name: 'Vox' }), live.addTrack({ name: 'Vox' })] }))
    setUp()
    expect(heardIn(live)).toEqual(['Vox, Post FX', 'Vox, Post FX', 'Vox, Post FX'])
    expect(status()).toMatch(/^Hears all 3/)
    expect(tools).toHaveLength(1)
  })
  test('a track without sound is not offered by Live, and does not shift the others with that name', () => {
    const { live, bass, setUp, status } = open((live) => {
      live.addTrack({ name: '1-MIDI', midi: true })
      live.addTrack({ name: 'Bass', midi: true })
      const [second, third, bass] = [live.addTrack({ name: '2-MIDI' }), live.addTrack({ name: '3-MIDI' }), live.addTrack({ name: 'Bass' })]
      return { second, third, bass }
    })
    setUp()
    expect(heardIn(live)).toEqual(['2-MIDI, Post FX', '3-MIDI, Post FX', 'Bass, Post FX'])
    expect(status()).toMatch(/^Hears all 3/)
    expect(bass.name).toBe('Bass')
  })
  test('each of two default names is booked to its own track', () => {
    const { second, third, setUp, play } = open((live) => {
      live.addTrack({ name: '1-MIDI', midi: true })
      return { second: live.addTrack({ name: '2-MIDI' }), third: live.addTrack({ name: '3-MIDI' }) }
    })
    setUp()
    const messages = play([{ from: 0, to: 4 }], new Map([[third, tone(1000)]]))
    expect([second, third].map((track) => fullBarsOf(messages, track).map(({ sound }) => loudest(sound).level > -60))).toEqual([[false], [true]])
  })
  test('one copy is in charge, and another takes over when that one is gone', () => {
    const { live, tools, remove } = open(many(3), { copies: 3 })
    expect(tools.map((tool) => tool.screen().length > 1)).toEqual([true, false, false])
    remove(0)
    live.wait(8000)
    expect(tools.slice(1).map((tool) => tool.screen().length > 1)).toEqual([true, false])
  })
  test('sound from the second copy comes through as well', () => {
    const { tracks: [first, last], setUp, play } = open((live) => {
      const { tracks } = many(33)(live)
      return { tracks: [tracks[0], tracks[32]] }
    }, { copies: 2 })
    if (!first || !last) throw new Error('two tracks are needed')
    setUp()
    const messages = play([{ from: 0, to: 8 }], new Map([[first, tone(200)], [last, tone(4000)]]))
    expect([first, last].map((track) => fullBarsOf(messages, track).map(({ bar, sound }) => [bar, loudest(sound).row]))).toEqual([[[1, rowOf(200)], [2, rowOf(200)]], [[1, rowOf(4000)], [2, rowOf(4000)]]])
  })
  test('a set above 48 kHz is refused, and the user is told', () => {
    expect(open(many(2), { rate: 96_000 }).status()).toBe("Panner cannot hear a set at 96000 Hz. Set it to 44100 or 48000 in Live's Audio settings.")
  })
})
