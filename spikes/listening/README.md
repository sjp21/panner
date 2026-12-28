# Spike: can Live listen to every track at once?

Status: **built, never opened in Max or Live.** Throwaway: delete this folder once the answers are written down. Nothing here becomes product code.

The question: is listening to about 80 tracks and returns too much for the computer?

## What it changes
Set up fills in the device's own input menus (`routing_type` and `routing_channel`, on this device only). That was agreed on 2026-12-28 for this test. It never touches tracks, pans, faders or other devices, and it is silent. It may add Undo steps, so use it in a copy of a set.

## What we expect, written before running it

| # | We expect | How sure | If it is wrong |
|---|---|---|---|
| 1 | The device opens and says "Ready" | Guess | Send a screenshot |
| 2 | One Set up press fills in every input at Post FX, on every copy | The Live calls are documented; the names are a guess | Fill in the menus by hand |
| 3 | The analysis adds at most 10 points to Live's CPU meter | **Guess.** The limit is a proposal too | Fewer rows, or a slower analysis |
| 4 | No clicks or dropouts while it runs | Guess | Same as 3 |
| 5 | Every track with sound is heard | Guess | Find which kind of track is missing |
| 6 | Sound arrives late by a steady amount, the same every time | Guess | The picture cannot tell reliably which bar a sound belongs to |

## Running it
1. Open your biggest set and use File > Save Live Set As to make a copy. Work in the copy.
2. Add an empty audio track for every 32 tracks and returns, and put `Panner listening test.amxd` on each. Three is enough for 96. Each should say "Ready".
3. Stop playback. Press **Set up** on one of them. The others follow.
4. Loop the busiest chorus and press play. Press **Run test** on the same one. It takes about a minute and a half. Listen for clicks.
5. Press **Save report** on each device and send the files. They hold counts and measurements, no track names.

Optional, for lateness: put `click.wav` at the start of a few bars, on tracks whose names start with "click". One plain, one with your slowest plugin. The device shows how late each arrives.

## Files
- `listening-test.js`: the buttons, the inputs and the test.
- `bins.genexpr`: adds up the sound by frequency and pan position.
- `build.py`: packs everything into the device, and makes `click.wav`. Run it after changing either file.
