// Builds what core is given, by sending it messages the way Live will. The tests never make core's types themselves.
import { bar, inDb, places, rows } from '../src/core/make'
import type { Listened, Mixdown } from '../src/core/mixdown'
import { mixdown } from '../src/core/mixdown'
import { parse } from '../src/core/parse'
import type { Bar, Mixers, Piece, Source } from '../src/core/types'

/** Energy at one of the 60 rows and one of the 33 positions, before pan. Position 0 is 50L, 16 is C, 32 is 50R. */
export type Dot = { readonly row: number; readonly step: number; readonly energy: number }

export type Knobs = {
  /** Which group these belong to. Left out, it goes by order: 'group 1' is the innermost. */
  readonly group?: string
  readonly pan?: number
  readonly faderDb?: number | '-inf'
  readonly on?: boolean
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

function soundMessage(dots: readonly Dot[]): number[] {
  const sound = Array.from({ length: 60 * 33 }, () => 0)
  for (const { row, step, energy } of dots) sound[row * 33 + step] = energy
  return sound
}

export const mixerMessage = (knobs: Omit<Knobs, 'group'> = {}) => ({
  on: true, faderDb: 0, pan: 0, faderAutomation: 'none', panAutomation: 'none', ...knobs,
})
const mixersMessage = ([own, ...groups]: readonly Knobs[]) => ({
  own: mixerMessage(own),
  groups: groups.map(({ group, ...knobs }, i) => ({ id: group ?? `group ${i + 1}`, mixer: mixerMessage(knobs) })),
})

export const measuredMessage = (id: string, bar: number, { dots, then = [{}] }: Stretch) => ({
  kind: 'measured', source: id, edit: 0, pass: 1, bar, from: (bar - 1) * 4, to: bar * 4,
  sound: soundMessage(dots), mixers: mixersMessage(then), soloed: [],
})

function measured(id: string, bar: number, stretch: Stretch): { readonly bar: Bar; readonly piece: Piece } {
  const answer = parse(measuredMessage(id, bar, stretch))
  if (!('kind' in answer) || answer.kind !== 'measured') throw new Error(JSON.stringify(answer))
  return { bar: answer.bar, piece: { sound: answer.sound, mixers: answer.mixers } }
}

const mixers = (knobs: readonly Knobs[]): Mixers => measured('any', 1, { dots: [], then: knobs }).piece.mixers

function source({ id, kind = 'track', drawable = 'yes' }: Take): Source {
  const answer = parse({ kind: 'sources', groups: [], list: [{ id, label: id, color: 0, kind, drawable, groups: [], feeds: [] }] })
  if (!('kind' in answer) || answer.kind !== 'sources' || !answer.list[0]) throw new Error(JSON.stringify(answer))
  return answer.list[0]
}

export const listen = ({ now = [{}], ...take }: Take): Listened => ({
  source: source(take),
  mixers: mixers(now),
  bars: new Map(Object.entries(take.bars).map(([number, stretches]) => {
    const heard = stretches.map((stretch) => measured(take.id, Number(number), stretch))
    return [bar(Number(number)), heard.map(({ piece }) => piece)]
  })),
})

/** The picture of these takes, over a range of bars. */
export const picture = (takes: readonly Take[], from: number, to = from): Mixdown =>
  mixdown(takes.map(listen), bar(from), bar(to))

/** Every spot that is not silent, as "row 8, place 50" with its level in dB below the loudest spot. */
export function lit(shown: Mixdown): Map<string, number> {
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
