# The handoffs between listening, math and picture

Status: **agreed, and `core` is built to it.** The user has not read the types below line by line. If one turns out wrong, fix it here too and say so; do not quietly build something else. Anything marked **guess** has not been shown in Live.

## The idea
1. **Listening** says: "This track, this stretch of time, before its fader and pan: this much energy at each frequency and position." It also reports what changes in Live.
2. **Math** keeps track of what has been heard, applies pan and fader once, and adds the tracks together.
3. **Picture** asks "what is at this spot?" and draws the answer. Hover asks the same question.

## Reverb on returns
A return mixes many tracks, so its sound cannot be split back into "this track's reverb". The whole picture is still right, because the return is drawn as a sound of its own. Two things need care. Live allows both answers: returns can be listened to, and a solo leaves only that track in the return (`LIVE_CHECKLIST.md`, B and H).

**How wide is this track?** `DESIGN.md` decisions 7 and 10 promise an outline that includes reverb. With reverb on a return, the outline would show only the dry track.
- To see a track with its reverb, solo it and play the section once. Whatever the returns play is then that track's reverb. The tool keeps it for the outline. Until then the outline shows the track alone and says "reverb on Return A not included".
- No new controls: it uses Live's own solo. Live's Solo in Place option must be on, or the returns go silent too.
- What is measured during a solo goes into this reverb and into the memory of the solo ("A track is soloed?" below), and nowhere else. A return measured then must never replace the normal one, or the full mix would lose everyone else's reverb.
- If a return has a compressor or saturation, a solo will not sound exactly like the full mix.

**Moving one track changes the return a little.** The return catches up at the next replay. Until then a fixed line says "Reverb is from before your last change. Replay to update." (decided 2026-12-26; `Picture.reverbBehind`). In a simulation with 12 tracks feeding one reverb (`studies/return_after_move.py`), moving one track from C to 35R changed a typical spot of that reverb by less than 1 dB, and 95% of spots by about 4 dB or less. With only 4 tracks feeding it, that rose to about 9 dB. Real reverbs will differ.

