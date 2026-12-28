// Builds what core is given, by sending it messages the way Live will. The tests never make core's types themselves.
import { inDb, places, rows } from '../src/core/make'
import { choose, look, receive, start, type Model } from '../src/core/model'
import { parse } from '../src/core/parse'
import type { Picture, Source } from '../src/core/types'

/** Energy at one of the 60 rows and one of the 33 positions, before pan. Position 0 is 50L, 16 is C, 32 is 50R. */
export type Dot = { readonly row: number; readonly step: number; readonly energy: number }

export type Knobs = {
  /** Which group these belong to. Left out, it goes by order: 'group 1' is the innermost. */
  readonly group?: string
  readonly pan?: number
  readonly faderDb?: number | '-inf'
  readonly on?: boolean
  readonly onAutomation?: 'none' | 'active' | 'overridden'
  readonly faderAutomation?: 'none' | 'active' | 'overridden'
  readonly panAutomation?: 'none' | 'active' | 'overridden'
}

/** A stretch of a bar, with the sliders as they were then. */
export type Stretch = { readonly dots: readonly Dot[]; readonly then?: readonly Knobs[] }

export type Take = {
  readonly id: string
  readonly kind?: Source['kind']
  readonly drawable?: Source['drawable']
  /** The sliders as they are now: its own, then its groups'. */
  readonly now?: readonly Knobs[]
  /** What was heard, by bar number. */
  readonly bars: Readonly<Record<number, readonly Stretch[]>>
}

export function soundMessage(dots: readonly Dot[]): number[] {
  const sound = Array.from({ length: 60 * 33 }, () => 0)
  for (const { row, step, energy } of dots) sound[row * 33 + step] = energy
  return sound
}

export const mixerMessage = (knobs: Omit<Knobs, 'group'> = {}) => ({
  on: true, faderDb: 0, pan: 0, onAutomation: 'none', faderAutomation: 'none', panAutomation: 'none', ...knobs,
})
const mixersMessage = ([own, ...groups]: readonly Knobs[]) => ({
  own: mixerMessage(own),
  groups: groups.map(({ group, ...knobs }, i) => ({ id: group ?? `group ${i + 1}`, mixer: mixerMessage(knobs) })),
})

export const measuredMessage = (id: string, bar: number, { dots, then = [{}] }: Stretch) => ({
  kind: 'measured', source: id, edit: 0, pass: 1, bar, from: (bar - 1) * 4, to: bar * 4,
  sound: soundMessage(dots), mixers: mixersMessage(then), soloed: [],
})

/** A track or a return as Live lists it. */
export const listed = (id: string, more: Partial<Pick<Source, 'kind' | 'label' | 'drawable'>> & { readonly groups?: readonly string[]; readonly feeds?: readonly string[] } = {}) =>
  ({ id, label: id, color: 0, kind: 'track', groups: [], feeds: [], drawable: 'yes', ...more })

/** Hands core messages one after another, checked first, the way they will arrive from Live. */
export function send(model: Model, messages: readonly unknown[]): Model {
  return messages.reduce((model: Model, raw) => {
    const message = parse(raw)
    if ('refused' in message) throw new Error(message.refused)
    return receive(model, message)
  }, model)
}

/** Core after hearing these takes. Every take has groups of its own, even if two takes give them the same name. */
export function hear(takes: readonly Take[]): Model {
  const all = takes.map(({ id, kind = 'track', drawable = 'yes', now = [{}], bars }) => {
    const mixersOf = ([own = {}, ...groups]: readonly Knobs[]) =>
      mixersMessage([own, ...groups.map((knobs, i) => ({ ...knobs, group: `${id}: ${knobs.group ?? `group ${i + 1}`}` }))])
    // Unless the take says so, it was heard in the groups it is in now, with every slider at rest.
    const atRest = now.map(({ group }) => (group === undefined ? {} : { group }))
    const heard = Object.entries(bars).map(([number, stretches]) => {
      // A bar in several stretches is split evenly.
      const beat = (stretch: number) => (Number(number) - 1) * 4 + (4 * stretch) / stretches.length
      return stretches.map(({ dots, then = atRest }, i) =>
        ({ ...measuredMessage(id, Number(number), { dots }), mixers: mixersOf(then), from: beat(i), to: beat(i + 1) }))
    })
    return { id, kind, drawable, now: mixersOf(now), heard }
  })
  const groups = [...new Set(all.flatMap(({ now, heard }) => [now, ...heard.flat().map(({ mixers }) => mixers)]).flatMap(({ groups }) => groups.map(({ id }) => id)))]
  /** The list of sources, with one of them in the groups that it was heard in. */
  const sources = (moved = '', then: readonly string[] = []) => ({
    kind: 'sources', groups: groups.map((id) => ({ id, label: id, color: 0 })),
    list: all.map(({ id, kind, drawable, now }) => ({ ...listed(id), kind, drawable, groups: id === moved ? then : now.groups.map((group) => group.id) })),
  })
  return send(start(), [
    { kind: 'clock', now: 0 },
    { kind: 'song', end: 400, beatsPerBar: 4, tempo: 120 },
    ...all.flatMap(({ id, now }) => [{ id, mixer: now.own }, ...now.groups].map(({ id, mixer }) => ({ kind: 'mixer moved', of: id, mixer }))),
    ...all.flatMap(({ id, heard }) => heard.flatMap((bar) => [sources(id, bar[0]?.mixers.groups.map((group) => group.id)), ...bar])),
    sources(),
  ])
}

/** The song has stopped, and every slider has been still for long enough. */
export const atRest = (model: Model): Model => send(model, [{ kind: 'playback', playing: false, at: 0 }, { kind: 'clock', now: 1e12 }])

/** The same model, with the loop brace around these bars and Loop chosen. */
export const looping = (model: Model, from: number, to = from): Model =>
  choose(send(model, [{ kind: 'loop brace', from: (from - 1) * 4, to: to * 4 }]), { kind: 'loop' })

/** The average that core shows for these bars, at rest. */
export const loop = (model: Model, from: number, to = from): Picture => look(looping(atRest(model), from, to))

/** The picture of these takes, over a range of bars. */
export const picture = (takes: readonly Take[], from: number, to = from): Picture => loop(hear(takes), from, to)

/** Every spot that is not silent, as "row 8, place 50" with its level in dB below the loudest spot. */
export function lit(shown: Pick<Picture, 'at'>): Map<string, number> {
  const found = new Map<string, number>()
  for (const row of rows) {
    for (const place of places) {
      const spot = shown.at(place, row)
      if (spot.state === 'nothing heard yet') throw new Error('nothing heard yet')
      if (spot.state === 'heard') found.set(`row ${row}, place ${place}`, inDb(spot.level))
    }
  }
  return found
}

/** The spots where two pictures differ by more than a ten-thousandth of a decibel. An empty list means they are the same. */
export function differences(one: Map<string, number>, other: Map<string, number>): string[] {
  return [...new Set([...one.keys(), ...other.keys()])]
    .filter((spot) => !(Math.abs((one.get(spot) ?? -Infinity) - (other.get(spot) ?? -Infinity)) < 1e-4))
    .map((spot) => `${spot}: ${one.get(spot) ?? 'silent'} and ${other.get(spot) ?? 'silent'}`)
}
