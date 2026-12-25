# What we do not know yet

Updated 2026-12-25, before any product code. It holds what the user's sets show, the agreed fixes with their evidence, and what is still unknown. The scripts behind the numbers are in `studies/`.

## What the user's sets show
Four Live 11.3.43 set files were read for counts only: two indie pop songs, one EDM track, and a stems session that is left out here because it is not a normal mix. "Playing" means switched on, with clips.

| | Indie 1 | Indie 2 | EDM |
|---|---|---|---|
| Playing tracks | 42 | 37 | 42 |
| **Pass through a group with sound-changing effects** | **31** | **29** | **39** |
| Groups in use, deepest nesting | 12, four deep | 8, two deep | 4, two deep |
| Reach a return, directly or through a group | 28 | 2 | 32 |
| Clips on playing tracks, most on one track | 1136, 141 | 657, 56 | 4943, 733 |
| Moving volume automation, tracks + groups | 2 + 2 | 0 | 6 + 2 |
| Moving pan automation | 1 | 0 | 0 |
| Pans between whole numbers | 23 of 50 | 23 of 38 | 9 of 47 |
| Locators | 0 | 0 | 0 |

**None of the sets use** Split Stereo Pan, Pre sends, time signature or tempo changes, the crossfader, frozen tracks, or tracks sent into other tracks. So those limits cost nothing here. The rule against counting twice is simple: draw only what reaches the Master directly or through groups, and name anything else.

## Agreed fixes, tested in simulation
The user agreed to all of them on 2026-12-25. Live confirmed that fix 1 is possible, and fix 4 for single clips.

### 1. Hear what groups do (new, and the most important)
The design said effects on groups are not heard. In these sets that is 74%, 78% and 93% of the playing tracks, mostly EQ and compression. The picture would be wrong for most of the mix.

**Fix:** also listen to each group, after its effects. Compare it with what its tracks should add up to, row by row. The difference is what the group's effects did, and it is applied to each track inside.

Script: `studies/group_effects.py`.

| Test: three tracks through a group with EQ and compression | Typical error | Worst 5% of rows |
|---|---|---|
| Ignoring the group | 0.9 dB | over 7.9 dB |
| Listening to the group | 0.0 dB | over 0.3 dB |

- It also corrects layered copies, if they are in the same group.
- It costs one more input per group. Indie 1 needs 57 inputs for what plays, 81 for everything.
- It does not follow a group effect that changes stereo width.
- **Saturation needs a limit.** Found by the design session and reproduced here. A saturator creates frequencies the tracks never had, so the comparison there divides by almost nothing: 73 to 82 dB of false boost in the test. A bass would appear in places it never was, as loud as 13 dB below the peak. This matters: 23 of 37 playing tracks in Indie 2 go through a saturated group, 18 of 42 in the EDM set, and 4 of 42 in Indie 1.
- **So:** always apply cuts in full, boost only where the tracks have real sound and never by more than 12 dB, and draw what is left over as the group's own sound, like a return. In the test, tracks plus leftovers then matched the real total within 0.01 dB, nothing false was loud enough to be drawn, and the EQ results above did not get worse. One made-up sound; the 12 dB limit is a first guess.
- This needs a known-answer test: a bass through a saturated group.
- Confirmed in Live: a group can be heard after its effects and before its fader.

### 2. The low end: two windows
Keep all 60 rows. Below 250 Hz use a long window (341 ms), above it a short one (85 ms).

| | One short window | Two windows | One long window |
|---|---|---|---|
| A 60 Hz tone in its own row | 39% | 97% | 97% |
| A 42 Hz tone in its own row | 22% | 80% | 80% |
| Low kick counted in the bar before | 3% | 22% | 22% |
| Snares, hats and vocals stay sharp in time | Yes | Yes | No |

- Fewer, taller bass rows were considered. With one short window they would have to be about 47 Hz tall, which puts kick and bass in the same row.
- The lows can be listened to at one eighth of the sample rate with the same result, so the extra cost should be small. CPU is not measured.
- Where the windows meet, levels match within 0.1 dB if each analysis step is split between the rows it overlaps.
- Never count only windows that fit fully inside a bar: a downbeat kick then reads 11.8 dB too quiet with the long window.
- Scripts: `studies/two_windows.py`, and `studies/low_rows.py`, which confirmed the gap separately.

