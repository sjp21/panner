import { isSilent } from '../mixer'
import type { Bar, GroupId, SourceId } from '../units'
import type { Mixers, RawSound } from '../shapes'
import { isPanned } from './drag'
import { drawn, drawnGroups, groupsAround, insideOf, isIn, isShown, mixersOf, type Id, type Known } from './known'
import { heardBarsOf, inSessionOf } from './lines'
import { isOutOfDate, piecesIn } from './sliders'
import type { Doubt, Listening } from './types'

/** Everything that could be heard in this picture. */
const hearable = ({ sources, groups }: Known): readonly Id[] => [...sources, ...groups.filter(({ id }) => sources.some((source) => isIn(source, id)))].map(({ id }) => id)
/** How many have an input, of everything that could be heard in this picture. */
export function listeningOf(m: Known): Listening {
  const all = hearable(m)
  return m.listening ? { heard: all.filter((id) => m.listening?.has(id)).length, of: all.length } : 'not known yet'
}
/** What the tool is on, if that could be heard in this picture. */
export const sitsOn = (m: Known): Id | 'none' => hearable(m).find((id) => id === m.sitsOn) ?? 'none'

/** Whether nothing was heard of it since the song started, or only from when it was still off. */
const isUnheardNow = (m: Known, id: Id) => !m.recent.has(id)
  || [id, ...groupsAround(m, id) ?? []].some((one) => m.mixers.get(one)?.on && m.places.get(one)?.[0]?.on === false)

/** The next piece may be twice as long as the last one, but no longer than a bar: HANDOFF.md, "Staying current". Then it is this much late at most, in seconds. Measured in Live: GAPS.md, "When beats are missing". */
const mostLate = 0.5
/** Whether what was heard of it last is too old to say what sounds now. */
function isMissingBeats(m: Known, id: Id): boolean {
  const last = m.recent.get(id)
  if (!last || !m.song || m.now === undefined) return false
  const { beatsPerBar, tempo } = m.song
  const piece = Math.max(last.lasted, beatsPerBar / 4)
  const mayTake = (Math.min(2 * piece, Math.max(piece, beatsPerBar)) * 60) / tempo + mostLate
  const others = [...m.recent.values()].flatMap(({ pass, to }) => (pass === last.pass ? [to] : []))
  return Math.max((m.now - last.cameAt) / 1000, ((Math.max(...others) - last.to) * 60) / tempo) > mayTake
}

/** Whether anything sounded in these bars, before all sliders. */
const hasSoundIn = (m: Known, bars: readonly Bar[]): boolean => [...m.ofSources.bars.values(), ...m.ofGroups.bars.values()]
  .some((heard) => bars.some((bar) => { const was = heard.get(bar); return was !== undefined && piecesIn(was.bar).some(({ sound }) => !isSilent(sound)) }))

/** Whether a return was not yet heard from after the last change to what feeds it, while the song plays. */
export const isReverbBehindNow = (m: Known): boolean => drawn(m).some(({ id, source, mixers }) =>
  source.kind === 'return' && isShown(mixers) && m.recent.get(id)?.changes !== (m.changes.get(id) ?? 0))

/** Whether something in this group was panned by hand since it was last heard. Until then the group's effects may add a sound at the new place. */
function isPannedSinceHeard(m: Known, group: GroupId): boolean {
  const { tracks, groups } = insideOf(m, group)
  return [...tracks, ...groups].some(({ id }) => {
    const [then, now] = [m.places.get(id)?.[0], m.mixers.get(id)]
    return then !== undefined && now !== undefined && now.on && now.panAutomation !== 'active' && then.pan !== now.pan
  })
}

/**
 * Why something may sound where the picture is dark. It goes by what was measured in the bars that are shown, or while the song
 * plays in this moment, because an input that came later does not change what was heard before.
 */
export function doubtOf(m: Known, { isChanged, isTakenInChanged, isNow }: { readonly isChanged: boolean; readonly isTakenInChanged: boolean; readonly isNow: boolean }): Doubt | 'none' {
  const bars = heardBarsOf(m)
  if (!isNow && bars.length === 0) return 'nothing heard yet'
  const listening = listeningOf(m)
  if (listening === 'not known yet') return 'not told what is heard'
  if (sitsOn(m) !== 'none') return 'Panner sits on it'
  if (listening.heard < listening.of) return 'not all heard'

  const on = [...drawn(m), ...drawnGroups(m)].filter(({ mixers }) => isShown(mixers))
  if (!isNow && m.song?.end === 0) return 'the Arrangement is empty'
  if (!isNow && inSessionOf(on, bars).length > 0) return 'Session clips played'

  const isMissing = ({ id, bars: heard }: typeof on[number]) => (isNow ? isUnheardNow(m, id) : bars.some((bar) => !heard.has(bar)))
  if (on.some(isMissing) || m.sources.some(({ id, groups }) => !mixersOf(m, id, groups))) return 'heard too late'
  if (isNow && on.some(({ id }) => isMissingBeats(m, id))) return 'beats are missing'
  if (!(isNow ? m.hasSounded : hasSoundIn(m, bars))) return 'only silence'
  if (!isNow && isTakenInChanged) return 'takes in what changed'
  if (!isNow && isChanged) return 'changed since heard'
  if (!isNow && !m.isChecked) return 'still checking'
  if (on.some((one) => isPanned(m, one))) return 'being moved'
  if (isNow && drawnGroups(m).some(({ id, mixers }) => isShown(mixers) && isPannedSinceHeard(m, id))) return 'being moved'

  /** What was heard of it with its switches as they are now. Nothing for a part that is missing. */
  const soundsOf = (id: SourceId, now: Mixers): readonly (RawSound | undefined)[] => {
    if (isNow) { const recent = m.recent.get(id); return isUnheardNow(m, id) ? [undefined] : [recent?.sound, ...(recent?.waiting ? [recent.waiting.sound] : [])] }
    const isOld = (then: Mixers) => isOutOfDate(now.own, then.own) || now.groups.some(({ id, mixer }) => isOutOfDate(mixer, then.groups.find((group) => group.id === id)?.mixer))
    return bars.flatMap((bar) => { const was = m.ofSources.bars.get(id)?.get(bar); return was?.state === 'heard' ? piecesIn(was.bar).map(({ sound, mixers }) => (isOld(mixers) ? undefined : sound)) : [undefined] })
  }
  const maySound = m.sources.some(({ id, groups, drawable }) => {
    const mixers = mixersOf(m, id, groups)
    return drawable !== 'yes' && mixers && isShown(mixers) && !soundsOf(id, mixers).every((sound) => sound && isSilent(sound))
  })
  return maySound ? 'cannot be shown' : 'none'
}
