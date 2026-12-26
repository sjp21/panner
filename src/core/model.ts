import { beat, edit, finishBar, finishGroupBar } from './make'
import { addUp, mixdown, type Listened, type Sum } from './mixdown'
import { choices, type Song } from './sections'
import { joined } from './sound'
import type {
  Bar, BarSpan, BarState, Edit, FromLive, Group, GroupId, Mixer, Mixers, Moment, Picture, Section, Source, SourceId, WholeBar, WholeGroupBar,
} from './types'

type Id = SourceId | GroupId
type Message<Kind> = Extract<FromLive, { kind: Kind }>
type Measured = Message<'measured'>
type GroupMeasured = Message<'group measured'>

/** `changes` is how often what feeds a return had changed when the bar was heard. For a track or a group it stays 0. */
type Heard<B> = Exclude<BarState<B>, { state: 'not heard' }> & { readonly changes: number }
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
/** What is known so far. Only core looks inside. */
export type Model = {
  readonly known: Known
  /** Everything but `moved` added up, worked out once it is needed. So a moving slider needs only its own sound redone. */
  readonly still: () => Sum
}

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
const isOn = ({ own, groups }: Mixers) => own.on && groups.every(({ mixer }) => mixer.on)

type Drawn = Listened & { readonly source: Source; readonly bars: Bars<WholeBar> }
const drawn = (m: Known): readonly Drawn[] => m.sources.flatMap((source) => {
  const mixers = mixersOf(m, source.id, source.groups)
  return source.drawable === 'yes' && mixers ? [{ source, mixers, bars: m.ofSources.bars.get(source.id) ?? new Map() }] : []
})

const isIn = ({ id, groups }: Source, whose: Id | 'none') => id === whose || groups.some((group) => group === whose)

function modelOf(known: Known): Model {
  const { from, to } = choices(known.section, known.song, known.brace).chosen
  let sum: Sum | undefined
  return { known, still: () => (sum ??= addUp(drawn(known).filter(({ source }) => !isIn(source, known.moved)), from, to)) }
}

export function start(): Model {
  return modelOf({
    section: { kind: 'whole song' }, playing: false, sources: [], groups: [], mixers: new Map(), edits: new Map(), moved: 'none',
    ofSources: { takes: new Map(), bars: new Map() }, ofGroups: { takes: new Map(), bars: new Map() }, changes: new Map(), settled: new Map(),
  })
}

