import type { FromLive, Mixer, Mixers, RawSound } from '../shapes'
import { blend, type GroupEffect } from '../mixer'
import type { Beat, GroupId, Moment, SourceId } from '../units'

// A bar has one piece, unless automation moved a pan, a fader or an on/off switch during it. Then one for each stretch.
export type Piece = { readonly sound: RawSound; readonly mixers: Mixers }
// Only finishBar can make a WholeBar, and only when the whole bar was heard in one pass.
declare const whole: unique symbol
export type WholeBar = { readonly pieces: readonly Piece[]; readonly [whole]: true }
export type BarSpan = { readonly from: Beat; readonly to: Beat }

// One track's reverb on one return, learned by soloing. A different type, so it can never
// be stored as that return's normal sound.
// through: the sliders of everything on the way as they were then: the track first, its groups, and the returns up to this one.
// The reverb goes up and down with the fader of the track, and is out of date once automation takes one of them back.
export type OnTheWay = readonly { readonly id: SourceId | GroupId; readonly mixer: Mixer }[]
declare const solo: unique symbol
export type SoloReverb = {
  readonly track: SourceId; readonly onReturn: SourceId; readonly [solo]: true
  readonly pieces: readonly (Piece & { readonly through: OnTheWay })[]
}

// B is WholeBar for a source and GroupEffect for a group.
export type BarState<B> =
  | { readonly state: 'not heard' }
  | { readonly state: 'heard'; readonly bar: B; readonly at: Moment }
  | { readonly state: 'edited since heard'; readonly bar: B; readonly at: Moment }

declare const wholeGroup: unique symbol
export type WholeGroupBar = { readonly pieces: readonly Piece[]; readonly [wholeGroup]: true }
/** own: the group's own sound, before its mixer. */
export type GroupBar = GroupEffect & { readonly own: WholeGroupBar }

type Measured = Extract<FromLive, { kind: 'measured' }>
type GroupMeasured = Extract<FromLive, { kind: 'group measured' }>

/** Off, and not because of its automation. What automation turns off is silent, and that counts as heard. */
export const isOffByHand = (mixer: Mixer | undefined) => mixer !== undefined && !mixer.on && mixer.onAutomation !== 'active'
/** Whether the user turned it on or off. When its automation does, that is part of what plays. */
export const isSwitchedByHand = (before: Mixer, after: Mixer) => before.on !== after.on && (before.onAutomation !== 'active' || after.onAutomation !== 'active')
/** Whether the user moved its fader or its pan. */
export const isMovedByHand = (before: Mixer, after: Mixer) =>
  (before.fader !== after.fader && (before.faderAutomation !== 'active' || after.faderAutomation !== 'active'))
  || (before.pan !== after.pan && (before.panAutomation !== 'active' || after.panAutomation !== 'active'))
/** Whether these stretches go from the start of the bar to its end in one go, with the source not off by hand: DESIGN.md, "What counts as heard". */
const isWholeBar = (parts: readonly (Measured | GroupMeasured)[], bar: BarSpan) =>
  parts[0]?.from === bar.from && parts[parts.length - 1]?.to === bar.to && parts.every((part, i) => {
    const before = parts[i - 1]
    const goesOn = before === undefined || (part.from === before.to && part.pass === before.pass && part.edit === before.edit)
    return goesOn && !isOffByHand(part.mixers.own) && !part.mixers.groups.some(({ mixer }) => isOffByHand(mixer))
  })
const isGoodTake = (parts: readonly (Measured | GroupMeasured)[], bar: BarSpan) => isWholeBar(parts, bar) && parts.every((part) => part.soloed.length === 0)
const piecesOf = (parts: readonly Piece[]): { readonly pieces: readonly Piece[] } => ({ pieces: parts.map(({ sound, mixers }) => ({ sound, mixers })) })

export const finishBar = (parts: readonly Measured[], bar: BarSpan): WholeBar | 'incomplete' =>
  isGoodTake(parts, bar) ? piecesOf(parts) as WholeBar : 'incomplete'
export const finishGroupBar = (parts: readonly GroupMeasured[], bar: BarSpan): WholeGroupBar | 'incomplete' =>
  isGoodTake(parts, bar) ? piecesOf(parts) as WholeGroupBar : 'incomplete'
/** 100 dB down. From there on, a fader counts as all the way down, so that nothing is ever divided by almost nothing. */
const allTheWayDown = 1e-10
/** What a return played while only this track was soloed, with its fader up and nothing on the way off by hand. Where its automation has the track off, the solo plays it all the same, and the full mix does not. */
export function finishSoloBar(track: SourceId, onReturn: SourceId, parts: readonly (Measured & { readonly through?: OnTheWay })[], bar: BarSpan): SoloReverb | 'incomplete' {
  const isUp = (through: OnTheWay) => through.some(({ id, mixer }) => id === track && mixer.fader > allTheWayDown) && !through.some(({ mixer }) => isOffByHand(mixer))
  const isOff = (through: OnTheWay) => through.some(({ id, mixer }) => id === track && !mixer.on)
  const pieces: SoloReverb['pieces'] = parts.flatMap(({ sound, mixers, soloed, through }) =>
    soloed.length === 1 && soloed[0] === track && through && isUp(through) ? [{ sound: isOff(through) ? blend([]) : sound, mixers, through }] : [])
  return isWholeBar(parts, bar) && pieces.length === parts.length ? { track, onReturn, pieces } as SoloReverb : 'incomplete'
}
/** What is left of a group's sound once its tracks are taken out. */
export const withOwnSound = (heard: WholeGroupBar, effect: GroupEffect): GroupBar =>
  ({ ...effect, own: piecesOf(heard.pieces.map(({ sound, mixers }) => ({ sound: blend([{ sound, level: effect.left }]), mixers }))) as WholeGroupBar })
