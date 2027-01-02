import type { InNumbers } from './in-numbers'
import type { Sent, SentMeasured, SentMixer } from './messages'

/** Something that was sent between two sounds. Of those with the same key, only the last one matters, unless it is a slider. */
export type Change = { readonly key: string } & (
  | { readonly kind: 'heard'; readonly heard: SentMeasured; /** Whether anything sounded since the song started to play. */ readonly hasSounded: boolean }
  | { readonly kind: Sent['kind']; readonly lines: readonly InNumbers[] } & ({ readonly of: string; readonly mixer?: SentMixer } | { readonly list: List } | { readonly of?: undefined })
)
type List = { readonly ids: readonly string[]; readonly shape: string }

const mostMoves = 6
/** With nothing heard before them, only the last of these matters, whatever was in the others. */
const sayAllThereIs = ['song', 'solo', 'listening']
const mostLists = 50

const switchOf = ({ on, onAutomation, faderAutomation, panAutomation }: SentMixer) => [on, onAutomation, faderAutomation, panAutomation].join()
/** What the user moved. What automation moves is the same at every replay. */
const byHand = ({ faderDb, pan, faderAutomation, panAutomation }: SentMixer) => [faderAutomation === 'active' || faderDb, panAutomation === 'active' || pan].join()
/** As far as the user set them. */
export const setByHand = (mixer: SentMixer) => `${switchOf(mixer)} ${byHand(mixer)}`
/** Whether leaving out the middle one still says that it was moved, and when that was last. */
function isBetween(before: SentMixer, one: SentMixer, next: SentMixer): boolean {
  if (switchOf(before) !== switchOf(one) || switchOf(one) !== switchOf(next)) return false
  return byHand(before) === byHand(one) || (byHand(one) !== byHand(next) && byHand(before) !== byHand(next))
}

/** What a list says, except for names and colors. */
export const listOf = ({ list, groups }: Extract<Sent, { kind: 'sources' }>): List => ({
  ids: [...list, ...groups].map(({ id }) => id),
  shape: JSON.stringify([list.map(({ id, kind, groups, feeds, listensTo, drawable }) => [id, kind, groups, feeds, listensTo, drawable]), groups.map(({ id }) => id)]),
})

/** What still matters of these changes, in the same order. */
export function thinned(changes: readonly Change[], isNothingHeardBefore: boolean): readonly Change[] {
  const isLeftOut: Record<number, boolean> = {}
  const last: Record<string, number | undefined> = {}
  const moves: Record<string, { readonly at: number; readonly mixer: SentMixer }[] | undefined> = {}
  const kinds = changes.map(({ kind }) => kind)
  const [firstClock, lastStart] = [kinds.indexOf('clock'), changes.map(({ key }) => key).lastIndexOf('playback true')]
  let lists: readonly (List & { readonly at: number })[] = []
  const leaveOut = (at: number | undefined) => { if (at !== undefined) isLeftOut[at] = true }

  function listed(list: List, at: number, isBeforeAll: boolean): void {
    const now = { ...list, at }
    const before = lists[lists.length - 1]
    if (isBeforeAll && before) {
      // Core forgets what it knew of something that leaves the list. With nothing heard yet, it never has to hear of it.
      const gone = before.ids.filter((id) => now.ids.indexOf(id) < 0)
      changes.slice(0, at).forEach((change, i) => { if ('of' in change && change.of !== undefined && gone.indexOf(change.of) >= 0) leaveOut(i) })
      for (const id of gone) delete moves[id]
    }
    const isSame = before !== undefined && (isBeforeAll || (lists.length > 1 && before.shape === now.shape))
    lists = (isSame ? lists.slice(0, -1) : lists).concat(now)
    if (isSame) leaveOut(before.at)
    if (lists.length <= mostLists) return
    leaveOut(lists[1]?.at)
    lists = lists.slice(0, 1).concat(lists.slice(2))
  }
  function moved(of: string, mixer: SentMixer, at: number): void {
    const all = moves[of] = (moves[of] ?? []).concat({ at, mixer })
    const [before, one] = all.slice(-3)
    if (all.length > 2 && before && one && isBetween(before.mixer, one.mixer, mixer)) all.splice(-2, 1).forEach(({ at }) => { leaveOut(at) })
    if (all.length > mostMoves) all.splice(0, 1).forEach(({ at }) => { leaveOut(at) })
  }
  changes.forEach((change, at) => {
    const { kind, key } = change
    // The start of the song makes everything before it one state.
    const isBeforeAll = isNothingHeardBefore && (lastStart < 0 || at < lastStart)
    if ('list' in change) listed(change.list, at, isBeforeAll)
    else if ('mixer' in change && change.mixer) moved(change.of, change.mixer, at)
    else {
      const name = isBeforeAll && sayAllThereIs.indexOf(kind) >= 0 ? kind : key
      // Core takes in nothing that was heard before it was told the time.
      if (kind !== 'clock' || last[name] !== firstClock) leaveOut(last[name])
      last[name] = at
    }
  })
  return changes.filter((_, at) => !isLeftOut[at])
}
