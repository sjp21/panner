# Pan map: design decisions

Source of truth for this project. Updated 2026-12-26. If a chat summary disagrees with this file, trust this file.

## The problem
The user mixes in Ableton **Live 11 Suite**, often with about 100 tracks. To choose a pan position they have to scroll through every track to see what else is there. They want one view that shows what is happening across the stereo field, and helps them find the best place for a new part.

How they work:
- Pan is always set with the pan slider in Arrangement View. Range is 50L to C to 50R. Live shows whole numbers but keeps finer steps: a slider showing 31L was really at 30.5L. Use the exact value for math, and Live's rounded number on screen.
- They leave about 8 units between full-range sounds.
- They check pan when first recording a track and throughout the project.
- Sets are not well organized. Many tracks keep default names ("76 Audio"). Groups are nested. Some pan and volume is automated.
- Mostly recorded audio, plus live MIDI such as Serum and Kontakt. Heavy saturation and EQ.
- One screen, shared with Live.

## Decided by the user
1. **No instrument categories.** Sounds change role, and labels would be wrong. Only pan, frequency, loudness and time matter.
2. **One tall view** replaces the strip and the map. Think Ableton's Spectrum, spread across the pan field.
   - Left to right: pan. Bottom to top: frequency, 20 Hz to 20 kHz.
   - Horizontal lines and names mark the frequency bands.
   - Color and brightness: loudness only. Frequency does not get its own color.
3. **Brightness is continuous** inside each color. Muted tones, never neon.
4. **No vague verdicts.** "Crowded", "some overlap" and "has room" are gone. They came from placeholder math.
5. **Hover anywhere** for exact information, in a small popover.
6. **One track at a time.** No linked left/right doubles and no mirroring.
7. **Real width counts.** If reverb makes a sound wider than its pan position, the view shows that spread. The user's reverb is mostly on returns, so a return is drawn as a sound of its own (see 14).
8. **Out-of-date data is announced, all or nothing.** One highlighted line names what was added or changed since it was played, such as "Changed since you played it: vocal, synth. Replay to update." A second fixed line says "Played 20 min ago. Plugin knob and automation changes since then may not show." A third appears after a pan, fader, send or on/off change by hand to anything that feeds a return: "Reverb is from before your last change. Replay to update." (Both decided 2026-12-26.) No spot or track is grayed out. The picture is not dimmed, because brightness means loudness. (Replaces graying, 2026-12-25.)
9. **Time:** while playing, show the current moment, smoothed over about one second. Single hits are much louder than a bar's average, so unsmoothed they would run off the top of the scale (`studies/moving_picture.py`). When stopped, show the average of the selected section.
10. **The selected track's outline means one thing:** inside the line is where that track can be heard. Dry and mono is a thin shape at its pan position; wide reverb is a broad one. Loudness comes from color only. The line starts at 22 dB below the track's own loudest spot, to be judged on a real chorus (2026-12-26). Reverb on a return is included only after 14; until then the outline shows the track alone and says so.
11. **Hover shows only what is there and how loud it is.** Clicking shows all the details.
12. **It must look good and read at a glance.** The user likes the structure: the layout, moving around it, and what it shows. They do not like how any version looks. On 2026-12-26: "the colors and graphics are super ugly and look like a software from the early 90s." Changing colors three times did not fix it.
13. **Keep it simple.** The user likes how simple the design is. Do not add controls without a reason.
14. **Solo teaches the tool a track's return reverb.** Solo the track and play the section once; what the returns play is that track's reverb. This never replaces the return's normal sound in the picture. Confirmed in Live on 2026-12-25: with a track soloed and its sends off, the reverb return went quiet. Tested with post-fader sends only.
15. **Only full bars count.** A bar counts once it has played all the way through. The moving picture during playback still shows everything.
16. **Nothing is remembered after the set is closed.** Play the song through once after reopening.
17. **Sections are Whole song and Loop.** Locators are left out of the first version: none of the user's sets has one. Loop follows the loop brace even when looping is off. Whole song ends where the last clip ends.
18. **The tool has its own floating window.** It stays open and ignores its own track, so "selected track" means the last other track selected in Live.
19. **Plugin knobs are not watched in the first version.** The tool watches the mixer (pan, volume, sends, on/off, solo) and clip edits. After changing a plugin, replay. The same goes for redrawn automation: a known limit, with the "played" line as the only hint (2026-12-26).
20. **While a pan is moving,** that track's color drops out and only its outline moves. Everything else stays, and zero dB holds still until the slider has been still for one second. A slider moved by its automation is not a drag. While a fader moves, zero dB holds still too, but the track keeps its color. On and off by hand update zero dB at once; when automation does it, zero dB holds. A return, and a group with everything in it, work the same way as a track (2026-12-26).
21. **Accuracy in the first version:** no track is counted twice, the fader curve is measured, the lows are resolved properly, and wide or flipped sounds do not pile up in the center. Layered copies of the same sound on different tracks are a known limit.
22. **Effects on groups are heard.** Each group is listened to after its effects and compared with what its tracks add up to. The difference is applied to the tracks inside. Turning down is always applied in full. Turning up is applied only where the tracks have real sound, and never by more than 12 dB. Real sound means within 40 dB of the loudest row of the group's tracks added together. Both numbers are first guesses, used in `studies/group_effects.py`. What is left over, such as new frequencies from saturation, is drawn as the group's own sound, spread left to right the way the group itself was heard at that frequency. For a group inside a group, only tracks count as real sound, not the inner group's own (both 2026-12-26). Confirmed in Live: a group can be heard after its effects and before its fader.
23. **The lows use a long window** (341 ms, below 250 Hz) and the rest a short one (85 ms). All 60 rows stay.
24. **Wide sounds are spread, not stacked in the center.** Where left and right do not agree, that part is spread evenly around where it is heard, as far as there is room. Nothing is sent to the far edges just for being wide (2026-12-26). Of the 33 positions, 50L and 50R each get two thirds of what every other position gets, because they stand for two of the 101 places that are drawn, and the others for about three. Otherwise wide sound is about 2.5 dB too bright at 50L and 50R, as a real chorus showed (2026-12-26, chosen by the user). The two thirds belong to the listening step, which is not built yet.
25. **Only the clicked clip is watched** for trims, gain and fades. Clips added, moved or removed are noticed on every track. Confirmed in Live for single clips; edits to several clips at once may be missed.

