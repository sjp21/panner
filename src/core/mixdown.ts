import { noEffect, type EffectOf } from './effects'
import { gain } from './make'
import { applyMixers, AtOnePan, lander, livePan, type Land } from './mixer'
import { Total } from './sound'
import type { Automation, Bar, GroupEffect, GroupId, Mixer, Mixers, SoloReverb, WholeBar, WholeGroupBar } from './types'

/** Of what is known of a group, only its own sound can be heard, because its tracks are there already. */
type Listenable = WholeBar | WholeGroupBar | SoloReverb | GroupEffect
/** A track, a return, a group's own sound, or a reverb learned by solo, with everything heard from it. */
export type Listened = {
  /** As they are now. */
  readonly mixers: Mixers
  /** Only the bars it was heard in. */
  readonly bars: ReadonlyMap<Bar, { readonly bar: Listenable }>
  /** For a reverb learned by solo: the sliders of its track, as they are now. */
  readonly track?: Mixer
}

/** What automation moves is used as it was when the sound was heard. Anything else is used as it is now. */
function inForce(now: Mixer, then: Mixer | undefined): Mixer {
  if (then === undefined) return now
  return {
    ...now,
    on: now.onAutomation === 'active' ? then.on : now.on,
    fader: now.faderAutomation === 'active' ? then.fader : now.fader,
    pan: now.panAutomation === 'active' ? then.pan : now.pan,
  }
}

/** Held by hand when it was heard, and automation has taken it back since. */
const isTakenBack = (now: Automation, then: Automation) => now === 'active' && then === 'overridden'
/** Whether what was heard with these sliders is out of date, because automation has taken one back, or let go of a switch that it had off. */
export const isOutOfDate = (now: Mixer, then: Mixer | undefined) => then !== undefined && (
  isTakenBack(now.panAutomation, then.panAutomation) || isTakenBack(now.faderAutomation, then.faderAutomation) || isTakenBack(now.onAutomation, then.onAutomation)
  || (now.onAutomation !== 'active' && !then.on))

/** What was heard, stretch by stretch. */
export const piecesIn = (bar: Listenable) => ('own' in bar ? bar.own : bar).pieces

/** A learned reverb goes up and down with the fader of its track. If automation moves that one, every bar has its own. */
const withTrack = (mixer: Mixer, now: Mixer | undefined, then: Mixers | undefined): Mixer =>
  now && then && now.faderAutomation !== 'active' ? { ...mixer, fader: gain((mixer.fader * now.fader) / then.own.fader) } : mixer
/** Whether a learned reverb can still be used, with these sliders of its return, and of its track and the groups around it. */
export const stillHolds = ({ pieces }: SoloReverb, onReturn: Mixer, { own, groups }: Mixers) => !pieces.some(({ mixers, through }) =>
  isOutOfDate(onReturn, mixers.own) || isOutOfDate(own, through.own) || groups.some(({ id, mixer }) => isOutOfDate(mixer, through.groups.find((group) => group.id === id)?.mixer)))

/** One bar of a source. A group it has joined since has nothing saved, so that one is used as it is now. */
const placeBar = (bar: Listenable, { mixers: now, track }: Pick<Listened, 'mixers' | 'track'>, effectOf: (group: GroupId) => ReturnType<EffectOf>, land: Land, spare?: AtOnePan): ReadonlyMap<string, AtOnePan> =>
  applyMixers(piecesIn(bar).map(({ sound, mixers: then, ...piece }) => ({
    sound,
    own: withTrack(inForce(now.own, then.own), track, 'through' in piece ? piece.through : undefined),
    groups: now.groups.map(({ id, mixer }) => ({ effect: effectOf(id) ?? noEffect, mixer: inForce(mixer, then.groups.find((group) => group.id === id)?.mixer) })),
  })), land, spare)

/** Adds up a sound over the bars of a section that it was heard in, as an average. */
export function average({ bars, ...sliders }: Listened, effectOf: EffectOf, from: Bar, to: Bar): Total {
  const land = lander(livePan)
  // Added up before it is placed, which is much quicker than placing each bar.
  const section = new Map<string, AtOnePan>()
  let barsHeard = 0
  for (const [number, { bar }] of bars) {
    if (number < from || number > to) continue
    barsHeard++
    for (const [pans, sound] of placeBar(bar, sliders, (group) => effectOf(group, number), land)) {
      const before = section.get(pans)
      if (before) before.addBar(sound)
      else section.set(pans, sound)
    }
  }
  const total = new Total()
  for (const sound of section.values()) sound.addTo(total, 1 / barsHeard)
  return total
}

/** The loudest spot of one bar, with everything that was heard in it. */
export function loudestIn(number: Bar, all: readonly Listened[], effectOf: EffectOf, land: Land): number {
  const total = new Total()
  const spare = new AtOnePan(land([]))
  for (const { bars, ...sliders } of all) {
    const heard = bars.get(number)
    if (heard) for (const sound of placeBar(heard.bar, sliders, (group) => effectOf(group, number), land, spare).values()) sound.addTo(total, 1)
  }
  return total.loudest()
}

/** The sliders that matter to what was heard, as text. One that automation moves does not, because every bar has its own. */
export function slidersInUse({ mixers: { own, groups }, bars, track }: Listened): string {
  const inUse = ({ on, fader, pan, onAutomation, faderAutomation, panAutomation }: Mixer, isSaved: () => boolean) =>
    [on, onAutomation, faderAutomation === 'active' && isSaved() ? faderAutomation : fader, panAutomation === 'active' && isSaved() ? panAutomation : pan]
  // A group that it was not in yet has nothing saved, so then that slider does matter.
  const isSaved = (id: GroupId) => [...bars.values()].every(({ bar }) =>
    ('own' in bar ? bar.own : bar).pieces.every(({ mixers }) => mixers.groups.some((group) => group.id === id)))
  return JSON.stringify([inUse(own, () => true), track?.fader, track?.faderAutomation, ...groups.map(({ id, mixer }) => [id, ...inUse(mixer, () => isSaved(id))])])
}

/**
 * The last answer for each name. It is given again as long as everything it was worked out from is the very same, so it
 * can never be an old one. This is what makes the picture quick enough to follow a slider.
 */
export class Remembered<T> {
  readonly #answers = new Map<string, { readonly from: readonly unknown[]; readonly answer: T }>()

  get(name: string, from: readonly unknown[], work: () => T): T {
    const last = this.#answers.get(name)
    if (last && last.from.length === from.length && last.from.every((one, i) => one === from[i])) return last.answer
    const answer = work()
    this.#answers.set(name, { from, answer })
    return answer
  }
}
