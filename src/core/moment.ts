// What is heard right now, for the moving picture: DESIGN.md, decision 9.
import { noEffect } from './effects'
import type { GroupMeasured, Id, Known, Measured, Recent } from './known'
import { weighed } from './loudness'
import { rows } from './make'
import { applyMixers, lander, livePan, type AtOnePan, type Land } from './mixer'
import { mixed, turned } from './sound'
import type { Bar, GroupEffect, GroupId, Mixer, Mixers, RawSound } from './types'

/** What was heard this many seconds ago counts 1/e as much as what is heard now. Tried in studies/moving_picture.py. To be judged on real songs. */
const smoothedOver = 1
/** The LUFS while the song plays are of this many seconds. */
const loudnessOver = 3

/**
 * What the effects of a group do now: what they did in this bar when it was heard, or else in the bar that was heard last.
 * A bar that was silent at a frequency says nothing about the effects there, so then it is the last bar with sound at it.
 * The same goes for a bar where automation had the group off, because that is silent everywhere.
 */
function effectNow(m: Known, group: GroupId, bar: Bar): Pick<GroupEffect, 'boost' | 'left'> {
  const heard = m.ofGroups.bars.get(group)
  // Within a pass the bars go up, so the highest one is the last.
  const latest = [...heard ?? []].sort(([one, a], [other, b]) => b.pass - a.pass || other - one).map(([, { bar }]) => bar)
  const here = heard?.get(bar)?.bar
  const known = here ? [here, ...latest] : latest
  const inRow = rows.map((row) => known.find((effect) => !effect.silent(row)) ?? noEffect)
  return { boost: (row) => (inRow[row] ?? noEffect).boost(row), left: (row) => (inRow[row] ?? noEffect).left(row) }
}

/** One sound through its sliders. Of what a group plays, only its own sound counts, because its tracks are there already. */
export function throughMixers(m: Known, id: Id, sound: RawSound, { own, groups }: Mixers, bar: Bar, land: Land): readonly AtOnePan[] {
  const group = m.groups.find((group) => group.id === id)
  const heard = group ? turned(sound, effectNow(m, group.id, bar).left) : sound
  return [...applyMixers([{ sound: heard, own, groups: groups.map(({ id, mixer }: { readonly id: GroupId; readonly mixer: Mixer }) => ({ effect: effectNow(m, id, bar), mixer })) }], land).values()]
}

/** Adds one more stretch to what is heard right now. */
export function hear(m: Known, message: Measured | GroupMeasured, beatsPerMinute: number): Known['recent'] {
  if (!m.playing || message.soloed.length > 0) return new Map()
  const id = message.kind === 'measured' ? message.source : message.group
  const { bar, sound, mixers } = message
  const seconds = ((message.to - message.from) * 60) / beatsPerMinute
  const before = m.recent.get(id)
  const fresh = -Math.expm1(-seconds / smoothedOver)

  const inRows = new Float64Array(rows.length)
  for (const one of throughMixers(m, id, sound, mixers, bar, lander(livePan))) one.addToRows(inRows)
  let left = loudnessOver
  const stretches = [{ seconds, energy: weighed(inRows) }, ...before?.stretches ?? []].filter((stretch) => {
    left -= stretch.seconds
    return left + stretch.seconds > 0
  })
  return new Map([...m.recent, [id, {
    sound: before ? mixed(before.sound, 1 - fresh, sound, fresh / seconds) : turned(sound, () => fresh / seconds),
    filled: (before?.filled ?? 0) * (1 - fresh) + fresh, bar, stretches,
  }]])
}

/** The energy of each of the last seconds, on average, as the ear weighs it. */
export function lately({ stretches }: Recent): number {
  let [energy, seconds] = [0, 0]
  for (const stretch of stretches) {
    // The oldest one may have started before the seconds that count.
    const counted = Math.min(stretch.seconds, loudnessOver - seconds)
    energy += (stretch.energy * counted) / stretch.seconds
    seconds += counted
  }
  return energy / seconds
}
