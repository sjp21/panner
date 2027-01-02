# What we do not know yet

What the user's sets show, the agreed fixes with their evidence, and what is still unknown. The scripts behind the numbers are in `studies/`.

## What the user's sets show
Four Live 11.3.43 set files were read for counts only: two indie pop songs, one EDM track, and a stems session that is left out here because it is not a normal mix. "Playing" means switched on, with clips.

| | Indie 1 | Indie 2 | EDM |
|---|---|---|---|
| Playing tracks | 42 | 37 | 42 |
| **Pass through a group with sound-changing effects** | **31** | **29** | **39** |
| Groups in use, deepest nesting | 12, four deep | 8, two deep | 4, two deep |
| Reach a return, directly or through a group | 28 | 2 | 32 |
| Clips on playing tracks, most on one track | 1136, 141 | 657, 56 | 4943, 733 |
| Moving volume automation, tracks + groups | 2 + 2 | 0 | 6 + 2 |
| Moving pan automation | 1 | 0 | 0 |
| Pans between whole numbers | 23 of 50 | 23 of 38 | 9 of 47 |
| Locators | 0 | 0 | 0 |

**None of the sets use** Split Stereo Pan, Pre sends, time signature or tempo changes, the crossfader, frozen tracks, or tracks sent into other tracks. So those limits cost nothing here. The rule against counting twice is simple: draw only what reaches the Master directly or through groups, and name anything else.

## Agreed fixes, tested in simulation
The user agreed to all of them on 2026-12-25. Live confirmed that fix 1 is possible, and fix 4 for single clips. `core` has its part of them; fixes 2 and 3 belong to the listening step.

### 1. Hear what groups do (new, and the most important)
The design said effects on groups are not heard. In these sets that is 74%, 78% and 93% of the playing tracks, mostly EQ and compression. The picture would be wrong for most of the mix.

**Fix:** also listen to each group, after its effects. Compare it with what its tracks should add up to, row by row. The difference is what the group's effects did, and it is applied to each track inside.

Script: `studies/group_effects.py`.

| Test: three tracks through a group with EQ and compression | Typical error | Worst 5% of rows |
|---|---|---|
| Ignoring the group | 0.9 dB | over 7.9 dB |
| Listening to the group | 0.0 dB | over 0.3 dB |

- It also corrects layered copies, if they are in the same group.
- It costs one more input per group. Indie 1 needs 57 inputs for what plays, 81 for everything.
- It does not follow a group effect that changes stereo width.
- **Saturation needs a limit.** Found by the design session and reproduced here. A saturator creates frequencies the tracks never had, so the comparison there divides by almost nothing: 73 to 82 dB of false boost in the test. A bass would appear in places it never was, as loud as 13 dB below the peak. This matters: 23 of 37 playing tracks in Indie 2 go through a saturated group, 18 of 42 in the EDM set, and 4 of 42 in Indie 1.
- **So:** always apply cuts in full, boost only where the tracks have real sound and never by more than 12 dB, and draw what is left over as the group's own sound, like a return. In the test, tracks plus leftovers then matched the real total within 0.01 dB, nothing false was loud enough to be drawn, and the EQ results above did not get worse. One made-up sound; the 12 dB limit is a first guess.
- **Changed on 2026-12-28: a boost of 12 dB or less goes to the tracks however quiet they are.** On the real chorus, one group's effects lifted everything above 10 kHz by about 10 dB. Its tracks were more than 40 dB below their loudest row there, so their own air was drawn as the group, at places where no track sits. The amount was right, the owner was not. With the new rule, that group and one other have no sound of their own left that could be drawn (loudest row under -60 dB), and every row of the picture keeps its total. The saturated bass still passes its test, because saturation lifts those rows by far more than 12 dB. Tried in a copy; not built. All other tests pass with it.
- **What the new rule can get wrong:** a quiet track, more than 40 dB down, with new frequencies from saturation right on top of it. It can then be drawn up to 12 dB too loud there, and those new frequencies are missing where they really are. A made-up case from the review: a pad at 38L, 40.5 dB down, and new bass harmonics at C, 29 dB down. All of it is drawn at 38L and C stays dark. The old rule does the same for any track less than 40 dB down. If it shows up in a real song, compare where the group was heard with where its tracks sit.
- **There is a jump at 12 dB.** For a quiet track, a boost of 11.9 dB goes to the track and one of 12.1 goes to the group. A stronger EQ boost than that would bring the old problem back.
- Confirmed in Live: a group can be heard after its effects and before its fader.

### 2. The low end: two windows
Keep all 60 rows. Below 250 Hz use a long window (341 ms), above it a short one (85 ms).

| | One short window | Two windows | One long window |
|---|---|---|---|
| A 60 Hz tone in its own row | 39% | 97% | 97% |
| A 42 Hz tone in its own row | 22% | 80% | 80% |
| Low kick counted in the bar before | 3% | 22% | 22% |
| Snares, hats and vocals stay sharp in time | Yes | Yes | No |

- Fewer, taller bass rows were considered. With one short window they would have to be about 47 Hz tall, which puts kick and bass in the same row.
- The lows can be listened to at one eighth of the sample rate with the same result, so the extra cost should be small. It was not measured by itself.
- Where the windows meet, levels match within 0.1 dB if each analysis step is split between the rows it overlaps.
- Never count only windows that fit fully inside a bar: a downbeat kick then reads 11.8 dB too quiet with the long window.
- Scripts: `studies/two_windows.py`, and `studies/low_rows.py`, which confirmed the gap separately.

### 3. Wide and flipped sounds: compare left with right
For each moment and frequency, check how well left and right agree. The part that agrees is placed by its left/right balance, as before. The part that does not is spread across the width.

| Sound | In the center before | After |
|---|---|---|
| Mono, center | 100% | 100% |
| One side flipped | 100% | 21% |
| Right side 5 ms late | 97% | 60% |
| Two unrelated sides | 34% | 27% |
| Mono at 35R | Stays at 35R | Stays at 35R |

