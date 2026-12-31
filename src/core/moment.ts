// What is heard right now, for the moving picture: DESIGN.md, decision 9.
import { changeBetween, noEffect, type Change } from './effects'
import { insideOf, isOn, mixersOf, sameGroups, withEntry, type GroupMeasured, type Id, type Inside, type Known, type Lately, type Measured, type Recent, type Stages } from './known'
import { weighed } from './loudness'
import { rows } from './make'
import { applyMixers, lander, livePan, rowsPast, type AtOnePan } from './mixer'
import { mixed, turned } from './sound'
import type { GroupId, Mixers, RawSound, Row } from './types'

/** What was heard this many seconds ago counts 1/e as much as what is heard now. Tried in studies/moving_picture.py. To be judged on real songs. */
const smoothedOver = 1
/** The LUFS while the song plays are of this many seconds. */
const loudnessOver = 3

type Rows = Stages['heard']
const silence = (): Rows => new Float64Array(rows.length)
function added(one: Stages, other: Stages): Stages {
  const add = (rows: Rows, more = silence()) => rows.map((amount, i) => amount + (more[i] ?? 0))
  return { heard: add(one.heard, other.heard), into: one.into.map((into, i) => add(into, other.into[i])), past: add(one.past, other.past) }
}
function times(stages: Stages, share: number): Stages {
  const part = (rows: Rows) => rows.map((amount) => amount * share)
  return { heard: part(stages.heard), into: stages.into.map(part), past: part(stages.past) }
}

function stagesOf(sound: RawSound, { own, groups }: Mixers): Stages {
  const land = lander(livePan)
  const mixers = [own, ...groups.map(({ mixer }) => mixer)]
  return {
    heard: rowsPast(sound, [], land), past: rowsPast(sound, mixers, land),
    // A group that is off lets nothing out, so what goes in then says nothing about its effects.
    into: groups.map(({ mixer }, i) => (mixer.on ? rowsPast(sound, mixers.slice(0, i + 1), land) : silence())),
  }
}

/** Only the last three seconds of these. The oldest one may have started before that. */
function cut(stretches: Recent['stretches']): Recent['stretches'] {
  let left = loudnessOver
  return stretches.flatMap(({ seconds, stages }) => {
    const counted = Math.min(seconds, left)
    left -= counted
    return counted > 0 ? [{ seconds: counted, stages: counted < seconds ? times(stages, counted / seconds) : stages }] : []
  })
}

type Kind = keyof Lately
/** What the effects do now that change this sound. */
export function effectsNow(m: Known, id: Id, groups: readonly GroupId[], kind: Kind = 'smoothed') {
  const group = m.groups.find((group) => group.id === id)
  const now = (group: GroupId) => m.lately.get(group)?.[kind] ?? noEffect
  return { own: group && now(group.id), around: groups.map(now) }
}
/** How much of a sound they leave. Of what a group plays, only its own sound counts, because its tracks are there already. */
const leftBy = ({ own, around }: ReturnType<typeof effectsNow>) => (row: Row) => around.reduce((product, { boost }) => product * boost(row), own ? own.left(row) : 1)

/** Compares what came out of a group lately with what went in. Nothing while something in it was not heard as far as the group. */
function compared(m: Known, group: GroupId): Lately | undefined {
  const out = m.recent.get(group)
  const inIt = insideOf(m, group)
  const isAsFar = ({ id, between }: Inside) => {
    const until = m.recent.get(id)?.until
    if (until) return until.pass === out?.until.pass && until.beat === out.until.beat
    // What is off may never have been heard.
    const now = mixersOf(m, id, between)
    return now !== undefined && !isOn(now)
  }
  if (!out || ![...inIt.tracks, ...inIt.groups].every(isAsFar)) return undefined
  const change = (kind: Kind): Change => {
    const wentIn = (inside: readonly Inside[]) => {
      const total = silence()
      for (const { id, between } of inside) {
        const into = m.recent.get(id)?.[kind].into[between.length]
        const left = leftBy(effectsNow(m, id, between, kind))
        if (into) for (const row of rows) total[row] = (total[row] ?? 0) + (into[row] ?? 0) * left(row)
      }
      return total
    }
    return changeBetween(wentIn(inIt.tracks), wentIn(inIt.groups), out[kind].heard)
  }
  return { smoothed: change('smoothed'), lastSeconds: change('lastSeconds') }
}

/** Adds one more stretch to what is heard right now. */
export function hear(m: Known, message: Measured | GroupMeasured, beatsPerMinute: number): Known {
  if (!m.playing || message.soloed.length > 0) return { ...m, recent: new Map() }
  const id = message.kind === 'measured' ? message.source : message.group
  const { sound, mixers } = message
  const groups = mixers.groups.map((group) => group.id)
  const seconds = ((message.to - message.from) * 60) / beatsPerMinute
  const last = m.recent.get(id)
  const before = sameGroups(last?.groups, groups) ? last : undefined
  const fresh = -Math.expm1(-seconds / smoothedOver)
  const stages = stagesOf(sound, mixers)

  const stretches = cut([{ seconds, stages }, ...before?.stretches ?? []])
  const now = times(stages, fresh / seconds)
  const recent = withEntry(m.recent, id, {
    sound: before ? mixed(before.sound, 1 - fresh, sound, fresh / seconds) : turned(sound, () => fresh / seconds),
    smoothed: before ? added(times(before.smoothed, 1 - fresh), now) : now,
    filled: (before?.filled ?? 0) * (1 - fresh) + fresh, groups, until: { pass: message.pass, beat: message.to }, stretches, lastSeconds: stretches.reduce((sum, { stages }) => added(sum, stages), times(stages, 0)),
  })
  // From the inside out, because a group needs to know what the groups in it do.
  return [...(message.kind === 'group measured' ? [message.group] : []), ...groups].reduce((m, group) => {
    const effects = compared(m, group)
    return effects ? { ...m, lately: withEntry(m.lately, group, effects) } : m
  }, { ...m, recent })
}

/** What is heard right now, with the sliders where they are now. */
export function throughMixers(sound: RawSound, { own, groups }: Mixers, effects: ReturnType<typeof effectsNow>): readonly AtOnePan[] {
  return [...applyMixers([{ sound: turned(sound, leftBy(effects)), own, groups: groups.map(({ mixer }) => ({ effect: noEffect, mixer })) }], lander(livePan)).values()]
}

/** The energy of each of the last seconds, on average, as the ear weighs it. */
export function energyLately(m: Known, id: Id): number {
  const recent = m.recent.get(id)
  if (!recent) return 0
  const left = leftBy(effectsNow(m, id, recent.groups, 'lastSeconds'))
  return weighed(rows.map((row) => (recent.lastSeconds.past[row] ?? 0) * left(row))) / recent.stretches.reduce((sum, { seconds }) => sum + seconds, 0)
}
