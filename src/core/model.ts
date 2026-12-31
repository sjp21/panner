import { effectsIn, groupEffect, noEffect } from './effects'
import { dragged, dragOfListed, stillDragged } from './drag'
import {
  andBeyond, feeders, groupsAround, insideOf, isIn, isOn, mixersOf, nothingHeard, sameGroups, secondsPerBar, soloedNow, through, withEntry,
  type Bars, type GroupMeasured, type Heard, type Id, type Inside, type Kept, type Known, type Measured, type Message, type Take,
} from './known'
import { beat, edit, finishBar, finishGroupBar, isOffByHand, isSwitchedByHand } from './make'
import { applyMixers, lander, livePan } from './mixer'
import { allSettled, hear } from './moment'
import { emptyMemory, pictureOf, zeroOf, type Memory } from './picture'
import type { Song } from './sections'
import { forgetEdited, forgetRewired, forgetSent, isFromBefore, learnReverb, onTheWay, switched } from './solo'
import { isSameSolo, isSendInSolo, startSolo, withMix } from './soloed'
import { joined } from './sound'
import type { Bar, BarSpan, FromLive, Group, GroupId, Mixer, Moment, Pass, Picture, Piece, Section, Source, SourceId } from './types'

// Not exported, so nothing outside this file can look inside a Model. It has to ask look().
const inside: unique symbol = Symbol('inside')
type Side = { readonly known: Known; readonly memory: Memory }
/** The last solo. It is kept apart, so that nothing heard in it gets into the full mix. */
type Solo = Side & { readonly of: readonly Id[] }
/** What is known so far. */
export type Model = { readonly [inside]: { readonly mix: Side; readonly solo: Solo | 'none' } }

export const start = (): Model => ({ [inside]: { solo: 'none', mix: {
  memory: emptyMemory(),
  known: {
    section: { kind: 'whole song' }, playing: false, sources: [], onlyFeeding: [], groups: [], mixers: new Map(), edits: new Map(), selected: 'none', soloed: [], drag: 'none',
    ...nothingHeard(), changes: new Map(), settled: new Map(),
    reverbs: { learned: new Map(), unsure: [] }, heldSends: new Map(),
  },
} } })

export function choose({ [inside]: { mix, solo } }: Model, section: Section): Model {
  const chosen = <S extends Side>(side: S): S => ({ ...side, known: { ...side.known, section } })
  return { [inside]: { mix: chosen(mix), solo: solo === 'none' ? solo : chosen(solo) } }
}

