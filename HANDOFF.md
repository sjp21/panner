# Handoff

What was learned on the way, and how `live` works. What is built and what is next: `GUARDRAILS.md`, "Order".

## Where things stand
- **`core` is built:** sound to picture, what has been heard, groups, and selecting and moving. The picture was right on one real chorus (`GAPS.md`, "What a real chorus showed").
- **`live` is being built** in two steps, agreed by the user on 2026-12-30. Step 1, reading the set, passed in Live that day. **Step 2, listening, is the current one.** It passed in Live on a real song on 2027-01-01. Nothing draws yet. What comes next: `GUARDRAILS.md`, "Order".
- **The look is picked** (2026-12-28): `look.jpg` and `DESIGN.md`, "The look". It exists only as a drawing outside the repo. The changes to `core` that go with it are in `INTERFACE.md`, "Agreed on 2026-12-28 and 29, not built yet".
- Since then the land of that look was built, standing still, in `src/view/land.ts`. Nothing shows it yet.

## What worked
- Checking ideas with small simulations before agreeing on numbers. Almost every hole was found this way, before any code.
- Asking the user to run small, exact tests in Live, with the expected answers written down first.
- Reading the user's real sets. They showed that most tracks go through groups with effects, which the design had ignored.
- A second session reviewing the first one's work.
- Primary sources: the Live 11 manual and Cycling '74's reference pages.

## What did not work
`DESIGN.md` has the reasons for most of what was turned down. Also tried:
- Color cutoffs of 15, 30 and 48 dB: 72% of the mockup's dense chorus turned red.
- Graying out stale spots. Reverb covers most of the picture, so nearly everything would turn gray.
- One analysis window for everything. Too coarse for bass, or too slow for drums.
- Applying a group's effects as a plain gain. Saturation then puts sounds where they never were.
- Tall, tilted land in the picture. It looked good and moved sounds up by a whole band.
- Dots, smooth columns and one round focal point as a look. Columns read as "gel electric recess DNA".

## Working with this user
How to write for them: `CLAUDE.md`, "The user".
- **Do not be eager to build.** The user's rule: think it through and look for holes first. Building early and iterating wastes tokens and invites slop.
- Thinks in mixing terms.
- Wants to agree on the thinking before code is written, and wants simple designs.
- Wants claims checked.

# Step 1 of `live`: reading the set
Built, and passed in Live on 2026-12-30. Where this and `INTERFACE.md` differ, `INTERFACE.md` wins; tell the user.

**What it is:** `live` looks at the whole set once, then keeps following it, and tells `core` about it in the messages of `INTERFACE.md`. It comes with a small test device that shows what it sees as a plain list. It hears no sound, and writes nothing to Live.

## How the parts fit
Each part hides one hard thing. A part imports only parts below it in this table. One thing goes up: `tracks.ts` tells whoever listens that a track came, left or changed, and `follow.ts` makes that `edits.ts`.

| Part of `src/live` | What it hides |
|---|---|
| `index.ts` | Max. The only file that uses `LiveAPI`, `Task`, `outlet` and `File` |
| `list.ts` | What the test device shows and reports |
| `follow.ts` | When something is sent. `follow(live, send)` puts the parts below together |
| `telling.ts` | What `core` was told, so that it only hears of what is different |
| `edits.ts`, with `clicked.ts`, `unclicked.ts` and `played.ts` | What counts as an edit, and which beats were played when |
| `tracks.ts` | Which tracks there are, their sliders and groups, and what was deleted and came back |
| `asking.ts` | How Live has to be asked: in short pieces, never from inside a report, past repeats and late first reports |
| `clips.ts`, `values.ts`, `messages.ts`, `port.ts` | Which bars change when a clip does, how Live writes an answer, what the messages look like, and the door to Live: read a value, watch a value, ask for a level as text, the time, and "do this later" |

Everything outside, also the tests, comes in through `without-max.ts`: `follow`, `listFor` and the type of the door. Only `index.ts` needs Max, so the rest can be tested against a pretend Live.

Max runs `live` as JavaScript from 2010 (ES5): no `Map`, `Set`, `includes`, `find`, `Object.values` or promises. The compiler only knows ES5 there, so it says so.

## What Live gives, as seen through the door
- Every answer is a list: `[0.85]`, `['Lead vox']`. Several objects are `['id', 5, 'id', 7]`. No object is `['id', 0]`, and an empty list of objects may be `[]`.
- An object is named by its id as text (`'5'`), or by one of three paths: `live_set`, `live_set view`, `this_device`.
- Something that no longer exists answers `[]` to everything.
- `watch` reports the current value once, soon after it starts. That may be at once or a little later, and it is not a change.
- **Live repeats values that did not change.** A repeat is not a change.
- A name with spaces arrives in quotes when announced (`'"Lead vox"'`) but not when read.
- **What is announced is not always what is answered.** So only a plain number is taken from an announcement, and everything else is asked for again in the next piece of work. `asking.ts` hands on nothing else. Seen in Live 11.3.43:

| Announced | Form | Seen |
|---|---|---|
| `input_routing_type`, `input_routing_channel` | An object of which nothing can be read, `[object Object]`, once for each change, the type before the channel. Asked, the same is text | 2027-01-02 |
| `arm`, `current_monitoring_state` | One number, once for each change | 2027-01-02 |
| `muted_via_solo` | One number in its first report. A change of it was not seen | 2027-01-02 |
| `arrangement_clips` | `id` and a number for each clip, in its first report. Later ones were not looked at | 2027-01-01 |
| `output_routing_type`, and `routing_type` and `routing_channel` of an input | Not looked at. Live calls them `dict`, as it calls the input of a track, so the pretend Live announces them as objects too | |
| `tracks`, `return_tracks`, `devices`, `clip_slots`, `selected_track`, `detail_clip`, sliders, clips | That they are announced was seen, but not written down in which form | |

