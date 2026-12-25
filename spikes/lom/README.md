# One combined pass in Live

Status: **second version, not run yet.** Throwaway. The first run is recorded in `LIVE_CHECKLIST.md`. Delete this folder once this pass is recorded there. The device only reads; it never changes the set.

## Part 1: the fader and groups
Like Test 2. Do this before Part 2, because Part 2 moves the clips.

1. New set, tempo **120**, nothing on the Master. Seven audio tracks, with `live-tests/pan-test.wav` on each, one after another: bar 1, 3, 5, 7, 9, 11, 13. **Warp off** on every clip.
2. Click each fader and type its value. Leave pans at C unless listed:

| Track | Fader | Pan |
|---|---|---|
| 1 | 6 | C |
| 2 | -6 | C |
| 3 | -12 | C |
| 4 | -24 | C |
| 5 | -40 | C |
| 6 | 0 | C |
| 7 | 0 | 31 to the left |

3. Group tracks **6 and 7** (Cmd+G). Set the **group's** fader to **-6** and its pan to **25** to the right.
4. Export 14 bars from bar 1, with the same settings as Test 2: Master, WAV, 48000, 24 bit, Normalize off, Render as Loop off.

## Part 2: what Live reports
5. Add one more audio track and drop the new `lom-spike.amxd` on it. It should say Ready.
6. Follow its 10 steps, about 2 seconds apart, and save the log.

## Part 3: listening to a group
7. Add another audio track with **Audio Matrix** on it. Set input 1 to the group from step 3, **Post FX**.
8. Play bars 11-14. **Does the input's meter move?** Now pull the group's fader all the way down. **Does the meter stay the same?**

Send the export, the log, and the two answers.

## What the design assumes
| # | Assumption | If it is wrong |
|---|---|---|
| 1 | The fader follows the 101-step table inside Cycling '74's Audio Matrix: 0.7 is -6 dB, 0.4 is -18 | Use the measured curve |
| 2 | A track's pan and its group's pan are applied one after the other, with the same curve | Group pan needs its own math |
| 3 | A group can be heard after its effects and before its fader | The fix for group effects in `GAPS.md` does not work |
| 4 | Clicking a clip makes it Live's "detail clip", and we are told | Every clip has to be watched, which could take 8-13 seconds to set up in the EDM set |
| 5 | Editing several clips at once is still noticed | Some edits would be missed |
| 6 | Jumping during playback shows up as a jump in position | A bar could count when only part of it was heard |
| 7 | Automated pan and volume are announced as they move | Automated tracks would be drawn in the wrong place |

## Rebuilding
`python3 build.py`
