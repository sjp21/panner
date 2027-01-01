import { expect } from 'vitest'
import { toolFor, type PictureWindow } from '../src/live/without-max'
import { messagesIn, textIn } from '../tools/playthrough.mjs'
import { playInto, pretendTables, type Played, type Sound } from './pretend-audio'
import { pretendWindow } from './pretend-window'
import { pretendLive, type Manners, type PretendLive, type Track } from './pretend-live'

const inputsPerCopy = 32
export const tone = (hertz: number, level = -12): Sound => (beat) => {
  const value = 10 ** (level / 20) * Math.sin(Math.PI * hertz * beat)
  return [value, value]
}
export const many = (count: number) => (live: PretendLive) => ({ tracks: Array.from({ length: count }, (_, i) => live.addTrack({ name: `Track ${i + 1}` })) })

function soundsWhileSilenced(message: unknown): boolean {
  if (typeof message !== 'object' || message === null || !('sound' in message && 'mixers' in message && 'soloed' in message)) return false
  const [own, soloed] = ['source' in message ? message.source : 'group' in message && message.group, Array.isArray(message.soloed) ? message.soloed.map(String) : []]
  const off = [...JSON.stringify(message.mixers).matchAll(/(?:"own"|"id":"(\w+)","mixer"):{"on":false/g)].map(([, group]) => group ?? String(own))
  return off.some((id) => !soloed.includes(id)) && Array.isArray(message.sound) && message.sound.some((energy) => energy !== 0)
}

export type Setting = { readonly copies?: number; readonly manners?: Manners; readonly rate?: number; readonly readingTakes?: number; readonly othersAnswerLate?: boolean; readonly window?: PictureWindow }
export function openSet<Set extends object>(build: (live: PretendLive) => Set, { copies: count = 1, manners = {}, rate = 48_000, readingTakes = 0, othersAnswerLate = false, window = pretendWindow().window }: Setting = {}) {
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
      name: `${i + 1}-listening`, choose, tablesOf, window,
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
      for (let i = 0; i < 20 && !/^Hears all/.test(inCharge().screen()[3] ?? ''); i++) live.wait(2000)
    },
    remove: (copy: number) => {
      tools[copy]?.stop()
      gone.add(copy)
    },
    play: (played: readonly Played[], sounds: ReadonlyMap<Track, Sound>, { late, meanwhile = () => undefined }: { readonly late?: ReadonlyMap<Track, number>; readonly meanwhile?: (beat: number) => void } = {}) => {
      const listens = live.listensTo()
      const heard = [...sounds].flatMap(([track, sound]) => listens.flatMap((what, i) => {
        const buffers = audio[Math.floor(i / inputsPerCopy)]?.buffers
        return what === `${track.name}, Post FX` && buffers ? [{ buffers, input: i % inputsPerCopy, sound, late: late?.get(track) ?? 0 }] : []
      }))
      expect(heard.length, 'inputs with sound').toBe(sounds.size)
      live.wait(500)
      live.clickAt(played[0]?.from ?? 0)
      live.play()
      let next = live.door.now()
      playInto(heard, played, {}, (beat) => {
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
      expect(live.problems, 'what Live does not allow').toEqual([])
      expect(live.busiest(), 'the most that was read and watched in one piece of work').toBeLessThanOrEqual(25)
      const messages = messagesIn(inCharge().playthrough().map(textIn))
      expect(messages.filter(soundsWhileSilenced), 'sound of something that Live keeps silent, because it or a group around it is off and not soloed').toEqual([])
      return messages
    },
  }
}

export type Take = { readonly pass: number; readonly bar: number; readonly from: number; readonly to: number; readonly edit: number; readonly sound: readonly (readonly number[])[] }
export function fullBars<One extends Take>(all: readonly One[]) {
  const bars = new Map<string, One[]>()
  for (const take of all) bars.set(`${take.pass} ${take.bar}`, [...bars.get(`${take.pass} ${take.bar}`) ?? [], take])
  return [...bars.values()].flatMap((takes) => {
    const [first] = takes
    if (!first || first.from !== (first.bar - 1) * 4 || takes[takes.length - 1]?.to !== first.bar * 4) return []
    if (takes.some(({ from, edit }, i) => edit !== first.edit || (i > 0 && from !== takes[i - 1]?.to))) return []
    return [{ ...first, takes, sound: first.sound.map((row, i) => row.map((_, step) => takes.reduce((sum, { sound }) => sum + (sound[i]?.[step] ?? 0), 0))) }]
  })
}
export const quarters = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => [from + i, from + i + 1])
export const spans = (takes: readonly { readonly from: number; readonly to: number }[]) => takes.map(({ from, to }) => [from, to])
export const loudest = (sound: readonly (readonly number[])[]) => {
  const all = sound.flat()
  const at = all.indexOf(Math.max(...all))
  return { row: Math.floor(at / 33), position: at % 33, level: 10 * Math.log10(all.reduce((sum, energy) => sum + energy, 0)) }
}

const within = (of: unknown, name: string): unknown => (typeof of === 'object' && of !== null ? Object.entries(of).find(([key]) => key === name)?.[1] : undefined)
const listIn = (of: unknown): readonly unknown[] => (Array.isArray(of) ? of : [])
export function takesOf(messages: readonly unknown[], { id }: Track) {
  return messages.flatMap((message) => {
    const sound = listIn(within(message, 'sound')).map(Number)
    if (sound.length === 0 || (within(message, 'source') ?? within(message, 'group')) !== id) return []
    const number = (name: string) => Number(within(message, name))
    const own = within(within(message, 'mixers'), 'own')
    return [{
      pass: number('pass'), bar: number('bar'), from: number('from'), to: number('to'), edit: number('edit'),
      sound: Array.from({ length: 60 }, (_, row) => sound.slice(row * 33, (row + 1) * 33)),
      mixer: { on: within(own, 'on'), faderDb: Number(within(own, 'faderDb')), pan: Number(within(own, 'pan')) },
      groups: listIn(within(within(message, 'mixers'), 'groups')).map((group) => within(group, 'id')),
      soloed: listIn(within(message, 'soloed')),
    }]
  })
}