- There is one exception: an announced list of ids may say that something was missing from it, because something that was deleted and undone is there again when the list is read. That only makes the tool look again, and an announcement in any other form says nothing.
- A new `LiveAPI` first reports its own `id`. A property reports its value at once, before the script goes on.
- Asked for something that a track doesn't have, Live answers `0` and Max prints a red line. A group has no `arm`, no `current_monitoring_state` and no input.
- While stopped, clicking around in the song changes the values of automated sliders.

| Of | Read | Watch |
|---|---|---|
| `live_set` | `tracks`, `return_tracks`, `tempo`, `signature_numerator`, `signature_denominator`, `loop_start`, `loop_length`, `loop`, `is_playing`, `back_to_arranger`, `current_song_time`, `master_track`, `can_undo`, `can_redo` | All but the last four |
| `live_set view` | `selected_track`, `detail_clip` | Both |
| `this_device`, and what it sits in | `canonical_parent`, up to a track | |
| A track or return | `name`, `color`, `solo`, `devices`, `output_routing_type`, `mixer_device`, `has_audio_output`; the tool's own track also `has_midi_input`, and if not a group `clip_slots`; tracks only: `is_foldable` (1 is a group), `group_track`, and if not a group, `arrangement_clips` | All but `mixer_device`, `has_audio_output`, `has_midi_input`, `is_foldable`, `group_track` |
| A track that is no group or return | `has_audio_input`, `can_be_armed`, and `current_monitoring_state` (0 In, 1 Auto, 2 Off) if it can be armed; for audio `input_routing_type`, and `arm` if it takes in another | The input, `arm` and the monitor, only of a track that takes in another. The input and the monitor also of the clicked track |
| The Master, only if a track takes in another | `mixer_device`, and its `volume` and `panning` | `devices`, and `value` and `automation_state` of both sliders |
| A place in the Session view, on the tool's own track only | `has_clip` | Yes |
| Its `mixer_device` | `panning_mode` (1 is Split Stereo Pan), `sends`, `panning`, `volume`, `track_activator` | `panning_mode`, `sends` |
| Those sliders and switches | `value`, `automation_state` (0 none, 1 active, 2 overridden). Sends also `state` (0 is in use) | All |
| A clip | First `start_time` and `end_time`. Later, in turn, also `is_audio_clip`, `start_marker`, `end_marker`, `loop_start`, `loop_end`, `looping`, `muted`, and for sound `warping`, `warp_mode`, `gain`, `pitch_coarse`, `pitch_fine` | Only the clicked clip (`detail_clip`), never `start_time`. For MIDI also `notes`, which only says that something changed. While no clip is clicked, the `notes` of up to 64 clips of the selected track, and always those of the last 50 clips that were edited. One clip is read at a time. While the song plays only clips that were never read are, in the order in which they will sound |

`output_routing_type` is text: `{"output_routing_type": {"display_name": "Master", "identifier": 7}}`.

## What else the code knows about Live and Max
The code has no comments, so this is where the reasons are. A test or `npm run device` fails without each of them, except where it says so.