26. **The tool only reads, except when the user presses Set up.** Set up may fill in the tool's own inputs (2026-12-28). Apart from that, the tool never changes the set, the sound or the undo history: the user pans in Live and the tool follows. This is permanent, not only for the first version. No automation touched.
27. **What is selected:** a track or return shows its own outline, a group shows its tracks combined, and the Master or the tool's own track keeps the previous selection.
28. **TypeScript,** in three parts: `live`, `core` and `view`. See "Where each part runs".
29. **Gaps between positions are filled only where both neighbors have sound** (2026-12-26). Sound is kept at 33 positions and drawn at 101. The amount two neighbors share is spread evenly between them. A dry sound stays one thin line, and no energy is added. At 50L and 50R, two thirds count as a full share (24). The empty stripes go. Some unevenness stays: up to 1.3 dB, because some gaps are three places wide and others four. On a real chorus, 50L and 50R came within 0.4 dB of the places next to them.
30. **LUFS is worked out from the 60 rows** (2026-12-26). Within 1 dB is the promise. On six made-up steady sounds it was within 0.05 dB (`studies/loudness_from_rows.py`); real music is untested.
31. **The look comes last and is redesigned from scratch** (2026-12-26). A plain, unstyled view comes first, so the information can be judged without the graphics. Nothing outside `view` may depend on how things are drawn: `INTERFACE.md`, "Keeping the look replaceable". Decisions 2 and 3, and "Colors" below, hold until then. A new look may propose changing them, and the user decides.

How this feels to use: `WALKTHROUGHS.md`. What passes between the parts: `INTERFACE.md`.

## What counts as heard
Every track, return and group has one of three states in every bar: **not heard**, **heard**, or **edited since heard**. This table replaces a formal model. In code it becomes one discriminated union, and property-based tests run random orders of play, edit and solo against it.

