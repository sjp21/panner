import {
  fromDb, bar, beat, edit, energy, gain, groupId, liveColor, moment, OutOfRange, panSetting, pass, rows, sourceId, steps,
} from '../units'
import { rawSound, rawSoundFrom } from '../mixer'
import type { Beat, Gain, GroupId, SourceId } from '../units'
import type { FromLive, Group, Mixer, Mixers, RawSound, Source } from '../shapes'
import type { Refused } from './types'

export type { Refused } from './types'

// The layout is temporary, until the Post FX device settles it: INTERFACE.md, "Messages for now".

type Read<T> = (value: unknown, name: string) => T
type Fields = <T>(key: string, read: Read<T>) => T

const kinds = [
  'measured', 'group measured', 'edited', 'mixer moved', 'sources', 'send changed', 'playback', 'selected', 'clock',
  'song', 'loop brace', 'solo', 'listening', 'help', 'checking', 'session clips',
] as const

const refuse = (reason: string): never => {
  throw new OutOfRange(reason)
}

/** Puts the name of the field in front of the reason, as in "pan should be from -50 to 50, not 51". */
function named<T>(name: string, make: () => T): T {
  try {
    return make()
  } catch (error) {
    if (error instanceof OutOfRange) throw new OutOfRange(`${name} ${error.message}`)
    throw error
  }
}

const number = <T>(make: (n: number) => T): Read<T> => (value, name) =>
  typeof value === 'number' ? named(name, () => make(value)) : refuse(`${name} should be a number`)
const id = <T>(make: (text: string) => T): Read<T> => (value, name) =>
  typeof value === 'string' ? named(name, () => make(value)) : refuse(`${name} should be a name`)
const text: Read<string> = (value, name) => (typeof value === 'string' ? value : refuse(`${name} should be text`))
const yesOrNo: Read<boolean> = (value, name) => (typeof value === 'boolean' ? value : refuse(`${name} should be true or false`))
const oneOf = <T extends string>(options: readonly T[]): Read<T> => (value, name) =>
  options.find((option) => option === value) ?? refuse(`${name} should be one of: ${options.join(', ')}`)
const list = <T>(read: Read<T>): Read<readonly T[]> => (value, name) =>
  Array.isArray(value) ? Array.from(value, (item: unknown, i) => read(item, `${name} ${i + 1}`)) : refuse(`${name} should be a list`)
const object = <T>(read: (get: Fields) => T): Read<T> => (value, name) =>
  typeof value === 'object' && value !== null ? read((key, field) => field(Reflect.get(value, key), key)) : refuse(`${name} should be an object`)

/** A track, return or group. Which one it is, only the list of sources can say. */
const anyId = id<SourceId | GroupId>(sourceId)

// Live's own formula for its fader, 40 * (number - 0.85), gives 6.000000000000001 at the very top. Rounding to
// seven digits makes that 6 again.
const fader: Read<Gain> = (value, name) =>
  value === '-inf' ? gain(0) : number((db) => (db > -Infinity && Math.fround(db) <= 6 ? fromDb(db) : refuse(`should be 6 or less, not ${db}`)))(value, name)

const automation = oneOf(['none', 'active', 'overridden'])
const mixer = object((get): Mixer => ({
  on: get('on', yesOrNo),
  fader: get('faderDb', fader),
  pan: get('pan', number(panSetting)),
  onAutomation: get('onAutomation', automation),
  faderAutomation: get('faderAutomation', automation),
  panAutomation: get('panAutomation', automation),
}))
const mixers = object((get): Mixers => {
  const groups = get('groups', list(object((get) => ({ id: get('id', id(groupId)), mixer: get('mixer', mixer) }))))
  if (new Set(groups.map(({ id }) => id)).size < groups.length) refuse('groups should name each group once')
  return { own: get('own', mixer), groups }
})

/** Far beyond anything Live can send. Without a limit, a number could be fine here and turn into Infinity once core adds or divides it. */
const atMost = <T>(limit: number, make: (n: number) => T) => (n: number): T => {
  const made = make(n)
  return n > limit ? refuse(`should be at most ${limit}, not ${n}`) : made
}
const mostEnergy = 1e30
const energies = list(number(atMost(mostEnergy, energy)))
const time = number(atMost(1e9, beat))
const sound: Read<RawSound> = (value, name) => {
  const wanted = rows.length * steps.length
  if (Array.isArray(value) && value.length !== wanted) return refuse(`${name} should have ${wanted} numbers, not ${value.length}`)
  // Going through them one by one takes ten times as long, and is only needed to say which one is wrong.
  return (Array.isArray(value) ? rawSoundFrom(value, mostEnergy) : undefined) ?? rawSound(energies(value, name))
}

/** Without limits, how long something lasts could turn into 0 or Infinity. */
function tempo(n: number): number {
  if (!(n > 0 && n < Infinity)) return refuse(`should be more than 0, not ${n}`)
  return n >= 0.01 && n <= 100_000 ? n : refuse(`should be from 0.01 to 100000, not ${n}`)
}

function stretch(get: Fields): { readonly from: Beat; readonly to: Beat } {
  const from = get('from', time)
  const to = get('to', time)
  return to > from ? { from, to } : refuse('to should come after from')
}

