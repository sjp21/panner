// What is heard right now, for the moving picture: DESIGN.md, decision 9.
import { changeBetween, noEffect, type Change } from './effects'
import {
  groupsAround, insideOf, isShown, mixersOf, withEntry, type GroupMeasured, type Id, type Inside, type Known, type Measured, type OnTheWayOut, type Recent,
} from './known'
import { weighed } from './loudness'
import { gain, rows } from './make'
import { applyMixers, lander, livePan, rowsPast, type AtOnePan } from './mixer'
import { addList, mixed, turned } from './sound'
import type { GroupId, Mixers, RawSound, Row } from './types'

/** What was heard this many seconds ago counts 1/e as much as what is heard now. Tried in studies/moving_picture.py. To be judged on real songs. */
const smoothedOver = 1
/** The LUFS while the song plays are of this many seconds. */
const loudnessOver = 3
/** How much of the smoothing the last so many seconds fill. The rest is what was heard before. */
const filledBy = (seconds: number) => -Math.expm1(-seconds / smoothedOver)

const silence = (): Float64Array => new Float64Array(rows.length)
function wayOut(sound: RawSound, { own, groups }: Mixers): OnTheWayOut {
  const land = lander(livePan)
  const mixers = [own, ...groups.map(({ mixer }) => mixer)]
  return {
    heard: rowsPast(sound, [], land), past: rowsPast(sound, mixers, land),
    // A group that is off lets nothing out, so what goes in then says nothing about its effects.
    into: groups.map(({ mixer }, i) => (mixer.on ? rowsPast(sound, mixers.slice(0, i + 1), land) : silence())),
  }
}
function added(one: OnTheWayOut, other: OnTheWayOut): OnTheWayOut {
  const add = (rows: Float64Array, more = silence()) => { const sum = rows.slice(); addList(sum, more); return sum }
  return { heard: add(one.heard, other.heard), into: one.into.map((into, i) => add(into, other.into[i])), past: add(one.past, other.past) }
}

/** What the effects now leave of a sound that goes through these groups. Of what a group plays, only its own sound counts, because its tracks are there already. */
function leftOf(m: Known, id: Id, groups: readonly GroupId[]) {
  const own = m.groups.find((group) => group.id === id)
  const all = [...(own ? [(m.lately.get(own.id) ?? noEffect).left] : []), ...groups.map((group) => (m.lately.get(group) ?? noEffect).boost)]
  return (row: Row) => gain(all.reduce((product, one) => product * one(row), 1))
}

/** The newest stretches, as far back as the LUFS goes. The oldest one may have started before that. */
function newest(stretches: Recent['stretches']): Recent['stretches'] {
  let left = loudnessOver
  return stretches.flatMap(({ seconds, energy }) => {
    const counted = Math.min(seconds, left)
    left -= counted
    return counted > 0 ? [{ seconds: counted, energy: (energy * counted) / seconds }] : []
  })
}
/** Adds what was waiting, with what the effects are known to do now. */
export function settled(m: Known, id: Id, { waiting, ...recent }: Recent): Recent {
  if (!waiting) return recent
  const { seconds, sound, rows: { past } } = waiting
  const left = leftOf(m, id, groupsAround(m, id) ?? [])
  const fresh = filledBy(seconds)
  return {
    ...recent, sound: mixed(recent.sound, 1 - fresh, turned(sound, left), 1), filled: recent.filled * (1 - fresh) + fresh,
    stretches: newest([{ seconds, energy: weighed(rows.map((row) => (past[row] ?? 0) * left(row))) }, ...recent.stretches]),
  }
}
/** The same for all of these, or for everything. */
export const allSettled = (m: Known, these?: readonly { readonly id: Id }[]) =>
  new Map([...m.recent].map(([id, recent]) => [id, !these || these.some((one) => one.id === id) ? settled(m, id, recent) : recent]))
