import { beat, edit, type Bar, type GroupId, type Moment, type Pass, type SourceId } from '../units'
import type { FromLive, Group, Mixer, Mixers, Source } from '../shapes'
import { blend, groupEffect, isSilent, noEffect, type Stretch } from '../mixer'
import { finishBar, finishGroupBar, isOffByHand, isSwitchedByHand, withOwnSound, type BarSpan, type Piece } from './bars'
import { dragged, dragOfListed, stillDragged } from './drag'
import { tracksHeardOn } from './fed'
import {
  andBeyond, feeders, groupsAround, insideOf, isIn, isOn, isShown, mixersOf, nothingHeard, placesNow, placesSince, sameGroups, secondsPerBar, through, wasMoved, withEntry, withPlace,
  type Bars, type GroupMeasured, type Heard, type Id, type Inside, type Kept, type Known, type Measured, type Message, type Take,
} from './known'
import { changedInList, listenersTo } from './listeners'
import { allSettled, hear } from './now'
import type { Song } from './sections'
import { forgetEdited, forgetRewired, forgetSent, isFromBefore, learnReverb, onTheWay, switched } from './solo'
import { isSameSolo } from './soloed'

export const nothingYet: Known = {
  section: { kind: 'whole song' }, playing: false, hasSounded: false, sources: [], onlyFeeding: [], groups: [], mixers: new Map(), edits: new Map(), selected: 'none', soloed: [], soloElsewhere: false, sitsOn: 'none', help: '', isChecked: true, doSessionClipsPlay: false, drag: 'none',
  ...nothingHeard(), changes: new Map(), settled: new Map(),
  reverbs: { learned: new Map(), unsure: [] }, heldSends: new Map(),
}

/** Adds a stretch to what was heard. Stretches with the same sliders become one, so that most bars are kept as one piece. */
function extend<M extends (Measured | GroupMeasured) & Pick<Measured, 'through'>>(parts: readonly M[], next: M): readonly M[] {
  const last = parts[parts.length - 1]
  const conditions = ({ edit, mixers, soloed, through }: M) => JSON.stringify([edit, mixers, soloed, through])
  if (!last || last.to !== next.from || conditions(last) !== conditions(next)) return [...parts, next]
  return [...parts.slice(0, -1), { ...last, to: next.to, sound: blend([{ sound: last.sound, level: 1 }, { sound: next.sound, level: 1 }]) }]
}

/** The bar that is playing, with one more measurement. */
function withPart<M extends Measured | GroupMeasured>(before: Take<M> | undefined, part: M, changes: number, isMoved: boolean): Take<M> {
  const first = before?.parts[0]
  const goesOn = first?.bar === part.bar && first.pass === part.pass
  const { withSessionClips = false } = part
  return before && goesOn ? { ...before, parts: extend(before.parts, part), isMoved: before.isMoved || isMoved, withSessionClips: before.withSessionClips || withSessionClips }
    : { parts: [part], changes, isMoved, withSessionClips }
}

/** Keeps a bar that was heard, instead of what was heard of it before. */
function keep<I, B>(bars: ReadonlyMap<I, Bars<B>>, id: I, number: Bar, heard: Pick<Heard<B>, 'bar' | 'at' | 'changes' | 'pass' | 'seconds' | 'isMoved' | 'withSessionClips' | 'tracks'>): ReadonlyMap<I, Bars<B>> {
  const before = bars.get(id) ?? new Map<Bar, Heard<B>>()
  const was = before.get(number)
  const newIn = was?.state === 'heard' ? was.newIn : heard.pass
  return withEntry(bars, id, withEntry(before, number, { state: 'heard', ...heard, newIn, isLoudnessOld: false, holdsOld: false }))
}

/** What an edit makes of a bar. Another tempo does not make it louder or quieter. */
type Since = Pick<Heard<unknown>, 'isLoudnessOld' | 'holdsOld'>
const [edited_, sameLoudness, inWhatItTakesIn]: readonly [Since, Since, Since] = [{ isLoudnessOld: true, holdsOld: false }, { isLoudnessOld: false, holdsOld: false }, { isLoudnessOld: true, holdsOld: true }]
/** Marks what was heard as edited since, and throws away the bar that is playing. */
function markEdited<I, M, B>({ takes, bars }: Kept<I, M, B>, whose: (id: I) => boolean, edited: readonly Bar[] | 'all', since = edited_): Kept<I, M, B> {
  return {
    takes: new Map([...takes].filter(([id]) => !whose(id))),
    bars: new Map([...bars].map(([id, heard]) => [id, !whose(id) ? heard : new Map([...heard].map(([bar, was]) =>
      [bar, edited === 'all' || edited.includes(bar) ? { ...was, state: 'edited since heard', isLoudnessOld: was.isLoudnessOld || since.isLoudnessOld, holdsOld: was.holdsOld || since.holdsOld } : was]))])),
  }
}

