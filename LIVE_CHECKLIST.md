# Live checklist

What was tested in Live, and the results. Tests 1 and 2 used no code of ours; the spikes did. The step-by-step instructions of finished tests are in the git history.

**Always work in a copy of your set** (File > Save Live Set As).

## Next in Live
Not run yet, or only in part. What is below passed outside Live, against a pretend one.

### Can the tool sit on the Master?
On a track of its own, the returns and the Master come in one audio buffer late. On the Master, the returns are on time (Results, "Keeping time on the Master"). But there every sound of the song goes through the device. Before that is proposed, an agent has to show in a **copy** of a big set, with a buffer of 512:
1. **The sound stays the same.** Record the Master on a track (Resampling) for eight bars: without the device, with it, and with it switched off. Turn one over and add it to another: nothing may be left above -100 dB. This only counts in a stretch without random effects, so first compare two recordings without the device.
2. **Nothing clicks,** also while you press Set up, save a report, switch the device off and on, and delete it while the song plays.
3. **The song isn't held up.** Live shows a latency of 0 for the device, and the CPU meter shows no more than with the device on a track.
4. **All copies work there.** Three devices on the Master, and Set up ends at "Hears all" with every track, group and return.
5. **The Master itself.** With the Master test device on the Master (in the git history up to ca26854, `tools/master-test`): can it hear the Master after its effects, at the right level, and how late? It already couldn't hear its own track, so this may fail. Then the Master's effects need the tool on a track.

### The listening on a real set
About 30 minutes, in a **copy** of the set that the chorus was exported from, at 48 kHz.
1. Make one audio track with nothing on it. Drag `Panner list.amxd` onto it three times. Wait until the first one shows the number of tracks.
2. Press **Set up** on the first one, while stopped. It takes about half a second for each track. The line about hearing should end at "Hears all".
3. Play the exported chorus once, from a bar before it. Stop. A report holds about 45 bars of a set with 110 tracks, so don't play the whole song first.
4. Press **Save report** on the first one and send it.
5. Look at Live's CPU meter (set to Average) while the busiest part plays: once with the three devices switched on, once with them off (their yellow dots). Write both numbers down.
6. Turn one track off by hand and play four bars. Then turn it on, put a Track Delay of 100 ms on another one, and play four bars. Save a second report.
7. Stop. Record a few seconds on a new track. Click a clip, delete it, and undo. Then click a clip and drag its track up one place. Save a third report. The recording and the deleted clip should show up as edits, the drag should not.
8. Loop one bar and play. Turn a drum in a group off by hand, **in the first quarter of the bar**, and let the loop go round four more times. Turn it on again, solo it, let the loop go round twice, and un-solo it. Stop after another round, and save a fourth report.

The mute has to come in the first quarter. Then the piece with the mute is left out, nothing says that the drum was on, and its group has heard it. In a loop, a mistake there heals one round later, so look at the picture after each message, not at the end.

Passed when 9 in 10 of the tracks, groups and returns within 40 dB of the loudest are within 1 dB of the export and in the right place, nothing clicks, and the report says nothing was read too late. In the fourth report, the track that is off is still there for every quarter of the later rounds, as silence, with `on` false. The messages of that report, sent through `core` on the newest `main`, must give a picture without the drum after every later round, and `Picture.changed` must stop naming the group after the first full round. That is the "Changed" line, which this device doesn't show yet. If it keeps naming the group, the tool isn't sending silence for the drum. The report also has a `solo` line with that track before the first sound measured in the solo, and an empty one after the un-solo.

The report also says two things about speed, for `HANDOFF.md`, "Reporting within the bar":
- **"Work on what was heard":** time divided by sounds should be 2 ms or less. When it is too much, the tool goes over to halves of a bar or whole bars, and its status line says so.
- **"Sent after its piece of the bar ended":** should stay under 800 ms on average, and not grow while the song plays on.
- **The status line** should say nothing of halves, whole bars or pieces left out.

