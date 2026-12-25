# Invariants

Status: **draft for the user to correct.** Things that must always be true, and what enforces each one. The types assume TypeScript, which the user has not agreed to yet.

## The rules
| # | Always true | Enforced by |
|---|---|---|
| 1 | "Not heard", "changed since heard" and "silent" are three different things. | Types |
| 2 | Loudness is added as energy, never as decibels. | Types |
| 3 | The pan slider's setting and the place a sound is heard are different things. | Types |
| 4 | Pan and fader are applied exactly once. | Types |
| 5 | The picture, hover and details read the same data. | One read function, plus a lint rule |
| 6 | A track keeps its identity when renamed or moved. Name and number are only labels. | Types; needs a check in Live |
| 7 | Moving a track by math gives the same picture as really panning it and listening again. | Audio test; needs a check in Live |
| 8 | Panning changes where a sound is, never which frequencies it has. | Randomized test |
| 9 | Replaying a bar replaces its data. It never adds to it. | Randomized test |
| 10 | Track order does not change the picture. | Randomized test |
| 11 | Swapping left and right mirrors the picture. | Randomized test |
| 12 | Turning every track up by the same amount does not change the picture. | Randomized test |
| 13 | A louder spot is never drawn dimmer than a quieter one of the same color, in any section. | Test over the full range |
| 14 | Listening never changes the sound, and never adds an undo step. | Check in Live |
| 15 | The tool changes nothing in the set except pan, and only when the user drags. | One module may write to Live. **When it writes is undecided.** |

A blank picture would pass rules 8 to 13. Each of those tests must also use a known sound and check that it shows up where it should.

## Types
Checked with TypeScript 7.1 in strict mode: correct use compiles, and 11 deliberate mistakes are rejected (adding decibels, using fader gain as sound, swapping slider and place, applying pan twice, reading a level without asking whether it was heard, and so on).

```ts
declare const unit: unique symbol
type Unit<T, Name extends string> = T & { readonly [unit]: Name }

// Numbers that must never be swapped
export type Energy = Unit<number, 'energy'>        // adds up
export type Gain = Unit<number, 'gain'>            // multiplies energy; is not energy
export type SongDb = Unit<number, 'song dB'>       // 0 is the song's loudest spot; never added
export type Lufs = Unit<number, 'LUFS'>
export type PanSetting = Unit<number, 'pan setting'> // the slider in Live
export type Place = Unit<number, 'place'>            // where a sound is heard
export type Row = Unit<number, 'row'>                // one of 60 frequency rows
export type Bar = Unit<number, 'bar'>
export type TrackId = Unit<string, 'track'>          // never the name or the track number

// Energy by row and place. The stage says whether pan and fader are already in it.
declare const stage: unique symbol
export type Spread<S extends 'before mixer' | 'after mixer'> =
  { readonly energy: Readonly<Record<number, Energy>>; readonly [stage]: S }

// There is no way to read a level without first asking whether it was heard
export type Heard<T> =
  | { readonly state: 'heard'; readonly value: T }
  | { readonly state: 'changed'; readonly old: T }   // heard, then edited
  | { readonly state: 'not heard' }

export type Mixer = { readonly pan: PanSetting; readonly gain: Gain }
export type Picture = { readonly cells: ReadonlyMap<string, Heard<SongDb>> }

export declare function applyMixer(s: Spread<'before mixer'>, m: Mixer): Spread<'after mixer'>
export declare function mix(tracks: readonly Spread<'after mixer'>[]): Spread<'after mixer'>
export declare function toSongDb(e: Energy, loudest: Energy): SongDb
export declare function lookAt(p: Picture, at: Place, row: Row): Heard<SongDb> // drawing and hover both use this
```

## What types cannot do
- They vanish when the code runs. Everything arriving from Live or Max is checked once, where it enters, and rejected if it is out of range or malformed.
- A cast (`as`) defeats them. Lint allows casts only in the small functions that create these values.
- They cannot prove math or Live's behavior. That is what the tests and the Live checklist are for.

## What this settles about saved data
Save each track, bar and frequency row as **energy spread over about 33 pan steps, measured before the mixer**. `studies/repan_by_math.py` re-panned a reverby guitar this way and matched re-panning the audio: energy equal within 0.001 dB, positions within about 0.6 pan units.

About 20 million values for 100 tracks and 100 bars, so roughly 20 MB at one byte each, more than the "few MB" assumed earlier.

Limits: one simulated sound, and pan treated as left and right gains. That is right for Live's normal pan: the curve was measured on 2026-12-25 (see `DESIGN.md`) and does not mix the channels. Split Stereo Pan mode mixes the two channels, so rule 7 may not hold there.
