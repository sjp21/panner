// What core knows, and the questions that several of its files ask about it.
import { rowsPast, type GroupEffect, type Span } from '../mixer'
import type { FromLive, Group, Mixer, Mixers, RawSound, Source } from '../shapes'
import type { Bar, Beat, Edit, GroupId, Moment, Pass, SourceId } from '../units'
import { isMovedByHand, isOffByHand, type BarSpan, type BarState, type GroupBar, type OnTheWay, type SoloReverb, type WholeBar } from './bars'
import { choices, type Song } from './sections'
import type { Section } from './types'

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
  readonly isMoved: boolean
  /** In some of it, Live played something else than its Arrangement. */
  readonly withSessionClips: boolean
  /** Edited since, or in other groups now, so it no longer says how loud the bar is. Another tempo, or an input that was lost, does not change that. */
  readonly isLoudnessOld: boolean
  /** Of a track that takes in the sound of others: one of them has changed since. */
  readonly holdsOld: boolean
  /** Of a return or a group: the tracks that may be in it. */
  readonly tracks: ReadonlySet<SourceId>
}
/** What was heard of the bar that is playing. isMoved: its fader or pan was moved by hand in it, so what it put into its groups is not known. withSessionClips: as in `Heard`. */
export type Take<M> = { readonly parts: readonly M[]; readonly changes: number; readonly isMoved: boolean; readonly withSessionClips: boolean }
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
  /** Energy for each second, smoothed, with what the effects of its groups did to it. Of a group, only its own sound. */
  readonly sound: RawSound
  /** How much of the smoothing is filled: 0 when the song starts, and nearly 1 after a few seconds. */
  readonly filled: number
  /** The stretches of the last three seconds, newest first, past all sliders. */
  readonly stretches: readonly LoudFor[]
  /** Heard without a gap from here, and how far. */
  readonly pass: Pass
  readonly since: Beat
  /** How often what feeds a return, or plays in a group, had changed when its last stretch began. */
  readonly changes: number
  /** Where the bar starts that it was last heard in. */
  readonly bar: Beat
  readonly to: Beat
  /** When its last stretch came in, and how long that was. */
  readonly cameAt: Moment
  readonly lasted: Beat
  /** What was heard since its groups' effects were last worked out. */
  readonly waiting?: Waiting
}
type Waiting = {
  readonly from: Beat
  readonly seconds: number
  /** Smoothed the same way, but before any effect. */
  readonly sound: RawSound
  readonly rows: OnTheWayOut
  readonly stretches: readonly LoudFor[]
}
/** The energy for each second in each row, for so many seconds. */
export type LoudFor = { readonly seconds: number; readonly inRows: Float64Array }
/** All the energy in each row, with the sliders as they were then, and without what the effects of any group do to it. */
export type OnTheWayOut = {
  /** As it was heard, before its own sliders. */
  readonly heard: Float64Array
  /** What went into each group it sits in, innermost first. */
  readonly into: readonly Float64Array[]
  /** If its fader or pan was moved by hand in it: the least and the most that can really have gone into the innermost one. */
  readonly moved?: Span
}

/** What comes from listening. A solo has its own (soloed.ts), so what is added here must be asked for there too. */
export type FromListening = {
  readonly ofSources: Kept<SourceId, Measured, WholeBar>
  readonly ofGroups: Kept<GroupId, GroupMeasured, GroupBar>
  /** What was heard last from each, smoothed. Empty unless the song plays. */
  readonly recent: ReadonlyMap<Id, Recent>
  /** What the effects of each group did when they were last worked out. It stays after a stop, for the start of the next pass. */
  readonly lately: ReadonlyMap<GroupId, GroupEffect>
  /** What was turned on or off by hand since the song started to play, or since something else is soloed. What was off before that is in nothing heard since. */
  readonly switched: ReadonlySet<Id>
  /** The sliders that the last stretch of each was saved with, and each place they were moved to by hand since. At the start, those it starts with. */
  readonly places: ReadonlyMap<Id, readonly Mixer[]>
}
export const nothingHeard = (): FromListening => ({
  ofSources: { takes: new Map(), bars: new Map() }, ofGroups: { takes: new Map(), bars: new Map() }, recent: new Map(), lately: new Map(), switched: new Set(), places: new Map(),
})

