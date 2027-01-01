# Handoff

What was learned on the way, and how `live` works. What is built and what is next: `GUARDRAILS.md`, "Order".

## Where things stand
- **`core` is built:** sound to picture, what has been heard, groups, and selecting and moving. The picture was right on one real chorus (`GAPS.md`, "What a real chorus showed").
- **`live` is being built** in two steps, agreed by the user on 2026-12-30. Step 1, reading the set, passed in Live that day. **Step 2, listening, is the current one.** Nothing draws yet. What comes next: `GUARDRAILS.md`, "Order".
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
| `edits.ts`, with `clicked.ts` | What counts as an edit |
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
- While stopped, clicking around in the song changes the values of automated sliders.

| Of | Read | Watch |
|---|---|---|
| `live_set` | `tracks`, `return_tracks`, `tempo`, `signature_numerator`, `signature_denominator`, `loop_start`, `loop_length`, `is_playing`, `current_song_time`, `master_track` | All but the last two |
| `live_set view` | `selected_track`, `detail_clip` | Both |
| `this_device`, and what it sits in | `canonical_parent`, up to a track | |
| A track or return | `name`, `color`, `solo`, `devices`, `output_routing_type`, `mixer_device`, `has_audio_output`; tracks only: `is_foldable` (1 is a group), `group_track`, and if not a group, `arrangement_clips` | All but `mixer_device`, `has_audio_output`, `is_foldable`, `group_track` |
| Its `mixer_device` | `panning_mode` (1 is Split Stereo Pan), `sends`, `panning`, `volume`, `track_activator` | `panning_mode`, `sends` |
| Those sliders and switches | `value`, `automation_state` (0 none, 1 active, 2 overridden). Sends also `state` (0 is in use) | All |
| A clip | `start_time`, `end_time`; the clicked one also `is_audio_clip`, `start_marker`, `end_marker`, `loop_start`, `loop_end`, `looping`, `muted`, and for sound `warping`, `gain`, `pitch_coarse` | Only the clicked clip (`detail_clip`), never `start_time`. For MIDI also `notes`, which only says that something changed |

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
| How `output_routing_type` and names look when announced is not written down anywhere | They are read again |
| Announcements of clips come many times a second during a drag | Between two readings of all clips, Live gets twice the time that the last one took, and at least 150 ms. A test fails only if both are gone |
| A recording ends without a word about its length | Every clip that was new to the tool while the song played is read again 100 ms after playing stops. The 100 is a guess, and no test holds it. If the tool was opened while the song played, that is every clip once |
| Without Warp, some places inside a clip are in seconds, and the documents do not say which | Both are tried |
| Without a loop, the loop's edges are the clip's own markers, and a trim may or may not move them along | Both count as a trim |
| A clip in the Session view is on no track's list | It is not part of the song |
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
| ... left out | The track that holds the tool (also when the tool is inside a rack), and a track with no sound output (`has_audio_output` 0, MIDI without an instrument) until it has one. Look again when its devices change. A group is always listed |
| ... `drawable` | `split pan` if it or a group around it has `panning_mode` 1. Else `goes to another track` if its output, or that of a group around it, is not where it should go: the name of its group for something inside a group, `Master` for anything else. A track in a group that goes straight to `Master` passes the group by, so it is not drawn either. Else `yes` |
| ... `feeds` | Every return whose send is up (value above 0) or has active automation, by its own sends or by those of a group around it, and whose `state` is not 1. The first send belongs to the first return, and so on |
| `mixer moved` | `on` from `track_activator`. `pan`: the exact value x 50. `faderDb`: from 0.4 up `40 * (value - 0.85)`; below that Live's own text (`-24.0 dB`), and `-inf` at the bottom. The three automation states |
| ... after a comeback | Something deleted and undone is new: its `mixer moved` and overridden sends are sent again |
| `send changed` | A send's value, on/off (`state`) or automation changed. `automation` is its state now |
| `selected` | The master and the tool's own track keep what was selected before. `none` until something else was |
| `playback` | When playing starts and stops, with `current_song_time` |
| `edited` | See below. Its number goes up by at least 1 for each source, every time |

## What counts as an edit
| What happened | Which bars |
|---|---|
| A clip was added, removed, moved or replaced | Where it was, and where it is now |
| A clip's edge was trimmed, and the rest still plays the same | Only from the old edge to the new edge |
| The clicked clip's gain, mute, warp, transpose, loop or start point, or its MIDI notes changed | All the bars of the clip, before and after |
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
Approved by the user on 2026-12-30, after step 1 passed in Live. This is the design. Only the audio code is built.

## What it has to do
1. **Set up:** one press fills in the inputs of every copy of the tool at Post FX, and skips those that are right.
2. **`measured` and `group measured`** for every source and group: `INTERFACE.md`, "Messages for now" and "What `core` expects of `live`".
3. **Save** writes the messages of one playthrough to a file, with "track 5" for a name, so that `core` can work on them outside Live. There is no window yet, so this is how the step is checked.

## How it passes, in the user's Live
- Play the known chorus once. What `core` makes of the messages matches the export: 9 in 10 of the tracks, groups and returns within 40 dB of the loudest are within 1 dB and in the right place. Same limits as the test device: `LIVE_CHECKLIST.md`, "Spike: listening to every track at once".
- A click on a bar line lands in that bar, on a track with slow plugins and on one without, and on one with Track Delay (`GAPS.md`: not known yet).
- A track that is off adds nothing. Nothing clicks.

