# Spike: can Live listen to every track at once?

Status: **first version run on 2026-12-28, results below. The second version, `Panner listener.amxd`, has never been opened in Max or Live.** Throwaway: delete this folder once the answers are written down. Nothing here becomes product code.

The question: is listening to about 80 tracks and returns too much for the computer?

## What it changes
Set up fills in the device's own input menus (`routing_type` and `routing_channel`, on this device only). That was agreed on 2026-12-28 for this test. It never touches tracks, pans, faders or other devices, and it is silent. It may add Undo steps, so use it in a copy of a set.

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
