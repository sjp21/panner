declare const unit: unique symbol
type Unit<T, Name extends string> = T & { readonly [unit]: Name }

// Amounts
export type Energy = Unit<number, 'energy'>          // adds up; never below 0
export type Gain = Unit<number, 'gain'>              // multiplies energy; is not energy
export type SongDb = Unit<number, 'song dB'>         // 0 is the song's loudest spot; never added
export type Lufs = Unit<number, 'LUFS'>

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

// Sound before and after the mixer are different types, so pan cannot be applied twice.
// at() always answers: a step that does not exist cannot be asked for.
export interface RawSound { readonly stage: 'before mixer'; at(row: Row, step: PanStep): Energy }
export interface PlacedSound { readonly stage: 'after mixer'; at(row: Row, place: Place): Energy }

// If active: use the values saved with the bar, and a change is not a drag. Pan and fader each have their own.
export type Automation = 'none' | 'active' | 'overridden'
export type Mixer = {
  readonly on: boolean; readonly fader: Gain; readonly pan: PanSetting
  readonly faderAutomation: Automation; readonly panAutomation: Automation
}
export type PanCurve = (pan: PanSetting) => { readonly left: Gain; readonly right: Gain } // equal-power cosine, measured in Live

export type Group = { readonly id: GroupId; readonly label: string }
export type Source = {
  readonly id: SourceId
  readonly label: string
  readonly kind: 'track' | 'return'
  readonly groups: readonly GroupId[]                // innermost first
  readonly feeds: readonly SourceId[]                // returns it reaches, by its own sends or its groups'
  readonly drawable: 'yes' | 'split pan' | 'goes to another track' // because of itself or a group it sits in
}

// Handoff 1: listening to math. Checked on arrival; anything malformed is refused.
export type FromLive =
  | { readonly kind: 'measured'; readonly source: SourceId; readonly edit: Edit
      readonly pass: Pass; readonly bar: Bar; readonly from: Beat; readonly to: Beat
      readonly sound: RawSound
      readonly mixers: readonly Mixer[]
      readonly soloed: readonly (SourceId | GroupId)[] }
  | { readonly kind: 'group measured'; readonly group: GroupId; readonly edit: Edit
      readonly pass: Pass; readonly bar: Bar; readonly from: Beat; readonly to: Beat
      readonly sound: RawSound
      readonly mixers: readonly Mixer[]
      readonly soloed: readonly (SourceId | GroupId)[] }
  | { readonly kind: 'edited'; readonly source: SourceId | GroupId; readonly edit: Edit
      readonly bars: readonly Bar[] | 'all' }
  | { readonly kind: 'mixer moved'; readonly of: SourceId | GroupId; readonly mixer: Mixer }
  | { readonly kind: 'sources'; readonly list: readonly Source[]; readonly groups: readonly Group[] }
  | { readonly kind: 'send changed'; readonly from: SourceId | GroupId; readonly to: SourceId }
  | { readonly kind: 'playback'; readonly playing: boolean; readonly at: Beat }
  | { readonly kind: 'selected'; readonly source: SourceId | GroupId | 'none' }
  | { readonly kind: 'clock'; readonly now: Moment }
  | { readonly kind: 'song'; readonly end: Beat;
      readonly beatsPerBar: number }
  | { readonly kind: 'loop brace'; readonly from: Beat; readonly to: Beat }

export type Piece = { readonly sound: RawSound; readonly mixers: readonly Mixer[] }
declare const whole: unique symbol
export type WholeBar = { readonly pieces: readonly Piece[]; readonly [whole]: true }

declare const solo: unique symbol
export type SoloReverb = {
  readonly track: SourceId; readonly onReturn: SourceId; readonly sound: RawSound; readonly [solo]: true
}

export type BarState<B> =
  | { readonly state: 'not heard' }
  | { readonly state: 'heard'; readonly bar: B; readonly at: Moment }
  | { readonly state: 'edited since heard'; readonly bar: B; readonly at: Moment }

declare const wholeGroup: unique symbol
export type WholeGroupBar = { readonly sound: RawSound; readonly [wholeGroup]: true }
export type GroupEffect = { boost(row: Row): Gain; readonly own: RawSound }

export type Through = { readonly effect: GroupEffect; readonly mixer: Mixer }

export type Section =
  | { readonly kind: 'whole song' }
  | { readonly kind: 'loop' }
export type Choice = { readonly section: Section; readonly label: string; readonly from: Bar; readonly to: Bar }
export type Choices = {
  readonly chosen: Choice
  readonly wholeSong: Choice; readonly loop: Choice
}

export type Spot =
  | { readonly state: 'nothing heard yet' }
  | { readonly state: 'silent' }
  | { readonly state: 'heard'; readonly level: SongDb }
export type Outline = {
  readonly at: (place: Place, row: Row) => 'inside' | 'outside'
  readonly reverbMissing: readonly SourceId[]
}
export type Details = {
  readonly spot: Spot
  readonly loudest: readonly { readonly source: SourceId | GroupId; readonly level: SongDb }[]
}
export type TrackDetails = {
  readonly outline: Outline
  readonly spread: { readonly from: Place; readonly to: Place }
  readonly loudness: Lufs
}
export interface Picture {
  readonly choices: Choices
  readonly shows:
    | { readonly kind: 'right now' }
    | { readonly kind: 'average'; readonly of: Choice; readonly barsHeard: number; readonly barsTotal: number }
  at(place: Place, row: Row): Spot
  details(place: Place, row: Row): Details
  readonly selected: SourceId | GroupId | 'none'
  readonly moving: SourceId | GroupId | 'none'
  track(id: SourceId | GroupId): TrackDetails | 'not heard'
  readonly changed: readonly (SourceId | GroupId)[]
  readonly oldest: Moment | 'nothing heard yet'
  readonly cannotShow: readonly { readonly source: SourceId | GroupId; readonly why: 'split pan' | 'goes to another track' }[]
  label(id: SourceId | GroupId): string
}

declare const model: unique symbol
export type Model = { readonly [model]: true }
export type Refused = { readonly refused: string }
