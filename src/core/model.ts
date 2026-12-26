import { beat, edit, finishBar, finishGroupBar } from './make'
import { groupEffect, noEffect } from './effects'
import { addUp, mixdown, type EffectOf, type Listened, type Sum } from './mixdown'
import { applyMixers, lander, livePan } from './mixer'
import { choices, type Song } from './sections'
import { joined } from './sound'
import type {
  Bar, BarSpan, BarState, Edit, FromLive, Group, GroupEffect, GroupId, Mixer, Mixers, Moment, Pass, Picture, Section, Source, SourceId, WholeBar, WholeGroupBar,
} from './types'

type Id = SourceId | GroupId
type Message<Kind> = Extract<FromLive, { kind: Kind }>
type Measured = Message<'measured'>
type GroupMeasured = Message<'group measured'>

type Heard<B> = Exclude<BarState<B>, { state: 'not heard' }> & {
  /** How often what feeds a return, or plays in a group, had changed when the bar was heard. For a track it stays 0. */
  readonly changes: number
  readonly pass: Pass
  /** The pass in which this bar was last something new, and not a repeat of what was already heard. */
  readonly newIn: Pass
}
/** What was heard of the bar that is playing. */
type Take<M> = { readonly parts: readonly M[]; readonly changes: number }
type Bars<B> = ReadonlyMap<Bar, Heard<B>>
/** What is kept for each source, or for each group. A bar that is missing was not heard. */
type Kept<I, M, B> = { readonly takes: ReadonlyMap<I, Take<M>>; readonly bars: ReadonlyMap<I, Bars<B>> }

type Known = {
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
  /** Whose slider moved last. */
  readonly moved: Id | 'none'
}
// Not exported, so nothing outside this file can look inside a Model. It has to ask look().
const inside: unique symbol = Symbol('inside')
type Inside = {
  readonly known: Known
  /** Everything but `moved` added up, worked out once it is needed. So a moving slider needs only its own sound redone. */
  readonly still: () => Sum
}
/** What is known so far. */
export type Model = { readonly [inside]: Inside }

/** The part of the picture that core can fill in so far. */
export type Look = Pick<Picture, 'choices' | 'shows' | 'at' | 'changed' | 'reverbBehind' | 'oldest' | 'cannotShow'>

const withEntry = <K, V>(map: ReadonlyMap<K, V>, key: K, value: V): ReadonlyMap<K, V> => new Map([...map, [key, value]])

/** Its own sliders and those of its groups, as they are now. Nothing while one of them is still unknown. */
function mixersOf(m: Known, id: Id, groups: readonly GroupId[]): Mixers | undefined {
  const own = m.mixers.get(id)
  const around = groups.flatMap((id) => {
    const mixer = m.mixers.get(id)
    return mixer ? [{ id, mixer }] : []
  })
  return own && around.length === groups.length ? { own, groups: around } : undefined
}
/** The groups that something sits in, innermost first. Nothing if it is not listed. */
function groupsAround(m: Known, id: Id): readonly GroupId[] | undefined {
  const source = m.sources.find((source) => isIn(source, id))
  return source && (source.id === id ? source.groups : source.groups.slice(source.groups.findIndex((group) => group === id) + 1))
}
/** The groups that its sound really goes through. */
const through = (source: Source | undefined) => (!source || source.drawable === 'goes to another track' ? [] : source.groups)
const sameGroups = (one: readonly GroupId[] | undefined, other: readonly GroupId[]) =>
  one?.length === other.length && one.every((id, i) => id === other[i])
const isOn = ({ own, groups }: Mixers) => own.on && groups.every(({ mixer }) => mixer.on)

