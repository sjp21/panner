# Invariants

Things that must always be true, and what enforces each one. The types are in `INTERFACE.md`.

## The rules
| # | Always true | Enforced by | Why |
|---|---|---|---|
| 1 | "Not heard", "edited since heard" and "silent" are three different things. | Types | Otherwise a section nobody has played looks like free space. |
| 2 | Loudness is added as energy, never as decibels. | Types and a lint rule | Two unrelated tracks at -12 dB in one spot make about -9 dB. Adding the decibels would give -24. |
| 3 | The pan slider's setting and the place a sound is heard are different things. | Types | A stereo sound panned 20R can be heard across a wide area. |
| 4 | Pan and fader are applied exactly once. | Types | Sound is captured before the mixer, so the tool applies both itself. Twice would put sounds too far out and at the wrong level. |
| 5 | The picture, hover and details read the same data. | One read function, plus a lint rule that comes with `view` | |
| 6 | A track keeps its identity when renamed or moved. Name and number are only labels. | Types; shown in Live | |
| 7 | Moving a track by math gives the same picture of that track as really panning it and listening again. Its reverb on a return catches up only at the next replay. | Audio test; Live's pan curve is measured | |
| 8 | Panning can turn a frequency up or down, but never creates one or moves it to another pitch. | Randomized test | Not "never changes the frequencies": at 50R, anything only on the left is gone (`live-tests/pan-result.flac`). |
| 9 | Replaying a bar replaces its data. It never adds to it. | Randomized test | Otherwise a looped chorus looks louder each time around. |
| 10 | Track order does not change the picture. | Randomized test | |
| 11 | Swapping left and right mirrors the picture. | Randomized test | |
| 12 | Turning every track and return up by the same amount does not change the picture. | Randomized test | Colors are measured down from the loudest spot, not from a fixed level. |
| 13 | A louder spot is never drawn dimmer than a quieter one, in any section. | Test over the full range | |
| 14 | Listening never changes the sound, and never adds an undo step. | Check in Live | Switching an input adds undo steps and clicks, so inputs are set once, at setup. |
| 15 | The tool never changes the set. | Lint rule: no writing to Live | |
| 16 | Soloing never changes the normal picture. | Types and randomized test | During a solo the returns carry only that track, so everyone else's reverb would be lost. |
| 17 | Every track that reaches the Master is drawn once, or named if it cannot be drawn. | Randomized test | A track sent into another track would count twice, so it is named instead. |
| 18 | "Heard" means a whole bar, played in one go. | Types | The average of half a bar would mislead. |

A blank picture would pass rules 8 to 13. Each of those tests must also use a known sound and check that it shows up where it should.

## What types cannot do
- They vanish when the code runs. Everything arriving from Live or Max is checked once, where it enters, and rejected if it is out of range or malformed.
- A cast (`as`) defeats them. Lint allows casts only in the one file that creates these values.
- They cannot prove math or Live's behavior. That is what the tests and the Live checklist are for.

## What this settles about the data
It is kept only while the set is open. Keep each track, bar and frequency row as **energy spread over about 33 pan steps, measured before the mixer**. `studies/repan_by_math.py` re-panned a reverby guitar this way and matched re-panning the audio: energy equal within 0.001 dB, positions within about 0.6 pan units, or 0.2 with the 33 evenly spaced positions chosen later.

About 20 million values for 100 tracks and 100 bars, so roughly 20 MB at one byte each, more than the "few MB" assumed earlier.

Limits: one simulated sound, and pan treated as left and right gains. That is right for Live's normal pan: the curve was measured on 2026-12-25 (see `DESIGN.md`) and does not mix the channels. Split Stereo Pan mode mixes the two channels, so rule 7 may not hold there.