| What happens | Not heard | Heard | Edited since heard |
|---|---|---|---|
| The bar plays all the way through, and the take is good | Heard | Heard, new data | Heard, new data |
| Only part of the bar plays, or the take is not good | Same | Same | Same |
| The track is edited in this bar | Same | Edited since heard | Same |
| Its pan or fader moves | Same | Same, math updates it | Same, math updates it |
| Turned on or off, soloed, renamed or reordered | Same | Same | Same |
| Deleted, or the set closes | Gone | Gone | Gone |

**A good take** needs all of these, from the first beat of the bar to the last: playback never stops or jumps (reaching the last tenth of a second of the bar is enough), the source is not off by hand, nothing is soloed, and the source is not edited. Where its automation has it off, it is silent, and that counts as heard, like a part that rests (2026-12-28). A group's take also needs a good take of everything in it that was on for any of the bar, from the same playback, and nothing in it moved by hand, edited or taken out during the bar.

**An edit** is a value that really changed; Live often repeats values that did not. The exception is a clip's edges being repeated with no change, which is the only sign of a new fade, so that counts too. An edit covers the bars the clip touches, before and after the change. Adding or removing a device covers every bar, and so does moving a track into or out of a group. Changing the tempo or time signature is an edit to everything in every bar (2026-12-26). Switching a device off, or turning its knobs, is not noticed.

**The "changed" line** lists every track, return or group that is on and has, in the chosen section, a bar that was edited since heard, or a bar not heard that other tracks have been heard in. Editing a track does not list its returns: a replay hears everything at once, so they are refreshed together. A group is also listed when something in it was heard anew but the group was not heard with it, and when a track that was heard in it is deleted or taken out (2026-12-26). Automation can also put a bar out of date (2026-12-28): when a pan, fader or on/off switch was held by hand while the bar was heard, and its automation is turned back on; and when automation had something off in the bar, and it is turned on by hand. If it is the slider of a group, the group is listed, not everything in it.

**The "played" line** goes by the oldest bar in the picture. A group's bars count too.

**The reverb line** shows when a return in the picture was heard before one of these: a pan, fader, send or on/off change in what feeds it; something that feeds it being deleted, or moved into or out of a group; or something new being heard, from a track or its group, while the return was off. A solo never changes it. A move by automation does not count, because it is the same at every replay. Taking a slider, switch or send over from its automation does, and so does turning that automation back on (2026-12-28).

**One track's reverb, learned by solo** is kept apart, and is either **not learned** or **learned** in each bar:

| What happens | Not learned | Learned |
|---|---|---|
| The bar plays all the way through with only this track soloed | Learned | Learned, new data |
| Anything else is soloed too, the solo starts or ends partway through the bar, or the track or a return on the way is off by hand for any of it | Same | Same |
| Automation has the track or a return off for some or all of the bar | Learned, with silence where it was off | Learned, new data |
| The track is edited, its send is changed by hand, a device is added to or removed from the return, the track moves into or out of a group, or a return on the way is added or deleted | Same | Not learned |
| The track's fader is at `-inf` for any of the soloed bar | Same | Same |
| The track's fader moves | Same | Same, math turns the reverb up or down by as many dB |
| The track's pan moves, or its automation moves its fader or its send | Same | Same |
| A pan, fader or on/off switch of the track, its groups, the return or a return on the way was held by hand in the solo, and its automation is turned back on | Same | Not used while that automation is on. A section with such a bar says "not included" |
| A send is taken over from its automation, or that automation is turned back on | Same | Not learned |
| Deleted, or the set closes | Gone | Gone |

The rows about faders and automation are from 2026-12-28. The fader of a group is not followed: the tool cannot tell whether a send is the track's own or the group's. A Pre send does not follow the track's fader, so its reverb would be wrong after a move. The fader of a return on the way is not followed either: a delay that hears the track through the reverb stays as loud in the outline when the reverb is turned down or off by hand.

## Bands
Blend of Sound on Sound and iZotope. Sources disagree on the edges.

| Band | Range |
|---|---|
| Sub | 20-60 Hz |
| Bass | 60-150 Hz |
| Low mids | 150-500 Hz |
| Mids | 500 Hz-2 kHz |
| Presence | 2-5 kHz |
| Highs | 5-10 kHz |
| Air | 10-20 kHz |

