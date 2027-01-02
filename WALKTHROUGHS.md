# Walkthroughs

Status: **signed off by the user on 2026-12-25,** with the changes marked 2026-12-26 and 2026-12-28 agreed on those days. The user confirmed the wording of part 7 and "Known limits" on 2026-12-29. They asked for part 12, and the change to part 5, on 2026-12-31, and said yes to merging them that day, with part 12 linked to read first. Each one says what the user does and what the tool should do. Code is tested against this file. Only the user changes what it promises.

## 1. Opening a set
You open a song and the tool's own window. The window stays open while you work on other tracks. The picture is empty and says nothing has been heard yet. The section choices are **Whole song** and **Loop**. Whole song is chosen.

## 2. Hearing a section
You choose Loop (bars 29-36) and press play. The picture moves with the music, smoothed over about one second. Each bar counts once it has played all the way through. You stop, and every spot shows its loudest bar of those 8. So a sound that plays in only one bar still shows, instead of fading into an average (2026-12-28). A line in a fixed place says "Played just now. Plugin knob and automation changes since then may not show." (The second sentence: 2026-12-26.)
- Start halfway through bar 29 and that bar does not count yet. The line adds "7 of 8 bars heard".
- The line is about the whole picture, never one track or spot. If only some bars are replayed, it still shows the oldest one.

## 3. Moving a pan
You move the guitar to 35R with Live's own pan slider. Apart from filling in its own inputs when you press Set up, the tool never changes your set; it follows. (Set up: 2026-12-28.) The guitar moves in the picture at once, with no replay. Its reverb on a return only catches up when you replay, and a fixed line says so: "Reverb is from before your last change. Replay to update." (The line: 2026-12-26.)

## 4. Editing a clip
You trim a vocal clip in bar 31. The picture does not change, but a highlighted line appears: "Changed since you played it: vocal. Replay to update." You replay bar 31 and the line goes away.
- The highlight is on the line only. The picture is never dimmed, because brightness already means loudness, and dark already means that nothing is there.
- It only appears if the section you are looking at includes a changed bar.
- A track you just added or recorded is listed the same way until it has been heard.
- If you edit while bar 31 is playing, that take is thrown away.
- Adding or removing a device counts as a change in every bar.
- Moving a track into or out of a group counts as a change to it in every bar. Changing the tempo or the time signature counts as a change to everything, in every bar. (2026-12-26.)
- Turning a plugin's knobs, switching a device off, or redrawing automation is not noticed. The "Played 20 min ago" line is the only hint. (Automation: 2026-12-26.)
- Turning automation back on after moving a pan, fader or on/off switch by hand counts as a change in the bars you played in between. For a group, only the group is named. (2026-12-28.)
- A new fade counts too. Live only hints at fades, so dragging a clip's edge and putting it back may also list the track.

## 5. Seeing one track with its reverb
You select the vocal. The outline shows the vocal alone and says "reverb on Return A not included". You solo it and play the loop once. While it is soloed, the picture shows only the vocal and its reverb (part 12). You un-solo it, and the full mix is back as it was. The outline now includes the reverb. (2026-12-31; the picture used to ignore solo.) If you then move the vocal's fader, the reverb in its outline goes up or down with it, by as many dB. If the vocal's fader is all the way down for any of a bar, that bar teaches nothing. (2026-12-28.)

## 6. Turning a track off
You turn the synth off. It leaves the picture at once. The return keeps the synth's reverb until you replay, and the line from walkthrough 3 says so. You turn the synth back on and it returns, with no replay needed for bars it was already heard in. Only if you replayed while it was off, and it sits in a group, dark spots say "Not known" until you replay: what the synth does to the group's effects is missing (2027-01-01).

**If you turn off a whole group,** everything in it leaves the picture at once, and so does its reverb, where nothing else played into that return. Where other tracks did, the reverb stays, because nobody can tell how much of it is theirs. A spot that only such reverb takes says "Not known" until you replay. The same goes for what the effects of a group around it add. Turn the group on again, and it is all back (2027-01-01, not yet seen by the user).

**If automation turns it off,** the bars where it is off count as silence in its average, like bars where a part rests. If you turn it on by hand, it has not been heard in those bars, so the line from walkthrough 4 names it until you replay them. (2026-12-28.)

