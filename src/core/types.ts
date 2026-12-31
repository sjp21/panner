// The types from INTERFACE.md, unchanged. If one is wrong, fix it there too.

declare const unit: unique symbol
type Unit<T, Name extends string> = T & { readonly [unit]: Name }
// Not a number, so that decibels cannot be added at all. inDb in make.ts gives the number, for showing.
type Level<Name extends string> = { readonly [unit]: Name }
// Not one of the special types yet. The makers take only these, so that one kind cannot be passed off as another.
export type Plain<T> = T & { readonly [unit]?: never }

// Amounts
export type Energy = Unit<number, 'energy'>          // adds up; never below 0
export type Gain = Unit<number, 'gain'>              // multiplies energy; is not energy
export type SongDb = Level<'song dB'>                // 0 is the song's loudest spot; never added
export type Lufs = Level<'LUFS'>
export type ShownLevel = Unit<number, 'shown level'> // the plain number of either, for showing; lint refuses adding it

// Positions
export type PanSetting = Unit<number, 'pan setting'> // the slider's exact value, -50 to 50, fractions included
export type PanStep = Unit<number, 'pan step'>       // 0 to 32, from 50L to 50R, before pan is applied
export type Place = Unit<number, 'place'>            // 0 to 100, from 50L to 50R, where it is heard
export type Row = Unit<number, 'row'>                // 0 to 59, lowest frequency first
export type Bar = Unit<number, 'bar'>                // from 1, as Live shows it
export type Beat = Unit<number, 'beat'>              // 0 is the start of the song

// Names. Labels are for showing only.
export type SourceId = Unit<string, 'source'>        // a track or a return
export type GroupId = Unit<string, 'group'>          // heard only to learn its effects
export type Edit = Unit<number, 'edit'>              // goes up each time a source is edited
export type Moment = Unit<number, 'moment'>          // milliseconds since 1970, for "played 20 min ago"
export type Pass = Unit<number, 'pass'>              // goes up each time playback starts or jumps
export type LiveColor = Unit<number, 'Live color'>   // the user's own color in Live, 0xRRGGBB. A fact, not a look

// Sound before and after the mixer are different types, so pan cannot be applied twice.
// at() always answers: a step that does not exist cannot be asked for.
export interface RawSound { readonly stage: 'before mixer'; readonly at: (row: Row, step: PanStep) => Energy }
export interface PlacedSound { readonly stage: 'after mixer'; readonly at: (row: Row, place: Place) => Energy }

// If active: use the values saved with the bar, and a change is not a drag. Pan, fader and on/off each have their own.
export type Automation = 'none' | 'active' | 'overridden'
export type Mixer = {
  readonly on: boolean; readonly fader: Gain; readonly pan: PanSetting
  readonly onAutomation: Automation; readonly faderAutomation: Automation; readonly panAutomation: Automation
}
export type PanCurve = (pan: PanSetting) => { readonly left: Gain; readonly right: Gain } // equal-power cosine, measured in Live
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

// What a group's effects did in one bar. boost is never above 12 dB, and 0 dB or less where the tracks had no real sound.
declare const wholeGroup: unique symbol
export type WholeGroupBar = { readonly pieces: readonly Piece[]; readonly [wholeGroup]: true }
// own: the group's own sound, before its mixer. left: how much of what is heard from the group that is, from 0 to 1.
// silent: nothing went in there and nothing came out, so this bar says nothing about the effects.
export type GroupEffect = { readonly boost: (row: Row) => Gain; readonly left: (row: Row) => Gain; readonly silent: (row: Row) => boolean; readonly own: WholeGroupBar }

// Its own mixer first, then for each group it sits in: that group's effect, then its mixer.
export type Through = { readonly effect: Pick<GroupEffect, 'boost'>; readonly mixer: Mixer }

// Which bars to show. Always whole bars, and at least one.
export type Section =
  | { readonly kind: 'whole song' }
  | { readonly kind: 'loop' }
export type Choice = { readonly section: Section; readonly label: string; readonly from: Bar; readonly to: Bar }
export type Choices = {
  readonly chosen: Choice
  readonly wholeSong: Choice; readonly loop: Choice
}

// Handoff 2: math to picture. Drawing and hover both call at().
export type Spot =
  | { readonly state: 'nothing heard yet' }
  | { readonly state: 'silent' }
  | { readonly state: 'heard'; readonly level: SongDb }
// One sound on its own, on the same scale as the whole picture. A group here means its own sound.
export type Sound = {
  readonly id: SourceId | GroupId
  readonly at: (place: Place, row: Row) => Exclude<Spot, { readonly state: 'nothing heard yet' }>
}
export type Outline = {
  readonly at: (place: Place, row: Row) => 'inside' | 'outside'
  readonly reverbMissing: readonly SourceId[]        // returns it reaches whose reverb is not in it, because no solo has taught it yet, or automation was turned back on since
}
export type Details = {
  readonly spot: Spot
  // Three at most, and none if it is silent there. A group here means its own sound.
  readonly loudest: readonly { readonly source: SourceId | GroupId; readonly level: SongDb }[] | 'nothing heard yet'
}
// The outline and the spread have the reverb that a solo taught, and go by the average of the section, also while playing.
export type TrackDetails = {
  readonly outline: Outline
  readonly spread: { readonly from: Place; readonly to: Place } | 'silent'           // middle 80% of its energy
  readonly loudness: Lufs | 'silent'                 // without that reverb: of the section, or of the last 3 seconds while playing
}
export interface Picture {
  readonly choices: Choices
  readonly shows:
    | { readonly kind: 'right now' }                 // while playing
    | { readonly kind: 'average'; readonly of: Choice; readonly barsHeard: number; readonly barsTotal: number }
  readonly at: (place: Place, row: Row) => Spot
  readonly sounds: readonly Sound[]                  // everything that sounds in at(), one by one, so a look can draw things and not only the total
  readonly details: (place: Place, row: Row) => Details           // on click
  readonly selected: SourceId | GroupId | 'none'
  readonly soloed: readonly (SourceId | GroupId)[]   // not empty: all of this picture is of what was heard while exactly these were soloed
  readonly moving: readonly (SourceId | GroupId)[]   // the user is moving their pans in Live: their sound is left out of at()
  readonly track: (id: SourceId | GroupId) => TrackDetails | 'not heard' // a group is its tracks combined
  readonly changed: readonly (SourceId | GroupId)[]  // the highlighted line; empty means no line
  readonly reverbBehind: boolean                     // the reverb line: a return was heard before the last change to what feeds it
  readonly oldest: Moment | 'nothing heard yet'      // the "played" line, for the whole picture
  readonly cannotShow: readonly { readonly source: SourceId | GroupId; readonly why: 'split pan' | 'goes to another track' }[]
  // These three fail for something that is not in the set, so ask only about what this picture names.
  readonly label: (id: SourceId | GroupId) => string
  readonly color: (id: SourceId | GroupId) => LiveColor
  readonly pan: (id: SourceId | GroupId) => PanSetting | 'not known yet' // where its slider is in Live now
}

export type Refused = { readonly refused: string }   // says what was wrong with the message