export type Known = FromListening & {
  readonly section: Section
  readonly now?: Moment
  readonly song?: Song
  readonly brace?: BarSpan
  readonly playing: boolean
  /** Whether anything sounded since the song started to play. */
  readonly hasSounded: boolean
  readonly sources: readonly Source[]
  /** What plays into a soloed return without being heard itself. It is not in the picture, but the return is out of date when it changes. */
  readonly onlyFeeding: readonly Source[]
  readonly groups: readonly Group[]
  readonly mixers: ReadonlyMap<Id, Mixer>
  /** The number of the last edit to each. */
  readonly edits: ReadonlyMap<Id, Edit>
  /** How often something that feeds a return, or plays in a group, has changed. */
  readonly changes: ReadonlyMap<Id, number>
  /** The same count, when the last measurement of that return or group began that was not in a solo. */
  readonly settled: ReadonlyMap<Id, number>
  readonly selected: Id | 'none'
  /** What is soloed now. */
  readonly soloed: readonly Id[]
  /** Only something that is not in the list is soloed now. */
  readonly soloElsewhere: boolean
  /** What has an input. Missing until live has said so. */
  readonly listening?: ReadonlySet<Id>
  /** What the tool is on, if that makes sound. */
  readonly sitsOn: Id | 'none'
  /** What the device says to do. */
  readonly help: string
  /** Whether live has read again what may have changed without a word. */
  readonly isChecked: boolean
  /** Live would play something else than its Arrangement now. */
  readonly doSessionClipsPlay: boolean
  readonly drag: Drag | 'none'
  readonly reverbs: Reverbs
  /** For each track, return or group: the returns whose send the user holds by hand, against its automation. */
  readonly heldSends: ReadonlyMap<Id, ReadonlySet<SourceId>>
}

export const withEntry = <K, V>(map: ReadonlyMap<K, V>, key: K, value: V): ReadonlyMap<K, V> => new Map(map).set(key, value)

/** Its own sliders and those of its groups, as they are now. Nothing while one of them is still unknown. */
export function mixersOf(m: Known, id: Id, groups: readonly GroupId[]): Mixers | undefined {
  const own = m.mixers.get(id)
  const around = groups.flatMap((id) => {
    const mixer = m.mixers.get(id)
    return mixer ? [{ id, mixer }] : []
  })
  return own && around.length === groups.length ? { own, groups: around } : undefined
}
/**
 * Whether its fader or pan was moved by hand in this stretch: it was saved with other sliders than the stretch before it, or than those of now.
 * A move is told at once and its sound comes in later, so it can be in this stretch or in one that is still to come. In silence a slider does nothing.
 */
export const wasMoved = (m: Known, id: Id, { sound, mixers: { own } }: Measured | GroupMeasured) =>
  [m.places.get(id)?.[0], m.mixers.get(id)].some((other) => other !== undefined && isMovedByHand(other, own)) && rowsPast(sound, []).heard.some((energy) => energy > 0)
/** Where the sliders can have been since this was saved: every place since the first one like it. */
export function placesSince(places: readonly Mixer[] = [], saved: Mixer): readonly Mixer[] {
  return [saved, ...places.slice(places.findIndex((place) => !isMovedByHand(place, saved)) + 1)]
}
/** With one more place, and the one just before it. What automation does is not kept, because it goes on for the whole song. */
export const withPlace = (places: readonly Mixer[] = [], before: Mixer | undefined, now: Mixer): readonly Mixer[] =>
  before && isMovedByHand(before, now) ? [...places, before, now] : places
export const placesNow = (mixers: Known['mixers']): Known['places'] => new Map([...mixers].map(([id, mixer]) => [id, [mixer]]))
/** The groups that something sits in, innermost first. Nothing if it is not listed. */
export function groupsAround(m: Known, id: Id): readonly GroupId[] | undefined {
  const source = m.sources.find((source) => isIn(source, id))
  return source && (source.id === id ? source.groups : source.groups.slice(source.groups.findIndex((group) => group === id) + 1))
}
export const sameGroups = (one: readonly GroupId[] | undefined, other: readonly GroupId[]) =>
  one?.length === other.length && one.every((id, i) => id === other[i])
/** The groups that its sound really goes through. */
export const through = (source: Source | undefined) => (!source || source.drawable === 'goes to another track' ? [] : source.groups)
/** Something that plays in a group, and the groups between the two, innermost first. */
export type Inside<I extends Id = Id> = { readonly id: I; readonly between: readonly GroupId[] }
export function insideOf(m: Known, id: GroupId): { readonly tracks: readonly Inside<SourceId>[]; readonly groups: readonly Inside<GroupId>[] } {
  const sources = m.sources.filter((source) => through(source).includes(id))
  const between = (groups: readonly GroupId[]) => groups.slice(0, groups.indexOf(id))
  return {
    tracks: sources.map(({ id, groups }) => ({ id, between: between(groups) })),
    groups: [...new Set(sources.flatMap(({ groups }) => between(groups)))].map((group) => ({ id: group, between: between(groupsAround(m, group) ?? []) })),
  }
}
/** Everything that the returns get their sound from. */
export const feeders = (m: Known): readonly Source[] => [...m.sources, ...m.onlyFeeding]
/** What is soloed now, as far as it is in the set. */
export const soloedNow = (m: Known): readonly Id[] => m.soloed.filter((id) => [...m.sources, ...m.groups].some((one) => one.id === id))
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
export type DrawnGroup = { readonly id: GroupId; readonly groups: readonly GroupId[]; readonly mixers: Mixers; readonly bars: Bars<GroupBar> }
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