type Drawn = Listened & { readonly source: Source; readonly bars: Bars<WholeBar> }
const drawn = (m: Known): readonly Drawn[] => m.sources.flatMap((source) => {
  const mixers = mixersOf(m, source.id, source.groups)
  return source.drawable === 'yes' && mixers ? [{ source, mixers, bars: m.ofSources.bars.get(source.id) ?? new Map() }] : []
})
type DrawnGroup = { readonly id: GroupId; readonly groups: readonly GroupId[]; readonly mixers: Mixers; readonly bars: Bars<GroupEffect> }
/** Whether something in the picture goes through this group. */
const isDrawnGroup = (m: Known, id: GroupId) => m.sources.some(({ drawable, groups }) => drawable === 'yes' && groups.includes(id))
const drawnGroups = (m: Known): readonly DrawnGroup[] => m.groups.flatMap(({ id }) => {
  const groups = groupsAround(m, id) ?? []
  const mixers = mixersOf(m, id, groups)
  return isDrawnGroup(m, id) && mixers ? [{ id, groups, mixers, bars: m.ofGroups.bars.get(id) ?? new Map() }] : []
})
/** Everything that makes sound in the picture. A group with every track in it off has no sound of its own either. */
const sounding = (m: Known): readonly { readonly id: Id; readonly groups: readonly GroupId[]; readonly mixers: Mixers; readonly bars: Bars<WholeBar | WholeGroupBar> }[] => {
  const sources = drawn(m)
  return [
    ...sources.map(({ source: { id, groups }, mixers, bars }) => ({ id, groups, mixers, bars })),
    ...drawnGroups(m).filter(({ id }) => sources.some(({ source, mixers }) => source.groups.includes(id) && isOn(mixers)))
      .map(({ bars, ...group }) => ({ ...group, bars: new Map([...bars].map(([bar, heard]) => [bar, { ...heard, bar: heard.bar.own }])) })),
  ]
}
const effectsIn = (m: Known): EffectOf => (group, bar) => m.ofGroups.bars.get(group)?.get(bar)?.bar

const isIn = ({ id, groups }: { readonly id: Id; readonly groups: readonly GroupId[] }, whose: Id | 'none') => id === whose || groups.some((group) => group === whose)

const songEnd = (m: Known) => choices(m.section, m.song, m.brace).wholeSong.to

function modelOf(known: Known): Model {
  const { from, to } = choices(known.section, known.song, known.brace).chosen
  let sum: Sum | undefined
  const still = () => (sum ??= addUp(sounding(known).filter((one) => !isIn(one, known.moved)), effectsIn(known), from, to, songEnd(known)))
  return { [inside]: { known, still } }
}

export function start(): Model {
  return modelOf({
    section: { kind: 'whole song' }, playing: false, sources: [], groups: [], mixers: new Map(), edits: new Map(), moved: 'none',
    ofSources: { takes: new Map(), bars: new Map() }, ofGroups: { takes: new Map(), bars: new Map() }, changes: new Map(), settled: new Map(),
  })
}

export function choose(m: Model, section: Section): Model {
  return modelOf({ ...m[inside].known, section })
}

/** Adds a stretch to what was heard. Stretches with the same sliders become one, so that most bars are kept as one piece. */
function extend<M extends Measured | GroupMeasured>(parts: readonly M[], next: M): readonly M[] {
  const last = parts[parts.length - 1]
  const conditions = ({ edit, mixers, soloed }: M) => JSON.stringify([edit, mixers, soloed])
  if (!last || last.to !== next.from || conditions(last) !== conditions(next)) return [...parts, next]
  return [...parts.slice(0, -1), { ...last, to: next.to, sound: joined(last.sound, next.sound) }]
}

/** The bar that is playing, with one more measurement. */
function withPart<M extends Measured | GroupMeasured>(before: Take<M> | undefined, part: M, changes: number): Take<M> {
  const first = before?.parts[0]
  const goesOn = first?.bar === part.bar && first.pass === part.pass
  return before && goesOn ? { ...before, parts: extend(before.parts, part) } : { parts: [part], changes }
}

