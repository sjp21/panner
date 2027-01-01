import type { RawSound } from '../shapes'
import { gain, rows, type Row } from '../units'
import { applyMixers, lander, rowsPast, type Stretch } from './desk'
import { addList } from './sound'
import type { GroupEffect, LatelyEffect } from './types'

// Both are first guesses, tried in studies/group_effects.py: DESIGN.md, decision 22.
/** 12 dB. */
const mostBoost = 10 ** 1.2
/** 40 dB below the loudest row. */
const realSound = 1e-4

/** For a group whose effects are not known yet. */
export const noEffect: LatelyEffect = { boost: () => gain(1), left: () => gain(0), isSure: () => false }

/** The energy in each row, wherever it is from left to right. */
function inRows(stretches: readonly Stretch[]): Float64Array {
  const total = new Float64Array(rows.length)
  for (const sound of applyMixers(stretches, lander()).values()) sound.addToRows(total)
  return total
}

/**
 * Compares what comes out of a group with what goes in, row by row. Turning down counts in full. Turning up counts only where
 * its tracks have real sound, and up to a limit: saturation makes new frequencies, and those are not the tracks turned up.
 * A row where nothing went in and nothing came out says nothing about the effects, so there it is what was known before.
 * moved: how many times more can have gone in than `fromTracks` says, or less, because sliders were moved by hand. A row that is sure then
 * stays as it was. Any other row is a guess, and only where the move cannot explain what came out.
 */
export function changeBetween(fromTracks: Float64Array, fromGroups: Float64Array, out: Float64Array, before = noEffect, moved = 1): LatelyEffect {
  const real = Math.max(...fromTracks) * realSound
  const asBefore = (row: Row) => ({ boost: before.boost(row), left: before.left(row), isSure: before.isSure(row) })
  /** Whether the move alone can explain this change, compared with what was known before. */
  const isFromMove = (row: Row, change: number) => {
    const unexpected = (change * (1 - before.left(row))) / before.boost(row)
    return Math.max(unexpected, 1 / unexpected) <= moved
  }
  const each = rows.map((row) => {
    const tracks = fromTracks[row] ?? 0
    const into = tracks + (fromGroups[row] ?? 0)
    if (into === 0 && out[row] === 0) return asBefore(row)
    // Where nothing went in this is Infinity: all of it is the group's own, and a track that was off then is not turned down.
    const change = (out[row] ?? 0) / into
    if (moved > 1 && (before.isSure(row) || isFromMove(row, change))) return asBefore(row)
    const boost = Math.min(change, tracks > 0 && tracks >= real ? mostBoost : 1)
    return { boost, left: boost < change ? 1 - boost / change : 0, isSure: moved === 1 }
  })
  return { boost: (row) => gain(each[row]?.boost), left: (row) => gain(each[row]?.left), isSure: (row) => each[row]?.isSure ?? false }
}

/** What the effects of a group did in a bar, from the sound that came out and all that went in. */
export function groupEffect(heard: readonly RawSound[], tracks: readonly Stretch[], innerGroups: readonly Stretch[]): GroupEffect {
  const out = new Float64Array(rows.length)
  for (const sound of heard) addList(out, rowsPast(sound, []).heard)
  return changeBetween(inRows(tracks), inRows(innerGroups), out)
}