const keepOnly = <I, M, B>({ takes, bars }: Kept<I, M, B>, ids: readonly I[]): Kept<I, M, B> => ({
  takes: new Map([...takes].filter(([id]) => ids.includes(id))), bars: new Map([...bars].filter(([id]) => ids.includes(id))),
})

const countChange = (m: Known, heardIn: readonly Id[]): Known =>
  ({ ...m, changes: new Map([...m.changes, ...heardIn.map((id) => [id, (m.changes.get(id) ?? 0) + 1] as const)]) })

/** Something changed that other tracks may take in and play again. Its own switch does not change what a track takes in while it is on. */
function changeWhatIsTakenIn(m: Known, changed: readonly Id[], bars: readonly Bar[] | 'all' = 'all', except: Id | 'none' = 'none'): Known {
  const isMarked = (id: SourceId) => bars === 'all' && !m.ofSources.takes.has(id) && [...m.ofSources.bars.get(id)?.values() ?? []].every(({ holdsOld }) => holdsOld)
  const listeners = listenersTo(m, changed).filter(({ id }) => id !== except && !isMarked(id))
  if (listeners.length === 0) return m
  return countChange({ ...m, ofSources: markEdited(m.ofSources, (id) => listeners.some((one) => one.id === id), bars, inWhatItTakesIn) }, [...new Set(listeners.flatMap(({ groups }) => groups))])
}

/** The returns that hear any of these, also through another return. */
const returnsAfter = (m: Known, sources: readonly Source[]): ReadonlySet<SourceId> => andBeyond(sources.flatMap(({ feeds }) => feeds), feeders(m))

/** What decides how much of a track gets to a return, and where. What automation moves does the same at every replay. */
function reaching({ on, fader, pan, onAutomation, faderAutomation, panAutomation }: Mixer) {
  const sliders = [faderAutomation === 'active' || fader, panAutomation === 'active' || pan].join()
  return onAutomation === 'active' ? [onAutomation, sliders].join() : on && sliders
}

function moveMixer(m: Known, { of, mixer }: Message<'mixer moved'>): Known {
  const before = m.mixers.get(of)
  const moved = { ...m, mixers: withEntry(m.mixers, of, mixer), places: m.playing ? withEntry(m.places, of, withPlace(m.places.get(of), before, mixer)) : m.places }
  const isSwitched = before !== undefined && isSwitchedByHand(before, mixer)
  const next = { ...(isSwitched ? switched(moved, of) : moved), switched: isSwitched ? new Set([...m.switched, of]) : m.switched, drag: before ? dragged(m, of, before, mixer, moved) : m.drag }
  const same = before === undefined || reaching(before) === reaching(mixer)
  if (same) return next
  const returns = returnsAfter(m, feeders(m).filter((source) => isIn(source, of)))
  // A group does not need to be told of a switch, because what is measured says whether it was on.
  const isOnlySwitched = before.on !== mixer.on && reaching({ ...before, on: mixer.on }) === reaching(mixer)
  return changeWhatIsTakenIn(countChange(next, [...returns, ...(before.on === mixer.on ? groupsAround(m, of) ?? [] : [])]), [of], 'all', isOnlySwitched ? of : 'none')
}