## The rest, in plain words
| Question | Answer | Sure? |
|---|---|---|
| What makes sound? | Tracks and returns | Shown in Live: both can be picked at Post FX |
| What is a group? | It is listened to after its effects, but only to learn what those effects do, or its tracks would count twice. Its pan and fader apply to the tracks inside, including nested groups | Shown in Live, and measured within 0.001 dB |
| Effects on a group? | The group's sound is compared with what its tracks added up to **at the time**, with the sliders as they were then. The difference is applied to each track: cuts in full, boosts up to 12 dB and only where the group's tracks together have real sound (`DESIGN.md`, decision 22). The rest is the group's own sound | Simulated: `GAPS.md` |
| Where does a track have to go? | To the Master, directly or through groups. Any other track is named, not drawn, so nothing counts twice | None of the user's sets has one |
| Where is a wide sound drawn? | The part where left and right agree goes by their balance. The part where they do not is spread across the width | Simulated: `GAPS.md` |
| Where does the tool live? | In its own floating window. In Live's device panel it could only be seen while its own track was selected | Shown in Live: `LIVE_CHECKLIST.md`, spike problem 1 |
| Which track is "selected"? | The last one selected in Live, except the Master and the tool's own track, which keep the previous one. A group shows its tracks combined | Shown in Live: Live reports all of these |
| What counts as an edit? | A value that really changed. Live often repeats values that did not | Shown in Live |
| A fade? | Live only hints at it, by repeating a clip's edges with no change. That counts as an edit to the clip. Dragging an edge and putting it back would also count | One run only |
| Knobs inside devices? | Not watched in the first version; replay after a change. The same goes for redrawn automation. One line for the whole picture says how old it is: "Played 20 min ago. Plugin knob and automation changes since then may not show." It goes by the oldest sound in the picture, and never splits by track or by spot | Decided by the user: all or nothing |
| Devices added or removed? | Watched. It takes one watcher per track | Shown in Live |
| Which clips are watched? | Each track says when clips are added, moved or removed. When any track's clips change, all clip lists are read again. Trims, gain and fades are watched only on the clicked clip, because one set has almost 5,000 clips. All others are read again in turn: `GAPS.md`, "Clips that are changed together" | Shown in Live for single clips |
| Where does the song end? | At the end of the last clip, not at Live's song length | Shown in Live |
| When has a bar played in full? | Live says it is playing, the position never jumps, and it comes within a tenth of a second of the bar's end | Shown in Live for the loop's end; other jumps are untested |
| When has a pan drag ended? | When the slider has been still for one second. A change made by automation, or by clicking around a stopped song, is not a drag | Longest pause seen was 442 ms |
| You edit while it is listening? | Each track has an edit number. A measurement that started before the edit is thrown away | State table in `DESIGN.md`, then property-based tests |
| You move a pan slider? | The track updates at once by math. Its return cannot | See "Reverb on returns" |
| Pan, volume or on/off is automated? | Listening notes where they were at the time, and math uses that. Live announces them 35 to 40 times a second, so a report can cover a short enough stretch to follow the movement. A bar is then kept in pieces | Announcements of pan and volume shown in Live; on/off and sends not tested yet |
| A track is off? | By hand: it leaves the picture. Its input can still hear it, so `live` goes by the on/off switch and sends zeros, unless the track is soloed itself: Live then plays it. That silence must never count as "heard". By its automation: it is silent in those bars, and that does count, like a part that rests (2026-12-28) | Seen in Live on 2026-12-29 and 2027-01-01. The zeros are tested outside Live only |
| Which device listens to what? | Set once when the tool is set up, and never switched during playback, because switching clicks and adds undo steps. About 80 tracks, groups and returns need 3 copies: each hears 31, because its first input is its own track | Shown in Live with 32 inputs |
| A track is soloed? | The picture shows only what is soloed, with its groups' effects and its reverb on returns, as it was heard in the solo. The full mix is kept apart and comes back at once. (2026-12-31; the picture used to ignore solo.) What can be heard: the soloed tracks, everything in a soloed group, and every return that hears any of those tracks. A soloed return is heard alone, without the returns it feeds | Decided. Shown in Live, except that a soloed track is also heard through a second return that only its reverb feeds, which is a **guess**: `LIVE_CHECKLIST.md`, "What is heard in a solo" |
| Split Stereo Pan? | Not supported at first. The tool names the track instead of drawing it wrong | Known limit |
| How exact is position? | 33 steps saved per track, evenly spaced and including exact 50L, C and 50R; 101 places drawn (one per whole pan number). Live's slider has finer steps than it shows, so the math uses the exact value. Dry mono should stay exact; a wide sound came within about 0.2 pan units (`studies/repan_by_math.py`) | One simulated sound only |
| The tempo or time signature changes? | Everything counts as edited in every bar until it is replayed (2026-12-26). `'song'` carries both | Not tested in Live |
| How do messages travel? | As plain numbers and text, because `core` runs in a separate process. The layout under "Messages for now" is temporary. The real one is decided with the Post FX device. `core` checks each one and builds the types below, or refuses it | Decided |
| How does `core` know the time? | Only from a message. It never reads a clock, so the same messages always give the same picture | Decided |
| How often does listening report? | Left open. A report covers any stretch within one bar, so the math does not care | **Guess:** depends on CPU |

**When something is out of date:** the picture itself does not change. One highlighted line names the tracks. See `DESIGN.md`, "What counts as heard".