## Scaling
- Frequency axis: logarithmic. 60 rows, each 1/6 octave.
- Loudness: energy per 1/6-octave row, in dB. **Do not add a 3 dB per octave tilt.** Octave-based rows already flatten pink noise (checked numerically), so a tilt would count it twice.
- Zero is the loudest spot in any single bar heard so far, in the whole song and not just the current section, so sections can be compared. A bar past the end of the song no longer counts, unless the section shows it: after the end is trimmed it can never be replayed. An average can still pass it by a little, when loud sounds that never met in one bar share a spot.
- Brightness rises by even perceived steps per dB, and never drops as level rises. The brightest green meets the dimmest gold.
- The popover shows measured dB, counted down from the loudest spot like the color key. It will not exactly match Spectrum, which measures different-sized slices.

## Colors
Cutoffs are our proposal, not published values. Tune them on a real set. The first proposal (15/30/48) turned 72% of the mockup's dense chorus red.

| Color | Below the loudest spot |
|---|---|
| Dark | more than 30 dB |
| Deep green | 30 to 15 dB |
| Muted gold | 15 to 6 dB |
| Orange to soft red | 6 to 0 dB |

These colors are being reconsidered (decision 12), so do not build a look yet. Interpolate in OKLCH between these anchors `[dB, L, C, h]`:
`[-42,.215,.004,200] [-30,.25,.02,165] [-16.5,.43,.075,152] [-13.5,.46,.085,112] [-7,.585,.115,86] [-5,.60,.135,55] [0,.68,.185,28]`

The view keeps its dark background in light and dark themes. "Nothing heard yet" must never look like silence.

## Popover
Hover: what is there and how loud. Click: everything below.

- This spot: pan, frequency, band, dB
- The three loudest tracks here
- Selected track: how wide it spreads (the middle 80% of its energy), and LUFS: the section's average when stopped, the last 3 seconds while playing

Left out on purpose: true peak, integrated LUFS, loudness range.

## How the mockup interprets this
The mockup in `index.html` is behind the decisions above. It still shows gray stripes and made-up sections such as Verse and Chorus. Trust this file.
- The outline sits 22 dB below the selected track's own loudest spot. That is a drawing choice, not a prediction of what can be heard under the other tracks. It is dashed when the track is not playing in that section.
- The spread in the details panel is the middle 80% of the track's energy.
- LUFS is the section average when stopped, and the last 3 seconds while playing.
- The nearby list covers 4 pan units either side.

## Data in the real tool
- Keep, while the set is open, each track by bar and by 1/6-octave row: its level, its position, and **how far it spreads**. Measure spread from moment to moment, before averaging over the bar. One averaged left level and one averaged right level are not enough: they give a single position and lose the reverb width. (Corrected 2026-12-25; found by the guardrails session and checked with `studies/reverb_spread.py`.) Format: `INTERFACE.md`. Evidence: `INVARIANTS.md`.
- A section has to be played once before its data exists. Every playback refreshes it.
- Pan and fader changes apply at once, by math, because the audio is captured before the mixer.
- Live can report clip changes and added devices. Changes inside any device are not watched (decision 19).
- Position and spread are estimated from left/right level per time-frequency cell. In simulation a dry source at 35R read 35R, and with moderate reverb 80% of its energy spanned about 17R to 41R.
- Analyzing only the master fails: doubles at 35L and 35R read as center.