/** A track that takes in something else now, or nothing any more, was heard with other sound in it. */
function listSources(known: Known, message: Message<'sources'>): Known {
  const isOtherInput = (id: SourceId) => feeders(known).some((was) => was.id === id && message.list.some((is) => is.id === id && is.listensTo !== was.listensTo))
  const m = changeWhatIsTakenIn(known, changedInList(known, message.list))
  return listThese({ ...m, ofSources: markEdited(m.ofSources, isOtherInput, 'all', inWhatItTakesIn) }, message)
}
function listThese(m: Known, { list, groups }: Message<'sources'>): Known {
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

/** Whether something in a group was off all through a bar, going by what it told about that bar and not by its switch now. */
function wasOffAllBar(m: Known, { id, between }: Inside, take: Take<Measured | GroupMeasured> | undefined, { number, pass, span }: { readonly number: Bar; readonly pass: Pass; readonly span: BarSpan }): boolean {
  if (!take) {
    const now = mixersOf(m, id, between)
    const wasOffBeforePlaying = now !== undefined && !isShown(now) && !m.switched.has(id)
    return wasOffBeforePlaying
  }
  const { parts } = take
  const hasToldWholeBar = parts[0]?.bar === number && parts[0].pass === pass && parts[0].from === span.from && parts[parts.length - 1]?.to === span.to
  const reachesGroup = ({ own, groups }: Mixers) => isOn({ own, groups: groups.slice(0, between.length + 1) })
  return hasToldWholeBar && !parts.some(({ mixers }) => reachesGroup(mixers))
}

/**
 * Works out what a group's effects did in the bar it just played. That needs everything in it that was on for any of the bar, heard
 * in the same pass, and no change to any of it on the way, and no slider in it moved. Until then the bar waits, because a track may send its last stretch after the group.
 */
function finishGroup(m: Known, id: GroupId, song: Song, at: Moment): Known {
  const take = m.ofGroups.takes.get(id)
  const first = take?.parts[0]
  if (!first || take.changes !== (m.changes.get(id) ?? 0)) return m
  const { bar: number, pass } = first
  const span = spanOf(number, song.beatsPerBar)
  const heard = finishGroupBar(take.parts, span)
  if (heard === 'incomplete' || heardIn(m.ofGroups.bars, id, number, pass)) return m

  /** Something in the group, unless it was off all through the bar. */
  const played = <I extends Id, B>({ id: one, between }: Inside<I>, { takes, bars }: Kept<I, Measured | GroupMeasured, B>) => {
    const bar = heardIn(bars, one, number, pass)
    return !bar && wasOffAllBar(m, { id: one, between }, takes.get(one), { number, pass, span }) ? [] : [{ id: one, between, bar, isMoved: bars.get(one)?.get(number)?.isMoved }]
  }
  const inIt = insideOf(m, id)
  const tracks = inIt.tracks.flatMap((track) => played(track, m.ofSources))
  const innerGroups = inIt.groups.flatMap((group) => played(group, m.ofGroups)).map(({ bar, ...one }) => ({ ...one, bar: bar?.own }))
  if ([...tracks, ...innerGroups].some(({ bar, isMoved }) => !bar || isMoved)) return m

  /** What went into the group while it was on, with the sliders as they were then. */
  const wasGroupOn = ({ mixers }: Piece) => mixers.groups.some((group) => group.id === id && group.mixer.on)
  const wentIn = (inside: typeof tracks | typeof innerGroups): readonly Stretch[] => inside.flatMap(({ between, bar }) => (bar?.pieces ?? []).filter(wasGroupOn).map(({ sound, mixers }) => ({
    sound, own: mixers.own, groups: mixers.groups.slice(0, between.length).map(({ id, mixer }) => ({ effect: m.ofGroups.bars.get(id)?.get(number)?.bar ?? noEffect, mixer })),
  })))
  const effect = withOwnSound(heard, groupEffect(heard.pieces.map(({ sound }) => sound), wentIn(tracks), wentIn(innerGroups)))
  const kept = { bar: effect, at, changes: take.changes, pass, seconds: secondsPerBar(song), isMoved: take.isMoved, withSessionClips: take.withSessionClips, tracks: new Set(tracks.map((track) => track.id)) }
  return { ...m, ofGroups: { ...m.ofGroups, bars: keep(m.ofGroups.bars, id, number, kept) } }
}

/** A send was changed. Automation does the same at every replay, unless the user held the send until now. */
function changeSend(m: Known, { from, to, automation }: Message<'send changed'>): Known {
  const held = m.heldSends.get(from) ?? new Set()
  if (automation === 'active' && !held.has(to)) return m
  const others = [...held].filter((id) => id !== to)
  const heldSends = withEntry(m.heldSends, from, new Set(automation === 'overridden' ? [...others, to] : others))
  return changeWhatIsTakenIn(forgetSent(countChange({ ...m, heldSends }, [...andBeyond([to], feeders(m))]), from, to), [to])
}

function measure(m: Known, message: Measured | GroupMeasured): Known {
  const id = message.kind === 'measured' ? message.source : message.group
  // Measured with other groups than it has now, so it was still on its way when the track was moved.
  const isCurrent = sameGroups(groupsAround(m, id), message.mixers.groups.map((group) => group.id))
  const { song, now } = m
  if (!isCurrent || !song || now === undefined || message.edit < (m.edits.get(id) ?? 0)) return m
  const changes = (message.beganBeforeChange ? m.settled : m.changes).get(id) ?? 0
  const isMoved = wasMoved(m, id, message)
  const next = { ...hear(m, message, { song, cameAt: now, wasMoved: isMoved, changes }), settled: message.soloed.length > 0 ? m.settled : withEntry(m.settled, id, changes), places: withEntry(m.places, id, placesSince(m.places.get(id), message.mixers.own)), hasSounded: m.hasSounded || !isSilent(message.sound) }
  // From the inside out, because a group needs to know what the groups in it did.
  const depth = (group: GroupId) => groupsAround(m, group)?.length ?? 0
  const finishGroups = (heard: Known) => m.groups.map((group) => group.id).sort((a, b) => depth(b) - depth(a))
    .reduce((heard, group) => finishGroup(heard, group, song, now), heard)

  if (message.kind === 'group measured') {
    const { takes, bars } = m.ofGroups
    return finishGroups({ ...next, ofGroups: { bars, takes: withEntry(takes, message.group, withPart(takes.get(message.group), message, changes, isMoved)) } })
  }
  const { source, bar: number, pass } = message
  const { takes, bars } = m.ofSources
  const span = spanOf(number, song.beatsPerBar)
  const reverbs = message.beganBeforeChange ? m.reverbs : { ...m.reverbs, unsure: m.reverbs.unsure.filter(({ onReturn }) => onReturn !== source) }
  if (isFromBefore({ reverbs }, message)) return { ...next, reverbs }
  const track = m.sources.find(({ id }) => id === message.soloed[0])
  const take = withPart(takes.get(source), { ...message, ...(track && { through: onTheWay(m, track, source) }) }, changes, isMoved)
  const bar = finishBar(take.parts, span)
  const withTake = learnReverb({ ...next, reverbs, ofSources: { bars, takes: withEntry(takes, source, take) } }, take.parts, span)
  const withBar = bar === 'incomplete' ? withTake
    : { ...withTake, ofSources: { ...withTake.ofSources, bars: keep(bars, source, number, { bar, at: now, changes: take.changes, pass, seconds: secondsPerBar(song), isMoved: take.isMoved, withSessionClips: take.withSessionClips, tracks: tracksHeardOn(m, source, take.changes) }) } }
  return finishGroups(withBar)
}

export function update(m: Known, message: FromLive): Known {
  switch (message.kind) {
    case 'measured':
    case 'group measured':
      return measure(m, message)
    case 'edited': {
      const isEdited = (id: Id) => id === message.source
      // What feeds a soloed return is not in the picture, so no other line can say that it was edited.
      const behind = returnsAfter(m, m.onlyFeeding.filter((source) => isIn(source, message.source)))
      return changeWhatIsTakenIn(forgetEdited({
        // The bar that is playing has some of it from before the edit, also in its groups.
        ...countChange(m, [...groupsAround(m, message.source) ?? [], ...behind]), edits: withEntry(m.edits, message.source, edit(Math.max(message.edit, m.edits.get(message.source) ?? 0))),
        ofSources: markEdited(m.ofSources, isEdited, message.bars), ofGroups: markEdited(m.ofGroups, isEdited, message.bars),
      }, message.source, message.bars), [message.source], message.bars)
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
        ...m, playing: true, hasSounded: false, settled: m.changes, switched: new Set(), places: placesNow(m.mixers), reverbs: { ...m.reverbs, unsure: [] }, ofSources: { ...m.ofSources, takes: new Map() }, ofGroups: { ...m.ofGroups, takes: new Map() },
      }
    case 'clock':
      return { ...m, now: message.now, drag: stillDragged(m.drag, message.now) }
    case 'song': {
      const same = !m.song || (m.song.tempo === message.tempo && m.song.beatsPerBar === message.beatsPerBar)
      const next = { ...m, song: message }
      return same ? next : {
        ...next, reverbs: { ...m.reverbs, learned: new Map() },
        ofSources: markEdited(m.ofSources, () => true, 'all', sameLoudness), ofGroups: markEdited(m.ofGroups, () => true, 'all', sameLoudness),
      }
    }
    case 'loop brace':
      return { ...m, brace: message }
    case 'solo': {
      const { soloed, isElsewhere: soloElsewhere = false } = message
      // The moving picture starts again, because something else is heard from now on.
      return isSameSolo(m.soloed, soloed) && m.soloElsewhere === soloElsewhere ? m : { ...m, soloed, soloElsewhere, recent: new Map(), switched: new Set(), places: placesNow(m.mixers) }
    }
    case 'help':
      return { ...m, help: message.words }
    case 'checking':
      return { ...m, isChecked: message.isDone }
    case 'session clips':
      return { ...m, doSessionClipsPlay: message.arePlaying }
    case 'selected':
      return { ...m, selected: message.source }
    case 'listening': {
      // What was measured of it last may be only the silence of an empty input. Some of that can still come in after a loss, so it counts again when the input is back.
      const { listening } = m
      const hasChanged = (id: Id) => listening !== undefined && listening.has(id) !== message.to.includes(id)
      return {
        ...m, listening: new Set(message.to), sitsOn: message.sitsOn ?? 'none', recent: new Map([...m.recent].filter(([id]) => !hasChanged(id))),
        ofSources: markEdited(m.ofSources, hasChanged, 'all', sameLoudness), ofGroups: markEdited(m.ofGroups, hasChanged, 'all', sameLoudness),
      }
    }
  }
}

