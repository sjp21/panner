import type { FromLive, Mixer } from '../shapes'
import type { SourceId } from '../units'
import { andBeyond, isIn, nothingHeard, placesNow, withEntry, type FromListening, type Id, type Known, type Message } from './known'

/** Two lists of what is soloed that mean the same, in any order. */
export const isSameSolo = (one: readonly Id[], other: readonly Id[]): boolean => one.every((id) => other.includes(id)) && other.every((id) => one.includes(id))

/** What can be heard while these are soloed: them, everything in a soloed group, and the returns that hear a soloed track. A soloed return silences the returns that it feeds. */
function heardInSolo(sources: Known['sources'], soloed: readonly Id[]): Known['sources'] {
  const direct = sources.filter((source) => soloed.some((id) => isIn(source, id)))
  const returns: ReadonlySet<SourceId> = andBeyond(direct.filter(({ kind }) => kind === 'track').flatMap(({ feeds }) => feeds), sources)
  return sources.filter((source) => direct.includes(source) || returns.has(source.id))
}

const reachesSoloed = (returns: readonly SourceId[], sources: Known['sources'], soloed: readonly Id[]) => [...andBeyond(returns, sources)].some((id) => soloed.includes(id))

/** Whether a send carries something that is heard in the solo, or leads to a soloed return. It may be so new that the list does not have it yet. */
export const isSendInSolo = (sources: Known['sources'], soloed: readonly Id[], { from, to }: Message<'send changed'>): boolean =>
  heardInSolo(sources, soloed).some((source) => isIn(source, from)) || reachesSoloed([to], sources, soloed)

/** What is soloed itself sounds, also while it is off: LIVE_CHECKLIST.md, "What is off, and a solo". */
const sounding = (mixer: Mixer): Mixer => ({ ...mixer, on: true, onAutomation: 'none' })

/** A message as the solo is told it. */
export function asHeardInSolo(soloed: readonly Id[], message: FromLive): FromLive {
  const heard = (id: Id, mixer: Mixer) => (soloed.includes(id) ? sounding(mixer) : mixer)
  switch (message.kind) {
    case 'mixer moved':
      return { ...message, mixer: heard(message.of, message.mixer) }
    case 'measured':
    case 'group measured': {
      const { own, groups } = message.mixers
      const id = message.kind === 'measured' ? message.source : message.group
      return { ...message, soloed: [], mixers: { own: heard(id, own), groups: groups.map((group) => ({ ...group, mixer: heard(group.id, group.mixer) })) } }
    }
    default:
      return message
  }
}

/** What is in the set, as far as it matters to the solo. */
function inSolo({ sources, mixers, selected }: Known, soloed: readonly Id[]): Pick<Known, 'sources' | 'mixers' | 'onlyFeeding' | 'selected'> {
  const heard = heardInSolo(sources, soloed)
  return {
    mixers: soloed.reduce((all, id) => { const mixer = all.get(id); return mixer ? withEntry(all, id, sounding(mixer)) : all }, mixers),
    sources: heard, onlyFeeding: sources.filter((source) => !heard.includes(source) && reachesSoloed(source.feeds, sources, soloed)),
    selected: heard.some((source) => isIn(source, selected)) ? selected : 'none',
  }
}

/** What the full mix knows about the effects of the groups that are heard whole in the solo. With only some of its tracks, a group may do something else. */
function latelyOfWhole({ sources, lately }: Known, soloed: readonly Id[]): Known['lately'] {
  const heard = heardInSolo(sources, soloed)
  return new Map([...lately].filter(([group]) => sources.every((source) => heard.includes(source) || !source.groups.includes(group))))
}

/** A mix of only what can be heard in the solo, in which nothing was heard yet. */
export const startSolo = (mix: Known, soloed: readonly Id[]): Known => ({
  ...mix, ...nothingHeard(), places: placesNow(mix.mixers), lately: latelyOfWhole(mix, soloed), ...inSolo(mix, soloed),
})

/** The same solo, with everything that the full mix knows, except what was heard in it. */
export const withMix = (solo: Known, mix: Known, soloed: readonly Id[]): Known => {
  const { ofSources, ofGroups, recent, lately, switched, places, changes, settled, drag } = solo
  const heard: FromListening = { ofSources, ofGroups, recent, lately, switched, places }
  return { ...mix, ...heard, ...inSolo(mix, soloed), changes, settled, drag }
}
