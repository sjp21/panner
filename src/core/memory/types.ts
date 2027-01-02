import type { Bar } from '../units'

/** Why something may sound where the picture is dark. The first one that holds. */
export type Doubt =
  | 'nothing heard yet'
  | 'not told what is heard'                         // live has not said yet what has an input
  | 'Panner sits on it'                              // Picture.sitsOn makes sound, and the tool can't hear the track it is on
  | 'not all heard'                                  // a track, return or group has no input
  | 'the Arrangement is empty'                       // then the song has no bars to be open in
  | 'Session clips played'                           // in a bar that is shown: what was heard of it may not be in the Arrangement, and the other way round
  | 'heard too late'                                 // something is not in all of the bars that are shown: it was new, off or without an input then
  | 'beats are missing'                              // the song plays, but the last thing heard of something is too old to say what sounds now
  | 'only silence'                                   // nothing at all sounded in the bars that are shown, or since the song started to play: maybe the tool doesn't hear it
  | 'takes in what changed'                          // Picture.takesInChanged: a track plays others again through its input, and was heard before one of them changed
  | 'changed since heard'                            // Picture.changed, or something that is on now was off when its group was heard. Or the other way round, for a spot that Picture.use is asked about
  | 'still checking'                                // live is reading again what may have changed: FromLive, `checking`
  | 'being moved'                                    // Picture.moving: its sound is left out. Or its group was not heard since
  | 'cannot be shown'                                // Picture.cannotShow: it sounds, but nobody knows where
  | 'the loudest changed'                            // the spot is only dark next to bars that are out of date: without those it would be in sight, or for the whole picture, some dark spot would
  | 'too quiet to show'                              // something sounds, but not one spot is at openBelow or above: next to the loudest bar heard, all of it looks dark. Not said of a solo
/** How many tracks, returns and groups have an input in any copy of the tool, of those that could be heard in this picture. */
export type Listening = { readonly heard: number; readonly of: number } | 'not known yet'

/** `in`: the bars of this picture that were last heard with them, which is not how they are in the Arrangement. They don't count as heard. */
export type SessionClips = { readonly arePlaying: boolean; readonly in: readonly Bar[]; readonly isArrangementEmpty: boolean }

// Which bars to show. Always whole bars, and at least one.
export type Section =
  | { readonly kind: 'whole song' }
  | { readonly kind: 'loop' }
export type Choice = { readonly section: Section; readonly label: string; readonly from: Bar; readonly to: Bar }
export type Choices = {
  readonly chosen: Choice
  readonly wholeSong: Choice; readonly loop: Choice
}
