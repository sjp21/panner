import { describe, expect, test } from 'vitest'
import { rows, steps } from '../src/core/make'
import { start } from '../src/core/model'
import { parse } from '../src/core/parse'
import type { FromLive } from '../src/core/types'
import { toolFor } from '../src/live/without-max'
import { messagesIn } from '../tools/playthrough.mjs'
import { playInto, pretendTables, type Played, type Sound } from './pretend-audio'
import { pretendLive, type Manners, type PretendLive, type Track } from './pretend-live'
import { send } from './song'

const inputsPerCopy = 32
const middle = 16
const rowOf = (hertz: number) => Math.floor(6 * Math.log2(hertz / 20))
const tone = (hertz: number, level = -12): Sound => (beat) => {
  const value = 10 ** (level / 20) * Math.sin(Math.PI * hertz * beat)
  return [value, value]
}
const twoSecondsOnBothSides = 10 * Math.log10(2)
const levelOfAFullBar = (level: number) => level + twoSecondsOnBothSides

type Setting = { readonly copies?: number; readonly manners?: Manners; readonly rate?: number }
function open<Set extends object>(build: (live: PretendLive) => Set, { copies: count = 1, manners = {}, rate = 48_000 }: Setting = {}) {
  const live = pretendLive(manners)
  const set = build(live)
  const doors = [live, ...Array.from({ length: count - 1 }, live.addCopy)]
  const audio = doors.map((_, i) => ({ name: `${i + 1}-listening`, ...pretendTables() }))
  const tablesOf = (copy: string) => {
    const found = audio.find(({ name }) => name === copy)
    if (!found) throw new Error(`there is no copy ${copy}`)
    return found.tables
  }
  const tools: ReturnType<typeof toolFor>[] = []
  const gone = new Set<number>()
  const everyone = () => tools.filter((_, i) => !gone.has(i))
  doors.forEach(({ door, choose }, i) => {
    const tool = toolFor(door, {
      name: `${i + 1}-listening`, choose, tablesOf,
      say: {
        here: (...words) => { for (const tool of everyone()) tool.here(...words) },
        fill: (...words) => { for (const tool of everyone()) tool.fill(...words) },
      },
    })
    tool.setSampleRate(rate)
    tools.push(tool)
  })
  const inCharge = () => {
    const [tool] = everyone()
    if (!tool) throw new Error('every copy is gone')
    return tool
  }
  live.wait(8000)

  return {
    ...set, live, tools,
    status: () => inCharge().screen()[3],
    setUp: () => {
      inCharge().setUp()
      live.wait(12_000)
    },
    remove: (copy: number) => {
      tools[copy]?.stop()
      gone.add(copy)
    },
    play: (played: readonly Played[], sounds: ReadonlyMap<Track, Sound>, { soundIsLate = 0, meanwhile = () => undefined }: { readonly soundIsLate?: number; readonly meanwhile?: (beat: number) => void } = {}) => {
      const listens = live.listensTo()
      const heard = [...sounds].flatMap(([{ name }, sound]) => listens.flatMap((what, i) => {
        const buffers = audio[Math.floor(i / inputsPerCopy)]?.buffers
        return what === `${name}, Post FX` && buffers ? [{ buffers, input: i % inputsPerCopy, sound }] : []
      }))
      expect(heard.length, 'inputs with sound').toBe(sounds.size)
      live.wait(500)
      live.clickAt(played[0]?.from ?? 0)
      live.play()
      let isFirst = true
      playInto(heard, played, { soundIsLate }, (beat) => {
        if (!isFirst) live.wait(100)
        isFirst = false
        if (beat === undefined) {
          if (live.song().playing) live.stop()
        } else {
          if (Math.abs(live.song().position - beat) > 0.01) live.clickAt(beat)
          meanwhile(beat)
        }
      })
      live.wait(3000)
      const messages = messagesIn(inCharge().playthrough())
      send(start(), messages)
      expect(live.problems, 'what Live does not allow').toEqual([])
      expect(live.busiest(), 'the most that was read and watched in one piece of work').toBeLessThanOrEqual(25)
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
const loudest = (sound: readonly (readonly number[])[]) => {
  const all = sound.flat()
  const at = all.indexOf(Math.max(...all))
  return { row: Math.floor(at / 33), position: at % 33, level: 10 * Math.log10(all.reduce((sum, energy) => sum + energy, 0)) }
}

describe('from the inputs to messages', () => {
  test('a plain track, a group and a return are heard as whole bars, each in its place', () => {
    const { bass, drums, hall, setUp, play } = open((live) => {
      const bass = live.addTrack({ name: 'Bass' })
      const drums = live.makeGroup('Drums', [live.addTrack({ name: 'Kick' })])
      return { bass, drums, hall: live.addReturn('Hall') }
    })
    setUp()
    const messages = play([{ from: 0, to: 12 }], new Map([[bass, tone(100)], [drums, tone(1000, -20)], [hall, tone(5000, -30)]]))
    for (const [track, hertz, level] of [[bass, 100, -12], [drums, 1000, -20], [hall, 5000, -30]] as const) {
      const takes = takesOf(messages, track)
      expect(takes.map(({ bar, from, to }) => [bar, from, to])).toEqual([[1, 0, 4], [2, 4, 8], [3, 8, 12]])
      const { row, position, level: heard } = loudest(takes[1]?.sound ?? [])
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
    expect(takes.map(({ bar, from, to, mixers: { own } }) => [bar, from, to, Math.round(own.pan), Math.round(10 * Math.log10(own.fader))])).toEqual([
      [1, 0, 4, -25, 0], [2, 4, 6, -25, 0], [2, 6, 8, -25, -10], [3, 8, 9, -25, -10], [3, 9, 12, 25, -10],
    ])
    expect(takes.map(({ sound }) => loudest(sound).level > -20)).toEqual([false, false, true, true, true])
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
    const takes = takesOf(play([{ from: 0, to: 12 }], new Map([[lead, (beat) => (beat >= 4 && beat < 8 ? tone(5000)(beat) : [0, 0])]]), { soundIsLate }), lead)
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
    expect(heard(byHand)).toEqual([[0, 4, false, false], [4, 8, false, false], [8, 12, false, false]])
    expect(heard(automated)).toEqual([[0, 4, true, true], [4, 6, false, false], [6, 8, true, true], [8, 12, true, true]])
  })
  test('a loop gives each round its own number, and a bar that was joined halfway is left out', () => {
    const { lead, setUp, play } = open((live) => ({ lead: live.addTrack({ name: 'Lead' }) }))
    setUp()
    const rounds = [{ from: 2, to: 8 }, { from: 4, to: 8 }, { from: 4, to: 8 }]
    const takes = takesOf(play(rounds, new Map([[lead, tone(1000)]])), lead)
    expect(takes.map(({ bar }) => bar)).toEqual([2, 2, 2])
    const [first = 0, second = 0, third = 0] = takes.map(({ pass }) => pass)
    expect([second - first, third - second]).toEqual([1, 1])
  })
  test.each<[string, (live: PretendLive, lead: Track) => void]>([
    ['the tempo', (live) => { live.setTempo(121) }], ['the time signature', (live) => { live.setSignature(3, 4) }], ['a solo', (live, lead) => { live.setSolo(lead, true) }],
  ])('a bar in which %s changed is left out', (_, change) => {
    const { lead, live, setUp, play } = open((live) => ({ lead: live.addTrack({ name: 'Lead' }) }))
    setUp()
    let isDone = false
    const messages = play([{ from: 0, to: 8 }], new Map([[lead, tone(1000)]]), { meanwhile: (beat) => {
      if (isDone || beat < 5.5) return
      isDone = true
      change(live, lead)
    } })
    expect(takesOf(messages, lead).map(({ bar }) => bar)).toEqual([1])
  })
  test('a bar heard during a solo says what was soloed', () => {
    const { lead, live, setUp, play } = open((live) => ({ lead: live.addTrack({ name: 'Lead' }) }))
    setUp()
    live.setSolo(lead, true)
    expect(takesOf(play([{ from: 0, to: 4 }], new Map([[lead, tone(1000)]])), lead).map(({ soloed }) => soloed)).toEqual([[lead.id]])
  })
  test('an edit while the bar plays leaves that bar with its old number, and the next one gets the new number', () => {
    const { lead, live, setUp, play } = open((live) => ({ lead: live.addTrack({ name: 'Lead' }) }))
    setUp()
    let isDone = false
    const messages = play([{ from: 0, to: 12 }], new Map([[lead, tone(1000)]]), { meanwhile: (beat) => {
      if (isDone || beat < 5) return
      isDone = true
      live.addDevice(lead)
    } })
    expect(takesOf(messages, lead).map(({ bar, edit }) => [bar, edit])).toEqual([[1, 0], [2, 0], [3, 1]])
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
    const heard = takesOf(messages, lead).map(({ bar, pass, mixers: { own } }) => [pass, bar, Math.round(10 * Math.log10(own.fader))])
    expect(heard).toEqual([[1, 1, 0], [2, 2, -10], [3, 1, 0], [3, 2, -10]])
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
    expect(takesOf(messages, lead).map(({ bar, mixers: { own } }) => [bar, Math.round(10 * Math.log10(own.fader))])).toEqual([[1, 0], [4, -10]])
    expect(status()).toMatch(/2 full bars heard, 2 left out because Live was busy\.$/)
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
    expect(takesOf(play([{ from: 0, to: 8 }], new Map([[lead, tone(1000)]])), lead).map(({ bar }) => bar)).toEqual([1, 2])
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
    const bars = new Map<string, { from: number; to: number; joined: boolean }>()
    for (const { pass, bar, from, to } of takesOf(messages, track)) {
      const before = bars.get(`${pass} ${bar}`)
      bars.set(`${pass} ${bar}`, before ? { from: before.from, to, joined: before.joined && before.to === from } : { from, to, joined: true })
    }
    return Object.fromEntries(bars)
  }
  test('all are heard from the same beat to the same beat in every bar and round, silent and off ones too', () => {
    const { all, outer, moving, plain, setUp, play } = band()
    setUp()
    const messages = play([{ from: 0, to: 12 }, { from: 4, to: 12 }], new Map([[moving, tone(1000)], [plain, tone(200)], [outer, tone(1000)]]))
    expect(takesOf(messages, moving).length).toBeGreaterThan(takesOf(messages, outer).length)
    const whole = (from: number) => ({ from, to: from + 4, joined: true })
    expect(piecesOf(messages, outer)).toEqual({ '1 1': whole(0), '1 2': whole(4), '1 3': whole(8), '2 2': whole(4), '2 3': whole(8) })
    for (const track of all) expect(piecesOf(messages, track), track.name).toEqual(piecesOf(messages, outer))
  })
  test('a track that is switched by hand misses that bar only, and is level with its group again after the next one', () => {
    const { all, outer, plain, live, setUp, play } = band()
    setUp()
    let isDone = false
    const messages = play([{ from: 0, to: 16 }], new Map([[plain, tone(200)], [outer, tone(200)]]), { meanwhile: (beat) => {
      if (isDone || beat < 6) return
      isDone = true
      live.turn(plain.switch, 0)
    } })
    const { '1 2': missed, ...others } = piecesOf(messages, outer)
    expect(missed).toEqual({ from: 4, to: 8, joined: true })
    expect(piecesOf(messages, plain)).toEqual(others)
    for (const track of all.filter((track) => track !== plain)) expect(piecesOf(messages, track), track.name).toEqual({ '1 2': missed, ...others })
  })
})

describe('Set up and several copies', () => {
  const many = (count: number) => (live: PretendLive) => ({ tracks: Array.from({ length: count }, (_, i) => live.addTrack({ name: `Track ${i + 1}` })) })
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
    expect([second, third].map((track) => takesOf(messages, track).map(({ sound }) => loudest(sound).level > -60))).toEqual([[false], [true]])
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
    expect([first, last].map((track) => takesOf(messages, track).map(({ bar, sound }) => [bar, loudest(sound).row]))).toEqual([[[1, rowOf(200)], [2, rowOf(200)]], [[1, rowOf(4000)], [2, rowOf(4000)]]])
  })
  test('a copy that joins during a short loop is matched to the round that it heard', () => {
    const { tracks: [first, last], live, tools, setUp, play } = open((live) => {
      const { tracks } = many(33)(live)
      return { tracks: [tracks[0], tracks[32]] }
    }, { copies: 2 })
    if (!first || !last) throw new Error('two tracks are needed')
    setUp()
    const tempo = 240
    live.setTempo(tempo)
    let [round, before] = [0, Infinity]
    const loudEveryOtherRound: Sound = (beat) => tone(1000, round % 2 === 0 ? -10 : -40)(beat)
    const messages = play(Array.from({ length: 9 }, () => ({ from: 0, to: 4, tempo })), new Map([[first, loudEveryOtherRound], [last, loudEveryOtherRound]]), { meanwhile: (beat) => {
      if (beat < before) round++
      before = beat
      if (round === 2) tools[1]?.setSampleRate(96_000)
      if (round === 4) tools[1]?.setSampleRate(48_000)
    } })
    const isLoud = (track: Track) => new Map(takesOf(messages, track).map(({ pass, sound }) => [Number(pass), loudest(sound).level > -25]))
    const [ofFirst, ofLast] = [isLoud(first), isLoud(last)]
    expect(ofLast.size).toBeGreaterThan(3)
    expect([...ofLast].filter(([pass, loud]) => ofFirst.get(pass) !== loud)).toEqual([])
  })
  test('a set above 48 kHz is refused, and the user is told', () => {
    expect(open(many(2), { rate: 96_000 }).status()).toBe("Panner cannot hear a set at 96000 Hz. Set it to 44100 or 48000 in Live's Audio settings.")
  })
})
