import type { RawSound } from '../shapes'
import { gain, rows } from '../units'
import { applyMixers, lander, rowsPast, type Stretch } from './desk'
import { addList } from './sound'
import type { GroupEffect } from './types'

// Both are first guesses, tried in studies/group_effects.py: DESIGN.md, decision 22.
/** 12 dB. */
const mostBoost = 10 ** 1.2
/** 40 dB below the loudest row. */
const realSound = 1e-4

/** The least and the most that can have gone in, in each row, if a slider was moved meanwhile. */
export type Span = { readonly least: Float64Array; readonly most: Float64Array }

/** For a group whose effects are not known yet. */
export const noEffect: GroupEffect = { boost: () => gain(1), left: () => gain(0) }

/** The energy in each row, wherever it is from left to right. */
function inRows(stretches: readonly Stretch[]): Float64Array {
  const total = new Float64Array(rows.length)
  for (const sound of applyMixers(stretches, lander()).values()) sound.addToRows(total)
  return total
}

/**
 * What went into a group while a slider was moved, from where it was saved, the least and the most that it can be, and what it has to be if the effects still do what they did.
 * If that can't be, the effects have changed. Then it is what was saved, but no more than twice as far off in dB as it has to be: so the effects of this group never end up further from the truth than they were.
 */
function likely(saved: number, least: number, most: number, expected: number): number | 'as expected' {
  if (expected < least) return Math.min(saved, (least * least) / expected)
  return expected > most ? Math.max(saved, (most * most) / expected) : 'as expected'
}

/**
 * Compares what comes out of a group with what goes in, row by row. Turning down counts in full. Turning up counts only where
 * its tracks have real sound, and up to a limit: saturation makes new frequencies, and those are not the tracks turned up.
 * A row where nothing went in and nothing came out says nothing about the effects, so there it is what was known before.
 * If a slider was moved meanwhile, `into` is not known well. What was known before then holds as long as it can explain what came out.
 */
export function changeBetween(fromTracks: Float64Array, wentIn: Float64Array, out: Float64Array, before = noEffect, moved?: Span): GroupEffect {
  const real = Math.max(...fromTracks) * realSound
  const each = rows.map((row) => {
    const tracks = fromTracks[row] ?? 0
    const saved = wentIn[row] ?? 0
    const into = moved ? likely(saved, moved.least[row] ?? 0, moved.most[row] ?? 0, ((out[row] ?? 0) * (1 - before.left(row))) / before.boost(row)) : saved
    if (into === 'as expected' || (into === 0 && out[row] === 0)) return { boost: before.boost(row), left: before.left(row) }
    // Where nothing went in this is Infinity: all of it is the group's own, and a track that was off then is not turned down.
    const change = (out[row] ?? 0) / into
    const boost = Math.min(change, tracks > 0 && tracks >= real ? mostBoost : 1)
    const left = boost < change ? 1 - boost / change : 0
    // A quick move makes new frequencies by itself: a2, b and c2 in the recordings of 2027-01-01. They are not the group's own.
    return { boost, left: moved ? Math.min(left, before.left(row)) : left }
  })
  return { boost: (row) => gain(each[row]?.boost), left: (row) => gain(each[row]?.left) }
}

/** What the effects of a group did in a bar, from the sound that came out and all that went in. */
export function groupEffect(heard: readonly RawSound[], tracks: readonly Stretch[], innerGroups: readonly Stretch[]): GroupEffect {
  const out = new Float64Array(rows.length)
  for (const sound of heard) addList(out, rowsPast(sound, []).heard)
  const [fromTracks, fromGroups] = [inRows(tracks), inRows(innerGroups)]
  return changeBetween(fromTracks, fromTracks.map((energy, row) => energy + (fromGroups[row] ?? 0)), out)
}
