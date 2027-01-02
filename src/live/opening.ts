import type { LiveSet } from './port'
import { undoIn } from './undo'

const looksEvery = 100
const mostLooks = 20

type Around = {
  readonly live: LiveSet
  readonly after: (milliseconds: number, work: () => void) => void
  /** Another copy is in charge, or the user has asked for the picture. */
  readonly isSettled: () => boolean
  readonly open: () => void
}

/**
 * Opens the picture once, when Panner was dropped into a set, and not when it came with one.
 * A set that was just opened has nothing to undo (Live 11.3.43, 2027-01-01). A drop is one step that can be undone, and after it nothing is left to redo.
 * What the inputs hear says nothing: the rack arrives connected, as in a saved set. If it can't be told, it opens: none after a drop is worse than one too many.
 */
export function openingFor({ live, after, isSettled, open }: Around) {
  const undo = undoIn(live.get)

  /** The first wait is for the copy in charge, which answers at once. The others are for a step that Live writes down late. They are counted, because no time may run out while Live stands still. */
  function look(times = 1): void {
    after(looksEvery, () => {
      if (isSettled()) return
      if (undo.canUndo() === 1 && undo.canRedo() !== 1) open()
      else if (times < mostLooks) look(times + 1)
    })
  }
  look()
}
