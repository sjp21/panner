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
  readonly drawable: 'yes' | 'split pan' | 'goes to another track' // because of itself or a group it sits in
}

// Handoff 1: listening to math. Checked on arrival; anything malformed is refused.
export type FromLive =
  | { readonly kind: 'measured'; readonly source: SourceId; readonly edit: Edit
      readonly pass: Pass; readonly bar: Bar; readonly from: Beat; readonly to: Beat                     // see "The end of a bar" below
      readonly sound: RawSound
      readonly mixers: Mixers                                    // as they were then
      readonly soloed: readonly (SourceId | GroupId)[] }         // empty in normal playback
  | { readonly kind: 'group measured'; readonly group: GroupId; readonly edit: Edit
      readonly pass: Pass; readonly bar: Bar; readonly from: Beat; readonly to: Beat
      readonly sound: RawSound                                   // after its effects, before its fader
      readonly mixers: Mixers                                    // as they were then: its own, then the groups around it
      readonly soloed: readonly (SourceId | GroupId)[] }
  | { readonly kind: 'edited'; readonly source: SourceId | GroupId; readonly edit: Edit
      readonly bars: readonly Bar[] | 'all' }
  | { readonly kind: 'mixer moved'; readonly of: SourceId | GroupId; readonly mixer: Mixer } // also sent once for each at the start
  | { readonly kind: 'sources'; readonly list: readonly Source[]; readonly groups: readonly Group[] }
  | { readonly kind: 'send changed'; readonly from: SourceId | GroupId; readonly to: SourceId; readonly automation: Automation }
  | { readonly kind: 'playback'; readonly playing: boolean; readonly at: Beat }
  | { readonly kind: 'selected'; readonly source: SourceId | GroupId | 'none' } // never the Master or the tool's own track
  | { readonly kind: 'solo'; readonly soloed: readonly (SourceId | GroupId)[] } // what is soloed now, also while stopped; empty when nothing is
  | { readonly kind: 'clock'; readonly now: Moment }                         // the only way time gets in
  | { readonly kind: 'song'; readonly end: Beat;                             // end of the last clip
      readonly beatsPerBar: number; readonly tempo: number }                 // tempo in beats per minute
  | { readonly kind: 'loop brace'; readonly from: Beat; readonly to: Beat }  // sent even when looping is off
