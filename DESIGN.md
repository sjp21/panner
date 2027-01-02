# Pan map: design decisions

Source of truth for this project. Updated 2026-12-31. If a chat summary disagrees with this file, trust this file.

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
   - Brightness: loudness only, on one scale for every color. Color: what kind of sound it is. Tracks at one spot, wide tracks and returns each have their own (2026-12-28; it was loudness only). Frequency does not get its own color.
3. **Brightness is continuous** inside each color. **Dark means that nothing is there** (2026-12-28). The user: "if I see a dark column, I'm going to assume that means there's no frequency information in that space ... Otherwise, this plugin has no value."
4. **No vague verdicts.** "Crowded", "some overlap" and "has room" are gone. They came from placeholder math. The tool also never says whether a wide track or reverb leaves a spot free. The user: "i treat it differently i think depending on the sound" (2026-12-28).
5. **Point anywhere** for exact information, in a small card.
6. **One track at a time.** No linked left/right doubles and no mirroring.
7. **Real width counts.** If reverb makes a sound wider than its pan position, the view shows that spread. The user's reverb is mostly on returns, so a return is drawn as a sound of its own (see 14).
8. **Out-of-date data is announced, all or nothing.** One highlighted line names what was added or changed since it was played, such as "Changed since you played it: vocal, synth. Replay to update." A second fixed line says "Played 20 min ago. Plugin knob and automation changes since then may not show." A third appears after a pan, fader, send or on/off change by hand to anything that feeds a return: "Reverb is from before your last change. Replay to update." (Both decided 2026-12-26.) No spot or track is grayed out. The picture is not dimmed, because brightness means loudness. (Replaces graying, 2026-12-25.)
9. **Time:** while playing, show the current moment, smoothed over about one second. Single hits are much louder than a bar's average, so unsmoothed they would run off the top of the scale (`studies/moving_picture.py`). When stopped, each spot shows its loudest bar of the selected section, not the average (2026-12-28). See "Scaling".
10. **The selected track's outline means one thing:** inside the line is where the picture draws that track. For a wide sound, how far out it reaches is a rule of ours (24), not a measurement. Dry and mono is a thin shape at its pan position; wide reverb is a broad one. Loudness comes from brightness only. **It goes around everything the track puts in the picture, in every color** (2026-12-29). The user: "when the track is selected, that whole range (all colors) must be accurately outlined". So it is drawn where the level of the track by itself reaches the same line as the picture: 45 dB below the loudest spot. That level is worked out as in "The look", "Level at a spot". It was 22 dB below the track's own loudest spot, which left out most of a wide track (`GAPS.md`, "What the outline left out"). Reverb on a return is included only after 14; until then the outline shows the track alone and says so.
11. **Pointing shows what is there, by name, and how loud it is.** Clicking keeps the card and adds the details of the selected track (2026-12-28; names used to need a click).
12. **It must look good and read at a glance.** The user likes the structure: the layout, moving around it, and what it shows. They do not like how any version looks. On 2026-12-26: "the colors and graphics are super ugly and look like a software from the early 90s." Changing colors three times did not fix it. The look picked on 2026-12-28 did: see "The look".
13. **Keep it simple.** The user likes how simple the design is. Do not add controls without a reason.
14. **Solo teaches the tool a track's return reverb.** Solo the track and play the section once; what the returns play is that track's reverb. This never replaces the return's normal sound in the full mix (see 33 for what the picture shows meanwhile). Confirmed in Live on 2026-12-25: with a track soloed and its sends off, the reverb return went quiet. Tested with post-fader sends only.
15. **Only full bars count.** A bar counts once it has played all the way through. The moving picture during playback still shows everything.
16. **Nothing is remembered after the set is closed.** Play the song through once after reopening. Live gives each track an ID, but [does not save it](https://docs.cycling74.com/legacy/max8/vignettes/live_api_overview), and the tool cannot know what changed while it was away.
17. **Sections are Whole song and Loop.** Locators are left out of the first version: none of the user's sets has one. Loop follows the loop brace even when looping is off. Whole song ends where the last clip ends.
18. **The tool has its own floating window.** It stays open and ignores its own track, so "selected track" means the last other track selected in Live.
19. **Plugin knobs are not watched in the first version.** The tool watches the mixer (pan, volume, sends, on/off, solo) and clip edits. After changing a plugin, replay. The same goes for redrawn automation: a known limit, with the "played" line as the only hint (2026-12-26).
20. **While a pan is moving,** that track's color drops out and only its outline moves. Everything else stays, and zero dB holds still until the slider has been still for one second. A slider moved by its automation is not a drag. While a fader moves, zero dB holds still too, but the track keeps its color. On and off by hand update zero dB at once; when automation does it, zero dB holds. A return, and a group with everything in it, work the same way as a track (2026-12-26).
21. **Accuracy in the first version:** no track is counted twice, the fader curve is measured, the lows are resolved properly, and wide or flipped sounds do not pile up in the center. Layered copies of the same sound on different tracks are a known limit.
22. **Effects on groups are heard.** Each group is listened to after its effects and compared with what its tracks add up to. The difference is applied to the tracks inside. Turning down is always applied in full. Turning up is applied only where the tracks have real sound, and never by more than 12 dB. While the song plays, this is worked out for each piece that everything in the group was heard in (2026-12-31). Real sound means one of two things (2026-12-28; the second is not built yet: `INTERFACE.md`, "Agreed on 2026-12-28 and 29"): the tracks are within 40 dB of the loudest row of the group's tracks added together, or what is heard from the group is no more than 12 dB above what its tracks put in, however quiet they are. An EQ lifts quiet air by a few dB and is then drawn as the tracks. Saturation lifts what was hardly there by far more, and stays the group's own. Both numbers are first guesses, used in `studies/group_effects.py`. What is left over, such as new frequencies from saturation, is drawn as the group's own sound, spread left to right the way the group itself was heard at that frequency. For a group inside a group, only tracks count as real sound, not the inner group's own (both 2026-12-26). Confirmed in Live: a group can be heard after its effects and before its fader.
23. **The lows use a long window** (341 ms, below 250 Hz) and the rest a short one (85 ms). All 60 rows stay.
24. **Wide sounds are spread, not stacked in the center.** Where left and right do not agree, that part is spread evenly around where it is heard, as far as there is room. Nothing is sent to the far edges just for being wide (2026-12-26). **How far left and right agree is judged over about a quarter of a second,** not in a single moment (2026-12-29, not built yet). Two unrelated sides agree by chance half the time, and that half used to land in the middle as a sound that is not there. Of the 33 positions, 50L and 50R each get two thirds of what every other position gets, because they stand for two of the 101 places that are drawn, and the others for about three. Otherwise wide sound is about 2.5 dB too bright at 50L and 50R, as a real chorus showed (2026-12-26, chosen by the user). The two thirds belong to the listening step, which is not built yet.
25. **Only the clicked clip is watched** for trims, gain and fades. Clips added, moved or removed are noticed on every track. Confirmed in Live for single clips; edits to several clips at once may be missed.

26. **The tool only reads, except when the user presses Set up.** Set up may fill in the tool's own inputs (2026-12-28; by hand that would be about 80 inputs in a big set, with up to two menus each). Apart from that, the tool never changes the set, the sound or the undo history: the user pans in Live and the tool follows. This is permanent, not only for the first version. No automation touched.
27. **What is selected:** a track or return shows its own outline, a group shows its tracks combined, and the Master or the tool's own track keeps the previous selection.
28. **TypeScript,** in three parts: `live`, `core` and `view`. See "Where each part runs".
29. **Gaps between positions are filled only where both neighbors have sound** (2026-12-26). Sound is kept at 33 positions and drawn at 101. The amount two neighbors share is spread evenly between them. A dry sound stays one thin line, and no energy is added. At 50L and 50R, two thirds count as a full share (24). The empty stripes go. Some unevenness stays: up to 1.3 dB, because some gaps are three places wide and others four. On a real chorus, 50L and 50R came within 0.4 dB of the places next to them.
30. **LUFS is worked out from the 60 rows** (2026-12-26). Within 1 dB is the promise. On six made-up steady sounds it was within 0.05 dB (`studies/loudness_from_rows.py`); real music is untested.
31. **The look is picked** (2026-12-28): the landscape in "The look" below, which replaces the green to orange colors. The user on it: "I like this a lot." It was drawn and checked on a real chorus before any of it was built. Nothing outside `view` may depend on how things are drawn: `INTERFACE.md`, "Keeping the look replaceable".
32. **A line slides across the pan places** and counts, band by band, what stands at that place (2026-12-28). It only reads: moving it changes nothing in Live.
33. **While something is soloed, the picture shows only what is soloed** (2026-12-31; it used to ignore solo). The user: "if I solo a track and play a few bars, I want to just see that track on the image", and "for every track and everything that's displayed on the image, it should represent what the user is hearing". It is what was really played in the solo, not an estimate from the full mix: a group's effects react to the soloed tracks alone, and the returns carry only them. The solo has a memory of its own, which works like that of the full mix but knows only what can be heard in the solo. It is kept until something else is soloed. The full mix never hears any of it, so it comes back as it was. Zero dB stays that of the full mix, unless the solo is louder. What is off but soloed itself is shown, because Live plays it (measured on 2027-01-01). No new control: it follows Live's own solo.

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

**A good take** needs all of these, from the first beat of the bar to the last: playback never stops or jumps (reaching the last tenth of a second of the bar is enough), the source is not off by hand, nothing is soloed, and the source is not edited. For the memory of a solo (decision 33), "nothing is soloed" reads "exactly that is soloed", and everything else here is the same. Where its automation has it off, it is silent, and that counts as heard, like a part that rests (2026-12-28). A group's take also needs a good take of everything in it that was on for any of the bar, from the same playback, and nothing in it moved by hand, edited or taken out during the bar.

**An edit** is a value that really changed; Live often repeats values that did not. The exception is a clip's edges being repeated with no change, which is the only sign of a new fade, so that counts too. An edit covers the bars the clip touches, before and after the change. Adding or removing a device covers every bar, and so does moving a track into or out of a group. Changing the tempo or time signature is an edit to everything in every bar (2026-12-26). Switching a device off, or turning its knobs, is not noticed.

**The "changed" line** lists every track, return or group that is on and has, in the chosen section, a bar that was edited since heard, or a bar not heard that other tracks have been heard in. Editing a track does not list its returns: a replay hears everything at once, so they are refreshed together. A group is also listed when something in it was heard anew but the group was not heard with it, and when a track that was heard in it is deleted or taken out (2026-12-26). Automation can also put a bar out of date (2026-12-28): when a pan, fader or on/off switch was held by hand while the bar was heard, and its automation is turned back on; and when automation had something off in the bar, and it is turned on by hand. If it is the slider of a group, the group is listed, not everything in it.

**A track that takes in others** and plays them again, such as an armed track with the Master as its input, is part of the mix, so it is heard and shown like any other (measured in Live, 2027-01-01). What is remembered of it is made of the others. So it counts as edited as soon as something that may be in it changes: its slider, switch or send, an edit, or its place in the list, and for the Master as its input also the Master's effects, fader and pan. For one track as its input, that is only that track and what feeds it. The same goes for a change of its input, its monitor or its arm button. While the song is stopped, dark is then "Not known", the card names the track, and a spot that only it lights up, or a return or group that it played into, is "Not known" too. What its own switch does is known, and what automation does is the same at every replay.

**The "played" line** goes by the oldest bar in the picture. A group's bars count too.

**The reverb line** shows when a return in the picture was heard before one of these: a pan, fader, send or on/off change in what feeds it; something that feeds it being deleted, or moved into or out of a group; or something new being heard, from a track or its group, while the return was off. A solo never changes it for the full mix. While something is soloed, the lines are about what was heard in the solo. While a return is soloed, an edit to something that feeds it counts here too, because that track is not in the picture and the other line does not name it (2026-12-31). A move by automation does not count, because it is the same at every replay. Taking a slider, switch or send over from its automation does, and so does turning that automation back on (2026-12-28).

**A group that is turned off by hand** also takes the reverb of its tracks out of the picture, in each bar where nothing else played into that return. Where something did, the reverb stays, and a spot that only it takes is "Not known". The reverb line shows in both cases. Turning off one track, in a group or not, still leaves its reverb until a replay (2027-01-01).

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
- Zero is the loudest spot in any single bar heard so far, in the whole song and not just the current section, so sections can be compared. While the song is stopped, the picture shows each spot's loudest bar, so it passes zero only where sounds close together add up ("Level at a spot"), and after a fader is turned up, until zero catches up. A bar past the end of the song no longer counts, unless the section shows it: after the end is trimmed it can never be replayed. The moving picture can: single hits are louder than a bar.
- **What is out of date still sets zero, but nothing is called open because of it** (2027-01-02). An edit may not change the picture (`WALKTHROUGHS.md`, 4), and a solo stays on the scale of the mix (12), so an edited bar sets zero until it is heard again. But in Live, a mix once looked nearly black and dark was called open, because of bars that were 60 dB too loud and had been mended since. So there is a second zero, which is never drawn: the loudest spot of the bars that still hold. The real zero can't be lower than that, whatever the others are like when they are played again. A dark spot is open only if it is dark next to both. In between it is "Not known", and the card says that the loudest part was changed and has to be played again. The color key says "Not known" as soon as there is one such spot. A bar of a track no longer holds once it was edited, and neither do the returns and groups it played into, from that bar on. The same goes for a return or group after a change to what feeds it. A change of tempo or a lost input says nothing about loudness, so those bars hold.
- **If something sounds and all of it is more than 45 dB below the lower of those two zeros, dark is "Not known"** and not open: nothing in the picture would show that the song plays. Not in a solo, where that is normal for a quiet track. An accident that leaves something in sight still sets zero until its bar is heard again (`GAPS.md`, "A loud accident").
- **Why the loudest bar and not the average** (2026-12-28). In an average, a sound that plays briefly fades out, and the longer the section, the more it fades: one bar in a hundred loses 20 dB. That would break "dark means nothing is there". On a real chorus of 6 bars, the average left 1,524 of 6,060 spots dark, and 738 of those sounded on some beat, up to 32 dB below the loudest spot. With the loudest bar, 1,158 are dark, and none of those got louder than 39 dB below the loudest spot on any beat. One beat out of four can never lose more than 6 dB. Shorter hits than a beat were not measured: a sixteenth can lose 12. Typical spots read 3 to 4 dB brighter than the average.
- Going by the loudest beat would lose less, but `core` keeps whole bars, and it would have to keep four times as much.
- **Level at a spot:** add up everything within 4 units on either side, bar by bar, and take the loudest bar. Brightness, the card, "Open" and the outline all use this one number, for everything together or for one sound alone. 4 units, because a track is drawn 8 wide. `core` does the adding up, bar by bar: once each spot has its own loudest bar, neighbors can no longer be added. At the far left and right there is nothing past the end to add. It can come out slightly above zero dB, 0.6 at most on the songs so far.
- **Each spot has its own loudest bar.** Two spots of the same sound may use different bars. Never pick one bar for a whole track.
- One sound's loudest bar can be another bar than the spot's. So those levels need not add up: on that chorus their sum was typically 0.4 dB louder than the spot itself, and 4.5 dB at most.
- LUFS and spread stay averages of the section.
- Brightness rises with level and never drops. It is the same for all three kinds of sound.
- The card shows measured dB, counted down from the loudest spot like the color key. It will not exactly match Spectrum, which measures different-sized slices.

## The look
Picked by the user on 2026-12-28, as "version 3" of a landscape drawing. `look.jpg` shows it with made-up sounds, while pointing. Its outline is from before the rule of 2026-12-29 and is a little too small. The counts beside the line show only when nothing is pointed at. The drawing's own code and checks are kept outside the repo, because its pictures have real track names in them. It is a drawing to build towards, not code to copy.

**The land**
- The picture is low, rough ground seen from the front, made of thin upright pins. Pan runs left to right and stands upright: no tilt. The texture never moves unless the sound does.
- Open ground is flat. Where something sounds, the ground rises a little. **It must stay low, and it may never hide a spot.** An earlier version was twice as tall and moved sounds up the screen by as much as a whole band.
- A track that sits at one place is drawn 8 units wide, whatever its level. That is the space the user leaves between full-range sounds. Wide sound is drawn as wide as it is.
- Height rises with loudness but is only for shape. Loudness is read from brightness.
- The ground reaches at most about a tenth of the picture's height. The background is `#03030b`, and pale text is `#f4f2dc`. The font is Mona Sans, with the system font as a fallback.

**Color.** One brightness scale for all three. In OKLCH, `[dB, L]`: `[-62,.115] [-46,.135] [-44,.27] [-36,.34] [-26,.46] [-16,.63] [-7,.82] [0,.97]`. Each kind of sound has its own strength and hue at those steps, `[C, h]`:

| Kind | Looks | `[C, h]` at each step |
|---|---|---|
| Tracks at one spot | Night blue, sea blue, cyan, pale gold | `[.025,275] [.025,275] [.085,265] [.105,260] [.12,244] [.12,220] [.095,192] [.06,108]` |
| Wide tracks | Purple to pale pink | `[.025,285] [.025,285] [.1,300] [.125,305] [.16,311] [.16,316] [.1,322] [.045,330]` |
| Returns: reverb and delay | Gray | `[.02,282] [.02,282] [.03,282] [.034,282] [.034,282] [.032,282] [.028,282] [.018,282]` |

- Brightness goes by everything at a spot added up ("Level at a spot"), from `Picture.at`. The sounds one by one only decide the color: each has its own loudest bar, so together they come out too bright. Where kinds meet, the color is a mix by how much of each is there.
- More than 45 dB below the loudest spot is open, and close to the background. **Where open ends, brightness takes a clear step,** within 2 dB. Without it, three of twenty questions about a real song were answered wrong, all because quiet but used ground (33 to 44 dB down) was read as open (2027-01-01).
- Light and shade give the ground its shape, by less than 6 dB is worth. **Shade may never push a spot that sounds down to the brightness of open ground,** averaged over the size of a track. In the drawing, at most 0.1% of the spots over -40 dB looked open. Close to the line it did worse: on the first chorus 1.2% of all the spots with sound looked open, all of them 41 to 45 dB down. `view` has to do better or the user has to accept it.
- **The sides of a sound are rough, half as much as in the look that was picked** (the user, 2027-01-02). The roughness moves the paint sideways, by up to 1 unit of pan, and it was up to 2. With 2, gaps between tracks looked fuller than they are, and a few loud spots at a side looked open. With none, sounds look like columns. Two full tracks at 0 dB now always show a dark gap from 12 units apart, and it was 13 (made-up sounds).
- **Which is a return** comes from Live. All of a return is gray, also where it sits at one spot, such as a delay panned to one side. So blue always means a track (agreed with the user on 2026-12-31). **Which is wide** is worked out from the sound: what sticks out at one place is a track at a spot, and the rest of it is wide. So one track can have both, such as a drum that is narrow in the lows and wide above. In detail: for each row, add up the sound's share at each pan place over that row and the three above and below it, half an octave each way. A row counts in full, and one, two and three rows away for 3/4, 1/2 and 1/4. A place that sticks out by more than 6 dB from what is even over 8 units on either side is where the sound sits. No names or instrument kinds are used. Adding up over all rows at once held on one song and failed on the next, where it called a drum's narrow lows wide (`GAPS.md`). A group's own sound follows the same rule.
- **Where a sound sits is judged close by in time.** When stopped, each bar goes by that bar with the one before and the one after it in the song, added up, if they were heard. They count also outside the section, so choosing a section never changes the answer. A bar past the end of the song counts only if the section shows it, as for zero dB. Each bar is then taken apart with its own answer. While playing, only the current moment counts, smoothed as in decision 9, and what was heard before plays no part. All its bars together were tried first. Then a loud wide chorus made the dry verse of the same track purple: 30% of it, and up to all of it. With a bar and its neighbors that is 0.4% (`GAPS.md`, "Where a sound sits, while it changes"). 6 dB, 8 units, half an octave and one bar on either side stay guesses.
- **A pan that automation moves does not make a track wide** (the user, 2026-12-31). What was heard at each pan in a bar is judged on its own, by the same three bars, as if the sliders had been at that pan in all of them: its own pan and those of its groups. Then it is taken apart with that answer, and the bar is added up again. So a dry track is blue where it is at each moment. When stopped, its whole path is blue, and it counts as one track. A wide sound stays as wide as it is with the sliders still at that pan. What a group's effects add where its tracks are silent goes by the group's sliders only, so it can still look wide while a track in it is swept (`GAPS.md`).

**Around it**
- Band names on the left. Lines across the picture at 60, 150 and 500 Hz, and 2, 5 and 10 kHz, with their values at both ends, and 20 Hz and 20 kHz at the edges. The lines follow the ground, so a sound always sits between the right two.
- The sliding line, with a handle under the picture and a count beside each band. Tracks count when they are on that place, within 4 units, and within 10 dB of the loudest one there.
- The selected track has an orange outline and its name on a tag. The outline includes its blue, its purple, and its gray once a solo has taught it (decision 10). It can be in several pieces, where the track drops out at some frequencies. A louder track can lie on top, so the color inside the line is not always the selected track's. Orange is used for nothing else, so the highlighted "changed" line is a pale pink.
- Under the picture: the section choice, the pan and frequency being pointed at in large type, a one-line help text, the fixed lines from decision 8, and the color key.

The view keeps its dark background in light and dark themes. "Nothing heard yet" must never look like silence.

## Popover: the card at the pointer
- Always: pan, frequency, band. Frequency is the middle of its step of 1/6 octave, so a 1,000 Hz tone reads 960 Hz.
- The tracks on this spot, within 4 units, because a track is drawn 8 wide: the three loudest with their levels, and how many more. Then wide tracks, with how far each spreads and its level here. Then returns, on their own lines.
- Without a track: "No track sits here", "Only reverb here", "Faint sounds only" or "Open". "Faint" is when nothing reaches -45 dB alone but everything together does. "Open" is when not even that does, and everything was heard. It says what limits it: "in the 3 bars heard", "right now", "in this solo", "apart from reverb". Otherwise it says "Not known", and why (2027-01-01).
- After a click: how wide the selected track spreads (the middle 80% of its energy), and its LUFS: the section's average when stopped, the last 3 seconds while playing.

Left out on purpose: true peak, integrated LUFS, loudness range.

## The old mockup
`index.html` is behind the decisions above. It still shows gray stripes and made-up sections such as Verse and Chorus. Trust this file. The outline goes by decision 10, and it is no prediction of what can be heard under the other tracks.

## Data in the real tool
- Keep, while the set is open, each track by bar and by 1/6-octave row: its level, its position, and **how far it spreads**. Measure spread from moment to moment, before averaging over the bar. One averaged left level and one averaged right level are not enough: they give a single position and lose the reverb width. (Checked with `studies/reverb_spread.py`.) Format: `INTERFACE.md`. Evidence: `INVARIANTS.md`.
- A section has to be played once before its data exists. Every playback refreshes it.
- Pan and fader changes apply at once, by math, because the audio is captured before the mixer.
- Live can report clip changes and added devices. Changes inside any device are not watched (decision 19).
- Position and spread are estimated from left/right level per time-frequency cell. In simulation a dry source at 35R read 35R, and with moderate reverb 80% of its energy spanned about 17R to 41R.
- Analyzing only the master fails: doubles at 35L and 35R read as center.

## Getting audio out of Live 11
1. **Post FX listener (chosen; it works in the user's set).** One or a few Max for Live devices tap other tracks at Post FX. Live 11's manual confirms the tap is after devices and before the mixer. Max 8's `plugin~` allows 64 channels, so 32 stereo sources per device. Three copies were enough for 81 tracks and returns (`LIVE_CHECKLIST.md`, "Spike: listening to every track at once").
   Tested by the user on 2026-12-25 in a copy of a real set (79 tracks, 3 returns), with an existing 16-input device:
   - One device heard 16 sources at once, returns included. CPU was 51-53% with or without it. Analyzing the sound as well cost 12.5 points in that later test.
   - Switching an input clicks during playback and adds undo steps. **So inputs are set once and never switched.**
   - A track that is off can still be heard at Post FX (2026-12-29, 12 tracks). So the tool goes by the on/off switch and counts such a track as silent. That silence must not be recorded as heard, unless its automation turned it off.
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
- **Does the picture help to place a part?** On a real chorus nothing was dark between 500 Hz and 5 kHz, where most parts go, because wide tracks fill it. On a second song nearly nothing was. 8 to 23% of it had no track at one spot, only purple, and 19 to 25% on a second song. The user finds that useful to see. Nobody has placed a part with it yet.
- Whether the look holds on more songs. It failed on a second one and was corrected (2026-12-28: `GAPS.md`, "What a second song showed"). It held on a third, but not in every made-up mix: `GAPS.md`, "Does it hold for any mix?".
- Whether 45 dB is the right edge for open on other songs and at louder playback. Most dark spots hold something 45 to 55 dB down. On one chorus the user could not hear it (2026-12-29: `GAPS.md`, "Can the dark be heard?").
- Whether a quarter of a second is the right time for judging left and right (decision 24). It is a guess. The cost is small: 0.4 points on Live's CPU meter in the user's test on 2026-12-29, one section, with sound on 33 of 81 inputs.
- What to show when the selected track is silent in the section, or too quiet to be in the picture anywhere. It has no outline then. The name tag could say "too quiet to show". Ask the user.
- Whether the outline of the selected track follows this moment while the song plays. Now it holds still around the loudest bars of the section, as `INTERFACE.md` says, so it also shows where a track sounded that plays nothing at the moment (seen in Live, 2027-01-01). Decision 10 says that inside the line is where the picture draws the track, and while the song plays the picture draws only the moment. Ask the user.
- Whether to suggest spots at all, now that the placeholder suggestions are gone. Needs a real basis (partial loudness with spatial release, as in MixViz) and the user's agreement.
- Whether to mark that lows belong in the center.
- Name.
