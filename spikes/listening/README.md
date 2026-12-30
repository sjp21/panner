# Spike: can Live listen to every track at once?

Status: **first version run on 2026-12-28, second version and Measure on 2026-12-29. Results below. Every question of this spike has an answer now.** Throwaway: delete this folder once the answers are written down. Nothing here becomes product code.

The question: is listening to about 80 tracks and returns too much for the computer?

## What it changes
Set up fills in the device's own input menus (`routing_type` and `routing_channel`, on this device only). That was agreed on 2026-12-28 for this test. It never touches tracks, pans, faders or other devices, and it is silent. It may add Undo steps, so use it in a copy of a set.

## Measure: is what the listeners hear right?
On 2026-12-29 the user accepted the CPU cost for now: test it as it is, optimize later. The listening did not change. The device got one button, **Measure**. It notes what every input played between the ends of the loop brace, and Save report writes that down as energy by row and position, with track numbers and no names.

### What counts as a pass, written before running it
| Compared with | Pass |
|---|---|
| A sound with known answers: 13 tones, each with its own pitch, pan and level, from 60 Hz to 14 kHz | Each tone: at least 90% in its own row and position, level within 0.5 dB |
| The same sound, one flipped tone | At least 95% counts as wide |
| The same sound, everywhere else | At most 1% of the energy |
| The exported chorus, every track, group and return within 40 dB of the loudest | 90% of them within 1 dB, and 90% with their middle within one of the 33 positions. Typical row within 0.5 dB |

- The narrowest color step is 6 dB, and one position is about 3 pan units. The limits are our proposal.
- Effects with chance or movement in them never play the same twice, so some tracks may miss without the listening being wrong. That is why it is 90% and not all.
- A track panned all the way has only one side in the export. Its position cannot be checked this way.
- Tried on made-up music: everything passed, and it failed as it should with swapped inputs, swapped sides, 1.5 dB too much, one row too high, no lows, and the wrong bars.

### Results, 2026-12-29: passed
The set the chorus was exported from, bars 39 to 44 (14.7 seconds), 82 of 82 inputs right, sound on 53. Live 11.3.43 on a Mac, 48 kHz.

| Compared with | Result |
|---|---|
| The 13 known tones | Passed. All at the right pitch and pan, 97 to 100% in their own spot, level at most 0.05 dB off |
| The flipped tone | Passed. 100% counts as wide |
| Everywhere else | Passed. 48 dB below the sound |
| The exported chorus | Passed. 38 of 39 within 1 dB and 38 of 39 with the middle in place. Typical row 0.00 dB apart |

- **The one miss** read 2.9 dB louder in Live, with its middle 10 pan units further left. Its export is clipped 7% of the time on the left and 1% on the right, which fits both. So the export is probably what is wrong. Not proven: that needs an export that does not clip.
- Two more read 0.8 and 0.9 dB louder, inside the limit. One is clipped too, 2% of the time. The other has its fader automated down to nothing, and what is lost there cannot be brought back from an export.
- **12 tracks that are off were still heard.** They were off in the set when it was exported. They were off in this run too: their groups measured exactly what the tracks that are on add up to (-2.3 dB, not -0.9). This contradicts test G in `LIVE_CHECKLIST.md`, where the meter stopped when a track was turned off. The real tool must go by the on/off switch and send zeros, not count on Live for that silence. Not listening to such tracks could also save work.
- Two of the 39 are panned all the way, so only their level was checked.
- **Measured a second time, 2026-12-30:** the same 38 of 39. The two runs differ by at most 0.12 dB on any of the 52 inputs heard in both. The one miss read the same both times, so it is not chance.
- This proves the listening, on one song. It says nothing about the drawing, or about sound arriving late.

### Does Live announce automation? 2026-12-30: yes
One track with automation, played once through the brace.

| What moved | Live announced | Looking a few times a second found |
|---|---|---|
| Track off and on, as `mute` | 4 changes | 4 |
| Track off and on, as the on/off button | 4 changes | 4 |
| Send A | 112 changes | 29 |

So the tool can wait for Live to announce these. How quickly Live does so was not measured.

### Does sound arrive late? 2026-12-30: yes, by the slowest plugin chain
`click.wav` on two tracks. The second had three plugins of 16.3 ms each, 48.9 ms together.

| Track | Late, on three clicks |
|---|---|
| Without plugins | 49.1, 49.1 and 49.1 ms |
| With the slow plugins | 49.1, 49.1 and 49.1 ms |

