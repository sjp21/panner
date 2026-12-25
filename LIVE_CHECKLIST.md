# Live checklist

Status: **run on 2026-12-25, follow-up included.** Results are at the bottom. No code of ours was involved.

**Always work in a copy of your set** (File > Save Live Set As).

## First, note
- Mac or Windows, and which model
- Live version (from About Live)
- Sample rate and buffer size (Preferences > Audio)

## Test 1: can one device listen to many tracks?
Uses Audio Matrix, from Cycling '74's free [Audio Routes](https://maxforlive.com/library/device/5830/audio-routes) pack.

1. Open a copy of a big, real set. Play the busiest section and note the CPU meter (set to Average).
2. Add a new audio track and drop **Audio Matrix** on it. Click **Open** to see its inputs.
3. For the first input, pick one of your tracks. In the second menu, look for **Post FX**.
   - **A. Is Post FX there?**
   - **B. Does the first menu also list your returns? Your groups?** Returns matter most, because that is where your reverb is.
   - If returns are listed, use one of the 16 inputs for your main reverb return, Post FX.
4. Set the other inputs to different tracks, Post FX. Leave the grid empty, so the device stays silent.
5. Play the same section.
   - **C. Do all 16 input meters move?**
   - **D. What does the CPU meter say now?**
6. While it plays, switch one input to a different track, a few times.
   - **E. Do you hear any click or gap?**
7. Look at the Edit menu.
   - **F. Did those switches add Undo steps?**
8. Turn one of the 16 tracks off (its number button).
   - **G. Does its input meter keep moving?**
9. Turn it back on. Right-click a Solo button and check that Solo in Place is on. Then solo one track that feeds the reverb return.
   - **H. Do the other tracks' input meters keep moving? Does the return's?**
10. Unsolo. Save, close and reopen the copy.
   - **I. Are all 16 inputs still on the right tracks?**

If you have the patience, add a second Audio Matrix with 16 more tracks and note the CPU again.

## Test 2: what does Live's pan slider really do?
Uses [`live-tests/pan-test.wav`](live-tests/pan-test.wav): 4 seconds, a low tone on the left and a higher tone on the right. Keep your speakers low.

1. New empty set, tempo **120**, nothing on the Master.
2. Make 7 audio tracks. Put the file on each one, one after another in Arrangement: bar 1, bar 3, bar 5, and so on. Each fills exactly two bars.
3. Turn **Warp off** on every clip. Leave clip gain and faders at 0 dB.
4. Set the pans in this order: **50L, 31L, 10L, C, 10R, 35R, 50R**.
5. Export 14 bars from bar 1: Rendered Track **Master**, **WAV**, **48000**, 24 bit. **Normalize off**, **Render as Loop off**.
6. Send me the file.

## What each answer changes
| Answer | What we do |
|---|---|
| A or C is no | Use a small device on each track instead |
| D is a big jump | Same. Listening alone is already too heavy, before any analysis |
| E or F is yes | Never switch sources while playing. Use enough devices to cover every track |
| B | If returns are missing, each return needs a small device of its own. If groups are missing, that is fine |
| G | Decides whether a track that is off still gets measured |
| H | Decides whether soloing a track can teach the tool its reverb, and whether solo disturbs the rest |
| I is no | The tool must set up its inputs again each time a set opens |
| Test 2 | Gives the real pan curve, and real audio to test our math against |

## What we expect
- **Post FX** should be there. The Live 11 manual describes it for [track routing](https://www.ableton.com/en/live-manual/11/routing-and-i-o/).
- **The pan curve** is probably a cosine that adds 3 dB at the far sides. Audio Matrix has a copy of Live's panning built in, and that is what it uses. It is Cycling '74's model, not a measurement.
- Everything else is unknown.

## What this does not tell us
- The CPU cost of analyzing the sound. Audio Matrix only passes it along.
- Whether 32 tracks per device works. This one stops at 16.
- If F is yes, whether our own device would do the same. Clicking its menus may be what adds the step. A no is good news either way.
- How panning a whole group behaves, or Split Stereo Pan.

## Results
Run by the user on 2026-12-25, on a Mac, in a copy of a real set with 79 tracks and 3 returns.

### Test 1: listening to many tracks
| | Answer | Means |
|---|---|---|
| A | Post FX is there | The main plan works |
| B | Returns, groups and the Master are all listed | No extra devices needed on returns |
| C | All 16 meters move, including the reverb return | One device can listen to 16 sources |
| D | CPU 51-53% with or without the device | Listening alone costs almost nothing. Analysis is still untested |
| E | **Clicks** when an input is switched during playback | Never switch while playing |
| F | **Yes**, undo steps back to the previous input | Switching also fills up undo. Set inputs once and leave them |
| G | Meter stops when the track is off | An off track cannot be measured. Its silence must not be recorded as real |
| H | Solo does not change the meters. The return's meter stays active | See the follow-up |
| I | All inputs still right after reopening | Live remembers them |

**Follow-up for H:** the user soloed a track whose sends are all at -inf, and the reverb return **went quiet**. So during a solo the return carries only the soloed track, and solo can teach the tool a track's reverb. Tested with post-fader sends only.

In the screenshot, 8 of the other 15 meters were moving. The rest may simply not have been playing at that spot. To be safe, the tool records nothing else during a solo.

Not recorded: Live version, sample rate and buffer size during Test 1.

### Test 2: the pan slider
Export: `live-tests/pan-result.flac`, a lossless copy of the user's 24-bit, 48 kHz file.

**The pan curve is confirmed.** It is an equal-power cosine: no change at center, +3 dB at the far side. With `a = (pan + 50) / 100 * 90 degrees`, left gain is `1.414 * cos(a)` and right gain is `1.414 * sin(a)`. Left and right are not mixed into each other (leak below -99 dB).

**Live rounds the number it shows.** The levels do not fit the whole numbers on the sliders, but fit these quarter steps within 0.0003 dB:

| Shown | 50L | 31L | 10L | C | 10R | 35R | 50R |
|---|---|---|---|---|---|---|---|
| Measured | 49.5L | 30.5L | 10.25L | C | 10.25R | 35.25R | 50R |

The tool must read the exact value from Live, not the number on screen. "50L" at 49.5L still lets the right side through at -39 dB.

Not tested: Split Stereo Pan, and panning a whole group.