## Types
```ts
declare const unit: unique symbol
type Unit<T, Name extends string> = T & { readonly [unit]: Name }
// Not a number, so that decibels cannot be added at all. inDb gives the number, for showing.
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
export type Row = Unit<number, 'row'>                // 0 to 59, lowest frequency first, six to an octave from 20 Hz. The last one ends at 20 kHz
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

// A bar has one piece, unless automation moved a pan, a fader or an on/off switch during it. Then one for each stretch.
export type Piece = { readonly sound: RawSound; readonly mixers: Mixers }
// Only finishBar can make a WholeBar, and only when the whole bar was heard in one pass.
declare const whole: unique symbol
export type WholeBar = { readonly pieces: readonly Piece[]; readonly [whole]: true }
export type BarSpan = { readonly from: Beat; readonly to: Beat }
// During a solo, core adds the sliders of everything on the way from the soloed track. See OnTheWay below.
type Measured = Extract<FromLive, { kind: 'measured' }> & { readonly through?: OnTheWay }
// Refuses any part measured while the source or one of its groups was off by hand, or while anything was soloed.
export declare function finishBar(parts: readonly Measured[], span: BarSpan): WholeBar | 'incomplete'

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
// Only if this track was soloed all through the bar, and nothing else, with its fader up and nothing on the way off by hand.
export declare function finishSoloBar(track: SourceId, onReturn: SourceId, parts: readonly Measured[], span: BarSpan): SoloReverb | 'incomplete'

// B is WholeBar for a source and GroupEffect for a group.
export type BarState<B> =
  | { readonly state: 'not heard' }
  | { readonly state: 'heard'; readonly bar: B; readonly at: Moment }
  | { readonly state: 'edited since heard'; readonly bar: B; readonly at: Moment }

// What a group's effects did in one bar. boost is never above 12 dB, and 0 dB or less where the tracks had no real sound.
declare const wholeGroup: unique symbol
export type WholeGroupBar = { readonly pieces: readonly Piece[]; readonly [wholeGroup]: true }
type GroupMeasured = Extract<FromLive, { kind: 'group measured' }>
// Refuses the same things as finishBar.
export declare function finishGroupBar(parts: readonly GroupMeasured[], span: BarSpan): WholeGroupBar | 'incomplete'
// own: the group's own sound, before its mixer. left: how much of what is heard from the group that is, from 0 to 1.
export type GroupEffect = { readonly boost: (row: Row) => Gain; readonly left: (row: Row) => Gain; readonly own: WholeGroupBar }
// What went in: the tracks, and apart from them the own sound of the groups inside it, because only tracks count as real sound.
export declare function groupEffect(heard: WholeGroupBar, tracks: readonly AtOnePan[], innerGroups: readonly AtOnePan[]): GroupEffect

// Its own mixer first, then for each group it sits in: that group's effect, then its mixer.
export type Through = { readonly effect: Pick<GroupEffect, 'boost'>; readonly mixer: Mixer }
// Takes all the pieces of a bar at once. Sound at the same pan is added first, because decision 29 fills gaps with what neighbors share.
export type Played = { readonly sound: RawSound; readonly own: Mixer; readonly groups: readonly Through[] }
// Works out where each of the 33 positions ends up for these pans, and remembers it.
export type Land = (pans: readonly PanSetting[]) => { readonly places: readonly Place[]; readonly gains: readonly Gain[] } // and how the gaps between them are filled
export declare function lander(curve: PanCurve): Land
export interface AtOnePan {                          // gives one for each pan, by name
  addTo(total: PlacedSound, share: number): void
  addToRows(total: Float64Array): void               // only how much in each row, wherever it is from left to right
}
export declare function applyMixers(pieces: readonly Played[], land: Land): ReadonlyMap<string, AtOnePan>
// Everything is worked out for one sound at a time and remembered until something it depends on changes. So a moving slider
// needs only its own sound redone, and a finished bar only that bar. Each bar is kept added up in crowds of 12 sounds, and
// a crowd is mixed again without what moves. The last answers are kept, never more: for 200 sounds and 100 bars about 80 MB. What was kept for a deleted track stays until the set is opened again.
export type Listened = { readonly mixers: Mixers; readonly bars: ReadonlyMap<Bar, { readonly bar: WholeBar | WholeGroupBar | SoloReverb | GroupEffect }>
  readonly track?: Mixer } // only for a reverb learned by solo: the sliders of its track, as they are now
export type EffectOf = (group: GroupId, bar: Bar) => GroupEffect | undefined // undefined while it was not heard
export declare function average(one: Listened, effectOf: EffectOf, from: Bar, to: Bar): PlacedSound
export declare function loudestIn(bar: Bar, all: readonly Listened[], effectOf: EffectOf, land: Land): number // zero dB is the highest of these

// Why something may sound where the picture is dark. The first one that holds.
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
// How many tracks, returns and groups have an input in any copy of the tool, of those that could be heard in this picture.
export type Listening = { readonly heard: number; readonly of: number } | 'not known yet'

// in: the bars of this picture that were last heard with them, which is not how they are in the Arrangement. They don't count as heard.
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
  | { readonly state: 'used'; readonly level: SongDb; readonly loudest: readonly { readonly source: SourceId | GroupId; readonly isReturn: boolean; readonly level: SongDb }[] }
// One sound on its own, on the same scale as the whole picture. A group here means its own sound.
export type Sound = {
  readonly id: SourceId | GroupId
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
export type Outline = {
  readonly at: (place: Place, row: Row) => 'inside' | 'outside'
  readonly reverbMissing: readonly SourceId[]        // returns it reaches whose reverb is not in it, because no solo has taught it yet, or automation was turned back on since
}
export type Details = {
  readonly spot: Spot
  // Three at most, and none if it is silent there. A group here means its own sound.
  readonly loudest: readonly { readonly source: SourceId | GroupId; readonly level: SongDb }[] | 'nothing heard yet'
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
    | { readonly kind: 'right now' }                 // while playing
    | { readonly kind: 'loudest bar'; readonly of: Choice; readonly barsHeard: number; readonly barsTotal: number }
  readonly at: (place: Place, row: Row) => Spot
  readonly use: (place: Place, row: Row) => Use      // used if at() is at openBelow or above, but not known if only what may have changed takes it there: what a group that is off now played into, or a track in takesInChanged. Otherwise the same as dark
  readonly dark: Dark                                // what every dark spot of this picture is
  readonly listening: Listening
  readonly sitsOn: SourceId | GroupId | 'none'       // what the tool is on, if that makes sound
  readonly help: string                              // what the device of the tool says to do while not everything is heard, for the page to say too. Mostly empty
  readonly sessionClips: SessionClips                // clips from the Session view, which are no part of the song
  readonly isPlaying: boolean                        // also before anything was heard since the song started. Until then, shows is not 'right now'
  readonly sounds: readonly Sound[]                  // everything that sounds in at(), one by one, so a look can draw things and not only the total
  readonly everywhere: Everywhere | 'nothing heard yet' // what sounds in at(), at every spot at once
  readonly details: (place: Place, row: Row) => Details           // on click
  readonly selected: SourceId | GroupId | 'none'
  readonly soloed: readonly (SourceId | GroupId)[]   // not empty: all of this picture is of what was heard while exactly these were soloed
  readonly soloElsewhere: boolean                    // only something that the tool can't hear is soloed: this is the full mix, and nothing that plays now gets into it
  readonly moving: readonly (SourceId | GroupId)[]   // the user is moving their pans in Live: their sound is left out of at()
  readonly track: (id: SourceId | GroupId) => TrackDetails | 'not heard' // a group is its tracks combined
  readonly changed: readonly (SourceId | GroupId)[]  // the highlighted line; empty means no line
  readonly takesInChanged: readonly SourceId[]       // tracks that take in others, heard before one of those changed, or before their input did: what is remembered of them may not hold
  readonly reverbBehind: boolean                     // the reverb line: a return was heard before the last change to what feeds it
  readonly oldest: Moment | 'nothing heard yet'      // the "played" line, for the whole picture
  readonly cannotShow: readonly { readonly source: SourceId | GroupId; readonly why: 'split pan' | 'goes to another track' }[]
  // These three fail for something that is not in the set, so ask only about what this picture names.
  readonly label: (id: SourceId | GroupId) => string
  readonly color: (id: SourceId | GroupId) => LiveColor
  readonly pan: (id: SourceId | GroupId) => PanSetting | 'not known yet' // where its slider is in Live now
}

// What core offers. Every function is pure: the same calls always give the same picture.
declare const inside: unique symbol                   // not exported, so nothing else can look inside
export type Model = { readonly [inside]: unknown }     // all that is known so far, and what was worked out from it: src/core/index.ts
export type Refused = { readonly refused: string }   // says what was wrong with the message
export declare function start(): Model
export declare function parse(raw: unknown): FromLive | Refused
export declare function receive(m: Model, message: FromLive): Model
export declare function choose(m: Model, section: Section): Model
export declare function look(m: Model): Picture     // works out only what is asked for
// How view reads a spot. Each of the three needs an answer.
type Answer = NonNullable<unknown>
export type Answers<Heard extends Answer, Silent extends Answer = Heard, Unheard extends Answer = Heard> = { readonly heard: (level: SongDb) => Heard; readonly silent: Silent; readonly 'nothing heard yet': Unheard }
export declare function answerFor<Heard extends Answer, Silent extends Answer = Heard, Unheard extends Answer = Heard>(spot: Spot, answers: Answers<Heard, Silent, Unheard>): Heard | Silent | Unheard
```

