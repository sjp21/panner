import { andBeyond, isIn, type Id, type Known } from './known'
import type { SourceId } from './types'

/** Two lists of what is soloed that mean the same, in any order. */
export const isSameSolo = (one: readonly Id[], other: readonly Id[]): boolean => one.every((id) => other.includes(id)) && other.every((id) => one.includes(id))

/** What can be heard while these are soloed: them, everything in a soloed group, and the returns that hear any of it. */
export function heardInSolo(sources: Known['sources'], soloed: readonly Id[]): Known['sources'] {
  const direct = sources.filter((source) => soloed.some((id) => isIn(source, id)))
  const returns: ReadonlySet<SourceId> = andBeyond(direct.flatMap(({ feeds }) => feeds), sources)
  return sources.filter((source) => direct.includes(source) || returns.has(source.id))
}

/** A mix of only what can be heard in the solo, in which nothing was heard yet. */
export const startSolo = (mix: Known, soloed: readonly Id[]): Known => ({
  ...mix, sources: heardInSolo(mix.sources, soloed), ofSources: { takes: new Map(), bars: new Map() }, ofGroups: { takes: new Map(), bars: new Map() }, recent: new Map(),
})

/** The same solo, with everything that the full mix knows, except what was heard in it. */
export const withMix = (solo: Known, mix: Known, soloed: readonly Id[]): Known => {
  const { ofSources, ofGroups, changes, settled, recent, drag } = solo
  return { ...mix, sources: heardInSolo(mix.sources, soloed), ofSources, ofGroups, changes, settled, recent, drag }
}
