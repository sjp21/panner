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

type Setting = { readonly copies?: number; readonly manners?: Manners; readonly rate?: number; readonly readingTakes?: number; readonly othersAnswerLate?: boolean }
function open<Set extends object>(build: (live: PretendLive) => Set, { copies: count = 1, manners = {}, rate = 48_000, readingTakes = 0, othersAnswerLate = false }: Setting = {}) {
  const live = pretendLive(manners)
  const set = build(live)
  const doors = [live, ...Array.from({ length: count - 1 }, live.addCopy)]
  const audio = doors.map((_, i) => ({ name: `${i + 1}-listening`, ...pretendTables() }))
  const lastAnswers = new Map<string, readonly number[]>()
  const tablesOf = (copy: string) => {
    const found = audio.find(({ name }) => name === copy)
    if (!found) throw new Error(`there is no copy ${copy}`)
    return {
      ...found.tables,
      read: (...[table, ...where]: Parameters<typeof found.tables.read>) => {
        if (table === 'tEnergy') live.work(readingTakes)
        const answer = found.tables.read(table, ...where)
        if (table !== 'tNow' || !othersAnswerLate || copy === '1-listening') return answer
        const question = `${copy} ${where.join()}`
        const answeredBefore = lastAnswers.get(question)
        lastAnswers.set(question, answer)
        return answeredBefore ?? answer
      },
    }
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
    report: () => inCharge().report(),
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
      let next = live.door.now()
      playInto(heard, played, { soundIsLate }, (beat) => {
        live.wait(Math.max(0, next - live.door.now()))
        const beatsLate = ((live.door.now() - next) * live.song().tempo) / 60_000
        next += 100
        if (beat === undefined) {
          if (live.song().playing) live.stop()
        } else {
          if (!live.song().playing) live.play()
          if (Math.abs(live.song().position - beatsLate - beat) > 0.01) live.clickAt(beat)
          meanwhile(beat)
        }
      })
      live.wait(3000 + 100 * readingTakes)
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
function fullBarsOf(messages: readonly FromLive[], track: Track) {
  const bars = new Map<string, ReturnType<typeof takesOf>>()
  for (const take of takesOf(messages, track)) bars.set(`${take.pass} ${take.bar}`, [...bars.get(`${take.pass} ${take.bar}`) ?? [], take])
  return [...bars.values()].flatMap((takes) => {
    const [first] = takes
    if (!first || first.from !== (first.bar - 1) * 4 || takes[takes.length - 1]?.to !== first.bar * 4) return []
    if (takes.some(({ from, edit }, i) => edit !== first.edit || (i > 0 && from !== takes[i - 1]?.to))) return []
    return [{ ...first, takes, sound: rows.map((_, row) => steps.map((_, step) => takes.reduce((sum, { sound }) => sum + (sound[row]?.[step] ?? 0), 0))) }]
  })
}
const quarters = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => [from + i, from + i + 1])
const spans = (takes: ReturnType<typeof takesOf>) => takes.map(({ from, to }) => [from, to])
const faderOf = ({ mixers: { own } }: ReturnType<typeof takesOf>[number]) => Math.round(10 * Math.log10(own.fader))
const loudest = (sound: readonly (readonly number[])[]) => {
  const all = sound.flat()
  const at = all.indexOf(Math.max(...all))
  return { row: Math.floor(at / 33), position: at % 33, level: 10 * Math.log10(all.reduce((sum, energy) => sum + energy, 0)) }
}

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
  test.each([20, 50])('no bar is lost when Live tells a position that is up to %s ms old', (positionIsOldByUpTo) => {
    const { lead, live, setUp, play, status } = open((live) => ({ lead: live.addTrack({ name: 'Lead' }) }), { manners: { positionIsOldByUpTo } })
    live.setTempo(113)
    setUp()
    const messages = play([{ from: 0, to: 64, tempo: 113 }], new Map([[lead, () => [0, 0]]]))
    expect(fullBarsOf(messages, lead)).toHaveLength(16)
    expect(status()).toMatch(/ 16 full bars heard\.$/)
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

describe('a set that is too much for the computer', () => {
  const nothing: Sound = () => [0, 0]
  function playedBy(count: number, played: readonly Played[], readingTakes = 40) {
    const { tracks, group, tools, setUp, play, status } = open((live) => {
      const tracks = Array.from({ length: count }, (_, i) => live.addTrack({ name: `Track ${i + 1}` }))
      return { tracks, group: live.makeGroup('Group', tracks) }
    }, { readingTakes })
    setUp()
    const all = [...tracks, group]
    let mostBehind = 0
    const messages = play(played, new Map(all.map((track) => [track, nothing])), { meanwhile: (beat) => {
      const lastSent = tools[0]?.playthrough().filter((line) => line.includes('"group measured"')).pop() ?? '"to":0'
      mostBehind = Math.max(mostBehind, beat - Number(/"to":([\d.]+)/.exec(lastSent)?.[1]))
    } })
    const cuts = all.map((track) => takesOf(messages, track).map(({ from, to }) => `${from} to ${to}`))
    return { cuts, lengths: takesOf(messages, group).map(({ from, to }) => to - from), mostBehind, bars: fullBarsOf(messages, group).map(({ bar }) => bar), status }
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
    expect(status()).toMatch(/ \d+ full bars heard, some only in halves of a bar to keep up, \d left out to keep up\.$/)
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
    expect(status()).toMatch(/, some only as a whole to keep up, \d+ left out to keep up\.$/)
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
  test('a copy whose pieces are seen one look later is still matched, in short quarters of a bar too', () => {
    const { tracks, live, setUp, play } = open((live) => ({ tracks: Array.from({ length: 33 }, (_, i) => live.addTrack({ name: `Track ${i + 1}x` })) }), { copies: 2, othersAnswerLate: true })
    live.setSignature(2, 4)
    live.setTempo(160)
    setUp()
    const [first, last] = [tracks[0], tracks[32]]
    if (!first || !last) throw new Error('there are 33 tracks')
    const messages = play([{ from: 0, to: 12, tempo: 160 }], new Map([[first, tone(1000)], [last, tone(1000)]]))
    expect(spans(takesOf(messages, first))).toHaveLength(24)
    expect(spans(takesOf(messages, last))).toEqual(spans(takesOf(messages, first)))
  })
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
  test.each([4, 1])('a copy that joins during a loop of %s beats is matched to the round that it heard', (to) => {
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
  test('a set above 48 kHz is refused, and the user is told', () => {
    expect(open(many(2), { rate: 96_000 }).status()).toBe("Panner cannot hear a set at 96000 Hz. Set it to 44100 or 48000 in Live's Audio settings.")
  })
})