/** Keeps a bar that was heard, instead of what was heard of it before. */
function keep<I, B>(bars: ReadonlyMap<I, Bars<B>>, id: I, number: Bar, heard: Pick<Heard<B>, 'bar' | 'at' | 'changes' | 'pass'>): ReadonlyMap<I, Bars<B>> {
  const before = bars.get(id) ?? new Map<Bar, Heard<B>>()
  const was = before.get(number)
  const newIn = was?.state === 'heard' ? was.newIn : heard.pass
  return withEntry(bars, id, withEntry(before, number, { state: 'heard', ...heard, newIn }))
}

/** Marks what was heard as edited since, and throws away the bar that is playing. */
function markEdited<I, M, B>({ takes, bars }: Kept<I, M, B>, whose: (id: I) => boolean, edited: readonly Bar[] | 'all'): Kept<I, M, B> {
  return {
    takes: new Map([...takes].filter(([id]) => !whose(id))),
    bars: new Map([...bars].map(([id, heard]) => [id, !whose(id) ? heard : new Map([...heard].map(([bar, was]) =>
      [bar, edited === 'all' || edited.includes(bar) ? { ...was, state: 'edited since heard' } : was]))])),
  }
}

const keepOnly = <I, M, B>({ takes, bars }: Kept<I, M, B>, ids: readonly I[]): Kept<I, M, B> => ({
  takes: new Map([...takes].filter(([id]) => ids.includes(id))), bars: new Map([...bars].filter(([id]) => ids.includes(id))),
})

/** These returns, and every return that hears one of them through another. */
function andBeyond(returns: readonly SourceId[], sources: readonly Source[]): ReadonlySet<SourceId> {
  const reached = new Set(returns)
  // This loop also visits what is added on the way.
  for (const id of reached) for (const { feeds } of sources.filter((source) => source.id === id)) feeds.forEach((next) => reached.add(next))
  return reached
}
const countChange = (m: Known, heardIn: readonly Id[]): Known =>
  ({ ...m, changes: new Map([...m.changes, ...heardIn.map((id) => [id, (m.changes.get(id) ?? 0) + 1] as const)]) })

/** What decides how much of a track gets to a return, and where. A slider that automation moves does the same at every replay. */
const reaching = ({ on, fader, pan, faderAutomation, panAutomation }: Mixer) =>
  on && [faderAutomation === 'active' || fader, panAutomation === 'active' || pan].join()

function moveMixer(m: Known, { of, mixer }: Message<'mixer moved'>): Known {
  const before = m.mixers.get(of)
  const next = { ...m, mixers: withEntry(m.mixers, of, mixer), moved: of }
  const same = before === undefined || reaching(before) === reaching(mixer)
  if (same) return next
  const returns = andBeyond(m.sources.filter((source) => isIn(source, of)).flatMap(({ feeds }) => feeds), m.sources)
  // A group does not need to be told of a switch, because what is measured says whether it was on.
  return countChange(next, [...returns, ...(before.on === mixer.on ? groupsAround(m, of) ?? [] : [])])
}

