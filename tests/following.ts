// Runs `live` against the pretend Live, keeps what it sends, and checks after every test what must always hold.
import { afterEach, expect } from 'vitest'
import { choose, look, receive, start } from '../src/core/model'
import { parse } from '../src/core/parse'
import type { FromLive, Section } from '../src/core/types'
import { follow } from '../src/live/follow'
import { pretendLive, type Manners, type PretendLive, type Track } from './pretend-live'

/** Every test runs with both. The random test tries every mix of them. */
export const manners = [
  { first: 'at once', undone: 'same number', trimsTellTheTrack: false, tool: 'on its track' },
  { first: 'later', undone: 'new number', trimsTellTheTrack: true, tool: 'in racks' },
] as const satisfies readonly Manners[]

type Sent = { readonly at: number; readonly raw: unknown; readonly message: FromLive }
/** A quarter of a second, and a little to spare. */
const soon = 300
/** "About 20", for the pieces of work and for the messages in a second. */
export const about20 = 25

const kindOf = ({ message }: Sent) => message.kind
/** What a message is about: one track, one send, or the only thing of its kind. */
function about({ message }: Sent): string {
  switch (message.kind) {
    case 'edited': return `edited ${message.source}`
    case 'mixer moved': return `mixer moved ${message.of}`
    case 'send changed': return `send changed ${message.from} ${message.to}`
    default: return message.kind
  }
}
/** The tracks, returns and groups that a message names, apart from the list itself. */
function names({ message }: Sent): string[] {
  switch (message.kind) {
    case 'edited': return [message.source]
    case 'mixer moved': return [message.of]
    case 'send changed': return [message.from, message.to]
    case 'selected': return message.source === 'none' ? [] : [message.source]
    default: return []
  }
}
const listedIn = ({ message }: Sent) => (message.kind === 'sources' ? [...message.list, ...message.groups].map(({ id }): string => id) : [])

/** Nothing here may ever go wrong, whatever the user did. */
function checkAlways(live: PretendLive, sent: readonly Sent[], refused: readonly string[]) {
  expect(live.problems, 'what Live does not allow').toEqual([])
  expect(refused, 'what core refuses').toEqual([])
  expect(live.busiest(), 'the most that was read and watched in one piece of work').toBeLessThanOrEqual(about20)

  const lists = sent.flatMap((one, i) => (kindOf(one) === 'sources' ? [{ i, ids: listedIn(one) }] : []))
  const last = new Map<string, Sent>()
  const edits = new Map<string, number>()
  const wrong: string[] = []
  const startEnds = sent.findIndex((one) => kindOf(one) === 'playback')
  sent.forEach((one, i) => {
    const what = about(one)
    const { message, raw, at } = one
    // Sent just before a new list is fine too: core keeps it.
    const near = [lists.filter((list) => list.i < i).at(-1), lists.find((list) => list.i > i)].flatMap((list) => list?.ids ?? [])
    for (const name of names(one)) if (!near.includes(name)) wrong.push(`${what}, but ${name} is not listed`)
    if (message.kind === 'clock') {
      if (message.now !== at) wrong.push(`a clock says ${message.now} at ${at}`)
      return
    }
    if (message.kind === 'mixer moved' && i > startEnds && sent[i - 1]?.message.kind !== 'clock') wrong.push(`${what} without a clock right before it`)
    if (message.kind === 'edited') {
      if (message.edit <= (edits.get(message.source) ?? -1)) wrong.push(`${what}: number ${message.edit} did not go up`)
      edits.set(message.source, message.edit)
    } else if (message.kind !== 'send changed') {
      const again = JSON.stringify(raw) === JSON.stringify(last.get(what)?.raw)
      if (again && !names(one).some(live.wasDeleted)) wrong.push(`${what} was sent again, and nothing had changed`)
      last.set(what, one)
    }
    if (message.kind === 'sources') {
      // What leaves the list is new when it comes back.
      const left = (lists.filter((list) => list.i < i).at(-1)?.ids ?? []).filter((id) => !listedIn(one).includes(id))
      for (const id of left) edits.delete(id)
      for (const [key, before] of last) if (names(before).some((id) => left.includes(id))) last.delete(key)
    }
  })
  expect(wrong).toEqual([])

  const clocks = sent.filter((one) => kindOf(one) === 'clock').map(({ at }) => at)
  const gaps = clocks.map((at, i) => (clocks[i + 1] ?? live.now()) - at)
  expect(Math.max(...gaps), 'the longest time without a clock').toBeLessThanOrEqual(1100)

  const times = new Map<string, number[]>()
  for (const one of sent) if (kindOf(one) !== 'clock') times.set(about(one), [...times.get(about(one)) ?? [], one.at])
  const tooOften = [...times].filter(([, all]) => all.some((at, i) => (all[i + about20] ?? Infinity) - at < 1000)).map(([what]) => what)
  expect(tooOften, 'sent far more than 20 times in a second').toEqual([])
}

type World = { readonly close: () => void }
const worlds = new Set<World>()
afterEach(() => {
  for (const world of worlds) world.close()
})

