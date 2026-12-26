import { beat, edit, finishBar, finishGroupBar } from './make'
import { addUp, mixdown, type Listened, type Sum } from './mixdown'
import { choices, type Song } from './sections'
import { joined } from './sound'
import type {
  Bar, BarSpan, BarState, Edit, FromLive, Group, GroupId, Mixer, Mixers, Moment, Pass, Picture, Section, Source, SourceId, WholeBar, WholeGroupBar,
} from './types'

type Id = SourceId | GroupId
type Message<Kind> = Extract<FromLive, { kind: Kind }>
type Measured = Message<'measured'>
type GroupMeasured = Message<'group measured'>

type Heard<B> = Exclude<BarState<B>, { state: 'not heard' }> & {
  /** How often what feeds a return had changed when the bar was heard. For a track or a group it stays 0. */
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
  readonly ofGroups: Kept<GroupId, GroupMeasured, WholeGroupBar>
  /** How often something that feeds a return has changed. */
  readonly changes: ReadonlyMap<SourceId, number>
  /** The same count, at the moment that the return's next measurement began. */
  readonly settled: ReadonlyMap<SourceId, number>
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
const sameGroups = (one: readonly GroupId[] | undefined, other: readonly GroupId[]) =>
  one?.length === other.length && one.every((id, i) => id === other[i])
const isOn = ({ own, groups }: Mixers) => own.on && groups.every(({ mixer }) => mixer.on)

type Drawn = Listened & { readonly source: Source; readonly bars: Bars<WholeBar> }
const drawn = (m: Known): readonly Drawn[] => m.sources.flatMap((source) => {
  const mixers = mixersOf(m, source.id, source.groups)
  return source.drawable === 'yes' && mixers ? [{ source, mixers, bars: m.ofSources.bars.get(source.id) ?? new Map() }] : []
})

const isIn = ({ id, groups }: Source, whose: Id | 'none') => id === whose || groups.some((group) => group === whose)

const songEnd = (m: Known) => choices(m.section, m.song, m.brace).wholeSong.to

function modelOf(known: Known): Model {
  const { from, to } = choices(known.section, known.song, known.brace).chosen
  let sum: Sum | undefined
  const still = () => (sum ??= addUp(drawn(known).filter(({ source }) => !isIn(source, known.moved)), from, to, songEnd(known)))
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

/** Takes in one measurement. The bar counts once all of it was heard: until then, what was heard before stays. */
function hear<I, M extends Measured | GroupMeasured, B>(
  kept: Kept<I, M, B>, id: I, part: M, finish: (parts: readonly M[], bar: BarSpan) => B | 'incomplete',
  { bar: span, at, changes }: { readonly bar: BarSpan; readonly at: Moment; readonly changes: number },
): Kept<I, M, B> {
  const before = kept.takes.get(id)
  const first = before?.parts[0]
  const goesOn = first?.bar === part.bar && first.pass === part.pass
  const take = before && goesOn ? { ...before, parts: extend(before.parts, part) } : { parts: [part], changes }
  const bar = finish(take.parts, span)
  const takes = withEntry(kept.takes, id, take)
  if (bar === 'incomplete') return { takes, bars: kept.bars }
  const heard = kept.bars.get(id) ?? new Map<Bar, Heard<B>>()
  const was = heard.get(part.bar)
  const { pass } = part
  const now = { state: 'heard', bar, at, changes: take.changes, pass, newIn: was?.state === 'heard' ? was.newIn : pass } as const
  return { takes, bars: withEntry(kept.bars, id, withEntry(heard, part.bar, now)) }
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
const countChange = (m: Known, returns: ReadonlySet<SourceId>): Known =>
  ({ ...m, changes: new Map([...m.changes, ...[...returns].map((id) => [id, (m.changes.get(id) ?? 0) + 1] as const)]) })

/** What decides how much of a track gets to a return, and where. A slider that automation moves does the same at every replay. */
const reaching = ({ on, fader, pan, faderAutomation, panAutomation }: Mixer) =>
  on && [faderAutomation === 'active' || fader, panAutomation === 'active' || pan].join()

function moveMixer(m: Known, { of, mixer }: Message<'mixer moved'>): Known {
  const before = m.mixers.get(of)
  const next = { ...m, mixers: withEntry(m.mixers, of, mixer), moved: of }
  const same = before === undefined || reaching(before) === reaching(mixer)
  return same ? next : countChange(next, andBeyond(m.sources.filter((source) => isIn(source, of)).flatMap(({ feeds }) => feeds), m.sources))
}

function listSources(m: Known, { list, groups }: Message<'sources'>): Known {
  const isRegrouped = (id: SourceId) => {
    const [before, after] = [m.sources, list].map((sources) => sources.find((source) => source.id === id))
    return before !== undefined && after !== undefined && !sameGroups(before.groups, after.groups)
  }
  // Returns that lost something, or hear it differently. A group's sends count as those of the tracks in it.
  const affected = m.sources.filter(({ id }) => m.mixers.get(id)?.on).flatMap(({ id, feeds }) => {
    const now = list.find((source) => source.id === id)?.feeds ?? []
    return isRegrouped(id) ? [...feeds, ...now] : feeds.filter((to) => !now.includes(to))
  })
  const ofSources = markEdited(m.ofSources, isRegrouped, 'all')
  const has = (listed: readonly (Source | Group)[], id: Id) => listed.some((one) => one.id === id)
  const wasListed = (id: Id) => has([...m.sources, ...m.groups], id)
  return {
    ...countChange(m, andBeyond(affected, [...m.sources, ...list])), sources: list, groups,
    // Something that comes back after it was deleted starts again. Its edits are counted from 0, and its sliders have to be sent.
    // Sliders sent ahead of the list are kept. Without them the track would be left out of the picture, and nothing would say so.
    edits: new Map([...m.edits].filter(([id]) => wasListed(id))),
    mixers: new Map([...m.mixers].filter(([id]) => has([...list, ...groups], id) || !wasListed(id))),
    ofSources: keepOnly(ofSources, list.map(({ id }) => id)), ofGroups: keepOnly(m.ofGroups, groups.map(({ id }) => id)),
  }
}

function measure(m: Known, message: Measured | GroupMeasured): Known {
  const id = message.kind === 'measured' ? message.source : message.group
  // Measured with other groups than it has now, so it was still on its way when the track was moved.
  const isCurrent = sameGroups(groupsAround(m, id), message.mixers.groups.map((group) => group.id))
  if (!isCurrent || !m.song || m.now === undefined || message.edit < (m.edits.get(id) ?? 0)) return m
  const { beatsPerBar } = m.song
  const bar = { from: beat((message.bar - 1) * beatsPerBar), to: beat(message.bar * beatsPerBar) }
  if (message.kind === 'group measured') {
    return { ...m, ofGroups: hear(m.ofGroups, message.group, message, finishGroupBar, { bar, at: m.now, changes: 0 }) }
  }
  const { source } = message
  return {
    ...m,
    ofSources: hear(m.ofSources, source, message, finishBar, { bar, at: m.now, changes: m.settled.get(source) ?? 0 }),
    settled: message.soloed.length > 0 ? m.settled : withEntry(m.settled, source, m.changes.get(source) ?? 0),
  }
}

function update(m: Known, message: FromLive): Known {
  switch (message.kind) {
    case 'measured':
    case 'group measured':
      return measure(m, message)
    case 'edited': {
      const isEdited = (id: Id) => id === message.source
      return {
        ...m, edits: withEntry(m.edits, message.source, edit(Math.max(message.edit, m.edits.get(message.source) ?? 0))),
        ofSources: markEdited(m.ofSources, isEdited, message.bars), ofGroups: markEdited(m.ofGroups, isEdited, message.bars),
      }
    }
    case 'mixer moved':
      return moveMixer(m, message)
    case 'sources':
      return listSources(m, message)
    case 'send changed':
      return countChange(m, andBeyond([message.to], m.sources))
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
  const sameSound = next.ofSources.bars === m.ofSources.bars && next.song === m.song && next.brace === m.brace
  // If the same thing moved last, no other slider can have moved.
  return sameSound && next.moved === m.moved ? { [inside]: { known: next, still } } : modelOf(next)
}

export function look({ [inside]: { known: m, still } }: Model): Look {
  const all = choices(m.section, m.song, m.brace)
  const { from, to } = all.chosen
  const sources = drawn(m).map((source) => ({ ...source, inSection: [...source.bars].filter(([bar]) => bar >= from && bar <= to) }))
  const heardBars = [...new Set(sources.flatMap(({ inSection }) => inSection.map(([bar]) => bar)))]
  const on = sources.filter(({ mixers }) => isOn(mixers))

  const isChanged = (bars: Bars<unknown> | undefined) => heardBars.some((bar) => bars?.get(bar)?.state !== 'heard')
  const changedGroups = m.groups.filter(({ id }) => {
    const mixers = mixersOf(m, id, groupsAround(m, id) ?? [])
    const isDrawn = m.sources.some(({ drawable, groups }) => drawable === 'yes' && groups.includes(id))
    return isDrawn && mixers && isOn(mixers) && isChanged(m.ofGroups.bars.get(id))
  })
  const oldest = (among: typeof sources) => among.flatMap(({ inSection }) => inSection.map(([, { at }]) => at)).sort((a, b) => a - b)[0]

  return {
    choices: all,
    shows: { kind: 'average', of: all.chosen, barsHeard: heardBars.length, barsTotal: to - from + 1 },
    at: mixdown(still(), addUp(sources.filter(({ source }) => isIn(source, m.moved)), from, to, songEnd(m))).at,
    changed: [...on.filter(({ bars }) => isChanged(bars)).map(({ source }) => source.id), ...changedGroups.map(({ id }) => id)],
    reverbBehind: on.some(({ source: { id }, inSection }) => {
      const feeding = m.sources.filter(({ feeds }) => andBeyond(feeds, m.sources).has(id)).map((source) => m.ofSources.bars.get(source.id))
      return inSection.some(([bar, { changes, pass }]) =>
        // Something new was heard from what feeds it, but not from the return, because the return was off.
        changes !== (m.changes.get(id) ?? 0) || feeding.some((bars) => (bars?.get(bar)?.newIn ?? 0) > pass))
    }),
    // With everything off the picture is silent, but it was still heard.
    oldest: oldest(on) ?? oldest(sources) ?? 'nothing heard yet',
    cannotShow: m.sources.flatMap(({ id, drawable }) => (drawable === 'yes' ? [] : [{ source: id, why: drawable }])),
  }
}
