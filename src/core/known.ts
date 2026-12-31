// What core knows, and the questions that several of its files ask about it.
import { isOffByHand } from './make'
import { choices, type Song } from './sections'
import type {
  Bar, BarSpan, BarState, Edit, FromLive, Group, GroupEffect, GroupId, Mixer, Mixers, Moment, OnTheWay, Pass, RawSound, Section, SoloReverb, Source, SourceId, WholeBar,
} from './types'

export type Id = SourceId | GroupId
export type Message<Kind> = Extract<FromLive, { kind: Kind }>
/** During a solo, core adds the sliders of everything on the way from the soloed track. */
export type Measured = Message<'measured'> & { readonly through?: OnTheWay }
export type GroupMeasured = Message<'group measured'>

export type Heard<B> = Exclude<BarState<B>, { state: 'not heard' }> & {
  /** How often what feeds a return, or plays in a group, had changed when the bar was heard. For a track it stays 0. */
  readonly changes: number
  readonly pass: Pass
  /** The pass in which this bar was last something new, and not a repeat of what was already heard. */
  readonly newIn: Pass
  /** How long the bar lasted then. */
  readonly seconds: number
}
/** What was heard of the bar that is playing. */
export type Take<M> = { readonly parts: readonly M[]; readonly changes: number }
export type Bars<B> = ReadonlyMap<Bar, Heard<B>>
/** What is kept for each source, or for each group. A bar that is missing was not heard. */
export type Kept<I, M, B> = { readonly takes: ReadonlyMap<I, Take<M>>; readonly bars: ReadonlyMap<I, Bars<B>> }

/** What each return played while only one track was soloed. */
export type ByReturn = ReadonlyMap<SourceId, ReadonlyMap<Bar, { readonly bar: SoloReverb }>>
type Reverbs = {
  /** By the track that was soloed. */
  readonly learned: ReadonlyMap<SourceId, ByReturn>
  /** Changed while the song plays, since the last measurement of that return. So the next one may still be from before. */
  readonly unsure: readonly { readonly track: SourceId; readonly onReturn: SourceId; readonly bars: readonly Bar[] | 'all' }[]
}

/** The sliders that the user moved less than a second ago. */
export type Drag = {
  readonly sliders: readonly { readonly of: Id; readonly slider: 'pan' | 'fader'; readonly movedAt: Moment }[]
  /** What was known before the move. Zero dB is still worked out from that. */
  readonly before: Known
}

/** What was heard last from something, for the moving picture. */
export type Recent = {
  /** Energy for each second, smoothed. */
  readonly sound: RawSound
  /** How much of the smoothing is filled: 0 when the song starts, and nearly 1 after a few seconds. */
  readonly filled: number
  /** The bar that is playing. */
  readonly bar: Bar
  /** The stretches of the last three seconds, newest first, each with its energy as the ear weighs it. */
  readonly stretches: readonly { readonly seconds: number; readonly energy: number }[]
}

export type Known = {
  readonly section: Section
  readonly now?: Moment
  readonly song?: Song
  readonly brace?: BarSpan
  readonly playing: boolean
  readonly sources: readonly Source[]
  readonly groups: readonly Group[]
  readonly mixers: ReadonlyMap<Id, Mixer>
  /** The number of the last edit to each. */
  readonly edits: ReadonlyMap<Id, Edit>
  readonly ofSources: Kept<SourceId, Measured, WholeBar>
  readonly ofGroups: Kept<GroupId, GroupMeasured, GroupEffect>
  /** How often something that feeds a return, or plays in a group, has changed. */
  readonly changes: ReadonlyMap<Id, number>
  /** The same count, at the moment that the next measurement of that return or group began. */
  readonly settled: ReadonlyMap<Id, number>
  readonly selected: Id | 'none'
  /** What is soloed now. */
  readonly soloed: readonly Id[]
  readonly drag: Drag | 'none'
  readonly reverbs: Reverbs
  /** For each track, return or group: the returns whose send the user holds by hand, against its automation. */
  readonly heldSends: ReadonlyMap<Id, ReadonlySet<SourceId>>
  /** What was heard last from each, smoothed. Empty unless the song plays. In the full mix, also while something is soloed. */
  readonly recent: ReadonlyMap<Id, Recent>
}