/** Makes a set, lets `live` look at it, and waits until that is done. `meanwhile` happens while it is still looking. */
export function open<Set extends object>(how: Manners, build: (live: PretendLive) => Set, meanwhile: (live: PretendLive, set: Set) => void = () => undefined) {
  const live = pretendLive(how)
  const set = build(live)
  const sent: Sent[] = []
  const refused: string[] = []
  let model = start()
  let askedBefore: number | undefined
  const following = follow(live.door, (message) => {
    askedBefore ??= live.asked()
    // A message is plain numbers, text, true or false, and lists, so this keeps all of it.
    const raw: unknown = JSON.parse(JSON.stringify(message))
    const parsed = parse(raw)
    if ('refused' in parsed) refused.push(`${JSON.stringify(raw).slice(0, 200)}: ${parsed.refused}`)
    else {
      sent.push({ at: live.now(), raw, message: parsed })
      model = receive(model, parsed)
    }
  })
  meanwhile(live, set)
  const looked = () => sent.some((one) => kindOf(one) === 'playback')
  for (let i = 0; i < 600 && !looked(); i += 1) live.wait(100)
  expect(refused, 'what core refuses').toEqual([])
  if (!looked()) throw new Error(`The first look never ended. After a minute this was sent: ${sent.map(kindOf).join(', ')}`)

  let seen = sent.length
  /** Everything since the last time this was asked, apart from clocks. */
  const news = (): readonly Sent[] => {
    const from = seen
    seen = sent.length
    return sent.slice(from).filter((one) => kindOf(one) !== 'clock')
  }
  const atStart = [...sent]
  live.wait(1000)
  expect(news(), 'nothing more comes after the first look').toEqual([])

  const world = {
    ...set, live, following, sent, atStart, news,
    /** How much had been read and watched when the first message was sent. */
    askedBeforeSending: askedBefore ?? 0,
    /** Does something, and gives back what comes of it. After a quarter of a second it has to be quiet again. */
    after: (action: () => void): readonly Sent[] => {
      news()
      action()
      live.wait(soon)
      const got = news()
      live.wait(1700)
      expect(news().map(({ raw }) => raw), 'nothing more comes later').toEqual([])
      return got
    },
    /** Hands core messages of the test's own, such as what was measured. */
    toCore: (messages: readonly unknown[]) => {
      for (const raw of messages) {
        const parsed = parse(raw)
        if ('refused' in parsed) throw new Error(parsed.refused)
        model = receive(model, parsed)
      }
    },
    picture: (kind: Section['kind'] = 'whole song') => look(choose(model, { kind })),
    /** For a test after which nothing more has to hold. */
    leave: () => { worlds.delete(world) },
    /** Waits until anything late has come, checks everything that must always hold, and stops. */
    close: () => {
      worlds.delete(world)
      live.wait(3000)
      news()
      live.wait(6000)
      if (!live.song().playing) expect(news().map(({ raw }) => raw), 'nothing comes while nothing happens').toEqual([])
      checkAlways(live, sent, refused)
    },
  }
  worlds.add(world)
  return world
}

/** The messages themselves, as they were sent. */
export const raws = (got: readonly Sent[]) => got.map(({ raw }) => raw)
export const only = (got: readonly Sent[], kind: FromLive['kind']) => got.filter((one) => kindOf(one) === kind)
/** Which kinds of messages there are, each once. */
export const kinds = (got: readonly Sent[]) => [...new Set(got.map(kindOf))].sort()

/** Every bar that was named as edited, for each track, return or group. */
export function edits(got: readonly Sent[]): Record<string, readonly number[] | 'all'> {
  const all: Record<string, readonly number[] | 'all'> = {}
  for (const { message } of got) {
    if (message.kind !== 'edited') continue
    const before = all[message.source] ?? []
    all[message.source] = before === 'all' || message.bars === 'all' ? 'all' : [...new Set([...before, ...message.bars])].sort((a, b) => a - b)
  }
  return all
}

/** The last state of the sliders of something, as it was sent. */
export function mixerIn(got: readonly Sent[], { id }: Track): unknown {
  const raw = got.filter(({ message }) => message.kind === 'mixer moved' && message.of === id).at(-1)?.raw
  return typeof raw === 'object' && raw !== null ? Reflect.get(raw, 'mixer') : 'not sent'
}

type Listed = { readonly groups?: readonly Track[]; readonly feeds?: readonly Track[]; readonly drawable?: 'split pan' | 'goes to another track' }
const byId = (one: { readonly id: string }, other: { readonly id: string }) => Number(one.id) - Number(other.id)
/** A track or return as it should be listed. */
export const entry = (track: Track, { groups = [], feeds = [], drawable }: Listed = {}) => ({
  id: track.id, label: track.name, color: track.color, kind: track.kind, groups: groups.map(({ id }) => id), feeds: [...feeds].sort(byId).map(({ id }) => id), drawable: drawable ?? 'yes',
})
/** The whole list as it should be. The order of the returns that something feeds, and that of the groups, mean nothing. */
export const listOf = (list: readonly ReturnType<typeof entry>[], groups: readonly Track[] = []) =>
  ({ list, groups: [...groups].sort(byId).map(({ id, name, color }) => ({ id, label: name, color })) })
/** The last list that was sent. */
export function listIn(got: readonly Sent[]): unknown {
  const message = only(got, 'sources').at(-1)?.message
  if (message?.kind !== 'sources') return 'not sent'
  return {
    list: message.list.map((source) => ({ ...source, feeds: [...source.feeds].sort((a, b) => Number(a) - Number(b)) })),
    groups: [...message.groups].sort(byId),
  }
}
