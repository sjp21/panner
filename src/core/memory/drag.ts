import { isIn, type Drag, type Id, type Known } from './known'
import { isSwitchedByHand } from './bars'
import type { Mixer } from '../shapes'
import type { Moment } from '../units'

/** A slider that has been still for this long has been let go, in milliseconds. Live does not say so itself. */
const stillFor = 1000

const isListed = (m: Known, id: Id) => [...m.sources, ...m.groups].some((one) => one.id === id)
const held = (sliders: Drag['sliders'], before: Known): Drag | 'none' => (sliders.length > 0 ? { sliders, before } : 'none')

/** Follows the sliders that the user moves by hand. `next` is what is known after the move. */
export function dragged(m: Known, of: Id, was: Mixer, is: Mixer, next: Known): Drag | 'none' {
  const { now } = m
  if (now === undefined || !isListed(m, of)) return m.drag
  const moved = [
    ...(was.pan !== is.pan && is.panAutomation !== 'active' ? ['pan' as const] : []),
    ...(was.fader !== is.fader && is.faderAutomation !== 'active' ? ['fader' as const] : []),
  ]
  // An older move of the same slider can stay, because it runs out before this one.
  const { sliders, before } = m.drag === 'none' ? { sliders: [], before: m } : m.drag
  // Turning something on or off updates zero dB at once, also during a move. Its automation does not.
  return held([...sliders, ...moved.map((slider) => ({ of, slider, movedAt: now }))], isSwitchedByHand(was, is) ? { ...next, drag: 'none' } : before)
}

/** The sliders that are still being moved at this time. */
export const stillDragged = (drag: Known['drag'], now: Moment): Drag | 'none' =>
  // A computer clock that was set back would make a move last for as long as that.
  (drag === 'none' ? drag : held(drag.sliders.filter(({ movedAt }) => now >= movedAt && now - movedAt < stillFor), drag.before))

/** Without what is no longer in the set. */
export const dragOfListed = (m: Known): Drag | 'none' =>
  (m.drag === 'none' ? m.drag : held(m.drag.sliders.filter(({ of }) => isListed(m, of)), m.drag.before))

const pans = ({ drag }: Known) => (drag === 'none' ? [] : drag.sliders.filter(({ slider }) => slider === 'pan'))
/** What the user is panning. */
export const panned = (m: Known): readonly Id[] => [...m.sources, ...m.groups].map(({ id }) => id).filter((id) => pans(m).some(({ of }) => of === id))
/** Whether the user is panning this, or a group that it sits in. */
export const isPanned = (m: Known, one: Parameters<typeof isIn>[0]) => pans(m).some(({ of }) => isIn(one, of))
