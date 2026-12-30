import type { Known } from './known'
import { gain, rows, soundOfGroup, steps } from './make'
import type { AtOnePan } from './mixer'
import { amountsIn, turned } from './sound'
import type { Bar, GroupEffect, GroupId, Row, WholeGroupBar } from './types'

// Both are first guesses, tried in studies/group_effects.py: DESIGN.md, decision 22.
/** 12 dB. */
const mostBoost = 10 ** 1.2
/** 40 dB below the loudest row. */
const realSound = 1e-4

/** For a group whose effects are not known yet. */
export const noEffect = { boost: () => gain(1), left: () => gain(0) }

/** What the effects of a group did in one bar. Nothing if that is not known. */
export type EffectOf = (group: GroupId, bar: Bar) => GroupEffect | undefined
/** What each group's effects did in each bar, as far as it was heard. */
export const effectsIn = (m: Known): EffectOf => (group, bar) => m.ofGroups.bars.get(group)?.get(bar)?.bar

/** The energy in each row, wherever it is from left to right. */
function inRows(sounds: readonly AtOnePan[]): Float64Array {
  const total = new Float64Array(rows.length)
  for (const sound of sounds) sound.addToRows(total)
  return total
}

/**
 * Compares a group, heard after its effects, with what went in. Turning down counts in full. Turning up counts only where
 * its tracks had real sound, and up to a limit: saturation makes new frequencies, and those are not the tracks turned up.
 * What is left over is the group's own sound, spread the way the group was heard.
 */
export function groupEffect(heard: WholeGroupBar, tracks: readonly AtOnePan[], innerGroups: readonly AtOnePan[]): GroupEffect {
  const fromTracks = inRows(tracks)
  const fromGroups = inRows(innerGroups)
  const real = Math.max(...fromTracks) * realSound
  const sounds = heard.pieces.map(({ sound }) => amountsIn(sound))
  const each = rows.map((row) => {
    const out = sounds.reduce((sum, amounts) => steps.reduce((sum, step) => sum + (amounts[row * steps.length + step] ?? 0), sum), 0)
    const tracks = fromTracks[row] ?? 0
    const into = tracks + (fromGroups[row] ?? 0)
    // Where nothing went in, all of it is the group's own, and a track that was off then is not turned down.
    const change = into > 0 ? out / into : Infinity
    const boost = Math.min(change, tracks > 0 && tracks >= real ? mostBoost : 1)
    return { boost, left: boost < change ? 1 - boost / change : 0, silent: into === 0 && out === 0 }
  })
  const left = (row: Row) => gain(each[row]?.left)
  return { boost: (row) => gain(each[row]?.boost), left, silent: (row) => Boolean(each[row]?.silent), own: soundOfGroup(heard, (sound) => turned(sound, left)) }
}