### 3. Wide and flipped sounds: compare left with right
For each moment and frequency, check how well left and right agree. The part that agrees is placed by its left/right balance, as before. The part that does not is spread across the width.

| Sound | In the center before | After |
|---|---|---|
| Mono, center | 100% | 100% |
| One side flipped | 100% | 21% |
| Right side 5 ms late | 97% | 58% |
| Two unrelated sides | 34% | 22% |
| Mono at 35R | Stays at 35R | Stays at 35R |

- How: take the phase difference between left and right in one moment and frequency. The share that agrees is `(1 + cos(difference)) / 2`. Of the rest, the part both sides have in common is spread evenly over the 33 steps, and the excess goes to the louder side's edge. That keeps the left and right totals exact. Script: `studies/wide_sounds.py`.
- It needs no extra saved data, and moving a pan by math stays exact (within 0.02 dB).
- Reverb will look wider than in the mockup.

### 4. Clips: watch only the one being edited
Watching every clip would take an estimated 8-13 seconds to set up in the EDM set. To edit a clip you click it first, and Live has a "detail clip" that can be watched. Confirmed in Live for single clips. Edits to several clips at once may be missed.

### 5. Locators: left out of the first version
None of the sets has one. Whole song and Loop cover how the user works today.

## What would settle the rest
| # | From the user | Answers |
|---|---|---|
| 1 | **Eight bars of a dense chorus,** as individual tracks plus the Master. After `core` exists | Whether the math matches a real mix |
| 2 | **Three real pan decisions:** the part, where it ended up, and why | Whether the picture would have pointed to the same place |

Set files and audio are private. Record only counts and measurements, and never commit them.

## Open for `core`
Found by a review on 2026-12-25. None of it affects the skeleton. Except for 6, do not guess; ask the user.

1. **A track moves into or out of a group.** Its sound then goes through different effects, but no document says what the picture does. Suggestion: treat it as an edit in every bar, so the track is listed until replayed.
2. **Where the outline is drawn.** Suggestion: start with the mockup's 22 dB below the track's own loudest spot, and judge it on a real chorus.
3. **Wide sounds could look like stripes.** Sound is kept at 33 positions but drawn at 101, so two of every three places would be empty, and hover would say "silent" there. Suggestion: fill in between the positions when drawing and for hover. That would change "Everywhere else: silent" in the worked example, so the user has to agree.
4. **LUFS.** Nothing that is measured carries it. It could perhaps be worked out from the 60 rows if their energy is tied to full scale. That is a **guess**; nobody has tried it.
5. **Turning on a track that was never heard.** By the rule in `DESIGN.md` the line says "Changed since you played it", though nothing changed. Is that wording fine?
6. **Between two of the 101 places,** a dry sound goes to the nearest one, so a tone at 31L lights only 31L. Halves go away from the center, as Live's own display does (30.5L shows as 31L).
7. **Moving a group's or a return's pan.** The walkthrough only says what happens for a track: its color drops out and its outline stays. Suggestion: the same for a return, and for a group with everything in it.
8. **A group inside a group.** The inner group's own sound, such as frequencies its saturation adds, reaches the outer group too. Does it count as real sound when the outer group turns something up? By rule 20 in `INVARIANTS.md` only tracks count, but `groupEffect` in `INTERFACE.md` cannot tell the two apart.
9. **Where a group's own sound sits, left to right.** Its amount at each frequency is settled, its position is not. Suggestion: spread it the way the group itself was heard at that frequency.

## Open for the Post FX test device
Ask the user; do not guess.

- **Who chooses the device's inputs?** The tool never changes the set, so it cannot pick them itself unless its own inputs are made an exception. By hand that is about 80 inputs in a big set, with up to two menus each.

## Known limits for the first version
- Layered copies of the same sound on tracks that do not share a group. Real level can be 3 dB higher, or cancel.
- Edits to several clips at once may not be noticed.
- **Plugins that delay the sound.** Live lines up tracks with slow plugins, but we do not know whether the sound we listen to arrives late compared with the playback position. If it does, some would be booked to the wrong bar. The user's sets use plugins of this kind, so test it with the Post FX test device.
- CPU in a big set, plugins from other makers, and 32 inputs per device wait until `core` exists.