Checked with TypeScript 5.9 in strict mode with `noUncheckedIndexedAccess`: correct use compiles, and 12 deliberate mistakes are each refused. They include adding fader gain as energy, applying pan twice, passing off half a bar as heard, storing a soloed reverb as normal, treating a group as a track, and using a message that was never checked. The ones that need no function are saved in `npm run prove`.

Types cannot stop wrong math, or a cast that lies. Decibels cannot be added. The plain number that `inDb` and `inLufs` give for showing a level can be, as far as TypeScript knows, so lint refuses that. A gain has to stay a number too, because it multiplies energy, so only lint stops it being added. The rest needs the tests, Live, and the lint rules in `GUARDRAILS.md`.

## Messages for now
Temporary, until the Post FX device settles it. Each message is an object with the same names as in `FromLive`, holding only plain numbers, text, true or false, and lists. Two things differ:
- **`sound`** is one list of 1980 numbers: the 33 positions of the lowest row, from 50L to 50R, then the next row up. Each is the energy added up over the whole stretch, not an average, so the stretches of a bar can simply be added. The unit matters for LUFS: square each sample, where 1 is full scale, add left and right, and divide by the sample rate. So a tone at full scale in both channels gives 1 for each second. Of a wide sound, 50L and 50R each get two thirds of what the other positions get (`DESIGN.md`, decision 24).
- **A mixer** has `faderDb` instead of `fader`: the level in decibels as Live shows it, or the text `-inf`. `core` turns it into energy, so the unit is never in doubt.

