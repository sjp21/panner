import { gain, type Bar, type GroupId, type SourceId } from '../units'
import type { Mixer, Mixers } from '../shapes'
import type { GroupEffect, Stretch } from '../mixer'
import type { GroupBar, OnTheWay, SoloReverb, WholeBar } from './bars'

type Listenable = WholeBar | SoloReverb | GroupBar
/** A track, a return, a group's own sound, or a reverb learned by solo, with its sliders as they are now. */
export type Listened = { readonly mixers: Mixers; readonly bars: ReadonlyMap<Bar, { readonly bar: Listenable }>; readonly track?: Mixer }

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

type Automation = Mixer['panAutomation']
/** Held by hand when it was heard, and automation has taken it back since. */
const isTakenBack = (now: Automation, then: Automation) => now === 'active' && then === 'overridden'
/** Whether what was heard with these sliders is out of date, because automation has taken one back, or let go of a switch that it had off. */
export const isOutOfDate = (now: Mixer | undefined, then: Mixer | undefined) => now !== undefined && then !== undefined && (
  isTakenBack(now.panAutomation, then.panAutomation) || isTakenBack(now.faderAutomation, then.faderAutomation) || isTakenBack(now.onAutomation, then.onAutomation)
  || (now.onAutomation !== 'active' && !then.on))

/** What was heard, stretch by stretch. */
export const piecesIn = (bar: Listenable) => ('own' in bar ? bar.own : bar).pieces

/** A learned reverb goes up and down with the fader of its track. If automation moves that one, every bar has its own. */
const withTrack = (mixer: Mixer, now: Mixer | undefined, [track]: OnTheWay): Mixer =>
  now && track && now.faderAutomation !== 'active' ? { ...mixer, fader: gain((mixer.fader * now.fader) / track.mixer.fader) } : mixer
/** Whether a learned reverb can still be used, with the sliders of everything on the way as they are now. */
export const stillHolds = ({ pieces }: SoloReverb, mixers: ReadonlyMap<SourceId | GroupId, Mixer>) =>
  !pieces.some(({ through }) => through.some(({ id, mixer }) => isOutOfDate(mixers.get(id), mixer)))

/** One bar with the sliders that go for it. A group it has joined since has nothing saved, so that one is used as it is now. */
export const inForceIn = ({ mixers: now, bars, track }: Listened, number: Bar, effectOf: (group: GroupId) => Pick<GroupEffect, 'boost'>): readonly Stretch[] => {
  const heard = bars.get(number)
  return !heard ? [] : piecesIn(heard.bar).map(({ sound, mixers: then, ...piece }) => ({
    sound,
    own: withTrack(inForce(now.own, then.own), track, 'through' in piece ? piece.through : []),
    groups: now.groups.map(({ id, mixer }) => ({ effect: effectOf(id), mixer: inForce(mixer, then.groups.find((group) => group.id === id)?.mixer) })),
  }))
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

