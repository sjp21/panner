// A track's reverb on the returns, learned by solo: the second table in DESIGN.md, "What counts as heard".
import { andBeyond, isIn, withEntry, type ByReturn, type Id, type Known, type Measured } from './known'
import { finishSoloBar } from './bars'
import type { BarSpan, OnTheWay } from './bars'
import type { Source } from '../shapes'
import type { Bar, SourceId } from '../units'

const covers = (bars: readonly Bar[] | 'all', bar: Bar) => bars === 'all' || bars.includes(bar)

/** Every return that hears a track, directly or through another return. */
export const heardOn = (m: Known, source: Source): ReadonlySet<SourceId> => andBeyond(source.feeds, m.sources)

type Lost = readonly { readonly track: SourceId; readonly onReturn: SourceId; readonly bars: readonly Bar[] | 'all' }[]
const lostOn = (m: Known, onReturns: (source: Source) => ReadonlySet<SourceId>, bars: readonly Bar[] | 'all'): Lost =>
  m.sources.flatMap((source) => [...onReturns(source)].map((onReturn) => ({ track: source.id, onReturn, bars })))
/** While the song plays, what is measured of these may still be from before. */
const doubt = (m: Known, lost: Lost): Known => ({ ...m, reverbs: { ...m.reverbs, unsure: m.playing ? [...m.reverbs.unsure, ...lost] : [] } })

/** Forgets what was learned of some tracks on some returns. */
function forget(m: Known, onReturns: (source: Source) => ReadonlySet<SourceId>, bars: readonly Bar[] | 'all'): Known {
  const lost = lostOn(m, onReturns, bars)
  const isLost = (track: SourceId, on: SourceId, bar: Bar) => covers(bars, bar) && lost.some((one) => one.track === track && one.onReturn === on)
  const learned = new Map([...m.reverbs.learned].map(([track, returns]) =>
    [track, new Map([...returns].map(([on, heard]) => [on, new Map([...heard].filter(([bar]) => !isLost(track, on, bar)))]))]))
  return doubt({ ...m, reverbs: { ...m.reverbs, learned } }, lost)
}

const none: ReadonlySet<SourceId> = new Set()
/** The returns that hear a track through this. */
const after = (m: Known, id: Id) => (source: Source): ReadonlySet<SourceId> => {
  const returns = heardOn(m, source)
  return isIn(source, id) ? returns : andBeyond([...returns].filter((one) => one === id), m.sources)
}
/** A track, a return or a group was edited. That changes what the returns after it play. */
export const forgetEdited = (m: Known, edited: Id, bars: readonly Bar[] | 'all'): Known => forget(m, after(m, edited), bars)
/** Something was turned on or off. What was learned still holds, but the bar that is playing has some of both. */
export const switched = (m: Known, id: Id): Known => doubt(m, lostOn(m, after(m, id), 'all'))
/** A send was changed. */
export const forgetSent = (m: Known, from: Id, to: SourceId): Known =>
  forget(m, (source) => (isIn(source, from) || [...heardOn(m, source)].some((id) => id === from) ? andBeyond([to], m.sources) : none), 'all')

/** The list has changed. Forgets the tracks that go through other groups now, and the returns that hear a track another way, or not at all. */
export function forgetRewired(before: Known, m: Known, isRegrouped: (id: SourceId) => boolean): Known {
  const both = [...before.sources, ...m.sources]
  const feedsOf = ({ sources }: Known, id: SourceId) => sources.find((source) => source.id === id)?.feeds ?? []
  const rewired = both.flatMap(({ id }) => {
    const [was, is] = [feedsOf(before, id), feedsOf(m, id)]
    return [...was, ...is].filter((to) => !was.includes(to) || !is.includes(to)).map((to) => ({ id, to }))
  })
  // A track that was deleted is forgotten when it comes back, because everything it feeds is then new.
  return forget(m, (source) => {
    const path = andBeyond([source.id], both)
    return isRegrouped(source.id) ? heardOn(m, source) : andBeyond(rewired.filter(({ id }) => path.has(id)).map(({ to }) => to), both)
  }, 'all')
}

/** Whether this may have begun before the last change, although it came after it. Without it, its bar has a hole, so it is not learned. */
export const isFromBefore = ({ reverbs: { unsure } }: Pick<Known, 'reverbs'>, { source, soloed, bar }: Measured): boolean =>
  unsure.some(({ track, onReturn, bars }) => onReturn === source && track === soloed[0] && covers(bars, bar))

/** Everything that decides how a track reaches a return: itself, its groups, and the returns up to that one. */
export function onTheWay(m: Known, track: Source, onReturn: SourceId): OnTheWay {
  const returns = [...heardOn(m, track)].filter((id) => andBeyond([id], m.sources).has(onReturn))
  return [track.id, ...track.groups, ...returns].flatMap((id) => {
    const mixer = m.mixers.get(id)
    return mixer ? [{ id, mixer }] : []
  })
}

/** Keeps what a return played, if only one track was soloed all through the bar. */
export function learnReverb(m: Known, parts: readonly Measured[], span: BarSpan): Known {
  const first = parts[0]
  const track = m.sources.find(({ id }) => id === first?.soloed[0])
  if (!first || !track || !heardOn(m, track).has(first.source)) return m
  const bar = finishSoloBar(track.id, first.source, parts, span)
  if (bar === 'incomplete') return m
  const returns: ByReturn = m.reverbs.learned.get(track.id) ?? new Map()
  const learned = withEntry(m.reverbs.learned, track.id, withEntry(returns, first.source, new Map([...returns.get(first.source) ?? [], [first.bar, { bar }]])))
  return { ...m, reverbs: { ...m.reverbs, learned } }
}