`mixers` holds `own` and `groups`. Each group comes with its `id`, so saved sliders are never used for a different group.

## What `core` expects of `live`
`core` cannot check most of these, so a mistake here can give a wrong picture without an error.
- **At the start,** send `clock`, `song`, `loop brace`, `sources`, and one `mixer moved` for each track, return and group, before anything measured. `core` ignores what it cannot place yet: a measurement before the first `clock` and `song`, or of something not in `sources`. A source is left out of the picture until its sliders and its groups' are known. The same goes for anything added later.
- **`mixers` names every group** that the source sits in, also one that is off. `core` ignores a measurement whose groups are not the ones in `sources` now.
- **A new stretch starts** at every bar line, edit, solo, on/off switch and tempo change, whenever an automated slider has moved far enough, and whenever a slider or switch is taken over from its automation or that automation is turned back on. Within a bar, each stretch starts at exactly the beat where the last one ended.
- **A group is measured in the same bars as its tracks,** with the same `pass`. That includes tracks with Split Stereo Pan. A group's bar counts only once everything in it that was on was heard in full. When something in it moves by hand, is edited or leaves while the bar plays, that bar of the group does not count. A stretch is saved with one place of each slider, and a move is told a little before its sound comes in. So a stretch counts as moved by hand when a fader or pan in it is not where it was in the stretch before, or not where it is now. What is known about the effects is never worked out from such a stretch. The last that was known goes on, as long as it can explain what came out, with the slider in any of the places that it was told to be in meanwhile. If it can't, the effects are guessed for that stretch alone (`GAPS.md`, "Groups"). While the song plays, `core` works out what the group's effects do each time that everything in it has been heard as far as the group: the same `pass`, and the same `to`. What was turned off by hand while the song plays is waited for until the next bar, and what was off before that not at all. So the moving picture follows a compressor as closely as the longest stretch of anything in the group allows.
- **Everything about a bar comes before anything about the next one.** Within a bar the order of the stretches does not matter, but each is sent as soon as it ends.
- **What is off is measured too,** with `on` as false, and so is what sits in a group that is off. Its sound must be all zeros, unless it is soloed itself: then it sounds in Live, and `core` counts it as on for the picture of that solo only. If it was turned off by hand, `core` never counts such a stretch as heard, but it shows when a switch came exactly between two bars. If its automation turned it off (`onAutomation` is `active`), the stretch counts, as silence.
- **Each stretch has the sliders of that moment,** also the sliders of the groups. `core` uses them to work out what went into a group.
- **`edited` comes before** anything measured after that edit. A measurement with an older number is thrown away.
- **A tempo or time signature change** has no edit number, so throw away the stretch that was being measured. `core` cannot tell that such a stretch is an old one. Check this when `live` is built.
- **Something deleted that comes back,** also by an undo, is new to `core`. Send its `mixer moved` again. Its edit number may start again at 0.
- **`pass` goes up** at every start and jump. `core` drops a half-heard bar at a start, but only `pass` tells it about a jump. `playback` is sent when playing starts and stops, before the first measurement.
- **`clock`** is sent often: at least once a second, and right before a `mixer moved`, because a slider is let go one second after it moved. A bar gets the time of the last one.
- **`send changed`** is also sent when a send goes on or off, and when its `automation` changes. A move by its automation has `active`. At the start, and for anything that is added later or comes back, send one for each send that is `overridden`. Without it, `core` cannot tell that a send was held by hand when its automation is turned back on.
- **`solo`** is sent at the start if something is soloed, and each time that what is soloed changes, also while the song is stopped: without it, the full mix could not come back. Send it before anything measured with the new solo. `soloed` in a measurement says what was soloed then, and `solo` says what is soloed now.
- **A solo of something that is not in `sources`,** such as the tool's own empty track, silences the whole song. `solo` says so with `isElsewhere`, and nothing is measured until it is off.
- **`listening`** names every track, return and group that has an input in any copy of the tool. It is sent at the start, when it changes, and to a page that begins anew. Until it has come, and while anything in `sources` is missing from it, no spot is open. So something new is not heard from the moment that `sources` names it. When an input is lost, and again when it is back, `core` counts what was heard of it as changed, because the last of it may be silence: `live` notices it up to 1.3 seconds late (`GAPS.md`, "How late a lost input is noticed").
- **`sitsOn`** names the track, return or group that the tool is on, if that has clips, a MIDI instrument, or is a group or a return, and no copy of the tool is on another track. Live does not let a device hear its own track, so it is in `sources` but never in `to`. An empty track of its own is in neither.
- **`help`** is the sentence that the device shows while something is missing, as "Hears 31 of 83 tracks, groups and returns. Press Set up." or "Connecting: 31 of 83. Don't press play yet.". Only `live` knows what helps, so the page shows these words and works out none of its own. `core` only passes them on.
- **`withSessionClips`** on a stretch says that in some of it Live played something else than its Arrangement: its Back to Arrangement button was lit. The song is only the Arrangement, so a Session clip can sound outside its bars, and what it replaces is missing. No bar that was last heard so is called open, or counts as heard. Every other bar stays as it was, also those heard before. When `live` can't tell whether the button was lit by then, the stretch counts as such.
- **`beganBeforeChange`** on a stretch says that something was changed by hand since it began: a slider, a switch, a send, a device, a clip or the list. So a return or a group in it may still play from before, and `core` counts it as such, whatever changed. Only `live` can tell, because a stretch comes in when it is over, and later in a big set. What automation moves is no change.
- **`session clips`** says whether that button is lit now, also while stopped. The page says with it that what plays doesn't count, and what is left to do after the stop. Which bars count goes by `withSessionClips` alone.
- **`checking`** says whether `live` has read again what Live may have changed without announcing it: what the tracks take in, when the song started or stopped, and the clips, after an undo, a redo, or an edit to several of them. `live` tells the start or the stop first, because reading can take most of a second in a big set. Until it is done, what was heard before is not called open, only what sounds right now. It is not sent when the reading is done before there is anything to tell.
- **`listensTo`** in `sources` is what an audio track takes in and may be playing again now: the track, return or group by its `id`, or `everything` for the Master and for an input that `live` can't tell. Leave it out if it takes in nothing of the song (`Ext. In`, `No Input`), or adds nothing to the mix: with monitor Off, on Auto while it is not armed, or with `Resampling` as its input (measured in Live, `GAPS.md`, "Tracks that take in others"). When `live` can't tell, it may be playing it. A change of `listensTo` counts as an edit of that track in every bar, so send no `edited` for it. Send one if what it plays may change though `listensTo` stays the same: its monitor goes to In or from it, or another input is chosen and both are `everything`. An effect on the Master, or its fader or pan, comes as `edited` of each track with `everything`: nothing else names the Master.
- **What is silent, off or without clips is measured too, once it has an input.** Without that, `core` would wait for it, and never call a spot open.
- **During a solo, go on measuring everything,** also what the solo silences. The tool hears a track before Live silences it, so `core` goes by `soloed` and leaves out what cannot be heard.
- **During a solo,** a new stretch of the returns also starts when the fader of the soloed track has moved far enough, is taken over from its automation, or is given back to it. Send the stretch that ended before the `mixer moved`, because `core` takes the fader from the last one.
- **Numbers have limits,** so that none can turn into infinity later: energy up to 1e30, beats and bars up to a billion, 0.01 to 1000 beats in a bar, and a tempo from 0.01 to 100,000. Anything past them is refused.