- Live holds every track back to match the slowest one, but not the playback position. [Ableton describes both](https://help.ableton.com/hc/en-us/articles/209072409).
- The fix is to shift by that delay. Live gives it for each device as `latency_in_samples`. Working out the slowest chain from it is not tried, and one set with one delay is not proof.
- Not tested: whether the sliders Live reports are ahead of the sound by the same amount.

## Second version: one rack on one track
The user finds three devices on three tracks a workaround, so three copies now sit in one audio effect rack. To make up for that, it does less work:
- steps of the analysis under -100 dB full scale are skipped,
- the analysis of an input rests after a second of silence, and wakes at the first sound,
- the position comes from a table instead of a formula.

On nine made-up sounds, skipping quiet steps moved no level by more than 0.05 dB. The table picks the neighboring position in 0.6% of cases, always right at the border between two.

### What we expect, written before running it
| # | We expect | How sure | If it is wrong |
|---|---|---|---|
| 1 | Set up works inside a rack | Guess. Live documents racks, not inputs inside them | Three tracks again |
| 2 | The analysis adds at most 10 points, with all copies on one track | **Guess.** One track may mean one core | Listen only to tracks that play in the chosen section |
| 3 | No clicks or dropouts | Guess | Same as 2 |
| 4 | Averaging left and right over a quarter of a second adds little | Guess. The user has not decided on it; it is measured apart | Leave it out |
| 5 | Live announces automated on/off switches and sends | Guess. `INTERFACE.md` only has pan and volume | Look for changes on a timer |

### Running it
1. Work in a copy of the set, without the devices of the first version.
2. Put the device three times on one empty audio track. Select all three and press Cmd+G.
3. Stop playback. Press **Set up** on one of them.
4. Loop the busiest chorus and press play. Press **Run test**. It takes about two minutes.
5. Press **Save report** once. The file covers all copies. It holds counts and measurements, no track names.

Optional, both before step 3 and inside the loop:
- **Late sound:** `click.wav` at the start of a few bars, on tracks named "click 1" and "click 2", the second with the slowest plugin.
- **Automation:** a track named "watch", with automation that turns it off and on and moves send A.

### Results, 2026-12-29
A copy of a real set: 81 tracks and returns, one rack on one track, 48 kHz, Live 11.3.43 on a Mac. Sound on 33 inputs.

| # | Result |
|---|---|
| 1 | Passed. 81 of 81 inputs right. **It took 79 seconds,** about half a second per change |
| 2 | **Failed.** 48.5 off, 61.1 on: the analysis adds 12.5. Both rounds agreed within 0.3 |
| 3 | Passed. The user heard no clicks or dropouts |
| 4 | 0.4 more, about as much as two rounds differ |
| 5 | Not tested in this run. Passed on 2026-12-30, see above |

- With the listeners resting the meter read 48.5. The user had read 41 to 43 without any, on another day, so resting may cost about 5 more. Not measured.
- Set up fills the inputs in track order, so a track added in the middle makes it change every input after it.
- One read of the tables took 123 ms, cause unknown. The average was 3 to 5 ms.

## First version: three devices on three tracks
### What we expect, written before running it

| # | We expect | How sure | If it is wrong |
|---|---|---|---|
| 1 | The device opens and says "Ready" | Guess | Send a screenshot |
| 2 | One Set up press fills in every input at Post FX, on every copy | The Live calls are documented; the names are a guess | Fill in the menus by hand |
| 3 | The analysis adds at most 10 points to Live's CPU meter | **Guess.** The limit is a proposal too | Fewer rows, or a slower analysis |
| 4 | No clicks or dropouts while it runs | Guess | Same as 3 |
| 5 | Every track with sound is heard | Guess | Find which kind of track is missing |
| 6 | Sound arrives late by a steady amount, the same every time | Guess | The picture cannot tell reliably which bar a sound belongs to |

### Running it
1. Open your biggest set and use File > Save Live Set As to make a copy. Work in the copy.
2. Add an empty audio track for every 32 tracks and returns, and put the device on each. Three is enough for 96. Each should say "Ready".
3. Stop playback. Press **Set up** on one of them. The others follow.
4. Loop the busiest chorus and press play. Press **Run test** on the same one. It takes about a minute and a half. Listen for clicks.
5. Press **Save report** on each device and send the files. They hold counts and measurements, no track names.

Optional, for lateness: put `click.wav` at the start of a few bars, on tracks whose names start with "click". One plain, one with your slowest plugin. The device shows how late each arrives.

### Results, 2026-12-28
In a copy of a real set: 82 tracks and returns, three copies, 48 kHz, Live 11.3.43 on a Mac.

| # | Result |
|---|---|
| 1 | Passed. It opens |
| 2 | Passed. 82 of 82 inputs right after one press |
| 3 | **Failed.** 43.7 off, 60.6 on: the analysis adds 16.9. Both rounds agreed within 0.3 |
| 4 | Passed. The user heard no clicks |
| 5 | 60 of 82 inputs had sound in the chorus. Not checked whether the other 22 were really silent |
| 6 | Not tested |

Reading the tables took 5 to 11 ms on average. One read took 309 ms, cause unknown.

## Files
- `listening-test.js`: the buttons, the inputs and the test.
- `bins.genexpr`: adds up the sound by frequency and pan position.
- `build.py`: packs everything into the device, and makes `click.wav`. Run it after changing either file.
