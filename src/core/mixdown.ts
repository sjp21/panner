import { noEffect } from './effects'
import { songDb } from './make'
import { applyMixers, lander, livePan, type AtOnePan, type Land } from './mixer'
import { Total } from './sound'
import type { Bar, GroupEffect, GroupId, Mixer, Mixers, Picture, WholeBar, WholeGroupBar } from './types'

/** A track, a return or a group's own sound, with everything heard from it. */
export type Listened = {
  /** As they are now. */
  readonly mixers: Mixers
  /** Only the bars it was heard in. */
  readonly bars: ReadonlyMap<Bar, { readonly bar: WholeBar | WholeGroupBar }>
}

/** Some of the sources added up, so that the ones that stay still need adding only once. */
export type Sum = {
  /** Each source averaged over the bars of the section it was heard in, then added. */
  readonly average: Total
  /** Every bar of the song on its own, and of the section if that goes on after the song. */
  readonly bars: ReadonlyMap<Bar, Total>
  readonly anyHeard: boolean
}

/** What the effects of a group did in one bar. Nothing if that is not known. */
export type EffectOf = (group: GroupId, bar: Bar) => Pick<GroupEffect, 'boost'> | undefined

/** A slider that automation moves is used as it was when the sound was heard. Any other is used as it is now. */
function inForce(now: Mixer, then: Mixer | undefined): Mixer {
  if (then === undefined) return now
  return {
    ...now,
    fader: now.faderAutomation === 'active' ? then.fader : now.fader,
    pan: now.panAutomation === 'active' ? then.pan : now.pan,
  }
}

/** One bar of a source. A group it has joined since has nothing saved, so that one is used as it is now. */
const placeBar = ({ pieces }: WholeBar | WholeGroupBar, now: Mixers, effectOf: (group: GroupId) => ReturnType<EffectOf>, land: Land): ReadonlyMap<string, AtOnePan> =>
  applyMixers(pieces.map(({ sound, mixers: then }) => ({
    sound,
    own: inForce(now.own, then.own),
    groups: now.groups.map(({ id, mixer }) => ({ effect: effectOf(id) ?? noEffect, mixer: inForce(mixer, then.groups.find((group) => group.id === id)?.mixer) })),
  })), land)

/** Adds up sources over a section. Each counts only the bars it was heard in. */
export function addUp(all: readonly Listened[], effectOf: EffectOf, from: Bar, to: Bar, songEnd: Bar): Sum {
  const land = lander(livePan)
  const average = new Total()
  const wholeBars = new Map<Bar, Total>()
  let anyHeard = false
  for (const { mixers, bars } of all) {
    // Added up before it is placed, which is much quicker than placing each bar here too.
    const section = new Map<string, AtOnePan>()
    let barsHeard = 0
    for (const [number, { bar }] of bars) {
      const inSection = number >= from && number <= to
      // Left over from when the song was longer. It can no longer be replayed, so it must not set zero dB.
      if (number > songEnd && !inSection) continue
      if (inSection) barsHeard++
      const wholeBar = wholeBars.get(number) ?? new Total()
      wholeBars.set(number, wholeBar)
      for (const [pans, sound] of placeBar(bar, mixers, (group) => effectOf(group, number), land)) {
        sound.addTo(wholeBar, 1)
        if (!inSection) continue
        const before = section.get(pans)
        if (before) before.addBar(sound)
        else section.set(pans, sound)
      }
    }
    for (const sound of section.values()) sound.addTo(average, 1 / barsHeard)
    anyHeard ||= barsHeard > 0
  }
  return { average, bars: wholeBars, anyHeard }
}

/** The picture of two sums together. Zero dB is the loudest spot in any single bar of the whole song, so sections can be compared. */
export function mixdown(still: Sum, moved: Sum): Pick<Picture, 'at'> {
  const both = (one: Total | undefined, other: Total | undefined) => {
    const total = new Total()
    if (one) total.addAll(one)
    if (other) total.addAll(other)
    return total
  }
  const average = both(still.average, moved.average)
  const numbers = new Set([...still.bars.keys(), ...moved.bars.keys()])
  const zero = Math.max(...[...numbers].map((bar) => both(still.bars.get(bar), moved.bars.get(bar)).loudest()))
  return {
    at: (place, row) => {
      if (!still.anyHeard && !moved.anyHeard) return { state: 'nothing heard yet' }
      const level = average.at(row, place)
      // An average can pass zero dB, when loud sounds that never met in one bar share a spot.
      return level === 0 ? { state: 'silent' } : { state: 'heard', level: songDb(10 * (Math.log10(level) - Math.log10(zero))) }
    },
  }
}
