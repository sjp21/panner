// What is heard right now, for the moving picture: DESIGN.md, decision 9.
import { blend, changeBetween, noEffect, rowsPast, weighed, type GroupEffect } from '../mixer'
import { beat, gain, rows, type Beat, type GroupId, type Row } from '../units'
import {
  groupsAround, insideOf, isShown, mixersOf, withEntry, type GroupMeasured, type Id, type Inside, type Known, type LoudFor, type Measured, type OnTheWayOut, type Recent,
} from './known'
import type { Mixer } from '../shapes'
import type { Song } from './sections'

/** What was heard this many seconds ago counts 1/e as much as what is heard now. Tried in studies/moving_picture.py. To be judged on real songs. */
const smoothedOver = 1
/** The LUFS while the song plays are of this many seconds. */
const loudnessOver = 3
/** How much of the smoothing the last so many seconds fill. The rest is what was heard before. */
const filledBy = (seconds: number) => -Math.expm1(-seconds / smoothedOver)

const silence = (): Float64Array => new Float64Array(rows.length)
/** What gets past its sliders. `places` is where its own were meanwhile, if they were moved. */
function wayOut({ sound, mixers: { own, groups } }: Measured | GroupMeasured, places: readonly Mixer[]): OnTheWayOut & { readonly out: Float64Array } {
  const pastAll = (own: Mixer) => {
    const { heard, past } = rowsPast(sound, [own, ...groups.map(({ mixer }) => mixer)])
    // A group that is off lets nothing out, so what goes in then says nothing about its effects.
    return { heard, into: groups.map(({ mixer }, i) => (mixer.on && past[i]) || silence()), out: past[groups.length] ?? silence() }
  }
  const saved = pastAll(own)
  if (places.length === 0) return saved
  // What is between two places of a slider lets through no more and no less than both, so only the outermost ones matter.
  const ends = (of: 'fader' | 'pan') => [...places, own].sort((one, other) => one[of] - other[of]).filter((_, i, all) => i === 0 || i === all.length - 1)
  const [down, up] = ends('fader').map(({ fader }) => fader)
  const atZero = ends('pan').filter(({ pan }, i, all) => i === 0 || pan !== all[0]?.pan).map(({ pan }) => pastAll({ ...own, fader: gain(1), pan }).into)
  const among = (pick: (...energies: readonly number[]) => number, fader = 0) => saved.into.map((into, i) => into.map((_, row) => fader * pick(...atZero.map((one) => one[i]?.[row] ?? 0))))
  return { ...saved, moved: { least: among(Math.min, down), most: among(Math.max, up) } }
}
function added(one: OnTheWayOut, other: OnTheWayOut): OnTheWayOut {
  const add = (inRows: Float64Array, more = silence()) => inRows.map((energy, row) => energy + (more[row] ?? 0))
  const addAll = (by: By) => wentInto(one, by).map((into, i) => add(into, wentInto(other, by)[i]))
  return { heard: add(one.heard, other.heard), into: addAll('saved'), ...((one.moved ?? other.moved) && { moved: { least: addAll('least'), most: addAll('most') } }) }
}
type By = 'saved' | 'least' | 'most'
/** What went into each group, going by where the sliders were saved, or the least or the most that it can have been. */
const wentInto = ({ into, moved }: OnTheWayOut, by: By) => (by === 'saved' ? into : moved?.[by] ?? into)

/** What the effects now leave of a sound that goes through these groups. Of what a group plays, only its own sound counts, because its tracks are there already. */
function leftOf(m: Known, id: Id, groups: readonly GroupId[]) {
  const own = m.groups.find((group) => group.id === id)
  const all = [...(own ? [(m.lately.get(own.id) ?? noEffect).left] : []), ...groups.map((group) => (m.lately.get(group) ?? noEffect).boost)]
  return (row: Row) => gain(all.reduce((product, one) => product * one(row), 1))
}

