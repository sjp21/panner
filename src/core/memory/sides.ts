import type { FromLive } from '../shapes'
import { factsOf, type Facts } from './facts'
import { nothingYet, update } from './follow'
import { soloedNow, type Id, type Known } from './known'
import { isSameSolo, isSendInSolo, latelyOfWhole, startSolo, withMix } from './soloed'
import type { Section } from './types'

/** The last solo. It is kept apart, so that nothing heard in it gets into the full mix. */
type Solo = { readonly of: readonly Id[]; readonly known: Known }
export type Sides = { readonly mix: Known; readonly solo: Solo | 'none' }

export const bothEmpty: Sides = { mix: nothingYet, solo: 'none' }

/** The solo hears what is measured during it, and everything else that the full mix is told. `mix` is what is known after the message. */
function follow(solo: Solo | 'none', mix: Known, message: FromLive): Solo | 'none' {
  if (message.kind === 'solo' && message.soloed.length > 0 && (solo === 'none' || !isSameSolo(solo.of, message.soloed))) {
    return { of: message.soloed, known: startSolo(mix, message.soloed) }
  }
  if (solo === 'none') return solo
  const { of, known } = solo
  const heard = (): Known => {
    switch (message.kind) {
      case 'measured':
      case 'group measured':
        // For the solo itself this is normal playback of a smaller mix.
        return isSameSolo(of, message.soloed) ? update(known, { ...message, soloed: [] }) : known
      case 'send changed':
        return isSendInSolo(mix.sources, of, message) ? update(known, message) : known
      case 'solo':
        // The same solo again. The full mix may have played since.
        return { ...update(known, message), lately: new Map([...known.lately, ...latelyOfWhole(mix, of)]) }
      default:
        return update(known, message)
    }
  }
  return { of, known: withMix(heard(), mix, of) }
}

export function tellBoth({ mix, solo }: Sides, message: FromLive): Sides {
  const known = update(mix, message)
  return { mix: known, solo: follow(solo, known, message) }
}

export const chooseInBoth = ({ mix, solo }: Sides, section: Section): Sides =>
  ({ mix: { ...mix, section }, solo: solo === 'none' ? solo : { of: solo.of, known: { ...solo.known, section } } })

/** What is known of the solo while something is soloed, and of the full mix otherwise. */
export const factsShown = ({ mix, solo }: Sides): Facts => (solo === 'none' || soloedNow(mix).length === 0 ? factsOf(mix) : factsOf(solo.known, mix))
