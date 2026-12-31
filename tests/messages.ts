// The set that the tests of what counts as heard play in, and short ways to write the messages Live would send about it.
import { groupId, sourceId } from '../src/core/make'
import { start } from '../src/core/model'
import type { Picture } from '../src/core/types'
import { listed, lit, measuredMessage, mixerMessage, send, soundMessage, type Dot, type Knobs, type Stretch } from './song'

// Each one has a row to itself, so what is lit tells whose sound it is. The click is so loud that it is always 0 dB.
export const rowOf = { click: 50, guitar: 30, drum: 20, synth: 25, reverb: 10, delay: 5 }
type Name = keyof typeof rowOf
export type Part = { readonly edit?: number; readonly pass?: number; readonly from?: number; readonly to?: number; readonly soloed?: readonly string[]; readonly then?: readonly Knobs[] }

/** What core calls it. The drums are the only group. */
export const named = (id: string) => (id === 'drums' ? groupId(id) : sourceId(id))

/** One message with any sound: a whole bar of a source, unless `part` says otherwise. */
export const playSound = (id: Name, bar: number, dots: readonly Dot[], part: Part = {}) => ({ ...play(id, bar, 0, part), sound: soundMessage(dots) })
/** One message: a whole bar of a source, unless `part` says otherwise. `from` and `to` are beats within the bar. */
export function play(id: Name, bar: number, energy: number, { from = 0, to = 4, then = [{}], ...part }: Part = {}) {
  const stretch: Stretch = { dots: [{ row: rowOf[id], step: 16, energy }], then }
  return { ...measuredMessage(id, bar, stretch), from: (bar - 1) * 4 + from, to: (bar - 1) * 4 + to, ...part }
}
export const inDrums = [{}, { group: 'drums' }]
/** The drum group itself, heard after its effects. It has none, so it plays what `everything` sends from the drum. */
export const playDrums = (bar: number, part: Part = {}, energy = 10) => ({ ...play('drum', bar, energy, part), kind: 'group measured', group: 'drums' })
export const click = (...bars: readonly number[]) => bars.map((bar) => play('click', bar, 1000))
export const mixer = (of: string, knobs: Knobs = {}) => ({ kind: 'mixer moved', of, mixer: mixerMessage(knobs) })
export const sendChanged = (from: string, to: string, automation: 'none' | 'active' | 'overridden' = 'none') => ({ kind: 'send changed', from, to, automation })
export const edited = (source: string, edit: number, bars: readonly number[] | 'all' = 'all') => ({ kind: 'edited', source, edit, bars })
/** Live says what is soloed now. Nothing, if this is empty. */
export const soloing = (...soloed: readonly string[]) => ({ kind: 'solo', soloed })
export const clock = (now: number) => ({ kind: 'clock', now })
export const song = (more: object = {}) => ({ kind: 'song', end: 16, beatsPerBar: 4, tempo: 120, ...more })
export const playback = (playing: boolean) => ({ kind: 'playback', playing, at: 0 })

export const click_ = listed('click')
export const guitar = listed('guitar', { feeds: ['reverb'] })
export const drum = listed('drum', { groups: ['drums'], feeds: ['reverb'] })
export const reverb = listed('reverb', { kind: 'return', feeds: ['delay'] })
export const delay = listed('delay', { kind: 'return' })
export const drums = { id: 'drums', label: 'Drums', color: 0 }
export const sources = (list: readonly object[] = [click_, guitar, drum, reverb, delay], groups: readonly object[] = [drums]) => ({ kind: 'sources', list, groups })

/** A set with nothing heard yet. */
export const newSet = () => send(start(), [clock(100), song(), sources(), ...['click', 'guitar', 'drum', 'reverb', 'delay', 'drums'].map((id) => mixer(id))])
export const set = newSet()
/** Everything heard in one bar, each source at an energy of 10, which is 20 dB below the click. What is off sends no sound. */
export function everythingWith(bar: number, knobs: Partial<Record<'guitar' | 'drum' | 'drums' | 'reverb', Knobs>>, part: Part = {}) {
  const sent = (id: keyof typeof knobs) => (knobs[id]?.on === false ? 0 : 10)
  return [
    play('click', bar, 1000, part), play('guitar', bar, sent('guitar'), { ...part, then: [knobs.guitar ?? {}] }),
    play('drum', bar, sent('drum'), { ...part, then: [knobs.drum ?? {}, { group: 'drums', ...knobs.drums }] }),
    play('reverb', bar, sent('reverb'), { ...part, then: [knobs.reverb ?? {}] }), play('delay', bar, 10, part),
    playDrums(bar, { ...part, then: [knobs.drums ?? {}] }, Math.min(sent('drum'), sent('drums'))),
  ]
}
/** The same with every slider at rest. */
export const everything = (...bars: readonly number[]) => bars.flatMap((bar) => everythingWith(bar, {}))
/** How loud a source is in the picture, or that it is not there. All of them are at C. */
export const level = (shown: Pick<Picture, 'at'>, id: Name) => {
  const at = lit(shown).get(`row ${rowOf[id]}, place 50`)
  // The 0 turns -0 into 0, which toBe tells apart.
  return at === undefined ? 'silent' : Math.round(at * 100) / 100 + 0
}
