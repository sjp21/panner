// What a return, or the effects of a group, still play once a group that plays into them is turned off: DESIGN.md, "What counts as heard".
import type { Source } from '../shapes'
import type { Bar, SourceId } from '../units'
import { isOffByHand } from './bars'
import { feeders, isShown, mixersOf, type Drawn, type DrawnGroup, type Id, type Known } from './known'

const isOn = (m: Known, { id, groups }: Source) => { const now = mixersOf(m, id, groups); return !now || isShown(now) }

/** The tracks that get to a return, by themselves or through other returns. One that cannot be drawn may go anywhere, so it counts for every return. */
function tracksInto(m: Known, onReturn: SourceId, isLetThrough: (source: Source) => boolean): ReadonlySet<SourceId> {
  const open = feeders(m).filter(isLetThrough)
  const into = new Set([onReturn])
  // This loop also visits what is added on the way.
  for (const id of into) for (const { id: from, kind, feeds } of open) if (kind === 'return' && feeds.includes(id)) into.add(from)
  return new Set(open.filter(({ kind, drawable, feeds }) => kind === 'track' && (drawable !== 'yes' || feeds.some((to) => into.has(to)))).map(({ id }) => id))
}

const noTracks: ReadonlySet<SourceId> = new Set()
/** The tracks that may be in what a return played in a bar that just ended. If something changed in it, also what was on for a part of it. Nothing for a track. */
export function tracksHeardOn(m: Known, id: SourceId, changesAtItsStart: number): ReadonlySet<SourceId> {
  if (!m.sources.some((source) => source.id === id && source.kind === 'return')) return noTracks
  const isSteady = changesAtItsStart === (m.changes.get(id) ?? 0)
  return tracksInto(m, id, (source) => isOn(m, source) || (!isSteady && [source.id, ...source.groups].some((one) => m.switched.has(one))))
}

/** The bars of a return, or of a group's own sound, with something in them of a group that plays into it and is off by hand now. */
type Old = {
  /** All of it was from such groups, and nothing gets to the return any more. So it is silent. */
  readonly gone: ReadonlySet<Bar>
  /** Something else is in it too. How much cannot be told without hearing it again. */
  readonly mixed: ReadonlySet<Bar>
}

/** What has such bars, of all these. */
export function oldOf(m: Known, all: readonly (Drawn | DrawnGroup)[]): ReadonlyMap<Id, Old> {
  const off = m.groups.filter(({ id }) => isOffByHand(m.mixers.get(id)))
  if (off.length === 0) return new Map()
  return new Map(all.filter((one) => !('source' in one) || one.source.kind === 'return').map((one) => {
    const between = ({ groups }: Source) => ('source' in one ? groups : groups.slice(0, Math.max(0, groups.indexOf(one.id))))
    const turnedOff = new Set(feeders(m).filter((source) => between(source).some((group) => off.some(({ id }) => id === group))).map(({ id }) => id))
    const withOld = [...one.bars].filter(([, { tracks }]) => [...tracks].some((track) => turnedOff.has(track)))
    // A group of which nothing is on is not in the picture at all.
    const isFedByNothing = 'source' in one && tracksInto(m, one.id, (source) => isOn(m, source)).size === 0
    // The reverb of a track that is off by itself stays until a replay: WALKTHROUGHS.md, 6.
    const isGone = ([, { tracks }]: typeof withOld[number]) => isFedByNothing && [...tracks].every((track) => turnedOff.has(track))
    const numbers = (bars: typeof withOld) => new Set(bars.map(([bar]) => bar))
    return [one.id, { gone: numbers(withOld.filter(isGone)), mixed: numbers(withOld.filter((heard) => !isGone(heard))) }]
  }))
}
