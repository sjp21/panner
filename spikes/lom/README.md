# Spike: what does Live actually report?

Status: **not run yet.** Throwaway. Delete this folder once the answers are in `LIVE_CHECKLIST.md`. Nothing here becomes product code.

The device only reads. It never changes the set. It logs **TOLD** when Live announces a change, and **FOUND** when a change was only noticed by looking, about twice a second.

## What the design assumes, written before running it
"Documented" is what Max 8's own reference says.

| # | The design assumes | Documented | If it is wrong |
|---|---|---|---|
| 1 | Live tells us when a locator is added, removed, renamed or moved | Yes, all four | Look for changes on a timer |
| 2 | A locator keeps its identity when renamed or moved | Not stated | The chosen section could jump; match by position instead |
| 3 | The loop brace can be read and watched with Loop off | Not stated for "off" | Loop is grayed out when Loop is off |
| 4 | We are told which track is selected, including groups, returns and the Master | Yes | Pick the track in the tool instead |
| 5 | Each track has one send per return, in return order, and we are told when it changes | Yes, except the order | "Which returns does this track feed" becomes a guess |
| 6 | Groups have sends too, and they feed returns | Not stated | Some reverb would never be marked as changed |
| 7 | We can read the exact pan, not the rounded one | Not stated | Positions are up to half a unit off |
| 8 | We can tell when a pan drag ends | **No** such message | The tool waits until the slider has been still for a moment |
| 9 | We are told when a clip moves or is trimmed | **Only its right edge.** Its start can be read but not watched | Look for changes on a timer |
| 10 | We are told when a clip gets a new fade | **Fades are not mentioned at all** | Edits we can never see. The picture would look up to date when it is not |
| 11 | We are told when a device is added, switched off or tweaked | Yes, for controls a plugin shows to Live | Other tweaks stay invisible |
| 12 | We are told about track on/off and solo | Yes | Cannot tell real silence from an off track |
| 13 | We are told when a track moves in or out of a group | **No.** Can be read but not watched | Look for changes on a timer |
| 14 | Playback position arrives often enough to know a bar played in full, and shows jumps | Watchable; how often is not stated | A bar could count when it was only partly heard |

## Running it
Use a small new set, not a real song. The log contains track and locator names.

1. New set. Put `live-tests/pan-test.wav` on two audio tracks, in Arrangement View. Rename the first track **One**.
2. Select both tracks and group them (Cmd+G). Keep the two returns Live gives you.
3. Drop `lom-spike.amxd` on a **third** audio track. It should say "Ready".
4. Press **Next step** and do what it says. Wait about 2 seconds before pressing Next step again. There are 19 steps.
5. On the last step press **Save log**, name it `lom-log.txt`, and send it.

Steps 1-8 cover locators, loop, selection and sends. The rest cover edits, solo and playback. If a step does not work, skip it and say which.

If it still says "Loading" after a few seconds, stop and send a screenshot.

## Already known to be missing
These are not in Max 8's reference, so the spike cannot answer them:
- Whether a return's sends are **Pre** or **Post**. The design assumes Post, which is what the user's set shows.
- Where time signatures change along the song. Only the current one can be read.
- Edits to automation lines.

## Rehearsed, not proven
The script was run against a fake Live, which caught two faults. It has never run in Max. The device file is packed the same way as Cycling '74's own, but it has never been opened in Live.

## Rebuilding
`python3 build.py`
