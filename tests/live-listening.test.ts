import { describe, expect, test } from 'vitest'
import { parse, place, row, rows, start, type FromLive } from '../src/core'
import { steps } from '../src/core/units'
import { fullBars, loudest, many, openSet, quarters, spans, tone, type Setting } from './listening-set'
import { silence, type Sound } from './pretend-audio'
import type { PretendLive, Track } from './pretend-live'
import { loop, send } from './song'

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
  test('a track in a group that is turned off in a loop of one bar is still sent in every later round, as silence', () => {
    const { lead, group, live, setUp, play } = open((live) => {
      const lead = live.addTrack({ name: 'Lead' })
      return { lead, group: live.makeGroup('Group', [lead, live.addTrack({ name: 'Other' })]) }
    })
    setUp()
    let rounds = 0
    let before = 0
    const messages = play(Array.from({ length: 6 }, () => ({ from: 0, to: 4 })), new Map([[lead, tone(1000)], [group, tone(1000)]]), { meanwhile: (beat) => {
      if (beat < before && ++rounds === 1) live.turn(lead.switch, 0)
      before = beat
    } })
    const laterRounds = (track: Track) => takesOf(messages, track).filter(({ pass }) => Number(pass) >= 3)
    const everyQuarter = [3, 4, 5, 6].flatMap((pass) => quarters(0, 4).map(([from, to]) => [pass, from, to]))
    for (const track of [lead, group]) expect(laterRounds(track).map(({ pass, from, to }) => [Number(pass), from, to])).toEqual(everyQuarter)
    expect(laterRounds(lead).filter(({ mixers, sound }) => mixers.own.on || sound.flat().some((energy) => energy > 0))).toEqual([])
    expect(takesOf(messages, lead).some(({ mixers }) => mixers.own.on)).toBe(true)
  })
  test.each([8.3, 10.5])('a drum in a group that is turned off at beat %s, in the bar from beat 8 to 12, is not in the picture of that bar', (offAt) => {
    const { drum, synth, group, live, setUp, play } = openSet((live) => {
      const [drum, synth] = [live.addTrack({ name: 'Drum' }), live.addTrack({ name: 'Synth' })]
      return { drum, synth, group: live.makeGroup('Group', [drum, synth]) }
    })
    setUp()
    const [low, high] = [tone(1000), tone(4000)]
    const both: Sound = (beat) => {
      const [[left, right], [highLeft, highRight]] = [drum.switch.value ? low(beat) : silence(beat), high(beat)]
      return [left + highLeft, right + highRight]
    }
    const messages = play([{ from: 0, to: 20 }], new Map([[drum, low], [synth, high], [group, both]]), { meanwhile: (beat) => {
      if (beat >= offAt && drum.switch.value) live.turn(drum.switch, 0)
    } })
    const picture = loop(send(start(), messages), 3)
    const stateAt = (hertz: number) => picture.at(place(50), row(rowOf(hertz))).state
    expect([stateAt(1000), stateAt(4000)]).toEqual(['silent', 'heard'])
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
  test('after the sample rate was changed and changed back, the tool still hears', () => {
    const { lead, live, tools, setUp, play } = open((live) => ({ lead: live.addTrack({ name: 'Lead' }) }))
    setUp()
    for (const rate of [96_000, 48_000]) {
      tools[0]?.setSampleRate(rate)
      live.wait(3000)
    }
    expect(fullBarsOf(play([{ from: 0, to: 8 }], new Map([[lead, tone(1000)]])), lead).map(({ bar }) => bar)).toEqual([1, 2])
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
})

describe('with several inputs and copies', () => {
  test('each of two default names is booked to its own track', () => {
    const { second, third, setUp, play } = open((live) => {
      live.addTrack({ name: '1-MIDI', midi: true })
      return { second: live.addTrack({ name: '2-MIDI' }), third: live.addTrack({ name: '3-MIDI' }) }
    })
    setUp()
    const messages = play([{ from: 0, to: 4 }], new Map([[third, tone(1000)]]))
    expect([second, third].map((track) => fullBarsOf(messages, track).map(({ sound }) => loudest(sound).level > -60))).toEqual([[false], [true]])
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
})
