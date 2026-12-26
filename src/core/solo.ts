// A track's reverb on the returns, learned by solo: the second table in DESIGN.md, "What counts as heard".
import { andBeyond, isIn, isOn, mixersOf, withEntry, type Id, type Known, type Measured, type Reverbs } from './known'
import { finishSoloBar } from './make'
import type { Bar, BarSpan, Source, SourceId } from './types'

const covers = (bars: readonly Bar[] | 'all', bar: Bar | undefined) => bars === 'all' || bars.some((one) => one === bar)

/** Every return that hears a track, directly or through another return. */
export const heardOn = (m: Known, source: Source): ReadonlySet<SourceId> => andBeyond(source.feeds, m.sources)

/** Forgets what was learned of some tracks on some returns. A bar that is being learned does not count either. */
function forget(m: Known, onReturns: (source: Source) => ReadonlySet<SourceId>, bars: readonly Bar[] | 'all'): Known {
  const gone = m.sources.flatMap((source) => [...onReturns(source)].map((onReturn) => ({ track: source.id, onReturn, bars })))
  const isGone = (track: Id | undefined, on: SourceId, bar: Bar | undefined) =>
    covers(bars, bar) && gone.some((one) => one.track === track && one.onReturn === on)
  return {
    ...m,
    reverbs: {
      learned: new Map([...m.reverbs.learned].map(([track, returns]) =>
        [track, new Map([...returns].map(([on, heard]) => [on, new Map([...heard].filter(([bar]) => !isGone(track, on, bar)))]))])),
      unsure: m.playing ? [...m.reverbs.unsure, ...gone] : [],
    },
    ofSources: { ...m.ofSources, takes: new Map([...m.ofSources.takes].filter(([on, { parts: [first] }]) => !isGone(first?.soloed[0], on, first?.bar))) },
  }
}

const none: ReadonlySet<SourceId> = new Set()
/** A track, a return or a group was edited. That changes what the returns after it play. */
export const forgetEdited = (m: Known, edited: Id, bars: readonly Bar[] | 'all'): Known => forget(m, (source) => {
  const returns = heardOn(m, source)
  return isIn(source, edited) ? returns : andBeyond([...returns].filter((id) => id === edited), m.sources)
}, bars)
/** A send was changed. */
export const forgetSent = (m: Known, from: Id, to: SourceId): Known =>
  forget(m, (source) => (isIn(source, from) || [...heardOn(m, source)].some((id) => id === from) ? andBeyond([to], m.sources) : none), 'all')

/** Without the tracks that go through other groups now, and the returns that a track no longer reaches. */
export function reverbsOfListed(m: Known, isRegrouped: (id: SourceId) => boolean): Reverbs {
  const { learned, unsure } = m.reverbs
  return {
    unsure,
    learned: new Map(m.sources.filter(({ id }) => !isRegrouped(id)).map((source) =>
      [source.id, new Map([...learned.get(source.id) ?? []].filter(([on]) => heardOn(m, source).has(on)))])),
  }
}

/** Whether this was measured before the last change, although it came after it. */
export const isFromBefore = ({ reverbs: { unsure } }: Known, { source, soloed, bar }: Measured): boolean =>
  unsure.some(({ track, onReturn, bars }) => onReturn === source && track === soloed[0] && covers(bars, bar))

/** Keeps what a return played, if only one track was soloed all through the bar. */
export function learnReverb(m: Known, parts: readonly Measured[], span: BarSpan): Known {
  const first = parts[0]
  const track = m.sources.find(({ id }) => id === first?.soloed[0])
  const mixers = track && mixersOf(m, track.id, track.groups)
  if (!first || !track || !mixers || !isOn(mixers) || !heardOn(m, track).has(first.source)) return m
  const bar = finishSoloBar(track.id, first.source, parts, span)
  if (bar === 'incomplete') return m
  const returns: Reverbs['learned'] extends ReadonlyMap<SourceId, infer ByReturn> ? ByReturn : never = m.reverbs.learned.get(track.id) ?? new Map()
  const learned = withEntry(m.reverbs.learned, track.id, withEntry(returns, first.source, new Map([...returns.get(first.source) ?? [], [first.bar, { bar }]])))
  return { ...m, reverbs: { ...m.reverbs, learned } }
}