## Agreed on 2026-12-28 and 29, not built yet
One change is left. The types above and `src/core` do not have it yet, and it waits until the freeze in `CLAUDE.md` is over. Whoever builds it updates the types here in the same change, and takes it out of here.

**Quiet boosts.** Where what is heard from a group is at most 12 dB above what its tracks alone put in, `groupEffect` gives the whole boost to the tracks, however quiet they are at that frequency. The own sound of a group inside it does not count as tracks, as before. Anywhere else nothing changes. `DESIGN.md`, decision 22. The test for 40 dB in `tests/groups.test.ts` expects the old rule, so its answers have to be worked out again by hand. The test with a saturated bass must still pass as it is.

## Where each decision lives
Numbers are from `DESIGN.md`. A decision with no home, or a type with no decision, is a mistake.

| Decision | Home |
|---|---|
| 1, 4 No categories or verdicts | Nothing in the types can carry one |
| 2, 3, 12, 31, 32 The view and its look | `Picture` gives facts: the total (`at`), each sound on its own (`sounds`), what kind of sound is where (`everywhere`), and names, Live colors and pans. How to draw them is up to `view` |
| 5, 11 Hover, then click | `at`, then `details` |
| 6 One track at a time | `track` takes one track |
| 7, 10, 14 Width, outline, reverb by solo | `TrackDetails`, `SoloReverb`, `reverbMissing` |
| 8 Out of date is visible | `BarState`, `Picture.changed`, `Picture.reverbBehind`, `Picture.oldest` |
| 9 Now or the loudest bar | `Picture.shows` |
| 13 Keep it simple | One new control: the section choice |
| 15 Full bars only | `WholeBar`, `finishBar` |
| 16 Nothing remembered | No type for saving |
| 17 Sections | `Section`, `Picture.choices`, `'loop brace'` |
| 18, 19, 25, 26 Window, knobs, clicked clip, only reading | Behavior of `live`; nothing passes back to it |
| 20 Dragging | `Mixer.panAutomation`, `Picture.moving`, `'clock'` |
| 27 What is selected | `'selected'`, `Picture.selected` |
| 33 Only what is soloed | `'solo'`, `Picture.soloed` |
| 21, 22 Counting once, group effects | `cannotShow`, `GroupEffect`, `Through` |
| 23, 24 Two windows, wide sounds | Inside listening; `RawSound` is the same either way |
| 28 Three parts | The folders, not a type |
| 29 Filling between positions | Inside `applyMixers` |
| 30 LUFS from the rows | `TrackDetails.loudness` |

