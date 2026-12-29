# Invariants

Things that must always be true, and what enforces each one. The types are in `INTERFACE.md`.

## The rules
| # | Always true | Enforced by | Why |
|---|---|---|---|
| 1 | "Not heard", "edited since heard" and "silent" are three different things. | Types | Otherwise a section nobody has played looks like free space. |
| 2 | Loudness is added as energy, never as decibels. | Types and a lint rule | Two unrelated tracks at -12 dB in one spot make about -9 dB. Adding the decibels would give -24. |
| 3 | The pan slider's setting and the place a sound is heard are different things. | Types | A stereo sound panned 20R can be heard across a wide area. |
| 4 | Each pan and fader is applied exactly once: the track's own, then each group's, working outward. | Types stop it happening twice. A test against `live-tests/fader-group-result.flac` checks that groups are included | Sound is captured before the mixer, so the tool applies both itself. Twice would put sounds too far out and at the wrong level. |
| 5 | The picture, hover and details read the same data. | One read function, plus a lint rule that comes with `view` | |
| 6 | A track keeps its identity when renamed or moved. Name and number are only labels. | Types; needs a check in Live | |
| 7 | Moving a track by math gives the same picture of that track as really panning it and listening again. Some things catch up only at the next replay: its reverb on a return, how a group's compression or saturation reacts to the move, and how identical layers in the same group add up. For the part of a sound where left and right disagree, the level is right but its position is only close (`GAPS.md`, "Known limits"). | Audio test; Live's pan curve is measured | |
| 8 | Panning can turn a frequency up or down, but never creates one or moves it to another pitch. | Randomized test | Not "never changes the frequencies": at 50R, anything only on the left is gone (`live-tests/pan-result.flac`). |
| 9 | Replaying a bar replaces its data. It never adds to it. | Randomized test | Otherwise a looped chorus looks louder each time around. |
| 10 | Track order does not change the picture. | Randomized test | |
| 11 | Swapping left and right mirrors the picture. | Randomized test | |
| 12 | If everything that was heard (tracks, returns and groups) is louder by the same amount, the picture does not change. | Randomized test | Colors are measured down from the loudest spot, not from a fixed level. |
| 13 | A louder spot is never drawn dimmer than a quieter one, in any section. | Randomized test over the full range, for the level. A browser test reads the finished pixels, for seven levels | |
| 14 | Listening never changes the sound, and never adds an undo step. | Check in Live | Switching an input adds undo steps and clicks, so inputs are set once, at setup. |
| 15 | The tool never changes the set. The user pans in Live, and the tool follows. | Lint rule: no writing to Live; check in Live | |
| 16 | Soloing never changes the normal picture, or the lines about it. | Types and randomized test | During a solo the returns carry only that track, so everyone else's reverb would be lost. |
| 17 | Every track that reaches the Master is drawn once, or named if it cannot be drawn. | Randomized test | A track sent into another track would count twice, so it is named instead. |
| 18 | "Heard" means a whole bar, played in one go. | Types | The average of half a bar would mislead. |
| 19 | When a group is heard, everything inside it plus its own sound adds up, at each frequency, to what was heard from it. Inside it means its tracks and the own sound of any group within it. This uses the sliders and on/off switches as they were at that moment, and comes before the group's own pan and fader. | Randomized test | Most of the user's tracks go through a group with effects. Without this, the picture would be wrong for them. |
| 20 | A group's effects never turn its tracks up at a frequency where those tracks together had no real sound (`DESIGN.md`, decision 22, which says what real sound is since 2026-12-28). | Test with a bass through a saturated group | Saturation creates new frequencies. They are drawn as the group's own sound, such as "Drums (group)". |
| 21 | While the user moves a pan or fader, zero dB holds still. A track whose pan is moving also loses its color and keeps only its outline. | Randomized test | Live does not say when the user lets go, so a move ends once the slider has been still for one second. A slider moved by its automation does not count, and turning a track on or off still updates zero dB at once. |
| 22 | While playing, and in any one bar, all the sounds in `Picture.sounds`, added as energy, make the same picture as `Picture.at`. Over a section, where each goes by its own loudest bar, `at` is never louder than their sum and never quieter than the loudest of them (2026-12-28, not built yet: `core` still shows the average, where the sum is exact). | Randomized test | A look that draws each sound and one that draws the total must not disagree. |
| 23 | A spot that is dark after a stop had no heard bar in the section that would have lit it (2026-12-28, not built yet). | Randomized test on `at`; pixel test once `view` exists | The user takes dark to mean that nothing is there. |
| 24 | Everything the selected track puts in the picture lies inside its outline, whatever its color (2026-12-29, not built yet). | Randomized test on each sound's own levels. Browser test once `view` exists: draw the mix with and without the track, and what changed lies inside | The outline used to follow only the brightest part, and left out most of a wide track. |

A blank picture would pass rules 8 to 13, 16, 20, 21, 22 and 24. One that is lit everywhere would pass rule 23. An outline around everything would pass rule 24, so its tests must also check that a narrow track's outline stays narrow. Each of those tests must also use a known sound and check that it shows up where it should.

## What types cannot do
- They vanish when the code runs. Everything arriving from Live or Max is checked once, where it enters, and rejected if it is out of range or malformed.
- A cast (`as`) defeats them. Lint allows casts only in the one file that creates these values.
- They cannot prove math or Live's behavior. That is what the tests and the Live checklist are for.

## What this settles about the data
It is kept only while the set is open. Keep each track, bar and frequency row as **energy spread over 33 evenly spaced pan steps, including exact 50L, C and 50R, measured before the mixer**. `studies/repan_by_math.py` re-panned a reverby guitar this way and matched re-panning the audio: energy equal within 0.001 dB, positions within about 0.2 pan units.

About 20 million values for 100 tracks and 100 bars, so roughly 80 MB. `core` keeps four bytes for each, which is simple and exact. One byte each would be 20 MB, if memory turns out to be a problem.

Limits: one simulated sound, and pan treated as left and right gains. That is right for Live's normal pan: the curve was measured on 2026-12-25 (see `DESIGN.md`) and does not mix the channels. Split Stereo Pan mode mixes the two channels, so rule 7 may not hold there.
