# The handoffs between listening, math and picture

Status: **draft for the user to correct.** No code yet. Plain words first, types underneath. Anything marked **guess** waits for [`LIVE_CHECKLIST.md`](LIVE_CHECKLIST.md). Builds on `INVARIANTS.md`, which is also a draft.

## The idea
1. **Listening** says: "This track, this stretch of time, before its fader and pan: this much energy at each frequency and position." It also reports what changes in Live.
2. **Math** keeps track of what has been heard, applies pan and fader once, and adds the tracks together.
3. **Picture** asks "what is at this spot?" and draws the answer. Hover asks the same question.

## Three questions for you
**1. If only half a bar has played, should it count?**
Suggested: no. A bar counts once it has played all the way through, so there is never a half-true bar. The moving picture during playback still shows everything. The catch: looping less than a bar never fills that bar in.

**2. When you reopen a set, should the tool remember what it heard?**
Suggested: no, not in the first version. You would play the song through once. Live gives each track an ID, but [does not save it](https://docs.cycling74.com/legacy/max8/vignettes/live_api_overview), and the tool cannot know what changed while it was away. Remembering means guessing, and a wrong guess looks like real data.

**3. Is your reverb mostly on the tracks, or on returns?**
On a track, its width shows up as part of that track. On a return, it mixes sounds from many tracks, so it can only be shown as the return's own sound. If you mostly use returns, "how wide is this track" would leave out much of its reverb, and that needs more thought.

## The rest, in plain words
| Question | Suggested answer | Sure? |
|---|---|---|
| What makes sound? | Tracks and returns | **Guess:** needs checklist B |
| What is a group? | Not a sound of its own, or its tracks would count twice. Its pan and fader apply to the tracks inside, including nested groups | **Guess:** group panning is untested |
| Effects on a group? | Not heard. The tool says so by name instead of hiding it | Known limit |
| You edit while it is listening? | Each track has an edit number. A measurement that started before the edit is thrown away | To be proven with a small TLA+ model |
| You move a pan slider? | The track updates at once by math. A return it feeds is marked "changed", because its sound really did change | Follows from how post-fader sends work |
| Pan or volume is automated? | Listening notes where they were at the time, and math uses that | **Guess:** movement inside one bar will blur |
| A track is off? | It leaves the picture | Suggested |
| A track is soloed? | The picture ignores solo, so you still see what the part must fit into | Suggested |
| Split Stereo Pan? | Not supported at first. The tool names the track instead of drawing it wrong | Known limit |
| How exact is position? | 33 steps saved per track, 101 places drawn (one per pan number). Dry mono should stay exact; wide sounds came within about 0.6 pan units | One simulated sound only |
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

// Positions
export type PanSetting = Unit<number, 'pan setting'> // the slider in Live, -50 to 50
export type PanStep = Unit<number, 'pan step'>       // one of 33, before pan is applied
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
export type PanCurve = (pan: PanSetting) => { readonly left: Gain; readonly right: Gain } // from Test 2

export type Source = {
  readonly id: SourceId
  readonly label: string
  readonly kind: 'track' | 'return'
  readonly groups: readonly GroupId[]                // innermost first
}

// Handoff 1: listening to math. Checked on arrival; anything malformed is refused.
export type FromLive =
  | { readonly kind: 'measured'; readonly source: SourceId; readonly edit: Edit
      readonly pass: Pass; readonly bar: Bar; readonly from: Beat; readonly to: Beat
      readonly sound: RawSound
      readonly mixers: readonly Mixer[] }                        // as they were then: its own, then its groups
  | { readonly kind: 'edited'; readonly source: SourceId; readonly edit: Edit
      readonly bars: readonly Bar[] | 'all' }
  | { readonly kind: 'mixer moved'; readonly of: SourceId | GroupId; readonly mixer: Mixer }
  | { readonly kind: 'sources'; readonly list: readonly Source[] }
  | { readonly kind: 'playback'; readonly playing: boolean; readonly at: Beat }

// Only finishBar can make one, and only when the whole bar was heard in one pass.
declare const whole: unique symbol
export type WholeBar = {
  readonly sound: RawSound; readonly mixers: readonly Mixer[]; readonly [whole]: true
}
type Measured = Extract<FromLive, { kind: 'measured' }>
export declare function finishBar(parts: readonly Measured[]): WholeBar | 'incomplete'

export type BarState =
  | { readonly state: 'not heard' }
  | { readonly state: 'heard'; readonly bar: WholeBar }
  | { readonly state: 'changed'; readonly old: WholeBar }

// Its own mixer first, then each group it sits in.
export declare function applyMixers(s: RawSound, m: readonly Mixer[], c: PanCurve): PlacedSound
export declare function mix(all: readonly PlacedSound[]): PlacedSound

// Handoff 2: math to picture. Drawing and hover both call at().
export type Spot =
  | { readonly state: 'nothing heard yet' }
  | { readonly state: 'silent' }
  | { readonly state: 'heard'; readonly level: SongDb }
  | { readonly state: 'changed'; readonly level: SongDb; readonly because: readonly SourceId[] }
export interface Picture {
  at(place: Place, row: Row): Spot
  readonly notHeard: readonly SourceId[]             // listed, because they have no place to mark
  readonly cannotShow: readonly { readonly source: SourceId | GroupId; readonly why: 'split pan' | 'group effects' }[]
}
```

Checked with TypeScript 5.9 in strict mode: correct use compiles, and 13 deliberate mistakes are each refused for the right reason. They include adding fader gain as energy, applying pan twice, passing off half a bar as heard, and measuring a group.

Types cannot stop a wrong pan curve, wrong math, or a cast that lies. Those need the tests, Live, and a lint rule that allows casts only where values are first checked.

## What this changes in `INVARIANTS.md`
Not edited there yet, because both are drafts.
- Fader gain gets its own type. In that draft it could be added as if it were sound.
- Reading a pan step or spot that does not exist is no longer possible.
- "Heard" now means the whole bar.
- A gap in the picture has a reason attached, not only a state.
- Rules 8 to 13 also need a known sound in each test. As written, a blank picture passes all six.
- Saving to disk is dropped from the first version, if you agree with question 2.

## Decide later
- Whether dragging in the tool moves Live's pan at once. One route in Max [skips undo and turns off that slider's automation](https://docs.cycling74.com/legacy/max8/vignettes/live_api_overview), so a drag could not be undone with Live's undo.
- Which look to use. All three can be drawn from this.
