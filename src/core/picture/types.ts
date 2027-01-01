import type { Choice, Choices } from '../memory'
import type { GroupId, LiveColor, Lufs, Moment, PanSetting, Place, Row, ShownLevel, SongDb, SourceId } from '../units'

type Id = SourceId | GroupId
// Handoff 2: math to picture. Drawing and hover both call at().
export type Spot =
  | { readonly state: 'nothing heard yet' }
  | { readonly state: 'silent' }
  | { readonly state: 'heard'; readonly level: SongDb }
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
  readonly sounds: readonly Sound[]                  // everything that sounds in at(), one by one, each going by its own loudest bar
  readonly everywhere: Everywhere | 'nothing heard yet' // what sounds in at(), at every spot at once
  readonly details: (place: Place, row: Row) => Details           // on click
  readonly selected: Id | 'none'
  readonly soloed: readonly Id[]                     // not empty: all of this picture is of what was heard while exactly these were soloed
  readonly moving: readonly Id[]                     // the user is moving their pans in Live: their sound is left out of at()
  readonly track: (id: Id) => TrackDetails | 'not heard' // a group is its tracks combined
  readonly changed: readonly Id[]                    // the highlighted line; empty means no line
  readonly reverbBehind: boolean                     // the reverb line: a return was heard before the last change to what feeds it
  readonly oldest: Moment | 'nothing heard yet'      // the "played" line, for the whole picture
  readonly cannotShow: readonly { readonly source: Id; readonly why: 'split pan' | 'goes to another track' }[]
  // These three fail for something that is not in the set, so ask only about what this picture names.
  readonly label: (id: Id) => string
  readonly color: (id: Id) => LiveColor
  readonly pan: (id: Id) => PanSetting | 'not known yet' // where its slider is in Live now
}
