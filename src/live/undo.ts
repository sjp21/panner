import type { LiveSet } from './port'
import { numberIn } from './values'

/** Whether Live has something to undo, and something to redo: 1 or 0, and NaN if it doesn't say. Live never announces either, so it is asked each time. */
export const undoIn = (get: LiveSet['get']) => ({
  canUndo: () => numberIn(get('live_set', 'can_undo')),
  canRedo: () => numberIn(get('live_set', 'can_redo')),
})