export function choose({ known }: Model, section: Section): Model {
  return modelOf({ ...known, section })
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
  const heard = kept.bars.get(id) ?? new Map<Bar, Heard<B>>()
  return {
    takes: withEntry(kept.takes, id, take),
    bars: bar === 'incomplete' ? kept.bars : withEntry(kept.bars, id, withEntry(heard, part.bar, { state: 'heard', bar, at, changes: take.changes })),
  }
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

/** Returns that hear any of these sources, directly or through another return. */
function returnsAfter(m: Known, sources: readonly Source[]): ReadonlySet<SourceId> {
  const reached = new Set(sources.flatMap(({ feeds }) => feeds))
  // This loop also visits what is added on the way.
  for (const id of reached) for (const { feeds } of m.sources.filter((source) => source.id === id)) feeds.forEach((next) => reached.add(next))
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
  return same ? next : countChange(next, returnsAfter(m, m.sources.filter((source) => isIn(source, of))))
}

function listSources(m: Known, { list, groups }: Message<'sources'>): Known {
  const deleted = m.sources.filter(({ id }) => !list.some((source) => source.id === id) && m.mixers.get(id)?.on)
  const regrouped = list.filter(({ id, groups }) => m.sources.some((source) => source.id === id && source.groups.join() !== groups.join()))
  const ofSources = markEdited(m.ofSources, (id) => regrouped.some((source) => source.id === id), 'all')
  return {
    ...countChange(m, returnsAfter(m, deleted)), sources: list, groups,
    ofSources: keepOnly(ofSources, list.map(({ id }) => id)), ofGroups: keepOnly(m.ofGroups, groups.map(({ id }) => id)),
  }
}

function measure(m: Known, message: Measured | GroupMeasured): Known {
  const id = message.kind === 'measured' ? message.source : message.group
  const isListed = [...m.sources, ...m.groups].some((listed) => listed.id === id)
  if (!isListed || !m.song || m.now === undefined || message.edit < (m.edits.get(id) ?? 0)) return m
  const { beatsPerBar } = m.song
  const bar = { from: beat((message.bar - 1) * beatsPerBar), to: beat(message.bar * beatsPerBar) }
  if (message.kind === 'group measured') {
    return { ...m, ofGroups: hear(m.ofGroups, message.group, message, finishGroupBar, { bar, at: m.now, changes: 0 }) }
  }
  const { source } = message
  return {
    ...m,
    ofSources: hear(m.ofSources, source, message, finishBar, { bar, at: m.now, changes: m.settled.get(source) ?? 0 }),
    settled: withEntry(m.settled, source, m.changes.get(source) ?? 0),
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
      return countChange(m, new Set([message.to, ...returnsAfter(m, m.sources.filter(({ id }) => id === message.to))]))
    case 'playback':
      // Whatever changed while the song stood still, the returns now hear it from the start.
      return { ...m, playing: message.playing, settled: message.playing && !m.playing ? m.changes : m.settled }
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

export function receive({ known: m, still }: Model, message: FromLive): Model {
  const next = update(m, message)
  // A new list of sources always comes with new bars.
  const sameSound = next.ofSources.bars === m.ofSources.bars && next.song === m.song && next.brace === m.brace
  // If the same thing moved last, no other slider can have moved.
  return sameSound && next.moved === m.moved ? { known: next, still } : modelOf(next)
}

export function look({ known: m, still }: Model): Look {
  const all = choices(m.section, m.song, m.brace)
  const { from, to } = all.chosen
  const sources = drawn(m).map((source) => ({ ...source, inSection: [...source.bars].filter(([bar]) => bar >= from && bar <= to) }))
  const heardBars = [...new Set(sources.flatMap(({ inSection }) => inSection.map(([bar]) => bar)))]
  const on = sources.filter(({ mixers }) => isOn(mixers))

  const isChanged = (bars: Bars<unknown> | undefined) => heardBars.some((bar) => bars?.get(bar)?.state !== 'heard')
  const changedGroups = m.groups.filter(({ id }) => {
    const inside = m.sources.find(({ drawable, groups }) => drawable === 'yes' && groups.includes(id))
    const mixers = inside && mixersOf(m, id, inside.groups.slice(inside.groups.indexOf(id) + 1))
    return mixers && isOn(mixers) && isChanged(m.ofGroups.bars.get(id))
  })
  const oldest = (among: typeof sources) => among.flatMap(({ inSection }) => inSection.map(([, { at }]) => at)).sort((a, b) => a - b)[0]

  return {
    choices: all,
    shows: { kind: 'average', of: all.chosen, barsHeard: heardBars.length, barsTotal: to - from + 1 },
    at: mixdown(still(), addUp(sources.filter(({ source }) => isIn(source, m.moved)), from, to)).at,
    changed: [...on.filter(({ bars }) => isChanged(bars)).map(({ source }) => source.id), ...changedGroups.map(({ id }) => id)],
    reverbBehind: on.some(({ source, inSection }) => inSection.some(([, { changes }]) => changes !== (m.changes.get(source.id) ?? 0))),
    // With everything off the picture is silent, but it was still heard.
    oldest: oldest(on) ?? oldest(sources) ?? 'nothing heard yet',
    cannotShow: m.sources.flatMap(({ id, drawable }) => (drawable === 'yes' ? [] : [{ source: id, why: drawable }])),
  }
}
