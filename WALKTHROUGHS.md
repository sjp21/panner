# Walkthroughs

Status: **draft, corrected after the spike in Live, waiting for the user's sign-off.** No code until then. Each one says what you do and what the tool should do. Tell me where one is wrong.

## 1. Opening a set
You open a song and the tool's own window. The window stays open while you work on other tracks. The picture is empty and says nothing has been heard yet. The section choices are **Whole song**, **Loop**, and one per locator. Whole song is chosen, and it ends where the last clip ends.

## 2. Hearing a section
You choose Loop (bars 29-36) and press play. The picture moves with the music. Each bar counts once it has played all the way through. You stop, and the picture becomes the average of those 8 bars.
- Start halfway through bar 29 and that bar does not count yet. The picture says "7 of 8 bars heard".
- Tracks that have not been heard there are listed by name.

## 3. Moving a pan
You move the guitar to 35R. It moves in the picture at once, with no replay. Its reverb return stays as it was, and hovering over the reverb says it was heard before the guitar moved.

## 4. Editing a clip
You trim a vocal clip in bar 31. The vocal turns gray in bars 31 and 32, and so do the returns it feeds. Bar 32 is included because the sound can ring on. Everything else stays. You replay those bars and the gray goes away.
- If you edit while bar 31 is playing, that take is thrown away.
- Adding or removing a device grays the whole track, in every bar.
- Turning a plugin's knobs, or switching a device off, is not noticed. Replay to update. One line for the whole picture says how long ago it was played.
- A new fade counts as an edit too. Live only hints at fades, so dragging a clip's edge and putting it back may also gray it.

## 5. Seeing one track with its reverb
You select the vocal. The outline shows the vocal alone and says "reverb on Return A not included". You solo it and play the loop once. The outline now includes its reverb. The main picture does not change, during the solo or after.

## 6. Turning a track off
You turn the synth off. It leaves the picture at once. The return keeps the synth's reverb until you replay, and hovering says so. You turn the synth back on and it returns, with no replay needed for bars it was already heard in.

## 7. Hover and click
Hover shows what is there and how loud. Click adds the three loudest tracks at that spot, and for the selected track, its spread and LUFS. The selected track is the one selected in Live. If you select the tool's own track, the previous one stays.

## 8. Choosing a section
- **Locators:** a section runs from one locator to the next. The last runs to the end of the song. Anything before the first is "Start". Rename or move a locator in Live and the choice updates.
- **No locators:** the locator choices are grayed out, with a hint to add some. Whole song is used.
- **You delete the locator you were using:** the tool goes back to Whole song.
- **Loop:** follows the loop brace, even when looping is switched off in Live.
- **Edges that are not on a bar line** snap to the nearest bar. A section is never shorter than one bar.

## 9. Placing a new part
You record a part, choose Chorus, and play it once. You select the new track and move its pan while watching what else is around it (see "Please decide 2"). You let go and the picture includes it again. Its reverb is only right after you replay.

## 10. Closing the set
You close and reopen it. Everything is empty again, as in walkthrough 1.

## Please decide 1: how much gray is too much?
Editing one vocal clip also makes its reverb out of date. That reverb covers most of the picture, so a strict rule would gray nearly everything after each edit.

Suggested: gray a spot only when the out-of-date sound makes up **at least a fifth** of the energy there. Below that, removing it would change the spot by less than 1 dB. Hover still mentions it. This would be a second exception to `DESIGN.md` decision 8. The catch: if the edit made the part much louder, the picture would not warn you until you replay.

## Please decide 2: what happens while you move a pan?
Two problems, both found by the design session. If the track you are moving stays in the picture, every place you try looks busier because of the track itself. And if it lands on another loud track, that spot can become the new loudest, so the whole picture dims while you drag.

Suggested, as one rule: **while you move a track's pan, its color drops out and only its outline moves. The picture shows everything else, and zero dB holds still.** When you let go, the track comes back and zero dB updates once.

Not suggested: leaving out the selected track all the time. Live normally has a track selected, so the picture would nearly always be missing one.

For a pan moved in Live itself, the tool may only see values changing, not when you let go. The spike confirmed this. It would wait until the slider has been still for one second.

- An edit also grays the bar after it, for ring-out. Very long reverbs will ring further than that.
- Turning a track off, or changing its send, treats the return like a pan move: a note on hover, not gray.
- Zero dB is the loudest spot in any single bar heard so far. It can move as more of the song plays, so colors may shift a little the first time through.
- A track's average uses only the bars it was heard in.

## Known limits
- Changes inside any device or plugin are not noticed until you replay.
- Songs that change time signature partway are not supported at first. The bar numbers could be wrong.
- Split Stereo Pan and effects on groups are named, not drawn.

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

| Spot | Bar 1 | Bar 2 | Average of both |
|---|---|---|---|
| Bass row, C | 0 dB | 0 dB | 0 dB |
| Guitar row, 25R | 11, so **-9.6 dB** | 1, so -20 dB | 6, so **-12.2 dB** |
| Guitar row, C | -20 dB | -20 dB | -20 dB |
| Guitar row, 25L | -20 dB | -20 dB | -20 dB |
| Everywhere else | silent | silent | silent |

**Then the guitar moves to 35R.** In bar 1, 35R becomes 10 (**-10 dB**) and 25R drops to 1 (-20 dB). The return's sound does not change, and it gets the "heard before the move" note.

**Hard left and right.** A sound only in the left channel, energy 10: at pan C it stays 10 at 50L. At pan 50L it becomes 20, because Live adds 3 dB there. At pan 50R it is silent.

**Mistakes this catches**

| Mistake | Wrong answer it gives |
|---|---|
| Averaging decibels instead of energy | -14.8 dB, not -12.2 |
| Treating the fader as 0.316 instead of 0.1 | -4.9 dB in bar 1, not -9.6 |
| Ignoring the fader | 0 dB, not -9.6: it becomes the loudest spot |
| Drawing a blank picture | Every answer above fails |