/** Adds a stretch to what was heard. Stretches with the same sliders become one, so that most bars are kept as one piece. */
function extend<M extends (Measured | GroupMeasured) & Pick<Measured, 'through'>>(parts: readonly M[], next: M): readonly M[] {
  const last = parts[parts.length - 1]
  const conditions = ({ edit, mixers, soloed, through }: M) => JSON.stringify([edit, mixers, soloed, through])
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
function keep<I, B>(bars: ReadonlyMap<I, Bars<B>>, id: I, number: Bar, heard: Pick<Heard<B>, 'bar' | 'at' | 'changes' | 'pass' | 'seconds'>): ReadonlyMap<I, Bars<B>> {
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

const countChange = (m: Known, heardIn: readonly Id[]): Known =>
  ({ ...m, changes: new Map([...m.changes, ...heardIn.map((id) => [id, (m.changes.get(id) ?? 0) + 1] as const)]) })

/** The returns that hear any of these, also through another return. */
const returnsAfter = (m: Known, sources: readonly Source[]): ReadonlySet<SourceId> => andBeyond(sources.flatMap(({ feeds }) => feeds), feeders(m))

/** What decides how much of a track gets to a return, and where. What automation moves does the same at every replay. */
function reaching({ on, fader, pan, onAutomation, faderAutomation, panAutomation }: Mixer) {
  const sliders = [faderAutomation === 'active' || fader, panAutomation === 'active' || pan].join()
  return onAutomation === 'active' ? [onAutomation, sliders].join() : on && sliders
}

function moveMixer(m: Known, { of, mixer }: Message<'mixer moved'>): Known {
  const before = m.mixers.get(of)
  const moved = { ...m, mixers: withEntry(m.mixers, of, mixer) }
  const isSwitched = before !== undefined && isSwitchedByHand(before, mixer)
  const next = { ...(isSwitched ? switched(moved, of) : moved), switched: isSwitched ? new Set([...m.switched, of]) : m.switched, drag: before ? dragged(m, of, before, mixer, moved) : m.drag }
  const same = before === undefined || reaching(before) === reaching(mixer)
  if (same) return next
  const returns = returnsAfter(m, feeders(m).filter((source) => isIn(source, of)))
  // A group does not need to be told of a switch, because what is measured says whether it was on.
  return countChange(next, [...returns, ...(before.on === mixer.on ? groupsAround(m, of) ?? [] : [])])
}

function listSources(m: Known, { list, groups }: Message<'sources'>): Known {
  const isRegrouped = (id: SourceId) => {
    const [before, after] = [feeders(m), list].map((sources) => sources.find((source) => source.id === id))
    return !sameGroups(through(before), through(after))
  }
  // Returns that lost something, or hear it differently. A group's sends count as those of the tracks in it.
  const wasShown = (mixer: Mixer | undefined) => mixer && !isOffByHand(mixer)
  const affected = feeders(m).filter(({ id }) => wasShown(m.mixers.get(id))).flatMap(({ id, feeds }) => {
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
  const next: Known = {
    ...countChange(m, [...andBeyond(affected, [...feeders(m), ...list]), ...new Set(interrupted)]), sources: list, groups,
    // Something that comes back after it was deleted starts again. Its edits are counted from 0, and its sliders have to be sent.
    // Sliders sent ahead of the list are kept. Without them the track would be left out of the picture, and nothing would say so.
    edits: new Map([...m.edits].filter(([id]) => wasListed(id))),
    mixers: new Map([...m.mixers].filter(([id]) => has([...list, ...groups], id) || !wasListed(id))),
    heldSends: new Map([...m.heldSends].filter(([from]) => has([...list, ...groups], from)).map(([from, held]) => [from, new Set([...held].filter((to) => has(list, to)))])),
    ofSources: keepOnly(ofSources, list.map(({ id }) => id)), ofGroups: keepOnly(ofGroups, groups.map(({ id }) => id)),
    recent: new Map([...allSettled(m)].filter(([id]) => has([...list, ...groups], id))),
    selected: m.selected !== 'none' && wasListed(m.selected) && !has([...list, ...groups], m.selected) ? 'none' : m.selected,
  }
  return forgetRewired(m, { ...next, drag: dragOfListed(next) }, isRegrouped)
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
function finishGroup(m: Known, id: GroupId, song: Song, at: Moment): Known {
  const take = m.ofGroups.takes.get(id)
  const first = take?.parts[0]
  if (!first || take.changes !== (m.changes.get(id) ?? 0)) return m
  const { bar: number, pass } = first
  const heard = finishGroupBar(take.parts, spanOf(number, song.beatsPerBar))
  if (heard === 'incomplete' || heardIn(m.ofGroups.bars, id, number, pass)) return m

  /** Something in the group, unless it was off all through the bar. If nothing was measured of it, what it is now has to do. */
  const played = <I extends Id, B>({ id: one, between }: Inside<I>, { takes, bars }: Kept<I, Measured | GroupMeasured, B>) => {
    const parts = (takes.get(one)?.parts ?? []).filter((part) => part.bar === number && part.pass === pass)
    const now = mixersOf(m, one, between)
    const wasOn = parts.length > 0 ? parts.some(({ mixers }) => isOn(mixers)) : !now || isOn(now)
    const bar = heardIn(bars, one, number, pass)
    return bar || wasOn ? [{ between, bar }] : []
  }
  const inIt = insideOf(m, id)
  const tracks = inIt.tracks.flatMap((track) => played(track, m.ofSources))
  const innerGroups = inIt.groups.flatMap((group) => played(group, m.ofGroups)).map(({ between, bar }) => ({ between, bar: bar?.own }))
  if ([...tracks, ...innerGroups].some(({ bar }) => !bar)) return m

  const land = lander(livePan)
  const effectOf = effectsIn(m)
  /** What went into the group while it was on, with the sliders as they were then. */
  const wasGroupOn = ({ mixers }: Piece) => mixers.groups.some((group) => group.id === id && group.mixer.on)
  const wentIn = (inside: typeof tracks | typeof innerGroups) => inside.flatMap(({ between, bar }) => [...applyMixers((bar?.pieces ?? []).filter(wasGroupOn).map(({ sound, mixers }) => ({
    sound, own: mixers.own, groups: mixers.groups.slice(0, between.length).map(({ id, mixer }) => ({ effect: effectOf(id, number) ?? noEffect, mixer })),
  })), land).values()])
  const effect = groupEffect(heard, wentIn(tracks), wentIn(innerGroups))
  return { ...m, ofGroups: { ...m.ofGroups, bars: keep(m.ofGroups.bars, id, number, { bar: effect, at, changes: take.changes, pass, seconds: secondsPerBar(song) }) } }
}

/** A send was changed. Automation does the same at every replay, unless the user held the send until now. */
function changeSend(m: Known, { from, to, automation }: Message<'send changed'>): Known {
  const held = m.heldSends.get(from) ?? new Set()
  if (automation === 'active' && !held.has(to)) return m
  const others = [...held].filter((id) => id !== to)
  const heldSends = withEntry(m.heldSends, from, new Set(automation === 'overridden' ? [...others, to] : others))
  return forgetSent(countChange({ ...m, heldSends }, [...andBeyond([to], feeders(m))]), from, to)
}

function measure(m: Known, message: Measured | GroupMeasured): Known {
  const id = message.kind === 'measured' ? message.source : message.group
  // Measured with other groups than it has now, so it was still on its way when the track was moved.
  const isCurrent = sameGroups(groupsAround(m, id), message.mixers.groups.map((group) => group.id))
  const { song, now } = m
  if (!isCurrent || !song || now === undefined || message.edit < (m.edits.get(id) ?? 0)) return m
  const changes = m.settled.get(id) ?? 0
  const settled = message.soloed.length > 0 ? m.settled : withEntry(m.settled, id, m.changes.get(id) ?? 0)
  const next = { ...hear(m, message, song), settled }
  // From the inside out, because a group needs to know what the groups in it did.
  const depth = (group: GroupId) => groupsAround(m, group)?.length ?? 0
  const finishGroups = (heard: Known) => m.groups.map((group) => group.id).sort((a, b) => depth(b) - depth(a))
    .reduce((heard, group) => finishGroup(heard, group, song, now), heard)

  if (message.kind === 'group measured') {
    const { takes, bars } = m.ofGroups
    return finishGroups({ ...next, ofGroups: { bars, takes: withEntry(takes, message.group, withPart(takes.get(message.group), message, changes)) } })
  }
  const { source, bar: number, pass } = message
  const { takes, bars } = m.ofSources
  const span = spanOf(number, song.beatsPerBar)
  const reverbs = { ...m.reverbs, unsure: m.reverbs.unsure.filter(({ onReturn }) => onReturn !== source) }
  if (isFromBefore(m, message)) return { ...next, reverbs }
  const track = m.sources.find(({ id }) => id === message.soloed[0])
  const take = withPart(takes.get(source), { ...message, ...(track && { through: onTheWay(m, track, source) }) }, changes)
  const bar = finishBar(take.parts, span)
  const withTake = learnReverb({ ...next, reverbs, ofSources: { bars, takes: withEntry(takes, source, take) } }, take.parts, span)
  if (bar === 'incomplete') return withTake
  return finishGroups({ ...withTake, ofSources: { ...withTake.ofSources, bars: keep(bars, source, number, { bar, at: now, changes: take.changes, pass, seconds: secondsPerBar(song) }) } })
}

function update(m: Known, message: FromLive): Known {
  switch (message.kind) {
    case 'measured':
    case 'group measured':
      return measure(m, message)
    case 'edited': {
      const isEdited = (id: Id) => id === message.source
      // What feeds a soloed return is not in the picture, so no other line can say that it was edited.
      const behind = returnsAfter(m, m.onlyFeeding.filter((source) => isIn(source, message.source)))
      return forgetEdited({
        // The bar that is playing has some of it from before the edit, also in its groups.
        ...countChange(m, [...groupsAround(m, message.source) ?? [], ...behind]), edits: withEntry(m.edits, message.source, edit(Math.max(message.edit, m.edits.get(message.source) ?? 0))),
        ofSources: markEdited(m.ofSources, isEdited, message.bars), ofGroups: markEdited(m.ofGroups, isEdited, message.bars),
      }, message.source, message.bars)
    }
    case 'mixer moved':
      return moveMixer(m, message)
    case 'sources':
      return listSources(m, message)
    case 'send changed':
      return changeSend(m, message)
    case 'playback':
      if (!message.playing || m.playing) return { ...m, playing: message.playing, recent: message.playing ? m.recent : new Map() }
      // A bar cannot go on after a stop. And whatever changed while the song stood still, the returns now hear from the start.
      return {
        ...m, playing: true, settled: m.changes, switched: new Set(), reverbs: { ...m.reverbs, unsure: [] }, ofSources: { ...m.ofSources, takes: new Map() }, ofGroups: { ...m.ofGroups, takes: new Map() },
      }
    case 'clock':
      return { ...m, now: message.now, drag: stillDragged(m.drag, message.now) }
    case 'song': {
      const same = !m.song || (m.song.tempo === message.tempo && m.song.beatsPerBar === message.beatsPerBar)
      const next = { ...m, song: message }
      return same ? next : {
        ...next, reverbs: { ...m.reverbs, learned: new Map() },
        ofSources: markEdited(m.ofSources, () => true, 'all'), ofGroups: markEdited(m.ofGroups, () => true, 'all'),
      }
    }
    case 'loop brace':
      return { ...m, brace: message }
    case 'solo':
      // The moving picture starts again, because something else is heard from now on.
      return isSameSolo(m.soloed, message.soloed) ? m : { ...m, soloed: message.soloed, recent: new Map(), switched: new Set() }
    case 'selected':
      return { ...m, selected: message.source }
  }
}

/** The solo hears what is measured during it, and everything else that the full mix is told. `mix` is what is known after the message. */
function follow(solo: Solo | 'none', mix: Known, message: FromLive): Solo | 'none' {
  if (message.kind === 'solo' && message.soloed.length > 0 && (solo === 'none' || !isSameSolo(solo.of, message.soloed))) {
    return { of: message.soloed, known: startSolo(mix, message.soloed), memory: emptyMemory() }
  }
  if (solo === 'none') return solo
  const { of, known } = solo
  const heard = (): Known => {
    switch (message.kind) {
      case 'measured':
      case 'group measured':
        // For the solo itself this is normal playback of a smaller mix.
        return isSameSolo(of, message.soloed) ? update(known, { ...message, soloed: [] }) : known
      case 'send changed':
        return isSendInSolo(mix.sources, of, message) ? update(known, message) : known
      default:
        return update(known, message)
    }
  }
  return { ...solo, known: withMix(heard(), mix, of) }
}

export function receive({ [inside]: { mix, solo } }: Model, message: FromLive): Model {
  const known = update(mix.known, message)
  return { [inside]: { mix: { ...mix, known }, solo: follow(solo, known, message) } }
}

export const look = ({ [inside]: { mix, solo } }: Model): Picture =>
  (solo === 'none' || soloedNow(mix.known).length === 0 ? pictureOf(mix.known, mix.memory) : pictureOf(solo.known, solo.memory, () => zeroOf(mix.known, mix.memory)))