## First, note
- Mac or Windows, and which model
- Live version (from About Live)
- Sample rate and buffer size (Preferences > Audio)

## Results
Run by the user on 2026-12-25, on a Mac, in a copy of a real set with 79 tracks and 3 returns.

### Test 1: listening to many tracks
One copy of Audio Matrix, from Cycling '74's free [Audio Routes](https://maxforlive.com/library/device/5830/audio-routes) pack, with its 16 inputs on different tracks and one return at Post FX, and its grid empty so that it stays silent.

| | Answer | Means |
|---|---|---|
| A | Post FX is there | The main plan works |
| B | Returns, groups and the Master are all listed | No extra devices needed on returns |
| C | All 16 meters move, including the reverb return | One device can listen to 16 sources |
| D | CPU 51-53% with or without the device | Listening alone costs almost nothing. With the analysis: "Spike: listening to every track at once" |
| E | **Clicks** when an input is switched during playback | Never switch while playing |
| F | **Yes**, undo steps back to the previous input | Switching also fills up undo. Set inputs once and leave them |
| G | Meter stops when the track is off | An off track cannot be measured. In a later run 12 such tracks were heard all the same: "Spike: listening to every track at once". The silence of an off track must not be recorded as real, unless its automation turned it off |
| H | Solo does not change the meters. The return's meter stays active | See the follow-up |
| I | All inputs still right after reopening | Live remembers them |

**Follow-up for H:** the user soloed a track whose sends are all at -inf, and the reverb return **went quiet**. So during a solo the return carries only the soloed track, and solo can teach the tool a track's reverb. Tested with post-fader sends only.

In the screenshot, 8 of the other 15 meters were moving. The rest may simply not have been playing at that spot.

Not recorded: Live version, sample rate and buffer size during Test 1.

### Test 2: the pan slider
[`live-tests/pan-test.wav`](live-tests/pan-test.wav) on 7 tracks, one after another, each with its own pan: 4 seconds, a low tone on the left and a higher one on the right. Warp off, clip gain and faders at 0 dB, nothing on the Master. Exported with Normalize off. Export: `live-tests/pan-result.flac`, a lossless copy of the user's 24-bit, 48 kHz file.

**The pan curve is confirmed.** It is an equal-power cosine: no change at center, +3 dB at the far side. With `a = (pan + 50) / 100 * 90 degrees`, left gain is `1.414 * cos(a)` and right gain is `1.414 * sin(a)`. Left and right are not mixed into each other (leak below -99 dB).

**Live rounds the number it shows.** The levels do not fit the whole numbers on the sliders, but fit these quarter steps within 0.0003 dB:

| Shown | 50L | 31L | 10L | C | 10R | 35R | 50R |
|---|---|---|---|---|---|---|---|
| Measured | 49.5L | 30.5L | 10.25L | C | 10.25R | 35.25R | 50R |

The tool must read the exact value from Live, not the number on screen. "50L" at 49.5L still lets the right side through at -39 dB.

Not tested here: Split Stereo Pan. Panning a whole group was tested later, in the combined pass below.

## Spike: what Live reports
Run by the user on 2026-12-25 in Live 11.3.43 with Max 8.5.8, on a small test set. Device: `spikes/lom/`, since deleted; it is in the git history. The 14 assumptions were written down before the run. No errors. The user clicked around between steps, which did not affect the results and exposed the first problem below.

| # | Assumption | Result |
|---|---|---|
| 1 | Told when a locator is added, removed, renamed or moved | **Yes.** A move is reported during the drag |
| 2 | A locator keeps its identity | **Yes,** through rename, move, and delete then undo |
| 3 | Loop brace works with Loop off | **Yes,** both reading it and being told it moved |
| 4 | Told which track is selected | **Yes,** for tracks, groups, returns and the Master. See the problem below |
| 5 | One send per return, in order, and told when it changes | **Yes** |
| 6 | Groups have sends too | **Yes** |
| 7 | Exact pan can be read | **Yes.** Dragging stopped at 8.25L. Typing 31 gave exactly 31 |
| 8 | Told when a pan drag ends | **No,** as expected. The longest pause between updates in any slow drag was 442 ms |
| 9 | Told when a clip moves or is trimmed | **Yes, in effect.** A moved clip is replaced by a new one with a new ID. A left trim is announced through `start_marker`, not `start_time` |
| 10 | Told when a fade is added | **Only a hint.** Live repeats `loop_start` and `loop_end` with no change in value: 63 times in under a second |
| 11 | Told when a device is added, switched off or tweaked | **Yes,** for Live's Reverb. Other makers' plugins are untested |
| 12 | Told about track on/off and solo | **Yes,** including which tracks a solo silences |
| 13 | Told when a track joins or leaves a group | **Not directly,** but the track list was announced each time, so the group can be read again then |
| 14 | Playback position is frequent enough | **Yes.** About 65 times a second, never more than 54 ms apart while playing. The jump at the loop's end showed clearly |

### Problems it exposed
1. **Using the tool selects the tool's own track.** To see a device in Live's device panel, its track must be selected. All 19 times the user pressed a button, Live's selected track was the tool's own.
2. **Live often repeats a value that has not changed.** Moving a track out of its group repeated almost everything about it. A repeat must not count as an edit.
3. **Watching every knob does not scale.** Each thing watched took about 1.6 to 2.6 ms to set up. An 80-track set with several devices per track could mean thousands of knobs, so roughly 20 seconds or more. **Estimate, not measured.**
4. **Live's song length is not the end of the music.** It said 232 beats before the set had any clips, and never changed. The last clip ended at beat 80.
5. **Playback stops reporting just before the end.** The last position before the loop jumped back was 143.98, not 144.
6. **Names with spaces arrive in quotes** when announced, but not when read.
7. **The position also moves while stopped,** when the user clicks around. It only means playback while Live says it is playing.

### Not tested
- Soloing a return that feeds another return: whether the second one then plays only what comes from the first
- On/off and send automation. `core` counts on Live saying that the switch or send has automation (none, active or overridden), also when it is taken over or turned back on. That Live announces their moves was shown later: "Spike: listening to every track at once"
- Whether what a return plays follows the track's fader by as many dB, with a post-fader send
- Plugins from other makers
- Whether a track that is turned off by hand while the song plays still sends its sound. `core` works either way: `tests/right-now-groups.test.ts`, "without waiting for a track that is off"
- Whether a group and its tracks end their pieces on the same beat. Only then can they be compared while the song plays

## Combined pass: fader, groups and what Live reports
Run by the user on 2026-12-25 in Live 11.3.43. Export: `live-tests/fader-group-result.flac`, a lossless copy.

### The fader is measured
| Shown | Number Live gives | Measured |
|---|---|---|
| +6 dB | 1.0 | +6.000 dB |
| -6 dB | 0.7 | -6.000 dB |
| -12 dB | 0.55 | -12.000 dB |
| -24 dB | 0.3024 | -24.000 dB |
| -40 dB | 0.1570 | -40.000 dB |

From 0.4 up (-18 dB and louder), the level in dB is `40 * (number - 0.85)`. Below that the curve bends. Cycling '74's 101-step table fits it exactly when read between steps as level, not dB. `live` does not copy that table: below 0.4 it asks Live for the level as text, through `str_for_value`.

### Group pan and fader are measured
Two tracks inside a group set to 25R and -6 dB.

| Track pan | Measured left, right | Track, then group, with the same curve |
|---|---|---|
| C | -11.333, -3.678 dB | -11.333, -3.677 dB |
| 31.25L (shown as 31L) | -8.705, -11.411 dB | -8.705, -11.411 dB |

### A group can be heard after its effects and before its fader
With the group at Post FX, the meter kept moving with the group's fader at -inf. It showed left louder than right for the track panned left, and equal sides for the centered one. So it includes each track's own pan and leaves out the group's. That is what the fix for group effects needs.

### What Live reports
| Assumption | Result |
|---|---|
| Clicking a clip makes it the detail clip, and we are told | **Yes,** every time, before any trim to a single clip |
| Editing several clips at once is noticed | **Not shown.** With two clips selected, Live reports no detail clip. Only one of the two changed in the test, and its first change arrived just before we were told which clip it was |
| A clip moved to another track is announced | The new track was. The old track was only noticed by looking. Probably a fault in the spike, which ignored announcements of an empty list. Either way: when any track's clips change, read the clips of all tracks again |
| Jumps during playback show up | **Yes.** Both jumps were clear. They happened at the bar line, because Live waits for the bar by default. A jump in the middle of a bar is untested |
| Automated pan and volume are announced as they move | **Yes,** 35 to 40 times a second. Taking hold of an automated pan by hand is reported too, as "overridden" |

**New trap:** when stopped, clicking somewhere else in the song changes the reported pan and volume of an automated track. That is not a drag. Only treat a change as a drag if the slider is not automated, or its automation is overridden.

## What is heard in a solo
Run by the user on 2026-12-31, by ear and with Live's **Spectrum** as the last device on a group, without the tool. The picture of a solo counts on these answers (`DESIGN.md`, decision 33).

| # | Do this | Look or listen | Result |
|---|---|---|---|
| 1 | Solo one track in the group and play | Does the group's Spectrum show only that track? | **Yes** |
| 2 | Un-solo it. Solo a track outside the group and play | Does the group's Spectrum go quiet? | **Yes** |
| 3 | Solo the group, and also one track in it (hold Cmd for the second) | Do you hear the whole group, or only that track? | **The whole group** |
| 4 | Un-solo both. Solo the reverb return and play | Do you hear the reverb, and nothing dry? | **Yes,** only the reverb |
| 5 | Turn up the reverb return's own send to the delay return (if it is gray, right-click it and choose Enable Send). Keep only the reverb return soloed, and play | Do you hear the delay of the reverb too? | **No,** not with only the reverb soloed. The tool counted on yes, and was corrected |
| 6 | Leave that send up. Un-solo the reverb. Solo a track that feeds the reverb but not the delay, and play | Do you hear the delay of its reverb? | **Yes,** as the tool counts on. Run twice by an agent on 2027-01-01 |

## Spike: listening to every track at once
Run by the user on 2026-12-28 to 30 in Live 11.3.43 on a Mac, 48 kHz, in copies of a real set with 81 or 82 tracks and returns. Device: `spikes/listening/`, since deleted; it is in the git history (`git log --all -- spikes/listening/build.py`). It filled in only its own inputs. What was expected was written down before each run.

| Question | Result |
|---|---|
| Can one press fill in every input at Post FX, on every copy of the device? | **Yes,** 82 of 82 on three tracks, and 81 of 81 with three copies in one rack on one track. The rack took 79 seconds, about half a second for each input that changes |
| Is one rack enough? | **Yes.** The user finds three devices on three tracks a workaround |
| Clicks or dropouts? | None heard |
| Does it cost at most 10 points on Live's CPU meter? | **No: 12.5** (48.5 to 61.1), and 16.9 in the first version. The user accepted it for now: check that it is right first, optimize later |
| What does comparing left and right over a quarter of a second add? | 0.4 points, about as much as two rounds differ |
| Is what it hears right? | **Yes,** see below |
| Does Live announce automated on/off and sends? | **Yes.** 4 of 4 changes of on/off, and 112 of a send. How quickly was not measured |
| Does sound arrive late? | 49.1 ms on three clicks on a track without plugins, and the same on one with 48.9 ms of them. **Contradicted** by every later run, and not explained: "How late each sound is" below |
| Is a track that is off silent? | **No.** 12 of them were heard. Test G above said otherwise |

### Is it right?
The limits were set before the run, and are our proposal. The set was the one a chorus had been exported from, bars 39 to 44.

| Compared with | To pass | Result |
|---|---|---|
| 13 known tones, 60 Hz to 14 kHz, each with its own pan and level | At least 90% in its own row and position, level within 0.5 dB | **Passed.** 97 to 100%, at most 0.05 dB off |
| One tone with a side flipped | At least 95% counts as wide | **Passed.** 100% |
| Everywhere else | At most 1% of the energy | **Passed.** 48 dB below |
| The exported chorus: every track, group and return within 40 dB of the loudest | 90% within 1 dB, 90% with the middle within one position, typical row within 0.5 dB | **Passed,** twice. 38 of 39, 38 of 39, and 0.00 dB |

- The one miss read 2.9 dB louder in Live. Its export is clipped 7% of the time on the left, so the export is probably wrong. Not proven.
- Two of the 39 are panned all the way, so their place could not be checked, only their level.
- This is one song. It says nothing about the drawing.

### The first run of the real listening
Run by the user on 2026-12-30 in a new set at 48 kHz, on one track that played `known sounds.wav` three times. Limits set before the run: `HANDOFF.md`, "The first run in Live".

| Question | Result |
|---|---|
| Heard in parts of an eighth of a bar | **Passed.** 32 of 32 tones in place, at most 0.04 dB off |
| Heard as whole bars | **Passed.** 45 of 45 in place, at most 0.12 dB off |
| In time | **Passed.** 0.1 ms late, on a track without plugins |
| Looping | **Passed.** Each jump back was seen, and the bar after it was complete |
| Does a high tone fold down into the lows? | **No,** for one of 6.1 kHz: nothing at 89 Hz, more than 50 dB below. Outside Max it does, because the pretend `poly~` has no filter |
| Reading one input for one bar | 17 ms at most |

Not tested: several inputs at once, returns and groups, plugins that delay the sound, real music.

### Hearing the Master after its effects
Run by an agent on 2026-12-31 in real Live 11.3.43 on a Mac mini, 48 kHz, with `known sounds.wav` and a test device of its own (in the git history up to ca26854, `tools/master-test`). A helper script in the same device pressed the buttons. **Passed: the tool can hear the Master after its effects.**

| Listening to | Expected | Off by | Late |
|---|---|---|---|
| Master, Pre FX | 0 dB | 0.00 dB | one audio buffer |
| Master, Post FX, behind Utility at -12 dB | -12 dB | 0.00 dB | one audio buffer |
| Master, Post Mixer, volume at -6 dB | -18 dB | 0.00 dB | one audio buffer |

- All 26 tones were in the right place, and with a solo too. With Utility at 0 dB, the check failed by 12 dB, as it should.
- **The tool cannot hear its own track in the Master.** With device and sound on the same track, the Master's inputs were accepted but silent. The sound has to be on another track. The real tool sits on an empty track, so it misses nothing there.
- **Resampling is not offered** to a device.
- **Late by exactly one audio buffer.** The check read 4.4 ms with a buffer of 256 samples, 8.9 ms with 512 and 18.1 ms with 1024 (2026-12-31 and 2027-01-01). It reads a delay about a sixth too short: sent through the pretend Max, delays of 256, 512 and 1024 samples give the same three numbers. So the real delays are 5.3, 10.7 and 21.3 ms. The levels were right at all three.
- **A return comes in late too, a group does not.** In a small set with buffers of 512 and 1024, the group matched its track exactly. The return had the same level, but a bit of each sound was booked to the next quarter, about twice as much with the bigger buffer. Over the whole four bars that is 0.01 dB in all, and 0.4 and 0.7 dB in the row that was most off. So probably one audio buffer as well. The likely reason is a **guess**: the tool's own track feeds the Master and the returns, so Live can only give it those from one buffer ago.

### How late each sound is
Run by an agent on 2027-01-01 in real Live 11.3.43 on a Mac mini, 48 kHz, buffer 512, in a made-up set with devices whose delay is known. Each was deleted in turn, the slowest first. Every number below is exact to the sample, in all 165 readings of a run.

| Sound | Late by |
|---|---|
| A track | Its own devices, and nothing else. A slow device on another track changes nothing |
| A group | The slowest path inside it, plus its own devices |
| A return | The slowest path in the whole set, plus its own devices, plus one audio buffer |

- Devices and tracks that are **off count too.** A rack counts by what is in it. Devices on the Master change nothing.
- The tool in a rack gives the same numbers.
- `LatencyCompensation` in the set file: 2 and 1 give these numbers. With 0, Live stops lining the sounds up: those in a group reach it one after the other, and a device that is off doesn't count.
- **Track Delay** doesn't show on the track itself. It moves the track in its group and in the returns.

With everything deleted, all of it was 0 late except the returns, which kept the one buffer. That is the check on the test itself.

**In a real song:** a part with up to 93 ms of plugin delay, against its export, before and after the tool followed this rule.

| | Before | After, 2027-01-01 |
|---|---|---|
| A typical quarter of a bar, middle of 25 tracks | 1.07 dB off | 0.15 dB |
| Every quarter measured, nothing left out, off tracks silent | Passed | Passed |

That comparison was rough about time: it put one track 7 ms off, over the limit of 6. Sent through the tool's own audio code in the pretend Max, the exported sound gives the same split between two quarters as Live did. Measured that way:

- 13 of the 15 tracks with single hits are at most 1 ms off. The other two, 3 and 15 ms off, have a Delay or an Echo on them. Of their sound, 0.5 and 1.6% is in the wrong quarter.
- The same tracks in the two runs from before the fix fit the rule too, most within 1 ms.
- What is left differs from run to run. **A guess:** those tracks have effects that never play the same twice.

**Not explained:** the 49.1 ms of 2026-12-30 on a track without plugins, in the user's own set. The old device reads delays right: in the made-up set it gave 100.0 and 154.2 ms, as it should. So that set was different. Its `LatencyCompensation` and its buffer were not noted.

### What is off, and a solo
Run by an agent on 2027-01-01 in real Live 11.3.43 on a Mac mini, without the tool. Three tracks with a steady tone of their own: Lead, in a group Inner, which is in a group Outer with Beside; and Outside. The tones in the Master were measured.

| Off | Soloed | Heard in the Master |
|---|---|---|
| Lead | Nothing | Beside, Outside |
| Inner | Nothing | Beside, Outside |
| Outer | Nothing | Outside |
| Nothing | Lead | Lead |
| Nothing | Inner | Lead |
| Nothing | Outer | Lead, Beside |
| Nothing | Outside | Outside |
| Lead | Lead | **Lead** |
| Inner | Inner | **Lead** |
| Outer | Outer | **Lead, Beside** |
| Inner | Lead | Nothing |
| Outer | Lead | Nothing |
| Outer | Inner | Nothing |
| Lead | Inner | Nothing |
| Lead | Outer | Beside |
| Inner | Outer | Beside |
| Lead, Inner | Lead | Nothing |
| Lead, Inner | Lead, Inner | **Lead** |
| The return | The return | **Only the reverb** |

- **Off doesn't count for what is soloed itself.** The first three rows in bold were not expected, the last two were counted on. The return there was fed by Outside. A group around it that is off and not soloed still silences it.
- **Lead's Post FX carried its tone at full level in every row,** also in a group that is off, and while a solo silenced it. So the tool has to go by the switches.

### Keeping time on the Master
Run by an agent on 2027-01-01 in real Live, at 48 kHz: a track in a group, a return that it feeds, and the tool on the Master. Sixteen quarters of a bar, each row of each quarter compared with the track.

| The tool is on | Buffer | The group, furthest off | The return, furthest off |
|---|---|---|---|
| A track of its own | 1024 | 0.1 dB | 8.0 dB |
| The Master | 512 | 0.1 dB | 0.1 dB |
| The Master | 1024 | 0.1 dB | 0.1 dB |

- **Passed: on the Master, the returns come in on time.** A report has levels in steps of 0.1 dB, so 0.1 is one step.
- Set up offered every track, group and return there.
- **Not measured:** whether the Master sounds the same with the device on and off. See "Next in Live".

### Keeping up with a real song
Run by an agent on 2027-01-01 on a Mac mini, in a copy of a real set: 72 tracks, groups and returns, 134 BPM, three copies of the device, without the change described here.
- **It didn't keep up.** It went over to halves of a bar, and in a loop of one bar to whole bars. Four pieces were left out. Sounds were sent 0.8 s after their piece ended on average, and 2.5 s at most.
- **The work itself was small:** 4.7 ms for each sound, and the silent ones cost almost nothing. 3.5 s in all, in a playthrough of about 33 s.
- **The waiting was the problem.** Live let the tool go on only about every 10 ms, and it did one job each time. So each sound took about 12 ms, loud or silent: 72 of them took 0.86 s, and a quarter of a bar lasts 0.45 s.
- **Changed since:** the tool does all waiting jobs in one go, for up to 8 ms, and then rests half as long as it worked (`src/live/planner.ts`). In the pretend Live, which now waits 10 ms as well, a set of that size stays in quarters (`tests/live-keeping-up.test.ts`). **Passed in Live the same day,** in the same set: 18 bars, every one in quarters for all 72, and nothing left out. Sent 0.39 s after a piece ended on average, 0.47 s at most.
- The first look at the set went from 7.9 s to 5.0 s.
- The slowest single jobs, 0.12 s each, were Set up choosing an input. That was before the song played.

### A real song against its export
The same set. What the tool heard, against the exported tracks, 74 quarters of a bar.
- **Over the whole part, 8 of the 8 tracks and groups that count are within 0.01 dB,** once the sound below 20 Hz is taken out of the export. The tool doesn't show that. In the first run, without some of the plugins, it was 12 of 12 within 0.05 dB.
- **What was off was silent,** and stayed out of the picture.
- **In single quarters, 9 in 10 are within 1.3 dB. That is hits on the beat.** A hit that starts on the line between two quarters is shared by both. In the six single tracks, all the sound that was booked to the neighbor lies close to the line: within 65 ms in 9 of 10. Nothing gets lost, and whole bars add up.
- **One track looked 29 dB off in the first run. The tool was right.** The track's bass is close to 20 Hz, and a sharp filter that takes out everything below 20 Hz smears it into the silence, 35 to 50 dB under the track. Most likely the comparison counted that as sound the tool had missed.

### The first chorus, with the real listening
Run by an agent on 2027-01-01 in real Live 11.3.43 on a Mac mini, 48 kHz, buffer 512, in the set the chorus was exported from, bars 39 to 44. Same limits as the spike above, written down before the run. Left out beforehand: one track whose plugin the mini doesn't have.

**Failed as written.** An agent that had not built the listening judged it.

| | Needed | As written | Without the three tracks in a group that is off |
|---|---|---|---|
| Level within 1 dB | 90% | 33 of 39, **failed** | 33 of 36 |
| Middle within one position | 90% | 33 of 37, **failed** | 33 of 34 |
| Typical row | 0.5 dB | 0.03 dB, passed | 0.03 dB |

- **Three misses are tracks that are on, in a group that is off.** Live doesn't play them, and the tool reports silence. An export of single tracks has them anyway. The plan of the test forgot that, so the right column is a second result and doesn't replace the first.
- **Three are one track and the two groups around it.** The tool has it 2 dB louder than the export from December. Live recorded the track in the same playback: 0.04 dB from the tool, 2.07 dB from the export. So its level is right. Why Live now plays it differently is not known.
- **Not settled:** the middle of the outer group is 4.8 pan units off. Only the track's level was recorded.

### An input that changes while the song plays
Run by an agent on 2027-01-01 in real Live 11.3.43 on a Mac mini, once for each test, in a made-up set: Lead, Bass and Hat, each with a steady tone of its own, and two copies of the tool. A script swapped the inputs of Bass and Hat in the fourth bar. By hand, in the menu, it was not tried.

| | Needed | First test | Second test, Post FX chosen again |
|---|---|---|---|
| No track gets the sound of another, no hole in Lead | None | Passed | Passed |
| The screen says that two are not heard | Within 2 seconds | Passed, 0.03 s | Passed, 0.06 s |
| After the stop, all three are heard again by themselves | Within 3 seconds | **Failed** | Passed, 0.9 s |
| A track on two inputs is sent once for each quarter | Always | Blocked by the one before | Passed |
| Set up repairs an input that is only half changed | | Not in the test | Passed, 1 s |

The first test failed because of its plan: it didn't know that Live sets a changed input to Post Mixer. The screen said so truthfully and asked for Set up.

### Two real songs, after the changes to the inputs
Run by an agent on 2027-01-01, same Mac mini, Live and buffer. Each sound within 40 dB of its track's loudest was compared with an older run of the same bars, made before the tool noticed changed inputs. Needed: every one within 0.1 dB. Left out beforehand: whole tracks on which the older runs already differ among themselves.

| | Tracks that count | Result |
|---|---|---|
| A song of 83 tracks, groups and returns, 16 bars | 30 of 38 with sound | **Passed on levels:** 252,777 sounds within 0.1 dB. One silent quarter of a bar was missing |
| The first chorus | 26 of 32 with sound | **Failed as written:** 2 tracks were off |
| Turning the audio engine off and on between two plays (made-up set) | 3 of 3 | **Passed:** all heard, every bar counted |

- With all tracks both songs fail, and so does an older run that is compared with the others.
- **First track that was off:** one beat was measured in halves of a bar instead of whole ones, which read low notes differently.
- **Second track that was off:** 5 of 496 sounds, up to 0.6 dB, all 34 dB or more under its loudest. The same in two runs. The cause is unknown.

### A drum that is turned off in the first quarter of a bar
The same set, bar 10 in a loop, the track turned off a third of a beat after the bar line.
- **Passed.** The quarter with the switch was left out for that track, and from then on it came as off and silent. Its two groups were heard all the time.
- **`core` from before pull request 37 does get this wrong, but only for one round.** It takes the group's bar with the rest of the drum in it as final. That put up to 0.9 dB too much on other tracks in the group, from the end of that round to the end of the next one. The next round has no drum in it and puts everything right, so a look at the end of the loop shows nothing.
- **While `core` waits for that next round,** it shows the group's effects as they were with the drum: up to 2.8 dB off, for that one round.
- **Where the old mistake stays,** shown in the pretend Live (`tests/live-heard.test.ts`): the bar is played only once, and nothing else in the group plays at the drum's pitch. To see it in Live: put a drum and a synth at another pitch in a group, don't loop, turn the drum off right after the line of bar 3, and stop at bar 5. The old `core` still shows the drum in bar 3. Today's doesn't.

### Good to know
- Reading the tables took 3 to 11 ms on average, but one read took 123 ms and one 309. The cause is unknown.
- Set up went through the inputs in track order, so a track added in the middle changed every input after it.
- Skipping steps of the analysis under -100 dB full scale moved no level by more than 0.05 dB, on nine made-up sounds.
- Resting inputs may cost about 5 points together. Not measured properly.