/** Compares what came out of a group with what went in, since that was last done. The groups in it have to be done first. */
function compared(m: Known, group: GroupId): Change {
  const wentIn = (inside: readonly Inside[]) => {
    const total = silence()
    for (const { id, between } of inside) {
      const into = m.recent.get(id)?.waiting?.rows.into[between.length]
      const left = leftOf(m, id, between)
      if (into) for (const row of rows) total[row] = (total[row] ?? 0) + (into[row] ?? 0) * left(row)
    }
    return total
  }
  const { tracks, groups } = insideOf(m, group)
  return changeBetween(wentIn(tracks), wentIn(groups), m.recent.get(group)?.waiting?.rows.heard ?? silence(), m.lately.get(group))
}

/** Works out the effects of a group that is in no other, and of those in it, once all of it was heard equally far. Until then everything in it waits. */
function settle(m: Known, outermost: GroupId): Known {
  const last = m.recent.get(outermost)
  if (!last) return m
  const { tracks, groups } = insideOf(m, outermost)
  const isAsFar = ({ id }: Inside) => { const recent = m.recent.get(id); return recent?.to === last.to && recent.pass === last.pass }
  const isOff = ({ id }: Inside) => { const now = mixersOf(m, id, groupsAround(m, id) ?? []); return now !== undefined && !isShown(now) }
  const inIt = [...tracks, ...groups, { id: outermost, between: [] }]
  if (!inIt.every((one) => isAsFar(one) || isOff(one))) return m
  const comparable = inIt.every(({ id }) => { const waiting = m.recent.get(id)?.waiting; return !waiting || waiting.from === last.waiting?.from })
  // From the inside out, because a group needs to know what the groups in it do.
  const insideOut = [...groups].sort((one, other) => other.between.length - one.between.length).map(({ id }) => id)
  const known = comparable ? [...insideOut, outermost].reduce((m, group) => ({ ...m, lately: withEntry(m.lately, group, compared(m, group)) }), m) : m
  return { ...known, recent: allSettled(known, inIt) }
}

/** Adds one more stretch to what is heard right now. */
export function hear(m: Known, message: Measured | GroupMeasured, beatsPerMinute: number): Known {
  if (message.soloed.length > 0) return m
  if (!m.playing) return { ...m, recent: new Map() }
  const id = message.kind === 'measured' ? message.source : message.group
  const { sound, mixers, pass, from, to } = message
  const groups = mixers.groups.map((group) => group.id)
  const seconds = ((to - from) * 60) / beatsPerMinute
  const fresh = filledBy(seconds)
  const way = wayOut(sound, mixers)

  const last = m.recent.get(id)
  // After a jump it is not one piece with what was waiting.
  const goesOn = last?.pass === pass && last.to === from
  const before = last && (goesOn ? last : settled(m, id, last))
  const waiting = before?.waiting
  const now: Recent = {
    sound: before?.sound ?? turned(sound, () => 0), filled: before?.filled ?? 0, stretches: before?.stretches ?? [], pass, to,
    waiting: waiting
      ? { ...waiting, seconds: waiting.seconds + seconds, sound: mixed(waiting.sound, 1 - fresh, sound, fresh / seconds), rows: added(waiting.rows, way) }
      : { from, seconds, sound: turned(sound, () => fresh / seconds), rows: way },
  }
  const outermost = groups[groups.length - 1] ?? (message.kind === 'group measured' ? message.group : undefined)
  return outermost ? settle({ ...m, recent: withEntry(m.recent, id, now) }, outermost) : { ...m, recent: withEntry(m.recent, id, settled(m, id, now)) }
}

/** What is heard right now, with the sliders where they are now. */
export function throughMixers(sound: RawSound, { own, groups }: Mixers): readonly AtOnePan[] {
  return [...applyMixers([{ sound, own, groups: groups.map(({ mixer }) => ({ effect: noEffect, mixer })) }], lander(livePan)).values()]
}

/** The energy of each of the last seconds, on average, as the ear weighs it. */
export function lately({ stretches }: Recent): number {
  return stretches.reduce((sum, { energy }) => sum + energy, 0) / stretches.reduce((sum, { seconds }) => sum + seconds, 0)
}