function listSources(m: Known, { list, groups }: Message<'sources'>): Known {
  const isRegrouped = (id: SourceId) => {
    const [before, after] = [m.sources, list].map((sources) => sources.find((source) => source.id === id))
    return before !== undefined && after !== undefined && !sameGroups(through(before), through(after))
  }
  // Returns that lost something, or hear it differently. A group's sends count as those of the tracks in it.
  const affected = m.sources.filter(({ id }) => m.mixers.get(id)?.on).flatMap(({ id, feeds }) => {
    const now = list.find((source) => source.id === id)?.feeds ?? []
    return isRegrouped(id) ? [...feeds, ...now] : feeds.filter((to) => !now.includes(to))
  })
  const ofSources = markEdited(m.ofSources, isRegrouped, 'all')
  const nowThrough = (id: SourceId) => through(list.find((source) => source.id === id))
  // The bar that is playing has some of a track that goes another way from now on.
  const interrupted = m.sources.flatMap((source) => sameGroups(through(source), nowThrough(source.id)) ? [] : through(source))
  // A track that left is still in what was heard of the group, unless the group was heard again since, with the track off.
  const ofGroups = m.sources.flatMap((source) => through(source).filter((group) => !nowThrough(source.id).includes(group)).map((group) => ({ id: source.id, group })))
    .reduce((kept, { id, group }) => {
      const heard = kept.bars.get(group)
      const both = [...m.ofSources.bars.get(id) ?? []].filter(([bar, { pass }]) => pass >= (heard?.get(bar)?.pass ?? Infinity))
      return markEdited(kept, (id) => id === group, both.map(([bar]) => bar))
    }, m.ofGroups)
  const has = (listed: readonly (Source | Group)[], id: Id) => listed.some((one) => one.id === id)
  const wasListed = (id: Id) => has([...m.sources, ...m.groups], id)
  return {
    ...countChange(m, [...andBeyond(affected, [...m.sources, ...list]), ...new Set(interrupted)]), sources: list, groups,
    // Something that comes back after it was deleted starts again. Its edits are counted from 0, and its sliders have to be sent.
    // Sliders sent ahead of the list are kept. Without them the track would be left out of the picture, and nothing would say so.
    edits: new Map([...m.edits].filter(([id]) => wasListed(id))),
    mixers: new Map([...m.mixers].filter(([id]) => has([...list, ...groups], id) || !wasListed(id))),
    ofSources: keepOnly(ofSources, list.map(({ id }) => id)), ofGroups: keepOnly(ofGroups, groups.map(({ id }) => id)),
  }
}

const spanOf = (number: Bar, beatsPerBar: number): BarSpan => ({ from: beat((number - 1) * beatsPerBar), to: beat(number * beatsPerBar) })
/** What was heard of a bar, if that was in this pass and it was not edited since. */
function heardIn<I, B>(bars: ReadonlyMap<I, Bars<B>>, id: I, number: Bar, pass: Pass): B | undefined {
  const heard = bars.get(id)?.get(number)
  return heard?.state === 'heard' && heard.pass === pass ? heard.bar : undefined
}

/**
 * Works out what a group's effects did in the bar it just played. That needs everything in it that is on, heard in the same
 * pass, and no change to any of it on the way. Until then the bar waits, because a track may send its last stretch after the group.
 */
function finishGroup(m: Known, id: GroupId, beatsPerBar: number, at: Moment): Known {
  const take = m.ofGroups.takes.get(id)
  const first = take?.parts[0]
  if (!first || take.changes !== (m.changes.get(id) ?? 0)) return m
  const { bar: number, pass } = first
  const heard = finishGroupBar(take.parts, spanOf(number, beatsPerBar))
  if (heard === 'incomplete' || heardIn(m.ofGroups.bars, id, number, pass)) return m

  /** Something in the group, unless it was off all through the bar. If nothing was measured of it, what it is now has to do. */
  const played = <I extends Id, B>(one: I, groups: readonly GroupId[], { takes, bars }: Kept<I, Measured | GroupMeasured, B>) => {
    const between = groups.slice(0, groups.indexOf(id))
    const parts = (takes.get(one)?.parts ?? []).filter((part) => part.bar === number && part.pass === pass)
    const now = mixersOf(m, one, between)
    const wasOn = parts.length > 0 ? parts.some(({ mixers: { own, groups } }) => isOn({ own, groups: groups.slice(0, between.length) })) : !now || isOn(now)
    const bar = heardIn(bars, one, number, pass)
    return bar || wasOn ? [{ between, bar }] : []
  }
  const inIt = m.sources.filter((source) => through(source).includes(id))
  const tracks = inIt.flatMap((source) => played(source.id, source.groups, m.ofSources))
  const innerGroups = [...new Set(inIt.flatMap(({ groups }) => groups.slice(0, groups.indexOf(id))))]
    .flatMap((group) => played(group, groupsAround(m, group) ?? [], m.ofGroups)).map(({ between, bar }) => ({ between, bar: bar?.own }))
  if ([...tracks, ...innerGroups].some(({ bar }) => !bar)) return m

  const land = lander(livePan)
  const effectOf = effectsIn(m)
  /** What went into the group, with the sliders as they were then. */
  const wentIn = (inside: typeof tracks | typeof innerGroups) => inside.flatMap(({ between, bar }) => [...applyMixers((bar?.pieces ?? []).map(({ sound, mixers }) => ({
    sound, own: mixers.own, groups: mixers.groups.slice(0, between.length).map(({ id, mixer }) => ({ effect: effectOf(id, number) ?? noEffect, mixer })),
  })), land).values()])
  const effect = groupEffect(heard, wentIn(tracks), wentIn(innerGroups))
  return { ...m, ofGroups: { ...m.ofGroups, bars: keep(m.ofGroups.bars, id, number, { bar: effect, at, changes: take.changes, pass }) } }
}

