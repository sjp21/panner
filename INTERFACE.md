# The handoffs between listening, math and picture

Status: **draft for the user to correct.** No code yet. What it should feel like to use is in `WALKTHROUGHS.md`; what counts as heard is in `DESIGN.md`. Plain words first, types underneath. Updated with the results in [`LIVE_CHECKLIST.md`](LIVE_CHECKLIST.md). Anything still marked **guess** has not been shown in Live. Builds on `INVARIANTS.md`, which is also a draft.

## The idea
1. **Listening** says: "This track, this stretch of time, before its fader and pan: this much energy at each frequency and position." It also reports what changes in Live.
2. **Math** keeps track of what has been heard, applies pan and fader once, and adds the tracks together.
3. **Picture** asks "what is at this spot?" and draws the answer. Hover asks the same question.

## Decided by the user (2026-12-25)
1. **Only full bars count.** A bar counts once it has played all the way through. The moving picture during playback still shows everything. Looping less than a bar never fills that bar in.
2. **Nothing is remembered after closing the set.** Play the song through once after reopening. Live gives each track an ID, but [does not save it](https://docs.cycling74.com/legacy/max8/vignettes/live_api_overview), and the tool cannot know what changed while it was away.
3. **The user's reverb is mostly on returns.** See the next section.
4. **Solo teaches the tool a track's reverb.**
5. **Returns are not grayed out when a track feeding them moves.** Hover says so instead.

## Reverb on returns
A return mixes many tracks, so its sound cannot be split back into "this track's reverb". The whole picture is still right, because the return is drawn as a sound of its own. Two things need care. The user agreed to both answers. Live allows them: returns can be listened to, and a solo leaves only that track in the return (checklist B and H).

**How wide is this track?** `DESIGN.md` decisions 7 and 10 promise an outline that includes reverb. With reverb on a return, the outline would show only the dry track.
- To see a track with its reverb, solo it and play the section once. Whatever the returns play is then that track's reverb. The tool keeps it for the outline. Until then the outline shows the track alone and says "reverb on Return A not included".
- No new controls: it uses Live's own solo. Live's Solo in Place option must be on, or the returns go silent too.
- During a solo, the tool records **only** that reverb. A return measured then must never replace the normal one, or the picture would lose everyone else's reverb.
- If a return has a compressor or saturation, a solo will not sound exactly like the full mix.

**Moving one track changes the return a little.** Strictly, the return's sound is now out of date. But a return covers most of the picture, so graying it out would gray nearly everything after every pan move.
- Do not gray it. Hover says "Return A was heard before you moved this track". This is an exception to `DESIGN.md` decision 8.
- In a one-off simulation with 12 tracks feeding one reverb, moving one track from C to 35R changed a typical spot of that reverb by less than 1 dB, and 95% of spots by about 4 dB or less. With only 4 tracks feeding it, that rose to about 9 dB. Real reverbs will differ.
- Editing a clip, or adding or removing a device on the return, still grays things out as usual.

## The rest, in plain words
| Question | Suggested answer | Sure? |
|---|---|---|
| What makes sound? | Tracks and returns | Shown in Live: both can be picked at Post FX |
| What is a group? | Not a sound of its own, or its tracks would count twice. Its pan and fader apply to the tracks inside, including nested groups | Groups can be picked too, but we leave them out. **Guess:** group panning is untested |
| Effects on a group? | Not heard. The tool says so by name instead of hiding it | Known limit |
| Where does the tool live? | In its own floating window. In Live's device panel it could only be seen while its own track was selected | Shown in Live: `LIVE_CHECKLIST.md`, spike problem 1 |
| Which track is "selected"? | The last one selected in Live that is not the tool's own track. Groups and the Master have no outline | Shown in Live: Live reports all of these |
| What counts as an edit? | A value that really changed. Live often repeats values that did not | Shown in Live |
| A fade? | Live only hints at it, by repeating a clip's edges with no change. That counts as an edit to the clip. Dragging an edge and putting it back would also count | One run only |
| Knobs inside devices? | Not watched in the first version; replay after a change. One line for the whole picture says how old it is, such as "played 20 min ago". It goes by the oldest sound in the picture, and never splits by track or by spot | Decided by the user: all or nothing |
| Devices added or removed? | Watched. It takes one watcher per track | Shown in Live |
| When are clips watched? | From the moment they first play. Before that nothing has been heard, so nothing can be out of date. This avoids 2-4 seconds of setup when a big set opens | That time is an **estimate** |
| Where does the song end? | At the end of the last clip, not at Live's song length | Shown in Live |
| When has a bar played in full? | Live says it is playing, the position never jumps, and it comes within a tenth of a second of the bar's end | Shown in Live for the loop's end; other jumps are untested |
| When has a pan drag ended? | When the slider has been still for one second | Longest pause seen was 442 ms |
| You edit while it is listening? | Each track has an edit number. A measurement that started before the edit is thrown away | State table in `DESIGN.md`, then property-based tests |
| You move a pan slider? | The track updates at once by math. Its return cannot | See "Reverb on returns" |
| Pan or volume is automated? | Listening notes where they were at the time, and math uses that | **Guess:** movement inside one bar will blur |
| A track is off? | It leaves the picture. Live sends no sound from it, so nothing is recorded while it is off. That silence must never count as "heard" | Shown in Live |
| Which device listens to what? | Set once when the tool is set up, and never switched during playback, because switching clicks and adds undo steps. About 80 sources need 3 devices of 32, or 5 of 16 | 16 shown in Live; 32 is a **guess** |
| A track is soloed? | The picture ignores solo, so you still see what the part must fit into. Solo is only used to learn that track's reverb, and nothing else is recorded meanwhile | Suggested |
| Split Stereo Pan? | Not supported at first. The tool names the track instead of drawing it wrong | Known limit |
| How exact is position? | 33 steps saved per track, evenly spaced and including exact 50L, C and 50R; 101 places drawn (one per whole pan number). Live's slider has finer steps than it shows, so the math uses the exact value. Dry mono should stay exact; wide sounds came within about 0.9 pan units | One simulated sound only |
| How often does listening report? | Left open. A report covers any stretch within one bar, so the math does not care | **Guess:** depends on CPU |

**When only some tracks are up to date:** a spot is marked "changed" if a changed track is part of it. A track not heard at all has no place to mark, so the picture lists it: "3 tracks not heard yet in this section".

## Types
```ts
declare const unit: unique symbol
type Unit<T, Name extends string> = T & { readonly [unit]: Name }

// Amounts
export type Energy = Unit<number, 'energy'>          // adds up; never below 0
export type Gain = Unit<number, 'gain'>              // multiplies energy; is not energy
export type SongDb = Unit<number, 'song dB'>         // 0 is the song's loudest spot; never added
export type Lufs = Unit<number, 'LUFS'>

// Positions
export type PanSetting = Unit<number, 'pan setting'> // the slider's exact value, -50 to 50, fractions included
export type PanStep = Unit<number, 'pan step'>       // one of 33, from 50L to 50R, before pan is applied
export type Place = Unit<number, 'place'>            // one of 101, where it is heard
export type Row = Unit<number, 'row'>                // one of 60 frequency rows
export type Bar = Unit<number, 'bar'>
export type Beat = Unit<number, 'beat'>              // from the start of the song

// Names. Labels are for showing only.
export type SourceId = Unit<string, 'source'>        // a track or a return
export type GroupId = Unit<string, 'group'>          // cannot be measured
export type Edit = Unit<number, 'edit'>              // goes up each time a source is edited
export type Pass = Unit<number, 'pass'>              // goes up each time playback starts or jumps

// Sound before and after the mixer are different types, so pan cannot be applied twice.
// at() always answers: a step that does not exist cannot be asked for.
export interface RawSound { readonly stage: 'before mixer'; at(row: Row, step: PanStep): Energy }
export interface PlacedSound { readonly stage: 'after mixer'; at(row: Row, place: Place): Energy }

export type Mixer = {
  readonly on: boolean; readonly fader: Gain; readonly pan: PanSetting
  readonly automated: boolean                        // if so, use the values saved with the bar
}
export type PanCurve = (pan: PanSetting) => { readonly left: Gain; readonly right: Gain } // equal-power cosine, measured in Test 2

export type Source = {
  readonly id: SourceId
  readonly label: string
  readonly kind: 'track' | 'return'
  readonly groups: readonly GroupId[]                // innermost first
  readonly feeds: readonly SourceId[]                // returns it reaches, by its own sends or its groups'
}

export type LocatorId = Unit<string, 'locator'>      // the label can change; this cannot
export type Locator = { readonly id: LocatorId; readonly label: string; readonly at: Beat }

// Handoff 1: listening to math. Checked on arrival; anything malformed is refused.
export type FromLive =
  | { readonly kind: 'measured'; readonly source: SourceId; readonly edit: Edit
      readonly pass: Pass; readonly bar: Bar; readonly from: Beat; readonly to: Beat
      readonly sound: RawSound
      readonly mixers: readonly Mixer[]                          // as they were then: its own, then its groups
      readonly soloed: readonly SourceId[] }                     // empty in normal playback
  | { readonly kind: 'edited'; readonly source: SourceId; readonly edit: Edit
      readonly bars: readonly Bar[] | 'all' }
  | { readonly kind: 'mixer moved'; readonly of: SourceId | GroupId; readonly mixer: Mixer }
  | { readonly kind: 'sources'; readonly list: readonly Source[] }
  | { readonly kind: 'send changed'; readonly from: SourceId | GroupId; readonly to: SourceId }
  | { readonly kind: 'playback'; readonly playing: boolean; readonly at: Beat }
  | { readonly kind: 'selected'; readonly source: SourceId | 'none' }        // never the tool's own track
  | { readonly kind: 'song'; readonly end: Beat;                             // end of the last clip
      readonly beatsPerBar: number }
  | { readonly kind: 'loop brace'; readonly from: Beat; readonly to: Beat }  // sent even when looping is off
  | { readonly kind: 'locators'; readonly list: readonly Locator[] }         // empty means none exist

// Only finishBar can make one, and only when the whole bar was heard in one pass.
declare const whole: unique symbol
export type WholeBar = {
  readonly sound: RawSound; readonly mixers: readonly Mixer[]; readonly [whole]: true
}
type Measured = Extract<FromLive, { kind: 'measured' }>
// Refuses any part measured while the source was off, or while anything was soloed.
export declare function finishBar(parts: readonly Measured[]): WholeBar | 'incomplete'

// One track's reverb on one return, learned by soloing. A different type, so it can never
// be stored as that return's normal sound.
declare const solo: unique symbol
export type SoloReverb = {
  readonly track: SourceId; readonly onReturn: SourceId; readonly sound: RawSound; readonly [solo]: true
}
export declare function finishSoloBar(parts: readonly Measured[]): SoloReverb | 'not a solo' | 'incomplete'

export type BarState =
  | { readonly state: 'not heard' }
  | { readonly state: 'heard'; readonly bar: WholeBar; readonly movedSince: readonly SourceId[] }
  | { readonly state: 'changed'; readonly old: WholeBar }

// Its own mixer first, then each group it sits in.
export declare function applyMixers(s: RawSound, m: readonly Mixer[], c: PanCurve): PlacedSound
export declare function mix(all: readonly PlacedSound[]): PlacedSound

// Which bars to show. Always whole bars, and at least one.
export type Section =
  | { readonly kind: 'whole song' }
  | { readonly kind: 'loop' }
  | { readonly kind: 'start' }                       // before the first locator
  | { readonly kind: 'locator'; readonly id: LocatorId }
export type Choice = { readonly section: Section; readonly label: string; readonly from: Bar; readonly to: Bar }
export type Choices = {
  readonly chosen: Choice                            // back to whole song if its locator is deleted
  readonly wholeSong: Choice; readonly loop: Choice
  readonly locators: readonly Choice[] | 'none in this set'
}

// Handoff 2: math to picture. Drawing and hover both call at().
export type Spot =
  | { readonly state: 'nothing heard yet' }
  | { readonly state: 'silent' }
  | { readonly state: 'heard'; readonly level: SongDb }
  | { readonly state: 'changed'; readonly level: SongDb; readonly because: readonly SourceId[] }
export type Outline = {
  readonly at: (place: Place, row: Row) => 'inside' | 'outside'
  readonly reverbMissing: readonly SourceId[]        // returns it feeds, not yet heard in solo
}
export type Details = {
  readonly spot: Spot
  readonly loudest: readonly { readonly source: SourceId; readonly level: SongDb }[] // three at most
}
export type TrackDetails = {
  readonly outline: Outline
  readonly spread: { readonly from: Place; readonly to: Place }                      // middle 80% of its energy
  readonly loudness: Lufs
}
export interface Picture {
  readonly shows:
    | { readonly kind: 'right now' }                 // while playing
    | { readonly kind: 'average'; readonly of: Choice; readonly barsHeard: number; readonly barsTotal: number }
  at(place: Place, row: Row): Spot
  details(place: Place, row: Row): Details           // on click
  track(id: SourceId): TrackDetails | 'not heard'    // the selected track
  readonly olderReturns: readonly SourceId[]         // heard before a track feeding them moved
  readonly notHeard: readonly SourceId[]             // listed, because they have no place to mark
  readonly cannotShow: readonly { readonly source: SourceId | GroupId; readonly why: 'split pan' | 'group effects' }[]
}
```

Checked with TypeScript 5.9 in strict mode with `noUncheckedIndexedAccess`: correct use compiles, and 19 deliberate mistakes are each refused for the right reason. They include adding fader gain as energy, applying pan twice, passing off half a bar as heard, storing a soloed reverb as normal, choosing a section by a name that can change, and measuring a group.

Types cannot stop wrong math, or a cast that lies. Those need the tests, Live, and a lint rule that allows casts only where values are first checked.

## Where each decision lives
Numbers are from `DESIGN.md`. A decision with no home, or a type with no decision, is a mistake.

| Decision | Home |
|---|---|
| 1, 4 No categories or verdicts | Nothing in the types can carry one |
| 2, 3, 12 The view and its look | `Picture.at` gives place, row and level. The look is up to `view` |
| 5, 11 Hover, then click | `at`, then `details` |
| 6 One track at a time | `track` takes one track |
| 7, 10, 14 Width, outline, reverb by solo | `TrackDetails`, `SoloReverb`, `reverbMissing` |
| 8 Out of date is visible | `BarState`, `Spot`, `movedSince`, `olderReturns` |
| 9 Now or average | `Picture.shows` |
| 13 Keep it simple | One new control: the section choice |
| 15 Full bars only | `WholeBar`, `finishBar` |
| 16 Nothing remembered | No type for saving |
| 17 Sections from Live | `Section`, `Choices`, `'locators'`, `'loop brace'` |

## What this changes in `INVARIANTS.md`
Fader gain and the blank-picture problem are already fixed there. Still to do, once this draft is agreed:
- Replace the type sketch there with this one, so there is only one copy.
- "Heard" means a whole bar.
- Remove saving to disk from the first version. `DESIGN.md` also still says "save"; it now means "keep while the set is open".
- Add a rule: soloing never changes the normal picture.
- `DESIGN.md` decision 8 needs the exception for returns, and decisions 7 and 10 need the solo step.

## Decide later
- Whether dragging in the tool moves Live's pan at once. One route in Max [skips undo and turns off that slider's automation](https://docs.cycling74.com/legacy/max8/vignettes/live_api_overview), so a drag could not be undone with Live's undo.
- Which look to use. All three can be drawn from this.
