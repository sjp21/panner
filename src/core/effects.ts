import type { Known } from './known'
import { gain, rows, soundOfGroup } from './make'
import { lander, livePan, rowsPast, type AtOnePan } from './mixer'
import { addList, turned } from './sound'
import type { Bar, GroupEffect, GroupId, WholeGroupBar } from './types'

// Both are first guesses, tried in studies/group_effects.py: DESIGN.md, decision 22.
/** 12 dB. */
const mostBoost = 10 ** 1.2
/** 40 dB below the loudest row. */
const realSound = 1e-4

/** How much the effects of a group turn its tracks up or down, and how much of what comes out is the group's own sound. */
export type Change = Pick<GroupEffect, 'boost' | 'left'>
/** For a group whose effects are not known yet. */
export const noEffect: Change = { boost: () => gain(1), left: () => gain(0) }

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
 * Compares what comes out of a group with what goes in, row by row. Turning down counts in full. Turning up counts only where
 * its tracks have real sound, and up to a limit: saturation makes new frequencies, and those are not the tracks turned up.
 * A row where nothing went in and nothing came out says nothing about the effects, so there it is what was known before.
 */
export function changeBetween(fromTracks: Float64Array, fromGroups: Float64Array, out: Float64Array, before: Change = noEffect): Change {
  const real = Math.max(...fromTracks) * realSound
  const each = rows.map((row) => {
    const tracks = fromTracks[row] ?? 0
    const into = tracks + (fromGroups[row] ?? 0)
    if (into === 0 && out[row] === 0) return { boost: before.boost(row), left: before.left(row) }
    // Where nothing went in this is Infinity: all of it is the group's own, and a track that was off then is not turned down.
    const change = (out[row] ?? 0) / into
    const boost = Math.min(change, tracks > 0 && tracks >= real ? mostBoost : 1)
    return { boost, left: boost < change ? 1 - boost / change : 0 }
  })
  return { boost: (row) => gain(each[row]?.boost), left: (row) => gain(each[row]?.left) }
}

/** What the effects of a group did in a bar. What is left over is the group's own sound, spread the way the group was heard. */
export function groupEffect(heard: WholeGroupBar, tracks: readonly AtOnePan[], innerGroups: readonly AtOnePan[]): GroupEffect {
  const land = lander(livePan)
  const out = new Float64Array(rows.length)
  for (const { sound } of heard.pieces) addList(out, rowsPast(sound, [], land))
  const change = changeBetween(inRows(tracks), inRows(innerGroups), out)
  return { ...change, own: soundOfGroup(heard, (sound) => turned(sound, change.left)) }
}