## 7. Hover and click
(The first five points: 2026-12-28.)
- **Dark means nothing was heard there.** Something can still play there, more than 45 dB below the loudest spot. On a real chorus the user could not hear it (2026-12-29). Bright means loud, whatever the color. "Known limits" says what is too quiet or too short to count, and the lines under the picture say what has not been heard.
- **The color says what kind of sound it is.** Blue to pale gold is tracks that sit at one spot. Purple means a wide sound covers this area: the two speakers play different things, so it has no single spot (2026-12-29). Gray is reverb and delay returns. One track can be blue where it sits and purple where it spreads. The tool does not say whether a purple or gray spot is free for you. It says what is there and how loud, and you decide.
- **Point anywhere.** A small card shows the pan, the frequency, the band, and what sounds there: the three loudest tracks on that spot with their levels, the wide tracks with how far they spread, and the returns on lines of their own. With no track there it says "No track sits here", with only returns "Only reverb here", with only sounds that are too quiet one by one but not together "Faint sounds only", and otherwise "Open", with what limits it: "in the 3 bars heard" until every bar of the section was heard, "right now" while the song plays, "in this solo", and "apart from reverb" from a change until you replay. It says "Not known", with the reason, while a track may sound there that the picture does not have (2027-01-01). "Open" means that not even everything there together comes within 45 dB of the loudest spot. It does not mean that a part will fit.
- **Click, and the card stays.** It adds the spread and LUFS of the selected track.
- **Slide the line.** A line runs up the picture at one pan place, with a handle at the bottom. Beside it, each band counts the tracks there, leaving out any that are more than 10 dB quieter than the loudest one. It reads "Mids 1 track + wide", "only wide", "only reverb", "faint sounds" or "open". Sliding it changes nothing in Live.

An orange outline marks the selected track. It goes around everything that track puts in the picture, in every color, down to the same level as the picture. So a wide track gets a big outline, and a track that drops out at some frequencies gets one in pieces. Where a louder track lies on top, the color inside is that track's (2026-12-29). It goes by the track's loudest bars, like the picture. The selected track is the one selected in Live. A return shows its own outline. A group shows its tracks combined. If you select the Master or the tool's own track, the previous selection stays.

## 8. Choosing a section
There are two choices: **Whole song** and **Loop**.
- **Loop** follows the loop brace, even when looping is switched off in Live.
- **Whole song** ends where the last clip ends.
- **Edges that are not on a bar line** snap to the nearest bar. A section is never shorter than one bar.

## 9. Placing a new part
You record a part, put the loop around the chorus, choose Loop, and play it once. You select the new track and move its pan in Live while watching what else is around it (see "While you move a pan"). You let go and the picture includes it again. Its reverb is only right after you replay.

## 10. A group with effects
Your drums go through a group with EQ and saturation. Each drum track is drawn as it sounds after that EQ. The extra frequencies the saturation adds are drawn as "Drums (group)", an item of its own, and can be listed at a spot. If the group's effects turn a frequency up by 12 dB or less, that is drawn as the tracks themselves, however quiet they are there, and not as the group (2026-12-28).
- Changing the group's effects is like changing any plugin: replay to update.

## 11. Closing the set
You close and reopen it. Everything is empty again, as in walkthrough 1.

## 12. Soloing
(New on 2026-12-31. It takes the place of "the picture ignores solo".)

You solo the vocal and play a few bars. The picture shows only what you hear: the vocal, after its own effects and those of its groups, and its reverb and delay on the returns, in gray. You stop, and the picture still shows only that, from the bars you played in the solo. You un-solo it, and the full mix comes straight back, without playing it again. A solo never changes what the tool remembers of the full mix.
- **A group:** you see every track in it, each at its own place, and what the group's effects add. **Several tracks:** you see those. **A return:** you see only that return. If it feeds another return, Live silences that one, so it is not in the picture. (Heard by the user in Live, 2026-12-31.) If you then change a track that feeds it, the reverb line says that the return is out of date.
- **Before you play anything in the solo,** the picture is empty and says that nothing has been heard in this solo yet. It does not show an estimate from the full mix.
- **Solo the same thing again** and what you played in it is back. Solo something else and it starts empty.
- **Brightness is on the same scale as the full mix.** So a quiet track stays as dim as it is in the mix, and you can compare the two. If the solo is louder than anything in the mix, its loudest spot is zero dB until you un-solo.
- **A track in a group with a compressor** can be louder in the solo than in the full mix, because the compressor then reacts to that track alone. That is also what you hear.
- **The lines under the picture** are about the solo while it is on: how many bars, how long ago, and what changed.
- To see a track against the rest of the mix, select it instead. It gets the orange outline.

## While you move a pan
While you move a track's pan in Live, its color drops out and only its outline moves. The picture shows everything else, and zero dB holds still. When you let go, the track comes back and zero dB updates once. Live does not say when you let go, so the tool waits until the slider has been still for one second. A pan moved by its automation is not a drag, so the track stays in the picture.

**A return or a group works the same way.** While you move a group's pan, everything in the group loses its color. (2026-12-26.)

**While you move a fader,** zero dB also holds still, then updates once. The track keeps its color, because its loudness is what you are changing. Turning a track on or off updates zero dB at once.

## Details
- Zero dB is the loudest spot in any single bar heard so far. It can move as more of the song plays, so colors may shift a little the first time through.
- While playing, single hits can still go above zero dB. They get the top color.
- While stopped, a level is the loudest bar of the section at that spot. Two tracks can be loudest in different bars, so their levels can add up to more than the spot shows (2026-12-28).
- LUFS and spread are still averages of the section. They use only the bars the track was heard in.

