import { describe, expect, test } from 'vitest'
import { fullBars, loudest, many, openSet, quarters, spans, takesOf, tone } from './listening-set'
import { silence, type Sound } from './pretend-audio'
import type { PretendLive, Track } from './pretend-live'

const middle = 16
const rowOf = (hertz: number) => Math.floor(6 * Math.log2(hertz / 20))
const twoSecondsOnBothSides = 10 * Math.log10(2)
const levelOfAFullBar = (level: number) => level + twoSecondsOnBothSides

const fullBarsOf = (messages: readonly unknown[], track: Track) => fullBars(takesOf(messages, track))
const faderOf = ({ mixer }: ReturnType<typeof takesOf>[number]) => Math.round(mixer.faderDb)

describe('from the inputs to messages', () => {
  test('a plain track, a group and a return are heard in quarters of a bar, each in its place', () => {
    const { bass, drums, hall, setUp, play } = openSet((live) => {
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
    const { lead, setUp, play } = openSet((live) => {
      const lead = live.addTrack({ name: 'Lead' })
      live.automate(lead.fader, (beat) => (beat < 6 ? 0.85 : 0.6))
      live.automate(lead.pan, (beat) => (beat < 9 ? -0.5 : 0.5))
      return { lead }
    })
    setUp()
    const loudFrom = 6
    const takes = takesOf(play([{ from: 0, to: 12 }], new Map([[lead, (beat) => tone(1000, beat < loudFrom ? -40 : -10)(beat)]])), lead)
    expect(takes.map((take) => [take.from, take.to, Math.round(take.mixer.pan), faderOf(take)]))
      .toEqual(quarters(0, 12).map(([from = 0, to]) => [from, to, from < 9 ? -25 : 25, from < 6 ? 0 : -10]))
    expect(takes.map(({ sound }) => loudest(sound).level > -26)).toEqual(quarters(0, 12).map(([from = 0]) => from >= loudFrom))
  })
  test('an automated slider that moves within a quarter of a bar cuts it in two', () => {
    const { lead, setUp, play } = openSet((live) => {
      const lead = live.addTrack({ name: 'Lead' })
      live.automate(lead.fader, (beat) => (beat < 1.5 ? 0.85 : 0.6))
      return { lead }
    })
    setUp()
    expect(takesOf(play([{ from: 0, to: 4 }], new Map([[lead, tone(1000)]])), lead).map((take) => [take.from, take.to, faderOf(take)]))
      .toEqual([[0, 1, 0], [1, 1.5, 0], [1.5, 2, -10], [2, 3, -10], [3, 4, -10]])
  })
  test('while a slider stays close, every piece of a bar is sent with the same values, so that core keeps one', () => {
    const { lead, setUp, play } = openSet((live) => {
      const lead = live.addTrack({ name: 'Lead' })
      live.automate(lead.fader, (beat) => (beat < 4 ? 0.85 : 0.835) - 0.005 * (beat % 4))
      return { lead }
    })
    setUp()
    const bars = fullBarsOf(play([{ from: 0, to: 8 }], new Map([[lead, tone(1000)]])), lead)
    expect(bars.map(({ takes }) => [takes.length, new Set(takes.map(({ mixer }) => JSON.stringify(mixer))).size])).toEqual([[4, 1], [4, 1]])
    expect(bars.map(({ mixer }) => Math.round(2 * mixer.faderDb) / 2)).toEqual([-0, -0.5])
  })
  test('longer pieces, when the computer cannot keep up, are full bars to core as well', () => {
    const { tracks, setUp, play } = openSet(many(11), { readingTakes: 40 })
    const [first, ...others] = tracks
    if (!first) throw new Error('there are 11 tracks')
    setUp()
    const bars = fullBarsOf(play([{ from: 0, to: 24 }], new Map([[first, tone(1000)], ...others.map((track) => [track, silence] as const)])), first)
    expect(bars.map(({ takes }) => takes.length)).toEqual(expect.arrayContaining([4, 2]))
    for (const { sound } of bars) expect(loudest(sound).level).toBeCloseTo(levelOfAFullBar(-12), 0)
  })
  test('a loop of half a bar is heard in every round, though it never fills a bar', () => {
    const { lead, setUp, play } = openSet((live) => ({ lead: live.addTrack({ name: 'Lead' }) }))
    setUp()
    const round = { from: 0, to: 2 }
    const messages = play([round, round, round, round], new Map([[lead, tone(1000)]]))
    expect(takesOf(messages, lead).map(({ pass, from }) => [pass, from])).toEqual([1, 2, 3, 4].flatMap((pass) => [[pass, 0], [pass, 1]]))
    expect(fullBarsOf(messages, lead)).toEqual([])
  })
  const oneAudioBuffer = 512
  /** How late each sound came in, in samples: LIVE_CHECKLIST.md, "How late each sound is". */
  test.each<Readonly<Record<'slow' | 'late', Readonly<Record<string, number>>>>>([
    { slow: { Slow: 2600, 'Device off': 9000, Off: 7000, 'Group slow': 5100, 'Inner slow': 3700 }, late: { Plain: 0, Slow: 2600, Rack: 1900, 'Device off': 9000, Group: 8300, 'Group plain': 0, 'Group slow': 5100, Inner: 4070, 'Inner plain': 0, 'Inner slow': 3700, Reverb: 10_312 - oneAudioBuffer, Echo: 9512 - oneAudioBuffer } },
    { slow: { Slow: 2600, 'Inner slow': 3700 }, late: { Plain: 0, Slow: 2600, Rack: 1900, 'Device off': 0, Group: 5370, 'Group plain': 0, 'Group slow': 0, Inner: 4070, 'Inner plain': 0, 'Inner slow': 3700, Reverb: 6682 - oneAudioBuffer, Echo: 5882 - oneAudioBuffer } },
  ])('every sound lands in its own quarter of a bar, as late as Live hands it over with slow devices on $slow', ({ slow, late }) => {
    const { tracks, setUp, play } = openSet((live) => {
      const [, , , , off, ...inGroup] = ['Plain', 'Slow', 'Rack', 'Device off', 'Off', 'Group plain', 'Group slow', 'Inner plain', 'Inner slow'].map((name) => live.addTrack({ name }))
      if (!off) throw new Error('there are nine tracks')
      live.turn(off.switch, 0)
      const inner = live.makeGroup('Inner', inGroup.slice(2))
      live.makeGroup('Group', [inner, ...inGroup.slice(0, 2), off])
      for (const name of ['Reverb', 'Echo']) live.addReturn(name)
      const tracks = [...live.tracks(), ...live.returns()]
      const named = (name: string) => {
        const found = tracks.find((track) => track.name === name)
        if (!found) throw new Error(`there is no ${name}`)
        return found
      }
      for (const [name, samples] of Object.entries({ ...slow, Group: 1300, Inner: 370, Reverb: 800 })) live.setLatency(live.addDevice(named(name)), samples)
      live.addDeviceTo(live.addChain(live.addDevice(named('Rack'))), 1900)
      return { tracks: Object.entries(late).map(([name, samples]) => [named(name), samples] as const) }
    })
    setUp()
    const inTheFifthQuarter: Sound = (beat) => (beat >= 4 && beat < 5 ? tone(5000)(beat) : [0, 0])
    const messages = play([{ from: 0, to: 8 }], new Map(tracks.map(([track]) => [track, inTheFifthQuarter])), { late: new Map(tracks) })
    const heard = tracks.map(([track]) => {
      const [before = NaN, during = NaN, after = NaN] = takesOf(messages, track).filter(({ from }) => from >= 3 && from <= 5).map(({ sound }) => loudest(sound).level)
      return { track: track.name, during: Math.round(during), spillsEvenly: Math.abs(before - after) < 0.5 }
    })
    expect(heard).toEqual(tracks.map(([{ name }]) => ({ track: name, during: -15, spillsEvenly: true })))
  })
  test('what is off is silent, by hand and by automation, though its input still hears it', () => {
    const { byHand, automated, setUp, play } = openSet((live) => {
      const [byHand, automated] = [live.addTrack({ name: 'By hand' }), live.addTrack({ name: 'Automated' })]
      live.turn(byHand.switch, 0)
      live.automate(automated.switch, (beat) => (beat >= 4 && beat < 6 ? 0 : 1))
      return { byHand, automated }
    })
    setUp()
    const messages = play([{ from: 0, to: 12 }], new Map([[byHand, tone(1000)], [automated, tone(1000)]]))
    const heard = (track: Track) => takesOf(messages, track).map(({ from, to, sound, mixer }) => [from, to, mixer.on, loudest(sound).level > -60])
    expect(heard(byHand)).toEqual(quarters(0, 12).map(([from, to]) => [from, to, false, false]))
    expect(heard(automated)).toEqual(quarters(0, 12).map(([from = 0, to]) => [from, to, from < 4 || from >= 6, from < 4 || from >= 6]))
  })
  test('a track in a group that is turned off in a loop of one bar is still sent in every later round, as silence', () => {
    const { lead, group, live, setUp, play } = openSet((live) => {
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
    const laterRounds = (track: Track) => takesOf(messages, track).filter(({ pass }) => pass >= 3)
    const everyQuarter = [3, 4, 5, 6].flatMap((pass) => quarters(0, 4).map(([from, to]) => [pass, from, to]))
    for (const track of [lead, group]) expect(laterRounds(track).map(({ pass, from, to }) => [pass, from, to])).toEqual(everyQuarter)
    expect(laterRounds(lead).filter(({ mixer, sound }) => mixer.on || sound.flat().some((energy) => energy > 0))).toEqual([])
    expect(takesOf(messages, lead).some(({ mixer }) => mixer.on)).toBe(true)
  })
  test('a loop gives each round its own number, and a bar that was joined halfway is not a full one', () => {
    const { lead, setUp, play, status } = openSet((live) => ({ lead: live.addTrack({ name: 'Lead' }) }))
    setUp()
    const rounds = [{ from: 2, to: 8 }, { from: 4, to: 8 }, { from: 4, to: 8 }]
    const takes = fullBarsOf(play(rounds, new Map([[lead, tone(1000)]])), lead)
    expect(takes.map(({ bar }) => bar)).toEqual([2, 2, 2])
    const [first = 0, second = 0, third = 0] = takes.map(({ pass }) => pass)
    expect([second - first, third - second]).toEqual([1, 1])
    expect(status()).toMatch(/ Heard 3 full bars so far, repeats included\.$/)
  })
  test.each<[string, (live: PretendLive, lead: Track) => void]>([
    ['the tempo', (live) => { live.setTempo(121) }], ['the time signature', (live) => { live.setSignature(3, 4) }], ['a solo', (live, lead) => { live.setSolo(lead, true) }],
  ])('a bar in which %s changed is not a full one', (_, change) => {
    const { lead, live, setUp, play, status } = openSet((live) => ({ lead: live.addTrack({ name: 'Lead' }) }))
    setUp()
    let isDone = false
    const messages = play([{ from: 0, to: 8 }], new Map([[lead, tone(1000)]]), { meanwhile: (beat) => {
      if (isDone || beat < 5.5) return
      isDone = true
      change(live, lead)
    } })
    expect(fullBarsOf(messages, lead).map(({ bar }) => bar)).toEqual([1])
    expect(status()).toMatch(/ Heard 1 full bar so far, repeats included\.$/)
  })
  test('a track that moves to another group in the middle of a bar is sent with its new group from then on', () => {
    const { lead, two, live, setUp, play } = openSet((live) => {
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
    expect(takesOf(messages, lead).slice(-6).map(({ from, groups }) => [from, groups.join()])).toEqual([6, 7, 8, 9, 10, 11].map((from) => [from, two.id]))
  })
  test('when a solo comes in the middle of a bar, only the piece that has some of both is left out', () => {
    const { lead, live, setUp, play } = openSet((live) => ({ lead: live.addTrack({ name: 'Lead' }) }))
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
    const { lead, live, setUp, play } = openSet((live) => ({ lead: live.addTrack({ name: 'Lead' }) }))
    setUp()
    live.setSolo(lead, true)
    expect(takesOf(play([{ from: 0, to: 4 }], new Map([[lead, tone(1000)]])), lead).map(({ soloed }) => soloed)).toEqual(quarters(0, 4).map(() => [lead.id]))
  })

  test('Live being busy at the end of one round costs the two bars around it, and nothing later', () => {
    const { lead, live, setUp, play } = openSet((live) => {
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
    const { lead, live, setUp, play, status } = openSet((live) => {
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
    expect(status()).toMatch(/Heard 2 full bars so far, repeats included, 2 left out because Live was busy\.$/)
  })
  test('after the sample rate was changed and changed back, the tool still hears', () => {
    const { lead, live, tools, setUp, play } = openSet((live) => ({ lead: live.addTrack({ name: 'Lead' }) }))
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
    const { track, group, setUp, play } = openSet((live) => {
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
    const { second, third, setUp, play } = openSet((live) => {
      live.addTrack({ name: '1-MIDI', midi: true })
      return { second: live.addTrack({ name: '2-MIDI' }), third: live.addTrack({ name: '3-MIDI' }) }
    })
    setUp()
    const messages = play([{ from: 0, to: 4 }], new Map([[third, tone(1000)]]))
    expect([second, third].map((track) => fullBarsOf(messages, track).map(({ sound }) => loudest(sound).level > -60))).toEqual([[false], [true]])
  })
  test('sound from the second copy comes through as well', () => {
    const { tracks: [first, last], setUp, play } = openSet((live) => {
      const { tracks } = many(33)(live)
      return { tracks: [tracks[0], tracks[32]] }
    }, { copies: 2 })
    if (!first || !last) throw new Error('two tracks are needed')
    setUp()
    const messages = play([{ from: 0, to: 8 }], new Map([[first, tone(200)], [last, tone(4000)]]))
    expect([first, last].map((track) => fullBarsOf(messages, track).map(({ bar, sound }) => [bar, loudest(sound).row]))).toEqual([[[1, rowOf(200)], [2, rowOf(200)]], [[1, rowOf(4000)], [2, rowOf(4000)]]])
  })
})
