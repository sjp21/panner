import type { Choice, Choices, Doubt, Listening, SessionClips } from '../memory'
import type { GroupId, LiveColor, Lufs, Moment, PanSetting, Place, Row, ShownLevel, SongDb, SourceId } from '../units'

type Id = SourceId | GroupId
// Handoff 2: math to picture. Drawing and hover both call at().
export type Spot =
  | { readonly state: 'nothing heard yet' }
  | { readonly state: 'silent' }
  | { readonly state: 'heard'; readonly level: SongDb }
// Whether a spot is free. Only this may say open: a level cannot, because it does not know what was never heard.
// What it is open in, and what is left out, belongs to it: without that, open would say too much.
export type Dark =
  | {
    readonly state: 'open'
    readonly in:
      | { readonly kind: 'every bar' }               // of the section
      | { readonly kind: 'bars heard'; readonly heard: number; readonly of: number } // the other bars were not played, or Live was too busy
      | { readonly kind: 'right now' }               // while playing
    readonly isSolo: boolean                         // only what is soloed: the rest of the mix may be there
    readonly isReverbBehind: boolean                 // reverb may be there: a return was not heard since something that feeds it changed
  }
  | { readonly state: 'not known'; readonly why: Doubt }
export type Use =
  | Dark
  // loudest: what is at openBelow or above on its own, the loudest first. None, if it takes several together to get there.
  | { readonly state: 'used'; readonly level: SongDb; readonly loudest: readonly { readonly source: Id; readonly isReturn: boolean; readonly level: SongDb }[] }
// One sound on its own, on the same scale as the whole picture. A group here means its own sound.
export type Sound = {
  readonly id: Id
  readonly isReturn: boolean
  readonly at: (place: Place, row: Row) => Exclude<Spot, { readonly state: 'nothing heard yet' }>
}
// Every spot at once, and what kind of sound is there. Each list has one number for each spot: row by row, the lowest first,
// and in a row from 50L to 50R. A track is narrow where it sits at one place, and the rest of it is wide. All of a return is a
// return. A group's own sound counts as a track. In the two lists of levels, silence is -Infinity.
export type Everywhere = {
  readonly all: readonly ShownLevel[]                // the level of at()
  readonly wide: readonly number[]                   // how much of the energy is wide or from returns, 0 to 1, with each sound in its own loudest bar there
  readonly returns: readonly number[]                // how much of it is from returns alone, 0 to 1
  readonly crest: readonly ShownLevel[]              // the loudest narrow part of any one track at exactly that place, without its neighbors
  readonly tracks: readonly number[]                 // how many tracks have a narrow part there: down to openBelow, and to 10 dB below the loudest of them
}
type Outline = {
  readonly at: (place: Place, row: Row) => 'inside' | 'outside'
  readonly reverbMissing: readonly SourceId[]        // returns it reaches whose reverb is not in it, because no solo has taught it yet, or automation was turned back on since
}
export type Details = {
  readonly spot: Spot
  // Three at most, and none if it is silent there. A group here means its own sound.
  readonly loudest: readonly { readonly source: Id; readonly level: SongDb }[] | 'nothing heard yet'
}
// The outline and the spread have the reverb that a solo taught, and hold still while playing: the outline goes by the loudest
// bars of the section, down to openBelow, and the spread by their average.
export type TrackDetails = {
  readonly outline: Outline
  readonly spread: { readonly from: Place; readonly to: Place } | 'silent'           // middle 80% of its energy
  readonly loudness: Lufs | 'silent'                 // without that reverb: of the section, or of the last 3 seconds while playing
}
export interface Picture {
  readonly choices: Choices
  readonly shows:
    | { readonly kind: 'right now' }                 // while playing: the current moment
    | { readonly kind: 'loudest bar'; readonly of: Choice; readonly barsHeard: number; readonly barsTotal: number }
  readonly at: (place: Place, row: Row) => Spot
  readonly use: (place: Place, row: Row) => Use      // used if at() is at openBelow or above, but not known if only what may have changed takes it there: what a group that is off now played into, or a track in takesInChanged. Otherwise the same as dark
  readonly dark: Dark                                // what every dark spot of this picture is
  readonly listening: Listening
  readonly sitsOn: Id | 'none'                       // what the tool is on, if that makes sound
  readonly help: string                              // what the device of the tool says to do while not everything is heard, for the page to say too. Mostly empty
  readonly sessionClips: SessionClips                // clips from the Session view, which are no part of the song
  readonly isPlaying: boolean                        // also before anything was heard since the song started. Until then, shows is not 'right now'
  readonly sounds: readonly Sound[]                  // everything that sounds in at(), one by one, each going by its own loudest bar
  readonly everywhere: Everywhere | 'nothing heard yet' // what sounds in at(), at every spot at once
  readonly details: (place: Place, row: Row) => Details           // on click
  readonly selected: Id | 'none'
  readonly soloed: readonly Id[]                     // not empty: all of this picture is of what was heard while exactly these were soloed
  readonly soloElsewhere: boolean                    // only something that the tool can't hear is soloed: this is the full mix, and nothing that plays now gets into it
  readonly moving: readonly Id[]                     // the user is moving their pans in Live: their sound is left out of at()
  readonly track: (id: Id) => TrackDetails | 'not heard' // a group is its tracks combined
  readonly changed: readonly Id[]                    // the highlighted line; empty means no line
  readonly takesInChanged: readonly SourceId[]       // tracks that take in others, heard before one of those changed, or before their input did: what is remembered of them may not hold
  readonly reverbBehind: boolean                     // the reverb line: a return was heard before the last change to what feeds it
  readonly oldest: Moment | 'nothing heard yet'      // the "played" line, for the whole picture
  readonly cannotShow: readonly { readonly source: Id; readonly why: 'split pan' | 'goes to another track' }[]
  // These three fail for something that is not in the set, so ask only about what this picture names.
  readonly label: (id: Id) => string
  readonly color: (id: Id) => LiveColor
  readonly pan: (id: Id) => PanSetting | 'not known yet' // where its slider is in Live now
}