## Getting audio out of Live 11
1. **Post FX listener (chosen; it works in the user's set).** One or a few Max for Live devices tap other tracks at Post FX. Live 11's manual confirms the tap is after devices and before the mixer. Max 8's `plugin~` allows 64 channels, so 32 stereo sources per device. Not tested in Live beyond 16.
   Tested by the user on 2026-12-25 in a copy of a real set (79 tracks, 3 returns), with an existing 16-input device:
   - One device heard 16 sources at once, returns included. CPU was 51-53% with or without it. **The cost of analyzing the sound is not tested yet**, nor is 32 tracks per device.
   - Switching an input clicks during playback and adds undo steps. **So inputs are set once and never switched.**
   - A track that is off sends nothing. That silence must not be recorded as heard, unless its automation turned it off.
   - Inputs survive saving and reopening the set.
   - **Pan curve measured:** with `a = (pan + 50) / 100 * 90 degrees`, left gain is `1.414 * cos(a)` and right gain is `1.414 * sin(a)`. No change at center, +3 dB at the far side. Two separate analyses of the export agree within 0.001 dB. Group pan and group fader follow the same curve, one after the other, within 0.001 dB. The fader is measured too: `LIVE_CHECKLIST.md`. Split Stereo Pan is not tested.
2. **Senders (fallback).** A small device on each track sends band levels to the main one. Proven pattern, more upkeep.
3. **Link Audio (later).** One stream per track, but needs Live 12.4 or later. Not needed now.

Reverb on returns is heard by listening to the returns themselves (decision 14). Effects on groups happen after each track's tap, so groups are listened to as well (decision 22). Group pan and group volume also shift a track's result.

## Where each part runs
Live 11.3.43 carries Max 8.5.8. That decides what can run where.

| Part | Runs in | Why |
|---|---|---|
| Listening: sound into energy by frequency and position | Max's own audio objects, in the device | Max's scripting runs at low priority and is not fit for audio. The lows can run at one eighth of the rate with `poly~ down 8` |
| `live`: reads tracks, sliders, clips and playback | Max's `js` object | The only script with direct access to Live. It runs JavaScript 1.8.5, about ES5, so TypeScript is converted down for it. Keep it small |
| `core`: all the math | The same browser panel as `view` | Plain math, testable without Live |
| `view`: the picture | Max's browser panel, `jweb` | A Chrome from about 2021 (between 90 and 96, not confirmed). Use plain 2D canvas: one user reported WebGL failing inside Live's device chain |

- `jweb` is a separate process. Messages to it arrive later and in plain numbers and text, so `core` checks them on arrival.
- **Not Node for Max.** Live 11's version is Node 16, out of support since 2023, and nothing here needs it.
- **If listening is too heavy,** the fallback is a custom audio object in C++. The math and picture would stay.
- `LiveAPI` cannot be used until Max says the device is ready (`live.thisdevice`). Each thing followed costs about 2 ms to set up, so follow few things.
- A working way to pack a script into a single `.amxd` file is in the git history: `git log --all -- spikes/lom/build.py`.

## Helping choose a spot
- 8 units apart gives roughly 6 dB of relief from masking, with a ceiling near 8 dB (MixViz formula, from speech tests). 4 units gives about 4 dB.
- If the tool ever suggests spots (see "Open questions"), it must also show when no spot is good enough and EQ is needed. It must not promise that a good spot exists.
- Sound on Sound: keep content below about 120-150 Hz centered. Empty low end at the sides is not useful space.

## How we will check it
1. Known sounds: a bass tone at 31L lights only the low end at 31L. Dry versus wide reverb shows the difference in width.
2. Compare single tracks with Spectrum.
3. Sound on Sound's sweep test: sweep a new part left to right and leave it where it sounds loudest. The picture should show the most room in the same places.

## Open questions
- **The look.** The user turned down all three looks in the mockup, Heatmap, Sounds and Columns, on 2026-12-26. Do not pick one or build on them. When it is time: start from screenshots of things whose look the user likes, use a real song, and agree on one still image before building it.
- Final color cutoffs, on a real set.
- Whether the outline's 22 dB looks right on a real chorus.
- Reverb fills gaps with green, so quiet spots are hard to see in a dense chorus.
- Brightness steps are flatter below -30 dB than above it, because of the color anchors.
- Whether to suggest spots at all, now that the placeholder suggestions are gone. Needs a real basis (partial loudness with spatial release, as in MixViz) and the user's agreement.
- Whether to mark that lows belong in the center.
- Name.

## Order of work
1. Updated mockup, with made-up data. Done. The user likes its structure, not its look.
2. Two tests in Live. Done. Results: `LIVE_CHECKLIST.md`.
3. A throwaway spike in Live showed what Live really reports. Done, and the design is corrected from it.
4. The user signed off `WALKTHROUGHS.md`. The skeleton and `core` are built, and one real chorus was tried. **Next: the Post FX test device.** What it is, and everything after it, is in `GUARDRAILS.md`, "Order".