## What exists
One folder, `src/live/listening/`, with one way in, `index.ts`: `listening(tables, sampleRate)` says which quarters of a bar were played and what each input played in them. Nothing in the device uses it yet.

| File | What it does | State |
|---|---|---|
| `audio/song.genexpr` | Runs for every sample. Numbers every part of a bar and every jump, and says which number the sound belongs to now, for each of the two windows | Passed in Live on 2026-12-30. In quarters of a bar on 2027-01-01, in a real song |
| `audio/place.genexpr` | Runs for every step of the analysis. Adds the energy to the table of that number, by row and position, and wipes the table when its turn comes | The same |
| `audio/awake.genexpr` | Lets an input rest after a second of silence | Ran in Live. Whether an input really rests there was not looked at |
| `steps.ts`, `sound.ts` | Which rows a step belongs to. From a table to the 1980 numbers of a message | Passed in Live on 2026-12-30, and with the cut at 20 kHz on 2027-01-01 |
| `tools/device/gen.mjs` | Runs the GenExpr files outside Max, stricter than Max where its documentation says nothing | Used by the tests |

`tests/listening-*.test.ts` play made-up sound through the audio code with a real Fourier transform (`tests/pretend-audio.ts`).

## The tables
- **`tNow`** (4): the newest number, where `tPast` was written last, the piece every input has heard by now, and the part it stopped after. The last two are below 0 while nothing plays.
- **`tPast`** (400,000 x 3, about 8 seconds): for each sample, the piece, the part, and how many samples ago that part began. It goes round.
- **`tHeard`** (32 inputs x 2 windows) is written by the script: how many samples ago what an input hears now has faded in.
- **`tLog`** (64 rows by number: the number, start and end in beats, whether playback jumped there, and the number of its piece).
- **`tSong`** (6) is written by the script: beats in a bar, parts in a piece (counts from the next bar or jump), samples until every input has heard a moment, the length of `tPast`, and the two fades in samples.
- **`tWanted`** (1 x 32 inputs) is written by the script: hear this input in parts. It counts from the next piece on, and `tKind` (32 tables x 32 inputs) keeps what counted for each.
- **`tEnergy`** (32 tables of 3960, x 32 inputs): 60 rows of 33 positions where left and right agree, then the same again where they do not. The short window fills rows 22 to 59, the long one rows 0 to 21.
- **`tStamp`** (table x 2 windows, x 32 inputs): the number that is really in a table. **No stamp means silence,** not an old table.
- **`tRows`** (3072 steps x 5, from `stepsFor`, the last for how fast the averages follow at this sample rate) and **`tBlend`** (32 x 3072, x 3), the averages for comparing left and right.
- A table goes by its number modulo 32. With parts of an eighth of a bar, the script has about three bars to fetch one.

## Design
- **The sound is cut in the audio, not in the script.** The script can be late by 100 ms and more, seen in both spikes. `plugsync~` gives the song position in beats as messages (7th outlet), and `plugphasor~` where in the beat it is, exact to the sample. Together they give the exact position as a signal. It is delayed by as much as the sound is late, and by half an analysis window, so that each step of the analysis knows which part of the song it heard.
- **A bar is cut on a fixed grid** of 8 equal parts. Each new part, and each jump, gets the next number. The energies go to a ring of tables, one for each number, so the script has several seconds to fetch them. A table is wiped bit by bit before its turn comes, because wiping 30 at once could click.
- **Most sources use one table for a whole bar.** Only those whose own or whose groups' sliders are moved by automation use one for each part. The script then joins parts with the same sliders again.
- **Far enough to matter** (the user's demand about memory): parts are joined while the fader stays within 1 dB and the pan within 2 units of where the stretch began, and on/off is the same. **A guess,** to be measured: a group of 20 tracks over 100 bars, its volume automated throughout, took about 380 MB in `core` at 10 reports a second and 1.5 GB at 40.
- **Sliders are matched by song position,** never by when a message arrives. Every announced value is kept with the position at that moment.
- **How late the sound is:** each device has `latency_in_samples`. Add them up along each path from a track to the Master, also inside racks, and take the longest. **A guess:** one set gave 49.1 ms, with 48.9 ms of plugins on one track.
- **Off means zeros,** for a track that is off itself. Live lets it be heard all the same: `GAPS.md`.
- **Left and right are compared over a quarter of a second** (`DESIGN.md`, decision 24). The test device has that already, behind a switch. Where they do not agree, the sound is spread evenly around its spot, and 50L and 50R get two thirds. The script does that when it fetches a table, with running sums, not for each step of the analysis.
- **One copy thinks, all copies listen.** The first copy in the rack reads the set and fetches the tables of all copies, through named `buffer~` objects. Every copy fills in only its own inputs.
- **The rule against writing to Live** gets one exception: one file, only `routing_type` and `routing_channel`, only on `this_device`.

## Traps
- An edit, a solo, a switch or a new tempo by hand in the middle of a bar: that bar does not count anyway. Throw the stretch away or send it with its old edit number, as `INTERFACE.md` says.
- The low rows use a window of 341 ms. A bar's tables are complete only about half a second after its end.
- Live loops without the position signal stopping. A jump has to be seen from the position itself, and raises `pass`.
- `DESIGN.md`, `INTERFACE.md` and `LIVE_CHECKLIST.md` still say that an off track is silent at Post FX. Correct them in this step.
- Dragging a track up or down may count as an edit of its clips. Look at that in the same run.