| What | So |
|---|---|
| A repeat can differ in the last digits | Numbers that are this close count as the same. Text has to be equal, so that a track can be renamed from `1` to `01` |
| Live never says that a track changed groups, and may not say that its output changed with it | Each announced list of tracks makes the group and output be read again. A group's new name makes the outputs of its tracks be read again. An announced output is read even when it is the last one that Live announced, because the track may have been in a group in between |
| Something that is gone answers `[]`, or no words at all when asked for a level | Nothing is made of it |
| `core` forgets the sliders and sends of what leaves the list, also a MIDI track without its instrument | They are sent again when it is back |
| Something that was deleted and undone can have the same number, but nothing that was watched on it works any more | What was missing from the list at any moment is taken as new. A clicked clip is watched anew when another one, or none, was clicked in between |
| When a return comes or goes, watching the sends cannot be counted on | All sends are watched anew. Shown for one that was deleted and undone at once; for the others it is only careful |
| Moving a track in or out of a group repeats almost everything about it, also the edges of the clicked clip | That is not a fade. The same goes for any new order of the tracks, in case Live repeats them then too |
| Only Live knows how loud a fader is below 0.4 (`LIVE_CHECKLIST.md`, "The fader is measured") | It is asked in words, and never from inside the report |
| Announcements of clips come many times a second during a drag | Between two readings of all clips, Live gets twice the time that the last one took, and at least 150 ms. A test fails only if both are gone |
| A recording ends without a word about its length | Every clip that was new to the tool while the song played is read again 100 ms after playing stops. The 100 is a guess, and no test holds it. If the tool was opened while the song played, that is every clip once |
| Without Warp, some places inside a clip are in seconds, and the documents do not say which | Both are tried |
| Without a loop, the loop's edges are the clip's own markers, and a trim may or may not move them along | Both count as a trim |
| A clip in the Session view is on no track's list | It is not part of the song. What is heard while `back_to_arranger` is 1 is not the Arrangement: `GAPS.md`, "When clips play from the Session view" |
| Clicking a clip can come before its last change was read | The clip that was clicked before is read first |
| Max [never clears a `Task` away](https://docs.cycling74.com/legacy/max8/vignettes/jstaskobject) | There is one, for everything |
| Thousands of `LiveAPI` objects slow Max down | One is pointed at one thing after the other for reading |
| A mistake in the script makes Max stop it without a word | Each piece of work and each report from Live catches its mistakes, and the device shows the first |
| Names that Max makes, such as `autowatch`, may not exist yet when the script gives them a value | The script is not strict |
| The layout of an `.amxd` file is not documented | No test. It was copied from Cycling '74's own devices, which `tools/device/pack.mjs` rebuilds byte for byte. Devices made this way have run in Live 11.3.43 |

## What it sends
Plain messages, exactly as `core`'s `parse` accepts them. An id is Live's own number as text.

1. **At the start** nothing is sent until everything was looked at once. Then `clock`, `song`, `loop brace`, `sources`, one `mixer moved` for every track, return and group in it, one `send changed` for every send that is `overridden`, then `selected` and `playback`.
2. **Later** only what really changed, within a quarter of a second, and never more than about 20 times a second for one thing. The last state always arrives. `clock` comes right before every `mixer moved`, and at least once a second.
3. **Looking takes time** (about 2 ms for everything watched, thousands in a big set), so it is done in short pieces with `after`, never all at once. After each piece, Live gets at least half as long as the piece took. Nothing is read or watched from inside a report, because Live does not allow it: note it, and do it in the next piece.

| Message | Rule |
|---|---|
| `song` | `end`: the end of the last clip on any track, 0 with none. `beatsPerBar`: numerator x 4 / denominator. `tempo`. Sent when one of them changes |
| `loop brace` | From `loop_start` and `loop_length`, also with Loop off |
| `sources` | The tracks in Live's order, then the returns. Groups are listed apart. `groups` innermost first. Sent again when anything in it changes |
| ... left out | The track that holds the tool (also when the tool is inside a rack) as long as it makes no sound: no clips (also none in the Session view), no MIDI instrument, not a return. And a track with no sound output (`has_audio_output` 0, MIDI without an instrument) until it has one. Look again when its devices change. A group is always listed |
| ... `drawable` | `split pan` if it or a group around it has `panning_mode` 1. Else `goes to another track` if its output, or that of a group around it, is not where it should go: the name of its group for something inside a group, `Master` for anything else. A track in a group that goes straight to `Master` passes the group by, so it is not drawn either. Else `yes` |
| ... `feeds` | Every return whose send is up (value above 0) or has active automation, by its own sends or by those of a group around it, and whose `state` is not 1. The first send belongs to the first return, and so on |
| ... `listensTo` | `src/live/listeners.ts`. Only for an audio track whose input is not `Ext. In`, `Resampling` or `No Input`, and whose monitor is In, or Auto while it is armed. `everything` for `Master`, for a name that no track has or several have, and for an input that can't be read. The inputs of all other audio tracks are read again, one every half second, all of them when the song starts or stops, and those of the clicked track are watched. The monitor of every track is read again at a start or stop too, and watched on the clicked track, because the clips of a track are silent while it is In. So a new input is known after up to half a second for each audio track, and before the first beat is heard |
| `mixer moved` | `on` from `track_activator`. `pan`: the exact value x 50. `faderDb`: from 0.4 up `40 * (value - 0.85)`; below that Live's own text (`-24.0 dB`), and `-inf` at the bottom. The three automation states |
| ... after a comeback | Something deleted and undone is new: its `mixer moved` and overridden sends are sent again |
| `send changed` | A send's value, on/off (`state`) or automation changed. `automation` is its state now |
| `selected` | The master and the tool's own track keep what was selected before. `none` until something else was |
| `checking` | `isDone` is false right before the `playback` of a start or a stop, and true as soon as the input and monitor of every track were read again. The same when an undo, a redo or an edit to several clips was noticed, until all clips were read after the last of them that was found. That can take minutes in a big song, and waits for the stop if the song plays. One track at a time, so that no other message waits for it. Not sent if that is done sooner than the `playback` goes out |
| `session clips` | `arePlaying` is true while `back_to_arranger` is 1. Sent when it changes |
| `playback` | When playing starts and stops, with `current_song_time` |
| `edited` | See below. Its number goes up by at least 1 for each source, every time |

## What counts as an edit
| What happened | Which bars |
|---|---|
| A clip was added, removed, moved or replaced | Where it was, and where it is now |
| A clip's edge was trimmed, and the rest still plays the same | Only from the old edge to the new edge |
| A clip's gain, mute, warp, transpose, loop or start point, or its MIDI notes changed. Known at once of the clicked clip, and of any other when it is read again: `GAPS.md`, "Clips that are changed together" | All the bars of the clip, before and after |
| The clicked clip's `loop_start` or `loop_end` is repeated with no change, and nothing else about the clip changed around then (a fade) | All the bars of the clip. May come up to a second later |
| A device was added, removed or moved on a track, return or group | `'all'` |

- Bars count from 1. A clip from beat 8 to beat 12 in 4/4 is bar 3 only: one that ends on a bar line does not touch the next bar.
- When any track announces its clips, the lists of **all** tracks are read again, because Live does not always tell the track that lost one.
- Clicking a clip is not an edit, and neither is a device being switched off, a new name or a new color.
- A track moved into or out of a group, and a new tempo or time signature: `core` marks those itself. Send `sources` or `song`, and **no** `edited`.
- Recording makes a clip that grows. Its bars are named once playing stops, if not before.
- A track that is new has nothing to be edited.

## Guesses, to be shown in Live
- Two tracks with the same name as a group cannot be told apart from that group, when a track inside it is sent to one of them.
- Whether Live puts a number in front of the name of a group. Both are understood.
- `state` 1 is how Live shows a send that is switched off.
- That every track that can be armed has `current_monitoring_state` too, as all nine of the set of 2027-01-02 had. It is asked only of those. Any other track with such an input, such as a frozen one, may be playing it.
- That `input_routing_type` names a track as `output_routing_type` does, and announces a new name.
- What `str_for_value` looks like for a fader: `-24.0 dB` and `-inf dB`.
- `notes` announces edits to MIDI notes, and only those. The user has not been asked whether note edits should count; the documents say "trims, gain and fades". Counting them is the careful choice.
- Trimming a clip that is not clicked announces the clips of its track.
- A long fade that moves along with a trimmed edge is only marked up to the new edge.
- Which device the tool sits in and what `LiveAPI` says about something that is gone (`id` 0).

## Known limits of step 1
- When a track announces its clips, all clips on it are read again, two questions each, because Live does not say which one was trimmed. On a track with 733 clips, as in one set in `GAPS.md`, that is about 1,500 questions for each change. It is done in short pieces, and at most a third of the time.
- A device added inside a rack is not noticed, only one added to the track itself. `WALKTHROUGHS.md`, 4, promises every device. To be decided with the user.
- The first look at 84 tracks, 5,000 clips and 3 returns asks Live about 15,000 things: 3 seconds at 0.1 ms each, 11 at 0.5, 43 at 2. What it really takes is in the device's report.
- With the tool on a group, the group is listed like any other.
- Fourteen or more automated faders below -18 dB, on a computer where Live takes 2 ms for each question, would keep `live` too busy to send anything but sliders. Seen only with the pretend Live. How long Live really takes was not measured by itself.

## Where step 1 stands (2026-12-30)
Tested against a pretend Live, and reviewed twice by a fresh agent. `npm run device` builds `reports/device/Panner list.amxd`. A few small fixes from after the fourth run, each with a test, have not run in Live.

Run in the real Live 11.3.43 four times on 2026-12-30, on 64 tracks, 14 groups and 3 returns. **Only the fourth run used the new code,** which was taken apart into the parts above after the third. The old and the new code did the same in more than 20,000 random runs with the pretend Live.
- **Passed with the new code, in the fourth run:** the same counts of tracks, groups, returns and things watched as before, pan, fader, a solo that went on and off within 0.2 s, and Live ending the solo of another track by itself.
- **Passed with the old code, in the first three runs:** names, pan, fader and sends, by the user's eyes. In the second run, every quick click on on/off and solo, and all 52 tracks and groups that go to their group. The one track that cannot be shown goes to an external output, as in the set file. In the third run, trimming a clip, adding an effect, and dragging a track out of its group and back.
- **Live names a track's group as its output,** never `Group`. The first run showed that.
- **The first look took 15.6 s, then 10.9 s, and 18.5 s in the fourth run.** The slowest piece of work was 578 ms, 23 ms, and 578 ms again. **Why is not known.** Probably not the new code: the first run had it with the old code, and both ask the pretend Live the same number of things. In the fourth run the slow pieces came 0.8 s apart and grew, from 443 to 578 ms.
- **Not as the table above says:** the track that left its group was also sent as `edited`, for two bars, and again when it came back. Probably Live gives the clips of a moved track new numbers. That is a guess. It changes nothing in the picture, because `core` marks a track that changes groups anyway. It would if dragging a track up or down did the same: **it does not.** The user dragged a track up one place in the fourth run, and the report has no `edited`. That is one track, once. Do not ignore a new clip in the place of an old one without knowing more, because pasting over a clip looks the same.

## Checks
- `npm run check` passes. `npm run device` builds the device, and runs the built script against the pretend Live.
- A set of 100 tracks with 50 clips each and 3 returns: no piece of work reads or watches more than about 20 things.
- Every message goes through `parse` and is accepted.

# Step 2 of `live`: listening
Approved by the user on 2026-12-30, after step 1 passed in Live. Written so that someone who has seen nothing of the earlier work can carry on. Read `CLAUDE.md` first, then "Step 1 of `live`" above, then `INTERFACE.md`, "Messages for now" and "What `core` expects of `live`".

## How the user wants it built
- **No comments in code,** one way in to each part, and no copied code (2026-12-30). A quirk of Live or Max becomes a named value with a test.
- **The design principle, in their words:** "Agents cannot use comments to have workarounds for bad code. Remember the design principle, deep modules, elegant hierarchies constructed for maximum code reuse and extensibility." So: few modules, each with a small outside that hides one hard thing. If code needs explaining, change the code.
- **Small.** They found 5,000 added lines for step 1 crazy. Hold every part against the question whether it is needed, and split the work into more than one pull request if it grows.
- One agent designs and builds, because the parts depend on each other. A fresh one writes the tests from this page, and a fresh one reviews.
- For a new check: someone else writes the mistakes it has to catch first, and they are seen to get through. Then the check is built until it catches them.

## What it has to do
1. **Set up:** one press fills in the inputs of every copy of the tool at Post FX, and skips those that are right. This is the only thing the tool ever changes.
2. **`measured` and `group measured`** for every source and group.
3. **Save** writes the messages of one playthrough to a file, with "track 5" for a name, so that `core` can work on them outside Live. There is no window yet, so this is how the step is checked.

## How it passes, in the user's Live
- Play the known chorus once. What `core` makes of the messages matches the export: 9 in 10 of the tracks, groups and returns within 40 dB of the loudest are within 1 dB and in the right place. Same limits as the test device: `LIVE_CHECKLIST.md`, "Spike: listening to every track at once".
- A click on a bar line lands in that bar, on a track with slow plugins and on one without, and on one with a Track Delay of 100 ms (`GAPS.md`: not known yet whether that shifts what the tool hears).
- A track that is off adds nothing. Nothing clicks.
- In the same run: drag a track up one place, and see whether its clips count as edited.

## What exists
One folder, `src/live/listening/`, with one way in, `index.ts`: `listening(tables, sampleRate)` says which quarters of a bar were played and what each input played in them. The rest of the code, the tests too, uses only that.

| File | What it does | State |
|---|---|---|
| `audio/song.genexpr` | Runs for every sample. Numbers every part of a bar and every jump, and says which number the sound belongs to now, for each of the two windows | Passed in Live on 2026-12-30. In quarters of a bar on 2027-01-01, in a real song |
| `audio/place.genexpr` | Runs for every step of the analysis. Adds the energy to the table of that number, by row and position, and wipes the table when its turn comes | The same |
| `audio/awake.genexpr` | Lets an input rest after a second of silence | Ran in Live. Whether an input really rests there was not looked at |
| `steps.ts`, `sound.ts` | Which rows a step belongs to. From a table to the 1980 numbers of a message | Passed in Live on 2026-12-30, and with the cut at 20 kHz on 2027-01-01 |
| `src/live/max-buffers.ts` | The door to Max's `buffer~` objects | Passed in Live on 2026-12-30 |
| `tools/device/listener.mjs` | The patch around the audio code: 32 inputs | Passed in Live, with 72 inputs on 2027-01-01 |
| `tools/device/gen.mjs` | Runs the GenExpr files outside Max, stricter than Max where its documentation says nothing | Used by the tests |
| `src/live/timeline.ts` | What a slider, the edit number or the solo was at a given time, and when the song passed a given beat | Passed in Live on 2027-01-01, in a real song |
| `src/live/hearing.ts` | From played quarters of a bar to `measured` and `group measured`: which sliders belong to which part, `pass`, zeros for what is off, whether it began before the last change, and what to leave out | Passed in Live on 2027-01-01, in a real song |
| `src/live/lateness.ts` | How late each sound is, from `latency_in_samples` of every device | The rule is measured in Live (2027-01-01). This code has not run there yet |
| `src/live/listeners.ts` | Which tracks take in others. Only reads | Not run in Live yet |
| `src/live/inputs.ts`, `src/live/max-inputs.ts` | What this copy's inputs hear, and filling them in. The second is the only file that writes | Passed in Live on 2027-01-01, in a real song |
| `src/live/copies.ts`, `src/live/tool.ts` | Several copies as one tool: who is there, who is in charge, who hears what | Passed in Live on 2027-01-01, in a real song |
| `src/live/playthrough.ts`, `tools/playthrough.mjs` | Save: the messages since playback started, without names. The second reads them back for `core` | Passed in Live on 2027-01-01, in a real song |
| `tools/device/max.mjs` | A pretend Max around the packed script | Used by `npm run device` |

`tests/listening-*.test.ts` play made-up sound through the audio code with a real Fourier transform (`tests/pretend-audio.ts`). `tests/live-listening.test.ts` does the same with the whole tool in the pretend Live, and `tests/live-heard.test.ts` gives `core` what comes out. `tests/live-keeping-up.test.ts` is about too much work, looks that come late and copies that join, and `tests/live-pieces.test.ts` about what is told when. All but `live-heard` leave `core` out, because GitHub repeats every test that loads `core` for each planted mistake.

## How the copies work together
- Each copy tells the others every second that it is there, its sample rate, and what each of its inputs hears. Tracks go by their place in the set, because an id means nothing in another copy. The messages go through `[s panner-copies]`.
- Each copy also says which track it is on. Live does not offer a copy that track, so the plan gives it to a copy on another track. If that one is full, the two swap an input. It is a message of its own, because a device of an older version would take it for an input.
- The first input of each copy is what its own track plays, and the tool passes that on. Set up leaves it alone, or that track would play twice. So a copy hears up to 31 sources.
- After 1.5 seconds the copy with the lowest name is in charge. It reads the set, fetches the tables of all copies, and shows the list. When the others have not heard it in three rounds, another takes over. Rounds, not seconds, so that Live standing still changes nothing.
- Set up can be pressed on any copy. Each one is told, and the one in charge does it, as soon as it has read the set and knows what each copy hears.
- **The picture opens by itself** when Panner is dropped into a set (`src/live/opening.ts`), once, and not when it comes with a set that is opened. A drop is when Live has something to undo and nothing to redo (`can_undo` and `can_redo` of the song: [LOM](https://docs.cycling74.com/legacy/max8/vignettes/live_object_model)). Live 11.3.43 had nothing to undo right after a set was opened, and the drop of a rack was one step (2027-01-01). What the inputs hear can't tell: the rack arrives connected, like a saved set. After a drop, a redo of it and a paste, `can_undo` was 1 at most 7 ms after the script started, in Live 11.3.43 (2027-01-01, once each, small song, one copy). A bigger song or the rack may be later, so it is asked for up to 20 times, 0.1 s apart. A duplicate looks like a drop too: what keeps a second window away there is the copy in charge, which answers before the first look. If another device makes an undo step while a set opens, or the user does within those 2 seconds, the picture opens once too often. That was chosen over one that stays away after a drop. Undoing the drop and doing it again opens it again.
- **Only one copy opens it,** the first that has waited 0.1 s without hearing from one in charge. It takes charge with that, so the window is always that of the copy in charge. One in charge answers a new copy at once. The song is read after the page is there, or after 2 seconds, because reading can hold Live up.
- **A click on the face of any copy** is told to all, and the one in charge brings its window back. It also tells the others what it hears, so that each face says the same.
- What helps to connect is worded in `src/live/wording.ts`. Its last line is the one place to change once Panner connects by itself.
- Set up only changes inputs that are wrong. The copy in charge makes the plan; each copy writes its own inputs, one at a time, and stops when the song starts to play.
- An input is matched to a track by name, because Live offers nothing better: first by the whole name, then without the number in front. Tracks with the same name are taken in order. Live does not offer tracks without sound, nor the tool's own (seen in the reports of the listening test: always the tracks and returns plus 4).
- When an input changes, it counts as hearing nothing. It is read again a second later, or a second after the song has stopped if it changed while that played.

## What it leaves out on purpose
Everything is sent in quarters of a bar, or in longer pieces when the computer can't keep up (see "Staying current"). A piece is left out when:
- the tempo, the time signature or what is soloed changed in it. So while the tempo is automated, nothing counts as heard;
- there was a gap of more than a quarter of a second between two looks at the sliders, because Live was busy;
- for one track: a switch was used by hand, or the track moved to another group;
- the script is too far behind.

The rest of that bar is still sent, for the moving picture. `core` does not count the bar as heard, because it has a hole.

## Known limits of step 2
- The test of how late sounds are uses the numbers Live gave in a made-up set. What the tool can't know about it is in `GAPS.md`, "Plugins that delay the sound".
- Sliders are looked at 10 times a second, so a fast move can be booked up to 0.1 s off.
- What is soloed is told in the same look that notes it for the measurements (`tellSoloed` in `src/live/telling.ts`), so `core` always hears of a solo before anything measured in it. Soloing only what the tool leaves out, such as a MIDI track without an instrument, counts as no solo, though Live then plays nothing.
- During a solo, a piece reaches `core` a few tenths of a second after it ended, so after a `mixer moved` that came in between. The learned reverb of a track whose fader is automated then uses a fader from that much later.
- The latency of a rack is that of the rack or of its slowest chain, whichever is longer. A device added inside a rack is not noticed until something on the track itself changes.
- **A group and everything in it end each quarter of a bar on the same beat, in the same pass,** silent and off ones too. `tests/live-pieces.test.ts` checks it ("a group and everything in it"). An automated one may be cut once more in between, on an eighth.
- A track misses a quarter when it is switched by hand, moved to another group, new, or read too late. Its group's effects then stay as they were for that quarter and the next one. A track without an input (Set up not pressed, or no room) never reports, and then its group's effects are never worked out.

## Reporting within the bar
Built on 2026-12-31, and ran in Live on 2027-01-01. The group fix (bug 18) needs a group and everything in it cut at the same moments, more often than once a bar. On three real songs, whole bars left 10 to 41% of a group's spots off by 1.5 dB or more when a piece had just come in, and quarters none (`bugs/doubling-test/README.md` in the project files).

- With the core of `22ab768`, the messages of `live` gave the effects of a group right within 0.3 dB at every quarter, also with a group in it that has effects of its own, and with a fader in it that jumps by 10 dB. Tried once in a copy, with the analysis windows of all inputs in step. No test holds it, because that core is not in this branch.
- **In the device the windows are not in step.** They start at different times on purpose, to spread the work, and probably shift again when an input wakes up; those of another copy start whenever it was loaded. With hard borders between pieces, a hit on the beat came out up to 9 dB apart in a group and its only track (found by a review on 2026-12-31). So pieces now fade into each other, and the start of a window hardly matters: 0.1 dB in the tests, which start the windows apart like the device. The price: a sound that ends exactly on the line puts about 2% of its energy in the next piece, and the low rows up to twice that. A hit exactly on the line is shared by both pieces, now equally for every input, and the first hit after a start loses about half, as before.
- While a slider stays within 1 dB, or 2 units of pan, every piece of a bar is sent with the same values, so `core` joins them and keeps no more than before.

**What it costs,** for 100 tracks and 10 groups that all sound, in 4/4 at 120 BPM. A faster song costs more in proportion.

| Pieces per bar | Messages a second | As text | Work in the window, per second of music |
|---|---|---|---|
| 1 | 55 | 1.2 MB/s | 26 ms |
| **4, as it is** | 220 | 4.7 MB/s | 89 ms |
| 8 | 440 | 9.5 MB/s | 180 ms |

- The work in the window was measured in Node with the core of `22ab768` and made-up sounds: reading the text, checking it and `receive`. Drawing is not in it.
- **In Max:** 2.3 ms for each sound that isn't silent, in quarters, in a real song (2027-01-01). In the pretend Live, with every table taking the same time, 110 sources in quarters keep up at 3 ms for each table at 120 BPM and at 2 ms at 170. Above that the pieces get longer, see "Staying current".
- A piece is sent 0.3 seconds after it ended at the earliest, because the window for the low rows and the fade need that. With 100 tracks at 2 ms each, the last one follows about 0.3 seconds later. The report says it: "Sent after its piece of the bar ended".
- The audio wipes a table 4 times a bar instead of once, writes to two tables during a fade, and takes twice as many low windows. **A guess:** one or two points more on the CPU meter.

### Staying current
Built on 2026-12-31. In Live, a set of 72 tracks fell back to longer pieces until everything that waits was done in one go. Since then it stays in quarters (2027-01-01). A big, fast set must not end up with a picture that lags further and further.
- **Everything that waits is done in one go** (`src/live/planner.ts`): for up to 8 ms, then a rest of half as long as it took. Live lets the tool go on only about every 10 ms, so one job at a time was too slow for a real set of 72 tracks (`LIVE_CHECKLIST.md`, "Keeping up with a real song"). No other file waits or rests on its own.
- When a piece comes in while work has been waiting for a second (or for a bar, if that is shorter), it is left out, for every sound alike.
- Then the pieces get twice as long, from the next bar on: half a bar, then a whole one. That halves the work, because a table costs the same however long its piece is.
- In longer pieces, an input whose fader or pan is automated takes one table for each piece too, with the slider where it was in the middle. In parts, it would cost as much as before, and with everything in an automated group the picture then lagged 12 beats instead of 4. Only what automation switches on and off is still cut in eighths.
- After a stop, it starts again with quarters. Not before: whether a set would keep up again can't be seen while it plays in longer pieces.
- A time in which Live itself stood still does not count.
- The status line and the report say it: "some only in halves of a bar to keep up", "some only as a whole to keep up", and how many pieces were left out.
- In the pretend Live: a set 20% too heavy for quarters went on in halves and stayed within 6 beats at 120 BPM. One 50% too heavy even for whole bars stayed within 16 beats, with some bars left out (`tests/live-keeping-up.test.ts`).
- **Known limit:** the script tells one copy after another that pieces get longer. If a bar line falls just in between, two copies cut that one bar differently, and the second one's sounds are left out for it.

## A page that opens later
`src/live/history.ts` keeps what was sent, so that a page that opens at any time shows the same picture as one that was open all along. `tests/opened-late.test.ts` compares the two, spot by spot, also for made-up sessions in any order.
- **Where it is:** in `/tmp/panner-<name>-<session>-heard-<number>.js`, files of about 1 MB, written in turns of at most 6 ms. A page that opens reads them again, 6 at a time, and shows nothing until the last one is there.
- **What is let go:** a bar, once a later play surely takes its place in `core`. That is when nothing was changed by hand from the bar before it to its end, and all of it was heard. Otherwise both stay, up to 8 plays of a bar. What was changed in between stays too, without the sound, because `core` counts changes to tell what is out of date.
- **Bounded:** a loop needs no more files after its first rounds. At most 500 files; after that the oldest sound goes, and those bars count as not heard. If the disk is full, the sound that waits for it goes after 3 files.
- **Emptied:** when a copy goes away, every file it wrote. And what copies left that are gone, as after a crash: once, 10 seconds after a copy takes charge, if the files have Panner's own name and the newest of that session is a day old. The names and empty files stay, because [Max has no way to delete a file](https://docs.cycling74.com/apiref/js/file/); macOS clears `/tmp` itself when it restarts. **Two Lives write in the same folder.** So each start of a device gets names of its own (the time and a random number), and the copy in charge writes a small file every 6 hours to say that it is still here. The cost: each session leaves empty files of its own until the next restart. **Needs Live:** whether [`Folder`](https://docs.cycling74.com/apiref/js/folder/) opens `/tmp/`, and counts months from 0 or 1. Both are allowed for; if it can't, old files stay as they are.

**Measured** in Node and Chrome 96, in the pretend Live, with made-up sounds (2027-01-01). Max is slower.

| | 83 sources, 140 bars in quarters | 100 sources, 300 whole bars |
|---|---|---|
| Memory in the script | 7 MB | 4 MB |
| Disk | 92 MB | 56 MB |
| Longest turn while playing / opening | 9 ms / 1 ms | 16 ms / 1 ms |
| From open to the full picture | 22 to 25 s | 34 to 38 s |

About half of that time is the page taking everything in; the rest is the first look at a whole song, which a page that was open all along has at its first stop too. A loop of 8 bars with 83 sources takes 6 MB on disk after 5 rounds and after 200.

## The tables
- **`tNow`** (4): the newest number, where `tPast` was written last, the piece every input has heard by now, and the part it stopped after. The last two are below 0 while nothing plays.
- **`tPast`** (400,000 x 3, about 8 seconds): for each sample, the piece, the part, and how many samples ago that part began. It goes round.
- **`tHeard`** (32 inputs x 2 windows) is written by the script: how many samples ago what an input hears now has faded in.
- **`tLog`** (64 rows by number: the number, start and end in beats, whether playback jumped there, and the number of its piece).
- **`tSong`** (6) is written by the script: beats in a bar, parts in a piece (counts from the next bar or jump), samples until every input has heard a moment, the length of `tPast`, and the two fades in samples.
- **`tWanted`** (1 x 32 inputs) is written by the script: hear this input in parts. It counts from the next piece on, and `tKind` (32 tables x 32 inputs) keeps what counted for each.
- **`tEnergy`** (32 tables of 3960, x 32 inputs): 60 rows of 33 positions where left and right agree, then the same again where they do not. The short window fills rows 22 to 59, the long one rows 0 to 21.
- **`tStamp`** (table x 2 windows, x 32 inputs): the number that is really in a table. **No stamp means silence,** not an old table.
- **`tRows`** (3072 steps x 5, from `stepsFor`, the last for how fast the averages follow at this sample rate) and **`tBlend`** (32 x 3072, x 4), the averages for comparing left and right.
- A table goes by its number modulo 32. With parts of an eighth of a bar, the script has about three bars to fetch one.

## Design
- **The sound is cut in the audio, not in the script.** The script can be late by 100 ms and more, seen in both spikes. `plugsync~` gives the song position in beats as messages (7th outlet), and `plugphasor~` where in the beat it is, exact to the sample. Each input's position is looked up as far back as its sound is late, plus the 1024 samples the sound waits so that waking an input up does not cost its start, plus half an analysis window.
- **A bar is cut on a fixed grid** of 8 equal parts. Each new part, and each jump, gets the next number. Two parts make a piece, a quarter of the bar, and it goes by the number of its first part. When the computer can't keep up, 4 or 8 parts do.
- **Pieces fade into each other** over 85 ms for the high rows and 171 ms for the low ones, or one part if that is shorter. What fades out of one goes into the other, so nothing is lost or counted twice.
- **Most sources use one table for each piece.** Only those whose own or whose groups' sliders are moved by automation use one for each part. The script then joins the two parts of a piece again if the sliders are the same.
- **Far enough to matter** (the user's demand about memory): parts are joined while the fader stays within 1 dB and the pan within 2 units of where the stretch began, and on/off is the same. Treat very low faders alike. **A guess,** to be measured: a group of 20 tracks over 100 bars, its volume automated throughout, took about 380 MB in `core` at 10 reports a second and 1.5 GB at 40.
- **Sliders are matched by song position,** never by when a message arrives. Every announced value is kept with the position at that moment.
- **How late each sound is:** each device has `latency_in_samples`. A track is late by its own, also inside racks. A group by the slowest path in it plus its own, a return by the slowest path in the set plus its own. So each input looks up its own moment in `tPast`. Measured: `LIVE_CHECKLIST.md`, "How late each sound is".
- **The tool cannot hear its own track** in the Master, seen in Live on 2026-12-31, and Live does not offer it as an input. So the tool needs an audio track of its own, with nothing on it and not a group. Nothing else relies on hearing that track.
- **What the tool's own track feeds comes late** by one audio buffer: the Master exactly (5.3, 10.7 and 21.3 ms with 256, 512 and 1024 samples), and the returns too, as far as we can tell. Groups don't. `LIVE_CHECKLIST.md`, "Hearing the Master after its effects". A device can't ask Live for its buffer, as far as [people](https://cycling74.com/forums/how-to-get-lives-audio-buffer-size) [have](https://cycling74.com/forums/can-i-get-the-audio-buffer-size-of-live) found. The error is small in a picture of several bars, so nothing is done about it yet. Next: see whether the tool hears everything on time from the Master (`LIVE_CHECKLIST.md`, "Next in Live").
- **Off means zeros,** for what is off itself and for everything in a group that is off (`INVARIANTS.md`, rule 27), except what is soloed itself. Live lets it be heard all the same: `GAPS.md`. Off by its automation counts as silence; off by hand never counts as heard.
- **`pass` goes up** at each start and jump. The first part after one is taken to start on the grid if it is within 0.1 s of it.
- **Left and right are compared over a quarter of a second** (`DESIGN.md`, decision 24). How much they agree is the average of left times right, divided by the averages of each, and never below zero. An older sound must not judge a new one, so two things are added. **The averages never count for more than 100 times (20 dB) the sound of this moment.** So in silence they start again, and a soft sound is soon judged by itself. **Dry sounds at different places are not wide:** each of them is in step left and right in every single window, and only the averages disagree. So the fourth average is the most that left and right could agree window by window, and what looks wide is at most twice what falls short of that. Twice, because in really wide sound only half of the difference shows as being out of step. `tests/listening-sound.test.ts` holds both. What is left is in `GAPS.md`. The rest is spread evenly by the script, not for each step of the analysis.
- **One copy thinks, all copies listen.** Three copies sit in one rack. The first reads the set and fetches the tables of all copies, through named `buffer~` objects. Every copy fills in only its own inputs.
- **The rule against writing to Live** gets one exception, agreed with the user in the plan: one file, only `routing_type` and `routing_channel`, only on `this_device`. It needs planted mistakes that show it lets nothing else through.

## Reuse from the listening test
It is in the git history: `git log --all -- spikes/listening/build.py`. It ran in Live, and is not product code. Worth reading: the Set up routine and `watch()` in `listening-test.js` and `build.py` (an input rests after a second of silence), how `pfft~` and `poly~` are laid out (a window of 4096 at full speed, and one of 2048 at an eighth of it, both with 4 overlaps, now 8 for the slow one; started at different times), and the settings for the floor (-100 dB) and the averages.

## Traps
- **GenExpr:** the documentation does not say what a `History` reads after it was written, so read each one once, first, and write it once, last. A variable is only known inside the braces where it was first set. Words of C++ such as `short` cannot be names.
- **A guess:** `song.genexpr` reads its delay lines inside a loop. Max's documentation allows loops, and does not say anything about that.
- `plugsync~` tells the beat in a message. Until a jump is told, the sound goes to a bar past the old end, which is never a whole one. So a loop could lose that much of its first bar. In the first run in Live, every bar after a jump was complete.
- An edit, a solo, a switch or a new tempo by hand in the middle of a bar: that bar does not count anyway. Throw the stretch away or send it with its old edit number, as `INTERFACE.md` says.
- The low rows use a window of 341 ms. A piece's tables are complete 0.28 seconds after its end, plus as much as the sound is late. Of a low tone that ends on a bar line, up to 6% of a bar's energy is booked to the next bar.
- `listening` answers `'sample rate too high'` above 48 kHz. The device says so.
- The pretend `poly~` in `tests/pretend-audio.ts` has no filter, so there a high tone also shows up at a low pitch. Real Max filters it out.
- Live loops without the position signal stopping. A jump has to be seen from the position itself.
- Two old single reads of the tables took 123 and 309 ms, cause unknown. The ring of tables is there for that.

## Next steps
1. **Done:** the audio code, the script side, Set up and Save, and a run on a real song of 72 tracks in Live (`LIVE_CHECKLIST.md`, "A real song against its export").
2. **Not tried in Live yet:** each sound on its own time with slow plugins, a recording and a deleted clip while it listens, and what the device costs on the CPU meter. They are in `LIVE_CHECKLIST.md`, "The listening on a real set", steps 5 to 7.
3. The tool on the Master, where nothing comes in late: what has to be shown first is in `LIVE_CHECKLIST.md`, "Next in Live".
4. The Master's effects. Live lets the tool hear them, one audio buffer late. `core` needs a design for it first.
