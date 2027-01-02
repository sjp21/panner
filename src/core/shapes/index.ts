import type { Bar, Beat, Edit, Energy, Gain, GroupId, LiveColor, Moment, PanSetting, PanStep, Pass, Row, SourceId } from '../units'

export interface RawSound { readonly stage: 'before mixer'; readonly at: (row: Row, step: PanStep) => Energy }

type Automation = 'none' | 'active' | 'overridden'
export type Mixer = {
  readonly on: boolean; readonly fader: Gain; readonly pan: PanSetting
  readonly onAutomation: Automation; readonly faderAutomation: Automation; readonly panAutomation: Automation
}
// Its own mixer, then one for each group it sits in, innermost first. Named, because a track can change groups.
export type Mixers = { readonly own: Mixer; readonly groups: readonly { readonly id: GroupId; readonly mixer: Mixer }[] }

export type Group = { readonly id: GroupId; readonly label: string; readonly color: LiveColor }
export type Source = {
  readonly id: SourceId
  readonly label: string
  readonly color: LiveColor
  readonly kind: 'track' | 'return'
  readonly groups: readonly GroupId[]                // innermost first
  readonly feeds: readonly SourceId[]                // returns it reaches, by its own sends or its groups'
  readonly listensTo: SourceId | GroupId | 'everything' | 'none' // what it takes in and plays again, if it may be doing that now: see "listensTo" below
  readonly drawable: 'yes' | 'split pan' | 'goes to another track' // because of itself or a group it sits in
}

// Handoff 1: listening to math. Checked on arrival; anything malformed is refused.
export type FromLive =
  | { readonly kind: 'measured'; readonly source: SourceId; readonly edit: Edit
      readonly pass: Pass; readonly bar: Bar; readonly from: Beat; readonly to: Beat                     // see "The end of a bar" below
      readonly sound: RawSound
      readonly mixers: Mixers                                    // as they were then
      readonly soloed: readonly (SourceId | GroupId)[]           // empty in normal playback
      readonly beganBeforeChange: boolean                        // it began before the last change by hand that live has told of, so that may not be in all of it
      readonly withSessionClips?: boolean }                      // in some of it, Live played something else than its Arrangement
  | { readonly kind: 'group measured'; readonly group: GroupId; readonly edit: Edit
      readonly pass: Pass; readonly bar: Bar; readonly from: Beat; readonly to: Beat
      readonly sound: RawSound                                   // after its effects, before its fader
      readonly mixers: Mixers                                    // as they were then: its own, then the groups around it
      readonly soloed: readonly (SourceId | GroupId)[]; readonly beganBeforeChange: boolean; readonly withSessionClips?: boolean }
  | { readonly kind: 'edited'; readonly source: SourceId | GroupId; readonly edit: Edit
      readonly bars: readonly Bar[] | 'all' }
  | { readonly kind: 'mixer moved'; readonly of: SourceId | GroupId; readonly mixer: Mixer } // also sent once for each at the start
  | { readonly kind: 'sources'; readonly list: readonly Source[]; readonly groups: readonly Group[] }
  | { readonly kind: 'send changed'; readonly from: SourceId | GroupId; readonly to: SourceId; readonly automation: Automation }
  | { readonly kind: 'playback'; readonly playing: boolean; readonly at: Beat }
  | { readonly kind: 'selected'; readonly source: SourceId | GroupId | 'none' } // never the Master or the tool's own track
  | { readonly kind: 'solo'; readonly soloed: readonly (SourceId | GroupId)[];  // what is soloed now, also while stopped; empty when nothing is
      readonly isElsewhere?: boolean }                                       // only something that is not in `sources` is soloed. Nothing is measured then
  | { readonly kind: 'listening'; readonly to: readonly (SourceId | GroupId)[];  // everything that has an input in any copy of the tool. What is missing is not heard
      readonly sitsOn?: SourceId | GroupId }                                 // where the tool itself is, if that makes sound: it can't hear that
  | { readonly kind: 'help'; readonly words: string }                       // what the device says while not everything is connected, and what to do then. Empty when nothing is missing
  | { readonly kind: 'checking'; readonly isDone: boolean }                 // false while live reads again what may have changed without a word: after a start, a stop or an undo. True if it is never sent
  | { readonly kind: 'session clips'; readonly arePlaying: boolean }        // whether Live would play something else than its Arrangement now: its Back to Arrangement button is lit. False if it is never sent
  | { readonly kind: 'clock'; readonly now: Moment }                         // the only way time gets in
  | { readonly kind: 'song'; readonly end: Beat;                             // end of the last clip
      readonly beatsPerBar: number; readonly tempo: number }                 // tempo in beats per minute
  | { readonly kind: 'loop brace'; readonly from: Beat; readonly to: Beat }  // sent even when looping is off
