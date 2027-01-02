// The bars that no longer say how loud the song is, so nothing can be called open because of them: DESIGN.md, "Scaling".
import type { Bar, Pass } from '../units'
import { feeders, insideOf, type Bars, type Drawn, type DrawnGroup, type Known } from './known'
import { isOutOfDate, piecesIn } from './sliders'

/** Where its first bar is that was edited since it was heard, from which bar on there was something new in which pass, and which bars hold what a track took in before that changed. */
type News = { readonly editedFrom: number; readonly newFrom: readonly (readonly [Bar, Pass])[]; readonly withOld: ReadonlySet<Bar> }
/** These bars do not change, and every picture asks for all of them. */
const found = new WeakMap<Bars<unknown>, News>()
export function newsOf(bars: Bars<unknown>): News {
  const before = found.get(bars)
  if (before) return before
  const edited = [...bars].flatMap(([bar, { isLoudnessOld }]) => (isLoudnessOld ? [bar] : []))
  let newest = -1
  // Only what is newer than everything before it says more.
  const newFrom = [...bars].sort(([bar], [other]) => bar - other).flatMap(([bar, { newIn }]) => {
    if (newIn <= newest) return []
    newest = newIn
    return [[bar, newIn] as const]
  })
  const news = { editedFrom: Math.min(...edited), newFrom, withOld: new Set([...bars].flatMap(([bar, { holdsOld }]) => (holdsOld ? [bar] : []))) }
  found.set(bars, news)
  return news
}

/** Everything that plays into a return, or into a group: its sound can ring on in the bars after it. */
function playingInto(m: Known, one: Drawn | DrawnGroup): readonly Bars<unknown>[] {
  const ofSources = (ids: readonly Drawn['id'][]) => ids.flatMap((id) => m.ofSources.bars.get(id) ?? [])
  const ofGroups = (ids: readonly DrawnGroup['id'][]) => ids.flatMap((id) => m.ofGroups.bars.get(id) ?? [])
  if ('source' in one) {
    const all = feeders(m)
    const into = new Set([one.id])
    // This loop also visits what is added on the way.
    for (const id of into) for (const { id: from, kind, feeds } of all) if (kind === 'return' && feeds.includes(id)) into.add(from)
    const feeding = all.filter(({ feeds }) => feeds.some((to) => into.has(to)))
    return [...ofSources(feeding.map(({ id }) => id)), ...ofGroups([...new Set(feeding.flatMap(({ groups }) => groups))])]
  }
  const { tracks, groups } = insideOf(m, one.id)
  return [...ofSources(tracks.map(({ id }) => id)), ...ofGroups(groups.map(({ id }) => id))]
}

/** The bars of this that are out of date: it was edited, something on its way was, or a slider or switch that it was heard with no longer holds. */
export function staleBarsOf(m: Known, one: Drawn | DrawnGroup): ReadonlySet<Bar> {
  const { own, groups } = one.mixers
  const isTrack = 'source' in one && one.source.kind === 'track'
  const into = isTrack ? [] : playingInto(m, one).map(newsOf)
  /** Whether something that plays into it was edited, or was heard anew, in this bar or before it. */
  const hasNews = (bar: Bar, since: Pass) => into.some(({ editedFrom, newFrom }) => bar >= editedFrom || newFrom.some(([from, pass]) => from <= bar && pass > since))
  const changes = m.changes.get(one.id) ?? 0
  return new Set([...one.bars].flatMap(([bar, heard]) => {
    const isEdited = heard.isLoudnessOld || groups.some(({ id }) => m.ofGroups.bars.get(id)?.get(bar)?.isLoudnessOld)
    const isHeldOtherwise = () => piecesIn(heard.bar).some(({ mixers: then }) => isOutOfDate(own, then.own)
      || groups.some(({ id, mixer }) => isOutOfDate(mixer, then.groups.find((group) => group.id === id)?.mixer)))
    const isFedOtherwise = () => heard.changes !== changes || hasNews(bar, heard.pass)
    return isEdited || isHeldOtherwise() || (!isTrack && isFedOtherwise()) ? [bar] : []
  }))
}