/** The newest stretches, as far back as the LUFS goes. The oldest one may have started before that. */
function newest(stretches: readonly LoudFor[]): readonly LoudFor[] {
  let left = loudnessOver
  return stretches.flatMap(({ seconds, inRows }) => {
    const counted = Math.min(seconds, left)
    left -= counted
    return counted > 0 ? [{ seconds: counted, inRows }] : []
  })
}
/** Adds what was waiting, with what the effects are known to do now. */
export function settled(m: Known, id: Id, { waiting, ...recent }: Recent): Recent {
  if (!waiting) return recent
  const { seconds, sound, stretches } = waiting
  const left = leftOf(m, id, groupsAround(m, id) ?? [])
  const fresh = filledBy(seconds)
  return {
    ...recent, sound: blend([{ sound: recent.sound, level: 1 - fresh }, { sound, level: left }]), filled: recent.filled * (1 - fresh) + fresh,
    stretches: newest([...stretches.map(({ seconds, inRows }) => ({ seconds, inRows: Float64Array.from(rows, (row) => (inRows[row] ?? 0) * left(row)) })), ...recent.stretches]),
  }
}
/** The same for all of these, or for everything. */
export const allSettled = (m: Known, these?: readonly { readonly id: Id }[]) =>
  new Map([...m.recent].map(([id, recent]) => [id, !these || these.some((one) => one.id === id) ? settled(m, id, recent) : recent]))
/** Whether the fader or pan of something in this group was moved by hand in what is waiting. */
function isMovedIn(m: Known, group: GroupId): boolean {
  const { tracks, groups } = insideOf(m, group)
  return [...tracks, ...groups].some(({ id }) => m.recent.get(id)?.waiting?.rows.moved)
}
/** Compares what came out of a group with what went in, since that was last done. The groups in it have to be done first. */
function compared(m: Known, group: GroupId): GroupEffect {
  const into = (id: Id, by: By, i: number) => { const way = m.recent.get(id)?.waiting?.rows; return way && wentInto(way, by)[i] }
  const wentIn = (inside: readonly Inside[], by: By) => {
    const total = silence()
    for (const { id, between } of inside) {
      const from = into(id, by, between.length)
      if (!from) continue
      const left = leftOf(m, id, between)
      // A group on the way can have been moved as well.
      const moved = by === 'saved' ? [] : between.flatMap((group) => { const [as, saved] = [into(group, by, 0), into(group, 'saved', 0)]; return as && saved && as !== saved ? [{ as, saved }] : [] })
      for (const row of rows) {
        let energy = (from[row] ?? 0) * left(row)
        for (const { as, saved } of moved) { const times = (as[row] ?? 0) / (saved[row] ?? 0); energy = times === Infinity ? times : energy * (times || 0) }
        total[row] = (total[row] ?? 0) + energy
      }
    }
    return total
  }
  const { tracks, groups } = insideOf(m, group)
  const inIt = [...tracks, ...groups]
  const moved = isMovedIn(m, group) ? { least: wentIn(inIt, 'least'), most: wentIn(inIt, 'most') } : undefined
  return changeBetween(wentIn(tracks, 'saved'), wentIn(groups, 'saved'), m.recent.get(group)?.waiting?.rows.heard ?? silence(), m.lately.get(group), moved)
}
/** Works out the effects of a group that is in no other, and of those in it, once all of it was heard equally far. Until then everything in it waits. */
function settle(m: Known, outermost: GroupId): Known {
  const last = m.recent.get(outermost)
  if (!last) return m
  const { tracks, groups } = insideOf(m, outermost)
  const heardOf = ({ id }: Inside) => { const recent = m.recent.get(id); return recent?.pass === last.pass ? recent : undefined }
  const isOff = ({ id }: Inside) => { const now = mixersOf(m, id, groupsAround(m, id) ?? []); return now !== undefined && !isShown(now) }
  const inIt = [...tracks, ...groups, { id: outermost, between: [] }]
  const isAsFar = (one: Inside) => heardOf(one)?.to === last.to
  /** Whether it is off, and made no sound from here on. What was just turned off still sounds in the first piece that it is missing from. */
  const isGone = (one: Inside, from: Beat) => {
    const isJustSwitched = [one.id, ...groupsAround(m, one.id) ?? []].some((id) => m.switched.has(id))
    return isOff(one) && (!isJustSwitched || (heardOf(one)?.to ?? last.since) < from)
  }
  // Within a bar the reports come in any order. So what was just turned off is waited for until the next bar is there.
  if (!inIt.every((one) => isAsFar(one) || isGone(one, last.bar))) return m
  const from = last.waiting?.from
  const isInFull = (one: Inside) => isAsFar(one) && heardOf(one)?.waiting?.from === from
  if (from === undefined || !inIt.every((one) => isGone(one, from) || isInFull(one))) return { ...m, recent: allSettled(m, inIt) }
  // What is in a group that is off holds up nothing, so not all of it may be there. Then its effects stay as they were.
  const isAllThere = (one: Inside<GroupId>) => { const { tracks, groups } = insideOf(m, one.id); return [one, ...tracks, ...groups].every(isInFull) }
  // From the inside out, because a group needs to know what the groups in it do.
  const insideOut = [...[...groups].sort((one, other) => other.between.length - one.between.length), { id: outermost, between: [] }]
  const known = insideOut.filter((one) => !isOff(one) || isAllThere(one)).reduce((m, { id }) => ({ ...m, lately: withEntry(m.lately, id, compared(m, id)) }), m)
  // With a slider moved in it, a group's effects are only a guess. That goes for what was just heard, and the next guess starts again from what is known.
  return { ...m, lately: new Map([...m.lately, ...[...known.lately].filter(([group]) => !isMovedIn(m, group))]), recent: allSettled(known, inIt) }
}