- How: take the phase difference between left and right in one moment and frequency. The share that agrees is `(1 + cos(difference)) / 2`. The rest is spread evenly around the spot its balance points to, as far each way as there is room: across the whole width for a spot at C, and not at all at 50R. Script: `studies/wide_sounds.py`.
- **Changed on 2026-12-26.** The rule before this spread what both sides share across the whole width and sent the excess to the far edge. It drew a bright line at 50L and 50R for any reverb, even at C: 6 to 7 dB brighter than anything between them. With the new rule the edges are 2 to 4 dB darker than the brightest spot between them.
- It needs no extra saved data, and moving a pan by math keeps the level right (within 0.05 dB). Where the wide part sits is less exact: see "Known limits".
- Reverb will look wider than in the mockup.
- **Changed again, agreed on 2026-12-29, for the listening step.** In a single moment, two unrelated sides agree by chance half the time, and that half was put in the middle. So the agreement is judged over about a quarter of a second: a running average of left times right, divided by the averages of left and right alone, and never below zero. Tried in a copy of the listening, on made-up sounds: of two dense takes hard left and right, 23% lands in the middle instead of 40%, where an even spread is 15%. Of noise, 16% instead of 20%.
   - It does not put the takes at their sides. Two dense takes and a wide pad can be the same data, so both are drawn as wide. The user agreed to that.
   - A voice in the middle of a wide pad gets no better: 43% instead of 46%, where 58% is right.
   - On the three songs, 8, 12 and 33% of the spots change by more than 1 dB.
   - It needs three more numbers for each frequency of each track. In JavaScript the extra time is about zero. In Live it added 0.4 points on the CPU meter, next to about 12.5 for the rest of the listening (the user's test on 2026-12-29, one section, sound on 33 of 81 inputs).
   - `studies/wide_sounds.py` and the table above still go by the old rule.

### 4. Clips: watch only the one being edited
Watching every clip would take an estimated 8-13 seconds to set up in the EDM set. To edit a clip you click it first, and Live has a "detail clip" that can be watched. Confirmed in Live for single clips. Several clips at once: "Clips that are changed together".

### 5. Locators: left out of the first version
None of the sets has one. Whole song and Loop cover how the user works today.

## What would settle the rest
**Three real pan decisions** from the user: the part, where it ended up, and why. They show whether the picture would have pointed to the same place. Nobody has tried that yet.

## Settled for `core`
Agreed by the user on 2026-12-26. The answers are in `DESIGN.md`. Only these are not:
- **Between two of the 101 places,** a dry sound goes to the nearest one. Halves go away from the center, as Live's own display does (30.5L shows as 31L).
- **A compressor on a return** is a known limit for reverb learned by solo: when the track's fader moves, it would not react evenly.

**A group counts only with its tracks.** If one track is edited while its group plays, the track's take is thrown away but the group's is not, and comparing them would give the group the wrong effects. So a group's bar counts only when every track in it that is on was heard in the same pass. Built in step 3 of `core`. Since 2026-12-31 a track that was turned off while the song plays has to tell about that bar too, because it may have been on for a part of it. `live` has to send silence for it, as `INTERFACE.md` asks. If it sent nothing, the group's bars would not count until the song is stopped and started. A track that was off by hand before the song started holds up nothing.

**Still open:** turning on a track that was never heard makes the line say "Changed since you played it", though nothing changed. The wording can wait for `view`.

## Open for `view`
The picked look (`DESIGN.md`, "The look") has neither of these. Ask the user before adding or dropping them.
1. **Parts of the mockup that no walkthrough mentions.** It has a list of all tracks with their pans, a search box, and a list of tracks near the selected one. None of them is in `WALKTHROUGHS.md`. A list of all tracks would also need tracks that have not been heard, and `Picture` does not offer those yet.
2. **The mockup's drag handle for a track.** The tool only reads from Live. The new line has a handle, but it only moves the line.

## Where a sound sits, while it changes
Measured on 2027-01-01 with 59 made-up tracks of 16 bars, where the right answer is known, and on parts of two real songs, not in Live. The rule is in `DESIGN.md`, "The look": a bar with its neighbors when stopped, the current moment while playing.

| On average, and at worst | All its bars, as it was | Now |
|---|---|---|
| Dry verse before a wide chorus 9 to 15 dB louder: purple when stopped | 30%, 100% | 0.4%, 2% |
| The same: the count misses it | 47%, 100% | 4%, 17% |
| The same while it is played again: purple | 30%, 100% | 0 |
| New dry note after faint stereo noise: purple in its first bar | 10%, 71% | 0 |

What it gets wrong:
- **In long sections the count takes in more wide sound,** because every bar has its own chance to stick out: 16% of the spots of wide sounds in 16 bars, and it was 8%. In one bar it is 6%, and it was 5%.
- **A dry bar right beside a much louder wide one can be missed,** because the wide one is added to it. That is the 4% above.
- **The colors of wide sounds change a little more while playing:** on the two songs, 2 to 3% of the spots from one picture to the next.
- **A dry sound with a stereo reverb inside it stays 23 to 29% purple.** That was so with every rule that was tried. The listening smears it, so choosing other bars cannot fix it.

**Pans that automation moves** no longer make a track purple (`DESIGN.md`, "The look"). Checked in `core` with made-up messages, not in Live. What is left:
- **An Auto Pan device still makes a dry track purple** once it goes far enough. It moves the sound before the slider, so the tool cannot tell it from a wide sound. When stopped, that is so if it was heard at 17 places in a row, about equally loud, in three bars. Next to 50L or 50R, 9 places are enough. While playing, it goes by where the sound is at that moment: moved 5 places a bar, 12% of it is purple, and the count misses it 35% of the time. The same is true of a plugin that moves the sound. It stays like this for now.
- **What a group's effects add where its tracks are silent can still be purple.** Say a dry track is swept inside a group with a saturator. The track itself is blue. The new overtones move along with it, but the tool hears them as the group's own sound, and the group's slider stands still, so they look wide. In a made-up mix, 47 to 99% of them were purple over a sweep from 20L to 20R. It was the same before. If only the group's pan is swept and the track in it stands still, they are blue.
- **Close to 50L or 50R a whole track is squeezed into a few places,** also a pad. An even pad counts as a track at a few places from about 42L or 42R on, turns blue at its far end from about 43L or 43R on, and is all blue only at 50L or 50R. It is the same when its slider stays there.
- **A big song with many swept tracks is slow the first time:** 17 to 20 seconds with 100 tracks and 100 bars, 20 of the tracks swept in 16 steps in every bar, and it is 5 to 6 without a sweep. Each step is judged on its own. Showing 8 bars of it takes 0.6 to 0.7, and a frame of the moving picture 0.1 to 0.2, hardly more than without a sweep. A set nearer to a real one has 40 tracks over 100 full bars, 4 of them swept in 16 steps in every bar. It was measured with the math before this rule and with it: 2.4 and now 4.2 the first time, and 0.7 and now 1.1 when the pan of a group of 10 is let go. With sweeps in only 16 of the bars, the first time was 1.8 and is now 2.1. If Live cuts every bar into 64 steps, it was 5 and is now 13. How many steps Live gives is not known. Dragging the fader of a swept track by hand judges its whole path again at each move: 0.3 in that set before, and 0.8 now. For a track that is not swept it is 0.1, as before. Nothing on the page asks for these lists yet, so judge that with the real page. Sweeping one group's pan costs as much as sweeping every track in it. It could be made faster by letting pans less than one place apart share one answer, but that saves about half at most, and wide sounds are then a little off.

## Decided while building step 3 of `core`
On 2026-12-26, while the user was away. All of it is easy to change.
- **The effect is worked out once,** when the bar is heard, and kept. So a group is never compared with tracks that joined, left or changed later.
- **Something in the group is moved by hand, edited, deleted or taken out while the bar plays,** or is on for only some of it: that bar of the group does not count. What was known before stays. If a track in it was heard anew in that bar, the "changed" line names the group.
- **A move close to a bar line** can cost the group both bars, because the tool cannot tell in which of the two it was heard. A fader or pan that is moved and put back within a quarter of a bar can be missed: the group is then a little off until the next quarter, and that bar until a replay.
- **While a fader or pan in a group is being dragged, the group's effects hold still** at the last that was known, as long as that can explain what came out of the group, wherever the slider was in that piece. If it can't, they are guessed (next line). So if they react strongly to the move, such as a limiter that a track is pushed into, the track can be shown too loud until a moment after the drag. In made-up messages, a push of 12 dB into a hard limiter was up to 12 dB too loud in half a second, and 6 dB in three.
- **While a fader is moved the first time that a group is heard, the effects of the group that the sound goes straight into are guessed.** The same goes for a track that comes in while its fader is moved, at a pitch where nothing in the group played before. A sound that was heard during a move can't always tell the move from an effect, so nothing is taken for an effect that the move can explain. A group around that one is not guessed, because the tool hears what goes into it. In made-up messages at 120 BPM, with a group that turns down by 9 dB, at worst:
  - A ride of 6 dB over three seconds is off by 0.3 dB, and by 0.7 with short drum hits. One of 12 dB over two seconds: 0.8 and 2.1. Over a second and a half: 1.2 and 4.0. In eight recordings from real Live (2027-01-01), the first was up to 0.6 dB off, twice as far as in the made-up messages, and the second up to 0.5 and 1.2. Likely because the slider that Live saves with a beat can be more than a beat old.
  - **12 dB within a second or less can still be 9 dB too loud** for a beat or two, and that fades in about three seconds.
  - Small effects can go unseen until a piece without a move was heard: those of up to as many dB as the slider moves in about a second.
  - If one group turns up and the group around or inside it turns down, a quick move can be further off than if neither was known, by as much as the inner one does.
  - What automation does to a slider within a piece is still taken for an effect, as it always was without a move. Now that also shows while something else in the group is moved by hand: with two sliders swept by 6 dB, up to 5 dB for a moment, where it used to hold still.
  - A quick dip and back to the very same place, just before a ride, can make the first beats of that ride nearly as far off as if nothing was guessed.
- **A new solo of a whole group starts with what the full mix knows about its effects.** If a fader or pan is moved at once, that can be wrong until a moment after the move, when the effects change as the solo starts, when a loud track that drove a compressor is turned off just then, or when the group is inside another group that isn't soloed, because what that one does is not known yet. It is then off by as much as the effects differ: 10 and 15 dB in made-up messages. The same solo again goes on with what it knew.
- **A solo of only some of a group's tracks starts without its effects,** because an effect such as a compressor may do something else with one track than with all of them. So if such a track is moved before it was heard without a move in that solo, it is shown without the group's effects until a moment after the move.
- **A nudge of less than 1 dB** can cost the group the bar after it too, if `live` goes on saving the old slider until the end of the bar. The listening that is being built does that.
- **Unmuting a track in a group while the song plays** has the same weakness: the switch is saved in one place for the whole quarter. In made-up messages the track was up to 0.6 dB too soft for a moment, and 0.3 dB in that bar until a replay. Or the group showed as a sound of its own for a few seconds. Not fixed. In four recordings from Live (2027-01-01, unmuted at beats 8.3 and 8.7) it did not happen, because the listening part leaves out the quarter in which a track is unmuted. The track then comes in like any sound that starts: 4 dB down at first, and right after about 3 seconds.
- **A track that is deleted or leaves a group** names the group in the "changed" line, in the bars where the group was heard with it. Nothing else would say that it is still in what was heard.
- **A track that starts or stops going to another track** counts as leaving or joining its groups.
- **A group's own sound** disappears when everything in the group is off.
- **A track that was off when its group was heard** is not turned down or up by that group until the next replay, unless other tracks had sound at the same frequency.

## Decided while building step 4 of `core`
On 2026-12-26. All of it is easy to change.
- **The outline goes by the loudest bars of the section, and the spread by their average,** also while the song plays, so they hold still.
- **A reverb learned in only some bars of the section** is used from those bars. It is called "not included" if it was learned in none, or if automation was turned back on after a solo in one of them (2026-12-28).
- **A return that is off** adds nothing to the outline and is not called missing.
- **An edit to a group** also forgets the reverb of the tracks in it, because the group's own sends may carry it. `core` cannot tell whose send it is.
- **LUFS never has the reverb on returns.** While the song plays, that cannot be told apart from everyone else's, and the number would jump at every start and stop. "The last three seconds" go by the sliders at the time.
- **Two pans moved together,** as when several tracks are selected in Live, both lose their color. So `Picture.moving` is a list.
- **While playing, a group's effects** are worked out piece by piece (2026-12-31; they were those of the last full bar, and on three real songs that was wrong by 1.5 dB or more at 3, 12 and 5% of the spots). A piece lasts until everything in the group has been heard equally far. What came out in it is then compared with what went in. Until then, what the effects did last holds.
- **A track that never sends anything while it is on** keeps its groups from being compared, so they are drawn without their effects.
- **A track that is turned off by hand** may still sound in the piece it was turned off in, and its report of that piece may come late or never. So that piece is not compared, and what the effects did last holds. What was off before the song started to play holds up nothing.
  - The listening part of `live`, not merged yet, goes on sending silence for what is off. Then nothing is held up for longer than that piece. This is tested outside Live only. If nothing came, the group would keep its old effects until the next bar, again after every jump. In a loop of one bar it would never be compared again until the song stops.
  - While a group is off since play was pressed, the groups in it are mostly not compared. So for about three seconds after it is turned on, the sounds in those inner groups can be drawn with what the inner groups' effects did before, or without them if they were never heard with that group on.
  - If something was off when play was pressed, and the message that it is on comes after the reports of the piece it was turned on in, its groups are compared without it. Then they can be wrong for a few seconds. The listening part of `live` is built to say it first, but which order Live gives is not tested.
- **A track that is deleted, or leaves its group, while the song plays** is still in what the group plays in that piece. It shows as the group's own sound, or makes the others in it too loud, and fades within a few seconds.
- **The first time through,** the loudest spot right now is 0 dB until one bar is full. If a slider already moves then, that bar counts with the slider as it was before the move.
- **A track has no outline, spread or LUFS** until one bar of the section is full, also while the song plays. A group's LUFS while playing has every track in it.
- **LUFS goes by how long a bar lasted when it was heard,** so it does not change with the tempo until a replay. In the picture, half as fast means twice the energy in a bar. So while some bars are replayed at a new tempo and others are not, they do not compare exactly: 0.4 dB apart at 10% faster. The line about changed tracks shows until the rest is replayed.
- **A switch turned on or off during a solo** keeps what was learned before, but that bar teaches nothing. Nor does a return that plays while a return before it is off.
- **The moving picture starts** when the first sound arrives, not at the press of play. Until then the loudest bars stay. Sounds that have not arrived yet are missing, so `view` has to wait for the whole stretch before it draws.
- **A sound that stopped** fades by 4 dB a second and never quite reaches silence. `view` has to hide what is too soft to matter.

**Decided while building solo** (2026-12-31, for the user to judge; all of it is easy to change):
- **Before anything is played in a solo,** the picture is empty and says so. Showing the track as it was in the full mix would be quicker to look at, but it would be an estimate: the reverb would be missing, and the group's effects would be those of the full mix.
- **Zero dB is that of the full mix,** so a quiet track does not light up when it is soloed.
- **Only the last solo is remembered.** It is there again when the same thing is soloed again.
- **Selecting a track that is not soloed** shows no outline until the solo ends.

**To be judged by ear and eye,** each a number with a name: the middle 80% (`spread.ts`), smoothing over one second (`now.ts`), one second before a slider counts as let go (`drag.ts`), and the 12 and 40 dB limits for groups (`effects.ts`).

**How long it takes,** on a cloud computer, with 100 tracks and 100 bars full of sound, which is more than any real song (`tests/speed.ts`):

| What | Showing the average | Showing the loudest bar (2026-12-31) |
|---|---|---|
| A pan starts to move | 0.02 | 0.1 |
| The same pan moves on | 0.02 | 0.01 |
| A fader starts to move | 0.02 | 0.1 |
| The same fader moves on | 0.02 | 0.05 |
| Letting go of a slider, or turning a track off | 0.4 to 0.6, once | 0.03 to 0.1, once |
| The picture after a stop | 0.3, once | 0.05, once |
| The same with all 100 sounds asked about one by one | not measured | 1.3, once; then only what changed. Since 2027-01-01 this is part of the table below |
| The outline of a selected group of 40 tracks, and again after one of its faders moves | 0.08, then 0.01 | 0.2, then 0.1 |
| The outline of one selected track | 0.003 | 0.03 |
| The moving picture, for each frame, with 60 groups | 0.03, plus 0.07 to 0.09 to take in a stretch of every track and group | the same |

Each sound now has to be placed in every bar, and not once for the whole section. That is where the 1.3 seconds go. It is for 100 bars of the biggest song, and it is why `core` has to run beside the page and not on it.

**What kind of sound is where** (`Picture.everywhere`), in the same song, measured on 2027-01-01 on a slower computer. Every track sits at one place in every row and is wide around it, which is the most work there is. The times include the picture itself.

| What | Seconds |
|---|---|
| The first look | 5 to 6, once. 1.0 of it is the picture itself |
| A pan or fader starts to move | 0.2 |
| The same pan moves on | 0.02 |
| Letting go | 0.05 to 0.2, once |
| Letting go of the pan of a group with 40 tracks | 2.1 to 2.2, once |
| Another section of 8 bars | 0.25, once |
| The whole song again after that | 0.4, once |
| The picture after a stop, when every track was heard anew in one bar | 0.5, once |
| The moving picture, for each frame | 0.1 to 0.15 |

The cause is the same: 10,000 bars are placed once for the total and once for each sound by itself, and each of them is then added up over its neighbors and compared with the loudest bar so far. Judging where a sound sits takes about a third of the first look, because it is done for every bar. Once this is known, the sounds one by one cost nothing more.

Each sound is kept in parts of 10 bars. When one bar of a track is heard, 3 bars are judged again and 10 are taken apart again, or 20 at the edge of a part. Before, it was all 100. That takes 155 MB more in this song: 356 MB in all, and it was 201.

So the moving picture can be redrawn about 7 times a second in the biggest set. Shorter stretches cost as much each as long ones. Nothing was measured in Max's own browser, which is older.

## What a real chorus showed
Six bars from one of the user's songs on 2026-12-26, exported as single tracks, and only their average. Only numbers are kept here.
- **The picture against the Master,** row by row: typically 0.07 dB apart, 1.2 dB at worst. Without the groups' effects it was 1.6 and 7.3 dB.
- **By ear:** the user placed three dry sounds and named two empty spots before seeing the picture. The picture agreed.
- **Reverb hides the gaps.** The plain picture did not read. It did once everything more than 30 dB down was hidden and each sound was drawn about 8 units wide. That is for `view`; no number in `core` changed. Since 2026-12-28 the look shows wide sound and returns in their own colors, down to 45 dB.
- **What fills the gaps** (2026-12-28): between 300 Hz and 5 kHz, about 95% of the wide sound is three wide tracks and 5% is reverb on a return.
- **Not judged:** the width of the reverb, the 12 and 40 dB limits, and turning off one track in a group.

## What a second song showed
Ten bars of a bigger song on 2026-12-28, with 39 sounds in the picture. Every setting of the picked look, and the limits for failing, were written down before the song was opened. **The look failed.**
- **What went wrong:** a drum with narrow lows and wide highs was called wide at every frequency. So its lows were purple, and smeared out. "Open" was wrong at 8 of 581 spots, by up to 8 dB. Whole rows were up to 3.2 dB off, and single spots up to 21 dB too quiet. `core` itself was right.
- **The fix:** decide within half an octave instead of over all frequencies at once, and take the brightness from everything together, not from the sounds one by one (`DESIGN.md`, "The look").
- **After the fix:** "Open" was wrong at none of 642 spots, and the level was at most 0.3 dB off. No spot with sound looked open. 511 of 512 spots with only wide sound were purple. On the first chorus "Open" is wrong at 3 of 1,234 spots, all within 0.1 dB of the limit, and 1.2% of the spots with sound look open, none louder than 41 dB down.
- **Still under a limit:** 21 of the 24 tracks that are the loudest at their own spot could be seen there. That is 88%, and the limit was 90%. On the first chorus it was 17 of 18. The outline and the card still show the others.
- **Not the Master's effects.** They were on in the first export, so the user exported it again without them. An agent that did not know the first answer found the same: the old rule wrong at 7 of 588 spots, the new one at none, and 20 of 23 tracks to be seen. 53 of the 87 files with sound were the same in both. The rest differ a little, probably because some plugins and warping play differently every time.
- **`core` against the clean Master,** row by row: typically 0.002 dB apart, 0.7 at worst. This checks the total and not each track: with one track left out, the group's own sound fills the hole.
- **For the next exports:** in Live's export window, "Include Return and Master Effects" has to be off. Otherwise every track goes through the returns and the Master's effects.
- **Not judged:** the song has no reverb return, so gray was not tried. The user has not been asked yet what they hear.

## What a third song showed
Sixteen bars of a sparse song on 2026-12-28, with 6 sounds in the picture. It was the fair test of the corrected look: nothing was changed after it was opened.
- **The correction held.** 0.4% of the energy was called wide though it sits in one place. With the old rule it was 14%. "Open" was wrong at none of 629 spots, no spot with sound looked open, and all 5 tracks that are the loudest at their own spot could be seen.
- **One limit was broken:** 2 of 907 rows were more than 2 dB away from the Master, 2.7 at worst (typically 0.1). There, two tracks play the same notes and partly cancel. `core` adds up energy, so it cannot know. It is the same limit as for layered copies.
- **Not judged:** no reverb return here either.

## Does it hold for any mix?
The user asked on 2026-12-28 whether it works for all genres. **Not shown.** All three songs are the user's own. So made-up mixes with known answers were tried too, 72 of them in 9 kinds, and then a fresh agent tried to break the rule. All of it is made-up audio and saved levels, not Live.
- **Held:** a sound at one place was drawn at that place, whatever the mix. That includes hard-panned, all at one spot, everything wide, drenched in reverb, and very quiet next to very loud. No steady narrow sound louder than about 37 dB down went dark.
- **Two takes, hard left and hard right, inside one stereo track are drawn mostly in the middle,** when the sound is dense, like distorted guitars. The sides are about 12 dB too dim, and spots light up where nothing was put. Clear separate notes mostly land right, and so do two separate tracks. The cause is the rule in section 3 above, for how far left and right agree: two unrelated sides agree by half on average, and that half goes to the middle. The change agreed on 2026-12-29 in section 3 makes it smaller, and draws them as one wide sound.
- **Dark can hold quiet sound.** In the three songs, 66 to 84% of the dark spots hold something 45 to 55 dB below the loudest spot. A wide sound is spread thin, so it goes dark long before a narrow one: a wide pad 24 dB below a steady bass was 90 to 97% dark. On one chorus it could not be heard: see "Can the dark be heard?".
- **The same sound on two tracks, hard left and right,** is heard in the middle but drawn at both sides.
- **A narrow voice inside a wide stem** is drawn as wide, unless it is clearly louder than the rest. The brightness is right.
- **A left and right that are a few milliseconds apart** show partly as a track in the middle.
- **The guessed numbers:** going from 6 dB to 4 or 8 changes the color of 1 to 6% of the spots with sound. Going from 8 units to 6 turns the loudest row of the third song wide, so 8 has little room.

## What the outline left out
On 2026-12-29 the user asked how the outline can be sure to cover all of a track, in every color. **It did not.** Measured on the three songs, with the drawing and `core`'s own levels of each track. A spot is a track's when the track alone is within 45 dB of the loudest spot.

| | Old outline | New outline |
|---|---|---|
| Spots of the tracks that are inside | 25, 29 and 20% | 100% in all three, rounded. The worst track has 96% |
| Loudest spot left out | 5 dB down | 42 dB down |
| Take a track out, draw again: what changed and was inside (two songs) | 51 and 56% | 98 and 98% |

- **Why:** it was drawn 22 dB below the track's own loudest spot, and in the drawing only around the part that sits at one place.
- **The last 2%** are mostly slight changes of color. A bit over half lie right beside the line. The cause of the rest is not known, so look at it again once `view` exists.
- **It reaches a little too far:** 5 to 7% more spots than the track has, nearly all right beside it.
- **The check can fail:** the old outline fails it, and so does the new one when it is moved 15 units to the side (32 and 37%).
- **Too quiet for an outline:** 1 of 27 sounds on the first song, 2 of 39 on the second and none of 6 on the third.
- **Not tried:** made-up mixes, reverb learned by solo, and anything in Live.
- **What it does not prove:** that a wide sound is heard as far out as it is drawn. The outline follows the picture, and the picture spreads wide sound evenly by a rule (`DESIGN.md`, decision 24). On the first chorus, the widest track has unrelated sides above 900 Hz: -0.03 to -0.08, where 1 is the same sound on both. So it is wide, but no file says how far out it is heard. The user was asked to judge that by ear on 2026-12-29.

## Can the dark be heard?
Most dark spots hold something very quiet. So on 2026-12-29 the user took a blind test on the first chorus: three copies of five seconds, one of them different. Either it alone had everything in the dark spots taken out, or it alone was complete. The rules were written down first.

| Rounds | Right | By guessing | Rule |
|---|---|---|---|
| Dark spots taken out, 45 dB down and more | 4 of 12 | about 4 | 8 would have meant that it can be heard |
| Everything 25 dB down and more taken out, which should be easy | 6 of 6 | about 2 | under 5 would have meant that the test does not work |

- **So 45 dB holds for this chorus,** at the volume the user listened at. Nothing changes in the picture.
- **It does not prove** that nobody could ever hear it. With 12 rounds, someone who notices it up to about 4 times in 10 could still score this low. Other songs, louder playback and sparse music were not tried.
- The line was at 45 dB for each spot. Everything taken out, added up, was 47 dB quieter than the whole mix. The effects of groups were copied only roughly for two of eight groups.

## To look at with the next songs
- **Turning off one track in a group.** What its saturation added stays until a replay, and no line says so. The user accepted this for now (2026-12-26). The other choice is a line, which would show at every mute in a group.
- What was not judged above.
- One that leans on reverb or delay returns, and one as unlike the first three as possible.

## How late a lost input is noticed
Measured on 2027-01-01 in the pretend Live (`tests/live-hears.test.ts`), not in Live. The second number is what the tests allow.

| What happens | Until the picture stops saying "open" |
|---|---|
| A track is added | 0.2 s, at most 0.5 s |
| A copy of the tool is deleted | 3.2 s, at most 5 s |
| Panner's own input is changed by hand or by an undo, stopped or playing | 1.2 s, at most 1.3 s |
| The same, if Live did not announce it | up to 20 s after a stop, at most 23 s |

Live announces `routing_type` and `routing_channel` of an input ([its documentation](https://docs.cycling74.com/apiref/lom/deviceio/)), and the tool watches both (`src/live/inputs.ts`). Most of the 1.2 seconds is the wait until the copy of the tool next says what it hears, once a second. It still reads all inputs every 20 seconds while stopped, in case an announcement is missed.

**An input that changed while the song plays hears nothing until the song has stopped,** also if it is filled again at once, because a piece of the song can hold some of both. A second after the stop it is read again. Everything heard of it before counts as changed from then on, so it stays "not known" until it is played again.

## When beats are missing
While the song plays, dark is "open right now" only if the last sound heard of everything is fresh. The next piece may take as long as two pieces (at most a bar), and half a second more. After that the page says that Panner missed the last few beats, until new ones come in. At 120 BPM in quarters that is 1.5 s, so a sound that starts while Live is busy can be missed for that long.

The half second comes from 63 recordings made in Live (2027-01-01, up to 89 sources). In those with nothing left out, the next piece came at most 0.42 s later than two pieces, and mostly 0.1 s or less. Where pieces were really left out, the gaps went up to 5.6 s.

## When clips play from the Session view
The song is the Arrangement: it ends where its last clip ends (decision 17). Session clips can sound outside that, and the picture has no place for them. So dark is "not known" while a bar that is shown was last heard with one playing, and the card says why, until that bar was played again with Live back to its Arrangement. Bars heard before or after it stay as they were. It goes by Live's Back to Arrangement button (`back_to_arranger`), so a track that was stopped in the Session view counts too. With no clip at all in the Arrangement, dark is never open. While the song plays, "open right now" stays as it is, because that is about what sounds at this moment, and Panner hears it. The line says that it doesn't count, and those bars are not in the number of bars heard, on the page and on the device. What was heard of them is still drawn.
A Session clip that is never launched changes nothing, also when it is put there later. **The cost:** who works only in the Session view sees what sounds, but never "open" when stopped. A launch is seen up to a quarter of a second late, so one at the start of a bar also makes the bar before it "not known". After a stop, "open" is about the Arrangement, also while the button is still lit. **Not tried in Live yet:** that the button is announced at the moment of the launch.

## Dark after a pan was moved
Dark is "not known" while a hand moves a pan, for the second after it, and while the song plays until every group around it was heard again, because the group's effects may add a sound at the new place. Two short moments stay wrong, measured outside Live (2027-01-01): about 0.1 s before Live has told of the move, and 0.11 to 0.19 s after it, because the words change at once and the color fades in, as it does for every new sound.

A sound that a group's effects add (not the track itself) can still be called open at its new place for a moment, in three cases: for 0.9 to 1.3 s when a pan was moved while stopped or during another solo, and then the song plays or the solo goes off; for 0.7 to 0.8 s when automation makes the pan jump or takes it back; and for 0.7 to 1.6 s on a slow computer if the group got its input after its tracks. A last step of 2 pan units or less keeps dark "not known" until the next bar.

While you move a track, the line says "Left out while you move it", but only the track's own sound is left out. What the effects of a group around it add stays at the old place until the group is heard again. Seen in Live on 2027-01-01, with one track soloed: the old place stayed as bright as before. That it was the group's sound is a guess. Dark is "not known" all that time, so no spot is called open wrongly.

## When only silence comes in
An input can be filled and still give nothing. So as long as nothing at all sounded in the bars that are shown, or since the song started to play, dark is "not known". **Not noticed:** one input that gives silence while others sound, because a track may simply rest. Any sound counts, also the hiss of a plugin.

## A loud accident
Found in Live on 2027-01-01 (11.3.43): after feedback of about 60 dB, nearly all of the picture was dark and called open. Zero is the loudest bar that was heard, and a bar is replaced only when it is heard again in full, with its track on. In a made-up song of 8 bars at 120 BPM, with an accident in bars 3 and 4, played again from the start:

| What happened | How much too dark, and for how long | Called open meanwhile |
|---|---|---|
| A clip 20 dB above the mix, and its gain then fixed | 20 dB, 15 beats, until bar 4 was heard | Only what really is |
| A device that made every bar 60 dB louder, taken away again | 60 dB, until the last bar was heard | Only what really is. Before: everything |
| The reverb or delay after a fader that went up to +6 dB and back | up to 6 dB, until each bar was replayed | Only what really is |
| Feedback without any change in Live | 70 dB, 15 beats | Nothing. Before: everything |
| The same, and only other bars are played | 70 dB, for good | Nothing. Before: everything |
| One hit, or a plugin's knob turned up and back, which Live does not tell | 24 dB for the hit, until the end of its bar | **Too much,** as before |

The picture itself stays as dark as it was until the replay, because it may not jump at an edit: `DESIGN.md`, "Scaling". For one day it did (try 12): after an ordinary edit of the loudest track, an untouched pad went from -34 to -10 dB until the chorus was heard again.

**How often "Not known: you changed the loudest part" comes up:** in two real recordings of 18 and 19 bars, an edit was made up and everything was played again. After an edit of a whole track it came up only for the loudest track, or one just as loud, and only in the first bar or so (11 of 291 moments in one, 15 of 74 in the other). At most a quarter of the spots said so at once, under 1% on average. An edit of one bar, or of any quieter track, never brought it up. Where a verse is much quieter than the chorus, it lasts until the loud part is heard again, and in a loop of the verse for as long as that loops.

A track's own fader was right before: its sound is kept as it was before the fader. Playing the bars with the track off does not replace what was heard of it, so it is dark again once the track is on.

**What is left:** an accident that Live tells nothing about and that leaves something in sight. What is quiet then looks dark and is called open until that bar is played again. Tried, and not built:
- Judging by the loudest spot of this moment. It fires in every quiet intro.
- Counting how many tracks are out of sight. On a real song 9 of 15 sounds are, without any accident. On another, 8 of 47.
- Letting a bar that is much louder than the others not count. How much is a limit by feel, and a song with one real loud hit would be drawn too bright.

"Not known" when nothing at all is in sight never came up in two real recordings of 17 and 18 bars, in which the loudest spot of every bar stayed within 3 dB of zero. A quiet intro was only tried with made-up sound: 40 dB below the chorus is open. One more than 45 dB below it, or the very end of a fade-out, says "Not known".

## Tracks that take in others
Measured in Live 11.3.43 on 2027-01-01, with an audio track whose output goes to the Master:

| Its input | Monitor | In the mix? |
|---|---|---|
| Master | Auto and armed, or In | Yes, a second time. With its fader at +6 dB it feeds back: 60 dB louder within 7 seconds |
| Master | Off, or Auto and not armed | No |
| Resampling | Auto and armed | No |
| Another track, or a return | In | Yes |

So nothing is left out of the picture. What a change can miss, and for how long:
- **A new input** on a track that had none of these: up to half a second for each audio track (40 seconds with 80), but never past the next start of the song, and not when its track is clicked, before or after the change.
- **Right after a start or a stop** every input is read again, one track at a time, and the page hears of the start or stop first: after 0.15 seconds instead of 1.6 in the pretend Live, with 28 tracks and 10 ms for each question, which is as much as 83 tracks at 3 ms. Until all are read (1.8 seconds after the stop there), what was heard before is "Not known", and the card says that Panner is checking. In a small set that is over before anyone can see it. How long a question takes in the real Live was not measured.
- **The monitor of an ordinary track.** While it is In, the clips of a track are silent. A change is found at once when its track is clicked, before or after, or else when the song starts or stops. Until then a spot can wrongly be open. Finding it at once would mean watching one more thing on every track.
- **A device's knobs** on any track or the Master, as everywhere else (`WALKTHROUGHS.md`, 4).
- **Something that is changed and changed back:** it stays "Not known" until a replay, though it may be as it was.
- **More than needed:** a change after the point where the input is taken, such as the fader of a track that is heard "Pre FX", counts too. The choice under the input is not read.
- **Microphones and other inputs from outside** are not followed.
- It costs Live 3 things to watch for each such track, and 5 more for the Master if there is any. Without one, only the input and the monitor of the clicked track are watched. Reading the other inputs again asks Live two things a second. How much time it takes there is not measured.

## Clips that are changed together
Seen in Live 11.3.43 on 2027-01-01. When several clips are selected, Live has no clicked clip, and it tells an edit to them only to who watches those clips. It is the same for the undo. That a clip, its track or the song changed is not told to anyone else. It does say that the clicked clip became none, and which track is selected. `can_redo` is never announced, but reads 1 after an undo and 0 after the next edit.

Watching every clip was ruled out: it makes each undo and paste in a big set slow. So while the song is stopped, all clips are read in turn, one at a time, round after round (`src/live/unclicked.ts`). That takes at most a tenth of the time, however fast Live answers (`shareOfTheTime`). Up to every other turn goes to the selected track, if no clip is clicked. Measured in the pretend Live, with the time that each question took in the real one, at random moments (2027-01-02):

| What was changed | A small song, 37 clips | 6,216 clips on 81 tracks |
|---|---|---|
| Clips that are selected, up to a minute before, on any track | found within 1 second | half of them within 1 second, all within 21 |
| Clips on the selected track | 1 second | 9 clips on it: 1 second. 718: 21 |
| Clips that Live said nothing about, on other tracks, in the first 3 to 6 minutes after something was clicked | 1 second | up to 1.5 minutes. With more than about 30 clips on the selected track up to 3 |
| The same later, when Panner is at rest | up to 40 seconds | up to 26 minutes, or 1.7 hours if the selected track has more than 3 clips |
| The first undo or redo after an edit, of anything | 1 second | 1 second |
| Anything while the song plays | after the stop, as above | after the stop, as above |

**Until it is found, a spot can wrongly be open.** From then on dark is "Not known", because more may have been changed with it, and the card says that Panner is checking. That ends once every clip was read after the last change that was found: after 1 or 2 seconds in the small song, and 1.5 minutes in the big one. If clips of a track that is read late were changed with it, it takes up to 3.
- **One whole round** of the 6,216 clips takes 90 seconds at a tenth of the time, and 125 at 7%.
- **At rest:** full speed lasts until all clips were read twice after the last thing that can go with a change: loading, a stop, another selection, an undo or redo, or a change that was found. Then at most 50 questions a second are about clips, where the user agreed to 150 for all of Panner. One clip takes 8 to 13 questions. So with more than 3 clips on the selected track, a change there is found within a second only in the first minute after something was clicked. Later it takes a third of a second for each clip on it.
- **"Checked" can come too early:** what is changed during a check, on a track that was read already, without a word from Live, is found in the next round. Until then a spot can wrongly be open: 15 seconds with 2,000 clips, up to 3 minutes in the big song.
- **Each first undo or redo, and the first edit after it,** starts such a check, whatever it was about: nobody can say what an undo changed.
- **Changed while the song plays:** every bar with such a clip has to be played again after the stop, also if it was heard once more after the change.
- **Notes** can't be compared. Those of the first 64 clips of the selected track are watched while no clip is clicked, and those of the 50 clips that were edited last, whatever is clicked. The notes of any others that are changed together are missed, without an end. So is an undo of notes that goes back further than those 50.
- **Heard before it was read:** nobody knows whether a clip was changed before its first reading. So what was played of it until then counts as changed, and has to be played again. Clips that were never read go first, in the order in which they will sound, also while the song plays (4% of the time at most, until all were read once). In the big song, played right after loading, that is no bar if it starts at the beginning, and the first 2 or 3 if it starts in the middle (9 starts tried). In the small song none. If Live answers three times slower than it did in the log, reading can't keep up with the big song, and all that is played from the middle before the clips were read has to be played again.
- **What it costs:** 1.3 ms for a clip. Whether that can be felt in the real Live was not tried.

## When Panner sits on a track that makes sound
It can't hear that track. A copy of Panner on another track hears it instead. If there is none, nothing is open, and the card and the device say why. It goes by clips in the Arrangement or the Session view, a MIDI track with an instrument, a group or a return. A Session clip counts as soon as it is there, also if it is never launched. **Not noticed:** an empty audio track that plays a live input.

## Known limits for the first version
- **Dry sounds at different places that follow each other closely still look partly wide for a moment.** One look at the sound takes 0.34 s below 250 Hz and 0.09 s above. If one look holds both, nobody can tell them from a wide sound. So with 0.1 s of silence between, the false purple is gone above 250 Hz and not below it (in the first half second 31 dB under the sound, it was 18). Without silence it stays everywhere: 12 to 28 dB under in the first half second, 26 to 44 dB in the next. From half a second of silence on, there is none. The other way round, a wide sound 20 dB softer right after a loud dry one is about 5 dB too dark in its first half second, and 2 dB in the next. Made-up sounds, 2027-01-02.
- Layered copies of the same sound on tracks that do not share a group. Real level can be 3 dB higher, or cancel.
- **Where a wide sound sits after a pan.** The tool listens before the pan slider, then moves the sound by math. Measuring after the slider can place the part where left and right disagree a little differently. For reverb the middle is 1 pan unit apart at 30R, and the energy is less than 2 units off on average (`tests/repan.test.ts`). The extreme is a sound with one side flipped: its middle is at 40R by math and 31R measured (`studies/wide_sounds.py`). Neither is the one right answer, because such a sound has no exact position. Being exact would mean keeping the wide part separately, which doubles the saved data.
- **Muting a group while the song is stopped** (2027-01-01, made-up messages and the pretend Live; not in Live).
  - Reverb of other tracks on the same return can't be told apart from the group's. An exact answer needs the song played again with the group off. Soloing each of the other tracks once would come close, and is right only for a reverb that treats each sound the same whatever else plays.
  - It counts on Live silencing the sends of a track in a group that is off. The Master was measured for that, the returns were not: `LIVE_CHECKLIST.md`, "What is off, and a solo". The card says "Open, apart from reverb" until a replay, so it doesn't promise more than is known.
  - A return whose own effects make sound without any input, such as vinyl noise, counts as silent too, unless it was heard with the group off.
  - Other tracks that hardly play still count as playing into the return, so a spot can say "Not known" that is in fact open.
  - If the group is turned off while the song plays, the end of its reverb in the bars after that counts as the other tracks'.
- **Muting only some tracks in a group** leaves the group's own sound as it was until a replay. The same goes for moving a fader in the group. Only a replay shows how the effects react.
- **A track with Split Stereo Pan in a group** has to be heard like any other, but it goes into the comparison with its ordinary pan slider, so how much of it went into the group is a guess.
- **Tracks routed into a group from outside it** count as the group's own sound.
- Edits to several clips at once are noticed late: "Clips that are changed together".
- **The reverb line can show too often.** Moving a group's slider counts for every return that a track in the group feeds, even if only the group's own send does. It never knows how much a change matters, only that there was one. While the song plays, every change by hand counts for the beat that it falls in, so "apart from reverb" can stay for some beats longer if you go on changing other things (2027-01-02). While a return is soloed, an edit in one bar of a track that feeds it counts for every bar of that return, until they are replayed in the solo.
- **Editing a track that cannot be drawn** (Split Stereo Pan, or sent to another track) shows no line, although its reverb on a return is then out of date.
- **Automated tempo.** Each new tempo counts as an edit to everything, so a song whose tempo moves would always ask for a replay. None of the user's sets has one.
- **Plugins that delay the sound.** The tool allows for them, each sound by its own path (`LIVE_CHECKLIST.md`, "How late each sound is"). Left open:
  - **Returns come one audio buffer late,** 10.7 ms with 512 samples. A device can't ask Live for its buffer.
  - **With Delay Compensation off** in Live's Options menu, groups come out wrong. The tool counts on it being on, as Live sets it. It can't read it, so it can't warn.
  - **A return that feeds another return** was not measured with slow plugins.
- **Track Delay, the ms box on each track.** The tool can't read it: Max's list of what a device can see does not have it ([Max 8](https://docs.cycling74.com/legacy/max8/vignettes/live_object_model), looked at on 2026-12-30). Measured in Live on 2027-01-01: the track itself is heard without it. Its group and the returns get it moved, so those are off by up to that many ms at the border of two quarters.
- **A track that is off can still be heard at Post FX.** Seen on 12 tracks on 2026-12-29. On 2026-12-25 a meter stopped when a track was turned off, which is what `DESIGN.md` and `INTERFACE.md` say. The Post FX of a track carries its sound whatever the switches say (2027-01-01), so `live` goes by the on/off switch and sends zeros.
- **The end of a reverb, learned by solo,** is left out where automation turns the track off. In a solo Live plays the track there all the same, so what the return plays then isn't the track's reverb in the full mix.
- **Sets above 48 kHz.** The lowest rows would come out wrong: up to 2 dB off at 88.2 and 96 kHz, and two rows empty at 192 (outside Max, 2026-12-30). The user never works there, so listening refuses such a set, and the tool has to say so instead of showing wrong lows.
- **A quiet wide tail after a loud sound in the middle** is drawn too narrow at first, because the average over a quarter of a second goes by loudness (`DESIGN.md`, decision 24). After a sound in the middle, one 40 dB quieter with a side flipped partly counted as the same on both sides for 2.2 seconds. Made-up sounds only.
- CPU in a big set, plugins from other makers, and 32 inputs per device wait until `core` exists.
