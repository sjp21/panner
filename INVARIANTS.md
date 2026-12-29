# Invariants

Things that must always be true, and what enforces each one. The types are in `INTERFACE.md`.

## The rules
"Comes from" says how sure each rule is. Arithmetic and measurements hold until a new measurement says otherwise. The user can change their own decisions. A guess to tune is a number that nobody has judged by ear yet, not a law.

| # | Always true | Enforced by | Why | Comes from |
|---|---|---|---|---|
| 1 | "Not heard", "edited since heard" and "silent" are three different things. | Types | Otherwise a section nobody has played looks like free space. | The user's decision |
| 2 | Loudness is added as energy, never as decibels. | Types and a lint rule | Two unrelated tracks at -12 dB in one spot make about -9 dB. Adding the decibels would give -24. | Arithmetic, for tracks that are unrelated. Layers of the same sound can add up to more, or cancel |
| 3 | The pan slider's setting and the place a sound is heard are different things. | Types | A stereo sound panned 20R can be heard across a wide area. | How stereo works |
| 4 | Each pan and fader is applied exactly once: the track's own, then each group's, working outward. | Types stop it happening twice. A test against `live-tests/fader-group-result.flac` checks that groups are included | Sound is captured before the mixer, so the tool applies both itself. Twice would put sounds too far out and at the wrong level. | Measured in Live, for one group. That a group inside a group works the same way is assumed |
| 5 | The picture, hover and details read the same data. | One read function, and a randomized test that the details match the picture. Hover, and a lint rule, come with `view` | | Proposed by an agent, explained to the user |
| 6 | A track keeps its identity when renamed or moved. Name and number are only labels. | Types; needs a check in Live | | Proposed by an agent, explained to the user. That Live keeps the identity is not tested |
| 7 | Moving a track by math gives the same picture of that track as really panning it and listening again. Some things catch up only at the next replay: its reverb on a return, how a group's compression or saturation reacts to the move, and how identical layers in the same group add up. For the part of a sound where left and right disagree, the level is right but its position is only close (`GAPS.md`, "Known limits"). | Audio test; Live's pan curve is measured | | The pan curve was measured in Live, for normal pan only, not Split Stereo Pan. That the math matches listening again was tried on one made-up sound |
| 8 | Panning can turn a frequency up or down, but never creates one or moves it to another pitch. | Randomized test, also on a whole mix | Not "never changes the frequencies": at 50R, anything only on the left is gone (`live-tests/pan-result.flac`). | How panning works, and a recording from Live |
| 9 | Replaying a bar replaces its data. It never adds to it. | Randomized test | Otherwise a looped chorus looks louder each time around. | The user's decision |
| 10 | Track order does not change the picture. | Randomized test, also on a whole mix | | Arithmetic |
| 11 | Swapping left and right mirrors the picture. | Randomized test, also on a whole mix, and for outlines | | Arithmetic |
| 12 | If everything that was heard (tracks, returns and groups) is louder by the same amount, the picture does not change. | Randomized test, also on a whole mix | Colors are measured down from the loudest spot, not from a fixed level. | Proposed by an agent, explained to the user |
| 13 | A louder spot is never drawn dimmer than a quieter one, in any section. | Randomized test over the full range, for the level. A browser test reads the finished pixels, for seven levels, on a stand-in page until `view` is built | | Proposed by an agent, explained to the user |
| 14 | Pressing Set up may fill in the tool's own inputs. Apart from that, the tool never changes your set, the sound or the undo history. | Lint rule: no writing to Live. It has to let Set up through once that is built. Check in Live | Switching an input adds undo steps and clicks, so inputs are set once, at setup, and never while listening. | The user's decision. That switching inputs clicks and adds undo steps was seen in Live, with another device |
| 15 | The user pans in Live, and the tool follows. It never moves a pan, a fader or anything else in the set. All it may ever fill in is its own inputs, when the user presses Set up (rule 14). | Lint rule: no writing to Live; check in Live | | The user's decision |
| 16 | Soloing never changes the normal picture, or the lines about it. | Types and randomized test | During a solo the returns carry only that track, so everyone else's reverb would be lost. | The user's decision |
| 17 | Every track that reaches the Master is drawn once, or named if it cannot be drawn. | Randomized test, and one with 120 tracks | A track sent into another track would count twice, so it is named instead. | The user's decision |
| 18 | "Heard" means a whole bar, played in one go. | Types | The average of half a bar would mislead. | The user's decision |
| 19 | When a group is heard, everything inside it plus its own sound adds up, at each frequency, to what was heard from it. Inside it means its tracks and the own sound of any group within it. This uses the sliders and on/off switches as they were at that moment, and comes before the group's own pan and fader. | Randomized test | Most of the user's tracks go through a group with effects. Without this, the picture would be wrong for them. | Arithmetic |
| 20 | A group's effects never turn its tracks up at a frequency where those tracks together had no real sound (`DESIGN.md`, decision 22). | Test with a bass through a saturated group | Saturation creates new frequencies. They are drawn as the group's own sound, such as "Drums (group)". | The user's decision. **Guesses to tune:** "real sound" is within 40 dB of the loudest row, and the most a group can turn its tracks up is 12 dB |
| 21 | While the user moves a pan or fader, zero dB holds still. A track whose pan is moving also loses its color and keeps only its outline. | Randomized test, and one that turns something on while a slider moves | Live does not say when the user lets go, so a move ends once the slider has been still for one second. A slider moved by its automation does not count, and turning a track on or off still updates zero dB at once. | The user's decision. **Guess to tune:** the one second. The longest pause seen while dragging slowly was 0.44 seconds |
| 22 | All the sounds in `Picture.sounds`, added as energy, make the same picture as `Picture.at`. | Randomized test | A look that draws each sound and one that draws the total must not disagree. | Added by an agent on 2026-12-26 |

A blank picture would pass rules 5, 8 to 13, 16, 20, 21 and 22. Each of those tests must also use a known sound and check that it shows up where it should.

## What types cannot do
- They vanish when the code runs. Everything arriving from Live or Max is checked once, where it enters, and rejected if it is out of range or malformed.
- A cast (`as`) defeats them. Lint allows casts only in the one file that creates these values.
- They cannot prove math or Live's behavior. That is what the tests and the Live checklist are for.

## What this settles about the data
It is kept only while the set is open. Keep each track, bar and frequency row as **energy spread over 33 evenly spaced pan steps, including exact 50L, C and 50R, measured before the mixer**. `studies/repan_by_math.py` re-panned a reverby guitar this way and matched re-panning the audio: energy equal within 0.001 dB, positions within about 0.2 pan units.

About 20 million values for 100 tracks and 100 bars, so roughly 80 MB. `core` keeps four bytes for each, which is simple and exact. One byte each would be 20 MB, if memory turns out to be a problem.

Limits: one simulated sound, and pan treated as left and right gains. That is right for Live's normal pan: the curve was measured on 2026-12-25 (see `DESIGN.md`) and does not mix the channels. Split Stereo Pan mode mixes the two channels, so rule 7 may not hold there.