function measure(m: Known, message: Measured | GroupMeasured): Known {
  const id = message.kind === 'measured' ? message.source : message.group
  // Measured with other groups than it has now, so it was still on its way when the track was moved.
  const isCurrent = sameGroups(groupsAround(m, id), message.mixers.groups.map((group) => group.id))
  const { song, now } = m
  if (!isCurrent || !song || now === undefined || message.edit < (m.edits.get(id) ?? 0)) return m
  const { beatsPerBar } = song
  const changes = m.settled.get(id) ?? 0
  const settled = message.soloed.length > 0 ? m.settled : withEntry(m.settled, id, m.changes.get(id) ?? 0)
  const next = { ...m, settled }
  // From the inside out, because a group needs to know what the groups in it did.
  const depth = (group: GroupId) => groupsAround(m, group)?.length ?? 0
  const finishGroups = (heard: Known) => m.groups.map((group) => group.id).sort((a, b) => depth(b) - depth(a))
    .reduce((heard, group) => finishGroup(heard, group, beatsPerBar, now), heard)

  if (message.kind === 'group measured') {
    const { takes, bars } = m.ofGroups
    return finishGroups({ ...next, ofGroups: { bars, takes: withEntry(takes, message.group, withPart(takes.get(message.group), message, changes)) } })
  }
  const { source, bar: number, pass } = message
  const { takes, bars } = m.ofSources
  const take = withPart(takes.get(source), message, changes)
  const bar = finishBar(take.parts, spanOf(number, beatsPerBar))
  const withTake = { ...next, ofSources: { bars, takes: withEntry(takes, source, take) } }
  if (bar === 'incomplete') return withTake
  return finishGroups({ ...withTake, ofSources: { ...withTake.ofSources, bars: keep(bars, source, number, { bar, at: now, changes: take.changes, pass }) } })
}

function update(m: Known, message: FromLive): Known {
  switch (message.kind) {
    case 'measured':
    case 'group measured':
      return measure(m, message)
    case 'edited': {
      const isEdited = (id: Id) => id === message.source
      return {
        // The bar that is playing has some of it from before the edit, also in its groups.
        ...countChange(m, groupsAround(m, message.source) ?? []), edits: withEntry(m.edits, message.source, edit(Math.max(message.edit, m.edits.get(message.source) ?? 0))),
        ofSources: markEdited(m.ofSources, isEdited, message.bars), ofGroups: markEdited(m.ofGroups, isEdited, message.bars),
      }
    }
    case 'mixer moved':
      return moveMixer(m, message)
    case 'sources':
      return listSources(m, message)
    case 'send changed':
      return countChange(m, [...andBeyond([message.to], m.sources)])
    case 'playback':
      if (!message.playing || m.playing) return { ...m, playing: message.playing }
      // A bar cannot go on after a stop. And whatever changed while the song stood still, the returns now hear from the start.
      return {
        ...m, playing: true, settled: m.changes, ofSources: { ...m.ofSources, takes: new Map() }, ofGroups: { ...m.ofGroups, takes: new Map() },
      }
    case 'clock':
      return { ...m, now: message.now }
    case 'song': {
      const same = !m.song || (m.song.tempo === message.tempo && m.song.beatsPerBar === message.beatsPerBar)
      const next = { ...m, song: message }
      return same ? next : { ...next, ofSources: markEdited(m.ofSources, () => true, 'all'), ofGroups: markEdited(m.ofGroups, () => true, 'all') }
    }
    case 'loop brace':
      return { ...m, brace: message }
    case 'selected':
      // For step 4 of core.
      return m
  }
}