/** Adds one more stretch to what is heard right now. */
export function hear(m: Known, message: Measured | GroupMeasured, song: Song, wasMoved: boolean): Known {
  if (message.soloed.length > 0) return m
  if (!m.playing) return { ...m, recent: new Map() }
  const id = message.kind === 'measured' ? message.source : message.group
  const { sound, mixers, pass, from, to } = message
  const groups = mixers.groups.map((group) => group.id)
  const seconds = ((to - from) * 60) / song.tempo
  const fresh = filledBy(seconds)
  const { out, ...way } = wayOut(message, wasMoved ? m.places.get(id) ?? [] : [])
  const stretch = { seconds, inRows: out.map((energy) => energy / seconds) }

  const last = m.recent.get(id)
  // After a jump it is not one piece with what was waiting.
  const goesOn = last?.pass === pass && last.to === from
  const before = last && (goesOn ? last : settled(m, id, last))
  const waiting = before?.waiting
  const now: Recent = {
    sound: before?.sound ?? blend([]), filled: before?.filled ?? 0, stretches: before?.stretches ?? [], pass, to, since: last && goesOn ? last.since : from, bar: beat((message.bar - 1) * song.beatsPerBar),
    waiting: waiting
      ? { ...waiting, seconds: waiting.seconds + seconds, sound: blend([{ sound: waiting.sound, level: 1 - fresh }, { sound, level: fresh / seconds }]), rows: added(waiting.rows, way), stretches: newest([stretch, ...waiting.stretches]) }
      : { from, seconds, sound: blend([{ sound, level: fresh / seconds }]), rows: way, stretches: [stretch] },
  }
  const outermost = groups[groups.length - 1] ?? (message.kind === 'group measured' ? message.group : undefined)
  return outermost ? settle({ ...m, recent: withEntry(m.recent, id, now) }, outermost) : { ...m, recent: withEntry(m.recent, id, settled(m, id, now)) }
}

/** The energy of each of the last seconds, on average, as the ear weighs it. */
export function lately({ stretches }: Recent): number {
  return stretches.reduce((sum, { seconds, inRows }) => sum + weighed(inRows) * seconds, 0) / stretches.reduce((sum, { seconds }) => sum + seconds, 0)
}