function heard(get: Fields) {
  const withSessionClips = get('withSessionClips', (value, name) => (value === undefined ? value : yesOrNo(value, name)))
  return {
    edit: get('edit', number(edit)), pass: get('pass', number(pass)), bar: get('bar', number(atMost(1e9, bar))), ...stretch(get),
    sound: get('sound', sound), mixers: get('mixers', mixers), soloed: get('soloed', list(anyId)), beganBeforeChange: get('beganBeforeChange', yesOrNo), ...(withSessionClips !== undefined && { withSessionClips }),
  }
}

const group = object((get): Group => ({ id: get('id', id(groupId)), label: get('label', text), color: get('color', number(liveColor)) }))
const source = object((get): Source => ({
  id: get('id', id(sourceId)),
  label: get('label', text),
  color: get('color', number(liveColor)),
  kind: get('kind', oneOf(['track', 'return'])),
  groups: get('groups', list(id(groupId))),
  feeds: get('feeds', list(id(sourceId))),
  listensTo: get('listensTo', (value, name) => (value === undefined || value === 'none' ? 'none' : value === 'everything' ? value : anyId(value, name))),
  drawable: get('drawable', oneOf(['yes', 'split pan', 'goes to another track'])),
}))

/** Something listed twice would count twice, and something missing would be left out without a word. */
function checkSources(list: readonly Source[], groups: readonly Group[]): void {
  const seen = new Set<string>()
  for (const { id } of [...list, ...groups]) {
    if (seen.has(id)) refuse(`${id} is listed twice`)
    seen.add(id)
  }
  // Live's groups sit inside each other in one way only, so what is around a group is the same for all its tracks.
  const around = new Map<GroupId, string>()
  for (const source of list) {
    if (new Set(source.groups).size < source.groups.length) refuse(`${source.id} is in the same group twice`)
    for (const id of source.groups) {
      if (!groups.some((group) => group.id === id)) refuse(`${source.id} is in group ${id}, which is not listed`)
    }
    source.groups.forEach((id, i) => {
      const outside = JSON.stringify(source.groups.slice(i + 1))
      if ((around.get(id) ?? outside) !== outside) refuse(`group ${id} sits inside different groups for different tracks`)
      around.set(id, outside)
    })
    for (const id of source.feeds) {
      if (!list.some((other) => other.id === id && other.kind === 'return')) refuse(`${source.id} feeds ${id}, which is not a listed return`)
    }
  }
}

const message = object((get): FromLive => {
  const kind = get('kind', oneOf(kinds))
  switch (kind) {
    case 'measured':
      return { kind, source: get('source', id(sourceId)), ...heard(get) }
    case 'group measured':
      return { kind, group: get('group', id(groupId)), ...heard(get) }
    case 'edited':
      return {
        kind, source: get('source', anyId), edit: get('edit', number(edit)),
        bars: get('bars', (value, name) => (value === 'all' ? value : list(number(bar))(value, name))),
      }
    case 'mixer moved':
      return { kind, of: get('of', anyId), mixer: get('mixer', mixer) }
    case 'sources': {
      const all = get('list', list(source))
      const groups = get('groups', list(group))
      checkSources(all, groups)
      return { kind, list: all, groups }
    }
    case 'send changed':
      return { kind, from: get('from', anyId), to: get('to', id(sourceId)), automation: get('automation', automation) }
    case 'playback':
      return { kind, playing: get('playing', yesOrNo), at: get('at', time) }
    case 'selected':
      return { kind, source: get('source', (value, name) => (value === 'none' ? value : anyId(value, name))) }
    case 'solo': {
      const isElsewhere = get('isElsewhere', (value, name) => (value === undefined ? value : yesOrNo(value, name)))
      return { kind, soloed: get('soloed', list(anyId)), ...(isElsewhere !== undefined && { isElsewhere }) }
    }
    case 'listening': {
      const sitsOn = get('sitsOn', (value, name) => (value === undefined ? value : anyId(value, name)))
      return { kind, to: get('to', list(anyId)), ...(sitsOn !== undefined && { sitsOn }) }
    }
    case 'help':
      return { kind, words: get('words', text) }
    case 'checking':
      return { kind, isDone: get('isDone', yesOrNo) }
    case 'session clips':
      return { kind, arePlaying: get('arePlaying', yesOrNo) }
    case 'clock':
      return { kind, now: get('now', number(moment)) }
    case 'song':
      return {
        kind, end: get('end', time),
        beatsPerBar: get('beatsPerBar', number((n) => (n >= 0.01 && n <= 1000 ? n : refuse(`should be from 0.01 to 1000, not ${n}`)))),
        tempo: get('tempo', number(tempo)),
      }
    case 'loop brace':
      return { kind, ...stretch(get) }
  }
})

/** Checks a message from Live and gives it core's types, or refuses it and says why. */
export function parse(raw: unknown): FromLive | Refused {
  try {
    return message(raw, 'message')
  } catch (error) {
    if (error instanceof OutOfRange) return { refused: error.message }
    throw error
  }
}
