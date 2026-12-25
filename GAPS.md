# What we do not know yet

Written 2026-12-25, before any product code. Each gap says what would settle it. Remove a row once it is settled, and put the answer where it belongs.

## Holes found by checking
| Gap | What was checked | What it means |
|---|---|---|
| **The low end is finer than the measurement** | A 1/6-octave row at 50 Hz is about 6 Hz wide. A common analysis window (4096 samples, 85 ms) sees steps of 11.7 Hz, so 14 of the 60 rows, everything below about 100 Hz, are narrower than one step. Seven rows get nothing at all. A 341 ms window leaves only 2 rows too narrow | One window size cannot serve both bass and drums. See "Proposed fix for the low end". **Must be decided before `core`** |
| **Loudness does not always add up** | Two unrelated parts add as the design assumes. The same sample layered twice is really 3 dB louder than we would show. If one copy is flipped, the real sound cancels and we would show it as loud | Rule 2 in `INVARIANTS.md` is only true for unrelated sounds. Real tracks will show how much this matters |
| **Some wide sounds look narrow** | Position comes from left and right level only. A sound with one side flipped sounds very wide, but reads as dead center with no width | A known limit, or a second measurement of how alike left and right are |
| **The fader's number is not decibels** | Live reports 0.85 for 0 dB. Cycling '74's device carries a 101-step table: 0.7 is -6 dB, 0.6 is -10, 0.4 is -18 | We need the real curve, measured like the pan curve was |
| **Tracks sent to other tracks would count twice** | If a track's output goes to another track instead of the Master or its group, both would be heard | Only draw what reaches the Master directly or through groups |

### Proposed fix for the low end
Keep the 60 rows. Use a long window (341 ms) below roughly 250 Hz and a short one (85 ms) above. Suggested by the design session, which confirmed the gap separately in `studies/low_rows.py`. Not decided yet.

| Checked in simulation | Result |
|---|---|
| Steady bass tones | With the long window, 97% of a 60 Hz tone lands in its own row, against 39% with the short one. Below about 50 Hz, some still spills into the next rows |
| Do levels match where the windows meet? | On average, yes. Single rows differ by up to 0.6 dB, because so few steps fit in a row there |
| A kick on beat 1 | Its total level is right, but the long window books 22% of it to the bar before. The short window books 3% |
| Counting only windows that fit fully inside a bar | **Wrong:** the kick reads 11.8 dB too quiet. Never do this |

So in one bar a downbeat kick reads about 1 dB low, and a silent bar just before it shows a faint one. Over a section of several bars this mostly evens out. Still unknown: CPU, and how it looks on a real song (item 3 below).

## What would settle them
In order of how much each one answers.

| # | From the user | Answers | Effort |
|---|---|---|---|
| 1 | **One or two real `.als` set files.** Just the file, not the audio | How the user really works: output routing, group effects, pan and volume automation, sends and whether they are Pre, Split Stereo Pan, time signature changes, locators, clip counts, which plugins. A Live 11 set was opened to confirm these are readable | A minute |
| 2 | **Fader and group test.** The pan-test tones again, with faders at set levels and a panned group | The fader curve, group pan, and pan inside a panned group | About like Test 2 |
| 3 | **Eight bars of a dense chorus,** exported as All Individual Tracks, plus the Master with its effects off | Whether our added-up picture matches the real mix, how much layered tracks matter, the low end, real stereo widths | One or two exports |
| 4 | **The short check** already planned: jumps, pan automation, a clip moved to another track | The last rules in the state table | 5 minutes |
| 5 | **Three real pan decisions,** in a sentence each: the part, where it ended up, and why | Whether the picture would have pointed to the same place. This is the only test of whether the tool is useful | A few minutes |

Set files and audio contain private song and folder names. Read them, record only counts and measurements, and never commit them.

## Deliberately left for later
- CPU cost of analysis in a big set, and plugins from other makers: once `core` exists.
- 32 sources per device.