## Keeping the look replaceable
A look is picked (`DESIGN.md`, decision 31), but it may change again. So a new look must need no change in `core` or `live`.
- `core` hands over facts and never says how to draw them. `LiveColor` is allowed because it is the user's own choice in Live. No other color, size, font or pixel belongs in `core`.
- While playing, and in any one bar, `sounds` added up as energy make the same picture as `at` (`INVARIANTS.md`, rule 22). Over a section they can add up to more, because each goes by its own loudest bar. So take brightness from `at`, and only the color from the sounds one by one. `everywhere` does both, and its brightness is that of `at`.
- **What this does not free up:** 60 rows, 33 positions, one average for each bar, and a second of smoothing during playback. A look that needs finer detail changes `core`.
- `view` may draw the outline a little further out, as far as it paints the track, and never further in (`INVARIANTS.md`, rule 24).
- Working out `everywhere`, or asking about each of 100 sounds at every spot, takes 5 to 6 seconds in the biggest set the first time, up to 20 if automation sweeps 20 of its tracks in 16 steps in every bar, by their own pans or a group's, and then only for what changed: `GAPS.md`, "How long it takes".

## Small print
- **Open** is decided in `core` alone, by `use` and `dark`, and always comes with what limits it: the bars heard, this moment, this solo, or reverb that is behind. Whoever shows it, shows the limits. The number behind it, -45 dB, has another name at the front door, `drawnDarkBelow`, and is only for the scale of colors.
- **While the song plays,** `dark` is about this moment: everything that is on was heard since the song started. After the stop it is about the bars heard.
- **Reverb that is behind** does not make dark "not known", or every move of a pan would. It is a limit of open. While the song plays, it is behind until the return has sent a piece that began after the change: one without `beganBeforeChange`. What was heard earlier can come in two or more pieces late. So `dark` can differ from `reverbBehind` then.
- **A group that is turned off by hand** takes its reverb along. `core` keeps with each bar of a return which tracks could get to it then. If all of them are off because of a group, and nothing else gets to it, that bar is silent. If something else is in it too, or it is the own sound of a group around the one that is off, nobody can tell how much is left. Then it stays in `at`, and `use` says "not known" (`changed since heard`) where the spot is taken only because of it. While the song plays this does not count, because the returns are heard anew (2027-01-01).
- **The card** needs the loudest tracks and returns apart. `use` has them, and says which ones are returns. The wide ones are not told apart yet.
- **The moving picture** (`shows: 'right now'`) is smoothed over about one second in `core`, and starts when the first sound arrives. Send `playback` when playing starts, or it never does. Levels above 0 are possible; `view` gives them the top color.
- **A group that was not heard yet** is taken to change nothing. Its tracks are drawn as they went in, and the "changed" line names the group.
- **During a solo** the whole `Picture` is about the solo (`WALKTHROUGHS.md`, 12), and `soloed` says of what, so that `view` can say "nothing heard in this solo yet". What cannot be heard is not in it, also not as `selected`. `soloed` names only what is in the set. If everything that was soloed has been deleted, the `Picture` is the full mix again, also before `live` says that nothing is soloed. Inside `core` a solo is a second mix with fewer sources: the same math runs on it. The only thing added for solo is a list of what feeds a soloed return without being heard, so that the reverb line is right.
- **The end of a bar:** when playback comes within a tenth of a second of a bar's end, `live` writes the bar's exact end in `to`, because only `live` knows the tempo. `finishBar` gets the bar's own start and end as `span`, and checks that the parts cover it.
- **"Played 20 min ago":** `view` compares `Picture.oldest` with the browser's clock. `core` never does.
- **Faders:** from 0.4 up, the level in dB is `40 * (number - 0.85)`. Below that the curve bends. `live` can ask Live for the level as text with `str_for_value`.
- **Names with spaces** arrive in quotes when announced, but not when read.
- **An empty list** may be announced with no values at all. Do not ignore it.
- **A clip's start** and **a track's group** can be read but not watched. A left trim is announced through `start_marker`. Read groups again whenever the track list is announced.
