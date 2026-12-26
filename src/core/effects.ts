import { energy, gain, rows, soundOfGroup, steps } from './make'
import type { AtOnePan } from './mixer'
import { rawSound } from './sound'
import type { GroupEffect, WholeGroupBar } from './types'

// Both are first guesses, tried in studies/group_effects.py: DESIGN.md, decision 22.
/** 12 dB. */
const mostBoost = 10 ** 1.2
/** 40 dB below the loudest row. */
const realSound = 1e-4

/** For a group whose effects are not known yet. */
export const noEffect = { boost: () => gain(1) }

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
  const each = rows.map((row) => {
    const out = heard.pieces.reduce((sum, { sound }) => steps.reduce((sum, step) => sum + sound.at(row, step), sum), 0)
    const tracks = fromTracks[row] ?? 0
    const into = tracks + (fromGroups[row] ?? 0)
    // Where nothing went in, there is nothing to compare, so a track that was off then is not turned down.
    const change = into > 0 ? out / into : out > 0 ? Infinity : 1
    const boost = Math.min(change, tracks > 0 && tracks >= real ? mostBoost : 1)
    return { boost, left: boost < change ? 1 - boost / change : 0 }
  })
  return {
    boost: (row) => gain(each[row]?.boost),
    own: soundOfGroup(heard, (sound) => each.every(({ left }) => left === 0) ? 'nothing'
      : rawSound(rows.flatMap((row) => steps.map((step) => energy(sound.at(row, step) * (each[row]?.left ?? 0)))))),
  }
}