## Known limits
- A level is always that of a whole bar. A single short hit reads quieter than it sounds: up to 6 dB for one beat out of four, 12 dB for a sixteenth, and more for anything shorter. So a hit that is both short and quiet can be missing. It can be missing while the song plays too, because that picture is smoothed over a second (2026-12-28).
- More than 45 dB below the loudest spot of the whole song counts as nothing there. So in a quiet verse, sounds that are not far below the verse's own loudest one can go dark. A wide sound goes dark sooner than a narrow one, because it is spread thin. 45 is a first guess (2026-12-28). It held up by ear on one chorus (2026-12-29), and no other song has been tried.
- Mild saturation on a group can be drawn as a quiet track in that group, at that track's place, and be missing where it really is (2026-12-28).
- Two takes inside one stereo track, one hard left and one hard right, can be drawn as one wide sound, purple all the way across. The tool cannot tell them from a wide pad. To see each at its own side, put them on two tracks (2026-12-29).
- A reverb plugin on the track itself counts as part of that track, so it is not gray (2026-12-28).
- The picture does not say whether a new part will be heard. That depends more on its level and its notes than on its pan (2026-12-28).
- Changes inside any device or plugin, and redrawn automation, are not noticed until you replay.
- After you move a track, turn it off or change its send, its reverb on a return stays as it was until you replay. A fixed line says so (2026-12-26).
- After you move a group's fader, the reverb in the outline of a track in it stays as loud as it was (2026-12-28).
- If a group has compression or saturation, its reaction to a pan move only shows after you replay.
- If you turn off one track in a group with saturation, the extra frequencies it caused stay in "Drums (group)" until you replay. No line says so (2026-12-26, to be judged again on a real chorus).
- If Solo in Place is switched off in Live, a solo silences the returns. The tool does not know that, and still draws them (2026-12-31).
- The picture shows the mix before the Master's own effects.
- Songs that change time signature partway are not supported at first. The bar numbers could be wrong.
- Tracks that use Split Stereo Pan, or go anywhere but the Master or a group, are named, not drawn.
- Layered copies of the same sound on tracks that do not share a group can really be 3 dB louder than shown, or cancel. The same recording on two tracks, one hard left and one hard right, is heard in the middle but drawn at both sides, so the middle can be dark (2026-12-29).
- A group effect that changes stereo width is not followed.
- A downbeat kick leaks a little into the bar before it.
- Editing several clips at once may not be noticed.

## Example worked by hand
This becomes the first test for the math, so the answers are written down before the math exists. The song has two bars. Energy is in made-up units.

**What was heard, before fader and pan**

| Source | Row | Where | Bar 1 | Bar 2 | Pan | Fader |
|---|---|---|---|---|---|---|
| Bass, 55 Hz | 50-57 Hz | center | 100 | 100 | C | 0 dB |
| Guitar, 880 Hz | 806-905 Hz | center | 100 | silent | 25R | -10 dB |
| Reverb return | 806-905 Hz | 25L, center, 25R | 1 each | 1 each | C | 0 dB |

**Working**
- -10 dB means one tenth of the energy, so the guitar becomes 10. Panning a centered mono sound moves it without changing its energy.
- The loudest single spot is the bass, 100. That is 0 dB.
- At 25R the guitar and reverb add up: 10 + 1 = 11.

**Expected answers**

| Spot | Bar 1 | Bar 2 | Shown for both: the loudest bar | Average of both |
|---|---|---|---|---|
| Bass row, C | 0 dB | 0 dB | 0 dB | 0 dB |
| Guitar row, 25R | 11, so **-9.6 dB** | 1, so -20 dB | 11, so **-9.6 dB** | 6, so **-12.2 dB** |
| Guitar row, C | -20 dB | -20 dB | -20 dB | -20 dB |
| Guitar row, 25L | -20 dB | -20 dB | -20 dB | -20 dB |
| Everywhere else | silent | silent | silent | silent |

The picture shows the loudest bar (2026-12-28). The average is still used for LUFS and spread, so its answers stay.

**Then the guitar moves to 35R.** In bar 1, 35R becomes 10 (**-10 dB**) and 25R drops to 1 (-20 dB). The return's sound does not change.

**Hard left and right.** A sound only in the left channel, energy 10: at pan C it stays 10 at 50L. At pan 50L it becomes 20, because Live adds 3 dB there. At pan 50R it is silent.

**Mistakes this catches**

| Mistake | Wrong answer it gives |
|---|---|
| Averaging decibels instead of energy | -14.8 dB, not -12.2 |
| Treating the fader as 0.316 instead of 0.1 | -4.9 dB in bar 1, not -9.6 |
| Ignoring the fader | 0 dB, not -9.6: it becomes the loudest spot |
| Showing the average after a stop | -12.2 dB, not -9.6 (2026-12-28) |
| Drawing a blank picture | Every answer above fails |