export function receive({ [inside]: { known: m, still } }: Model, message: FromLive): Model {
  const next = update(m, message)
  // A new list of sources always comes with new bars.
  const sameSound = next.ofSources.bars === m.ofSources.bars && next.ofGroups.bars === m.ofGroups.bars && next.song === m.song && next.brace === m.brace
  // If the same thing moved last, no other slider can have moved. Turning it on or off can also bring back or take away its group's own sound.
  const isMovedOn = ({ moved, mixers }: Known) => moved !== 'none' && mixers.get(moved)?.on
  return sameSound && next.moved === m.moved && isMovedOn(next) === isMovedOn(m) ? { [inside]: { known: next, still } } : modelOf(next)
}

export function look({ [inside]: { known: m, still } }: Model): Look {
  const all = choices(m.section, m.song, m.brace)
  const { from, to } = all.chosen
  const inSection = <B>(bars: Bars<B>) => [...bars].filter(([bar]) => bar >= from && bar <= to)
  const sources = drawn(m).map((source) => ({ ...source, inSection: inSection(source.bars) }))
  const heardBars = [...new Set(sources.flatMap(({ inSection }) => inSection.map(([bar]) => bar)))]
  const on = sources.filter(({ mixers }) => isOn(mixers))
  const groupsOn = drawnGroups(m).filter(({ mixers }) => isOn(mixers))

  const isChanged = ({ bars }: { readonly bars: Bars<unknown> }) => heardBars.some((bar) => bars.get(bar)?.state !== 'heard')
  const allOn: readonly { readonly groups: readonly GroupId[]; readonly bars: Bars<unknown> }[] = [...on.map(({ source: { groups }, bars }) => ({ groups, bars })), ...groupsOn]
  /** Whether something in the group was heard anew, but the group was not heard with it. */
  const isBehind = ({ id, bars }: DrawnGroup) => allOn.some((one) =>
    one.groups.includes(id) && inSection(bars).some(([bar, { pass }]) => (one.bars.get(bar)?.newIn ?? 0) > pass))
  const oldest = (among: readonly { readonly bars: Bars<unknown> }[]) => among.flatMap(({ bars }) => inSection(bars).map(([, { at }]) => at)).sort((a, b) => a - b)[0]

  return {
    choices: all,
    shows: { kind: 'average', of: all.chosen, barsHeard: heardBars.length, barsTotal: to - from + 1 },
    at: mixdown(still(), addUp(sounding(m).filter((one) => isIn(one, m.moved)), effectsIn(m), from, to, songEnd(m))).at,
    changed: [...on.filter(isChanged).map(({ source }) => source.id), ...groupsOn.filter((group) => isChanged(group) || isBehind(group)).map(({ id }) => id)],
    reverbBehind: on.some(({ source: { id }, inSection }) => {
      const feeding = m.sources.filter(({ feeds }) => andBeyond(feeds, m.sources).has(id))
        .flatMap((source): readonly (Bars<unknown> | undefined)[] => [m.ofSources.bars.get(source.id), ...source.groups.map((group) => m.ofGroups.bars.get(group))])
      return inSection.some(([bar, { changes, pass }]) =>
        // Something new was heard from what feeds it, but not from the return, because the return was off.
        changes !== (m.changes.get(id) ?? 0) || feeding.some((bars) => (bars?.get(bar)?.newIn ?? 0) > pass))
    }),
    // With everything off the picture is silent, but it was still heard.
    oldest: oldest(sounding(m).filter(({ mixers }) => isOn(mixers))) ?? oldest(sources) ?? 'nothing heard yet',
    cannotShow: m.sources.flatMap(({ id, drawable }) => (drawable === 'yes' ? [] : [{ source: id, why: drawable }])),
  }
}
