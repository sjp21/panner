// Tracks that take in the sound of others: INTERFACE.md, "listensTo". What was heard of them is out of date as soon as one of those changes.
import type { Source } from '../shapes'
import type { Bar, GroupId } from '../units'
import { feeders, isIn, type Bars, type Id, type Known } from './known'
import { newsOf } from './stale'

/** Whether something may be in what this track takes in: what it listens to, what plays into that, and so on. */
function mayHold(m: Known, { listensTo }: Source): (id: Id) => boolean {
  const all = feeders(m)
  const isHeard = (id: Id) => m.sources.some((source) => isIn(source, id))
  if (listensTo === 'none') return () => false
  const into = new Set<Id>()
  const next: (Id | 'everything')[] = [listensTo]
  // This loop also visits what is added on the way.
  for (const id of next) {
    if (id === 'everything') return isHeard
    if (into.has(id)) continue
    into.add(id)
    for (const source of all) {
      if (source.id === id && source.listensTo !== 'none') next.push(source.listensTo)
      if (source.groups.some((group) => group === id)) next.push(source.id, ...source.groups.slice(0, source.groups.findIndex((group) => group === id)))
      if (source.feeds.some((to) => to === id)) next.push(source.id, ...source.groups)
    }
  }
  return (id) => into.has(id)
}

/** The tracks that may have any of these in their sound, and were heard. */
export function listenersTo(m: Known, changed: readonly Id[]): readonly Source[] {
  return changed.length === 0 ? [] : m.sources.filter((source) => source.listensTo !== 'none' && changed.some(mayHold(m, source)))
}

/** What changed in the list that can be heard in what was there before. Something new is not in the picture either until it was heard. */
export function changedInList(before: Known, list: readonly Source[]): readonly Id[] {
  const around = ({ groups, drawable }: Source) => JSON.stringify([groups, drawable])
  return feeders(before).flatMap((was): readonly (Id | GroupId)[] => {
    const is = list.find(({ id }) => id === was.id)
    if (!is || around(is) !== around(was) || is.listensTo !== was.listensTo) return [was.id]
    return [...was.feeds, ...is.feeds].filter((to) => !was.feeds.includes(to) || !is.feeds.includes(to))
  })
}

const noBars: ReadonlySet<Bar> = new Set()
/** For anything that was heard: in which of its bars something is of what was taken in before that changed. It may have played into a return or a group too. */
export function barsWithOld(m: Known): (heard: Bars<unknown>) => ReadonlySet<Bar> {
  const holding = new Map([...m.ofSources.bars].map(([id, bars]) => [id, newsOf(bars).withOld]))
  if ([...holding.values()].every(({ size }) => size === 0)) return () => noBars
  return (heard) => new Set([...heard].flatMap(([bar, { holdsOld, tracks }]) => (holdsOld || [...tracks].some((track) => holding.get(track)?.has(bar)) ? [bar] : [])))
}