export const withEntry = <K, V>(map: ReadonlyMap<K, V>, key: K, value: V): ReadonlyMap<K, V> => new Map([...map, [key, value]])

/** Its own sliders and those of its groups, as they are now. Nothing while one of them is still unknown. */
export function mixersOf(m: Known, id: Id, groups: readonly GroupId[]): Mixers | undefined {
  const own = m.mixers.get(id)
  const around = groups.flatMap((id) => {
    const mixer = m.mixers.get(id)
    return mixer ? [{ id, mixer }] : []
  })
  return own && around.length === groups.length ? { own, groups: around } : undefined
}
/** The groups that something sits in, innermost first. Nothing if it is not listed. */
export function groupsAround(m: Known, id: Id): readonly GroupId[] | undefined {
  const source = m.sources.find((source) => isIn(source, id))
  return source && (source.id === id ? source.groups : source.groups.slice(source.groups.findIndex((group) => group === id) + 1))
}
/** Whether it is on now. */
export const isOn = ({ own, groups }: Mixers) => own.on && groups.every(({ mixer }) => mixer.on)
/** Whether it belongs in the picture. What automation turns off now may have been on in the bars that are shown. */
export const isShown = ({ own, groups }: Mixers) => !isOffByHand(own) && !groups.some(({ mixer }) => isOffByHand(mixer))
export const isIn = ({ id, groups }: { readonly id: Id; readonly groups: readonly GroupId[] }, whose: Id | 'none') => id === whose || groups.some((group) => group === whose)

/** These returns, and every return that hears one of them through another. */
export function andBeyond(returns: readonly SourceId[], sources: readonly Source[]): ReadonlySet<SourceId> {
  const reached = new Set(returns)
  // This loop also visits what is added on the way.
  for (const id of reached) for (const { feeds } of sources.filter((source) => source.id === id)) feeds.forEach((next) => reached.add(next))
  return reached
}

export const secondsPerBar = ({ beatsPerBar, tempo }: Song) => (beatsPerBar * 60) / tempo

/** Everything of the song, and the part of it that is shown. */
export function barsOf(m: Known): { readonly from: Bar; readonly to: Bar; readonly songEnd: Bar } {
  const { chosen, wholeSong } = choices(m.section, m.song, m.brace)
  return { from: chosen.from, to: chosen.to, songEnd: wholeSong.to }
}

export type Drawn = { readonly id: SourceId; readonly source: Source; readonly groups: readonly GroupId[]; readonly mixers: Mixers; readonly bars: Bars<WholeBar> }
export const drawn = (m: Known): readonly Drawn[] => m.sources.flatMap((source) => {
  const mixers = mixersOf(m, source.id, source.groups)
  return source.drawable === 'yes' && mixers ? [{ id: source.id, source, groups: source.groups, mixers, bars: m.ofSources.bars.get(source.id) ?? new Map() }] : []
})
export type DrawnGroup = { readonly id: GroupId; readonly groups: readonly GroupId[]; readonly mixers: Mixers; readonly bars: Bars<GroupEffect> }
/** Whether something in the picture goes through this group. */
const isDrawnGroup = (m: Known, id: GroupId) => m.sources.some(({ drawable, groups }) => drawable === 'yes' && groups.includes(id))
export const drawnGroups = (m: Known): readonly DrawnGroup[] => m.groups.flatMap(({ id }) => {
  const groups = groupsAround(m, id) ?? []
  const mixers = mixersOf(m, id, groups)
  return isDrawnGroup(m, id) && mixers ? [{ id, groups, mixers, bars: m.ofGroups.bars.get(id) ?? new Map() }] : []
})
/** Everything that makes sound in the picture. A group with every track in it off by hand has no sound of its own either. */
export function sounding(m: Known): readonly (Drawn | DrawnGroup)[] {
  const sources = drawn(m)
  return [...sources, ...drawnGroups(m).filter(({ id }) => sources.some(({ groups, mixers }) => groups.includes(id) && isShown(mixers)))]
}
