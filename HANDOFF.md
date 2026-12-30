# Handoff

Updated 2026-12-29. Where things stand, and what was learned on the way. For what to build, start with `CLAUDE.md` or `AGENTS.md`.

## Goal
A tool for Ableton Live 11 Suite that shows the whole mix as pan (left to right) by frequency (bottom to top), so the user can see what is where and find the best place for a new part among about 100 tracks.

## Where things stand
- **The design is agreed.** The user signed off `WALKTHROUGHS.md` on 2026-12-25.
- **Live has been tested** by the user, four times. Our pan and group math matches it within 0.001 dB, and so does the fader from -18 dB up. Below that we have no formula yet.
- **`core` is built:** sound to picture, what has been heard, groups, and selecting and moving. The picture was right on one real chorus (`GAPS.md`, "What a real chorus showed"). The rest has only been tested with made-up sound, made-up messages and measured levels, and nothing with Live. Nothing listens to Live yet, and nothing draws. What comes next: `GUARDRAILS.md`, "Order".
- **The look is picked** (2026-12-28): `look.jpg` and `DESIGN.md`, "The look". It exists only as a drawing outside the repo. The changes to `core` that go with it are in `INTERFACE.md`, "Agreed on 2026-12-28 and 29, not built yet".
- `index.html` is an old clickable mockup with made-up tracks. The user likes none of its three looks. Leave the file alone until the real view replaces it.

## What worked
- Checking ideas with small simulations before agreeing on numbers. Almost every hole was found this way, before any code.
- Asking the user to run small, exact tests in Live, with the expected answers written down first.
- Reading the user's real sets. They showed that most tracks go through groups with effects, which the design had ignored.
- A second session reviewing the first one's work.
- Reading primary sources: the Live 11 manual and Cycling '74's reference pages.

## What did not work
- Instrument categories. The user rejected them; sounds change role.
- Labels such as "crowded" built on placeholder math. The user could not trust them.
- Color cutoffs of 15, 30 and 48 dB: 72% of the mockup's dense chorus turned red.
- A 3 dB per octave tilt on top of octave-based rows. It corrects twice.
- Linked left and right doubles. The user wants one track at a time.
- Analyzing only the master output. Doubles at 35L and 35R read as center.
- Graying out stale spots. Reverb covers most of the picture, so nearly everything would turn gray.
- Watching every plugin knob or every clip. One set has almost 5,000 clips.
- One analysis window for everything. Too coarse for bass, or too slow for drums.
- Applying a group's effects as a plain gain. Saturation then puts sounds where they never were.
- Tall, tilted land in the picture. It looked good and moved sounds up by a whole band.
- Dots, smooth columns and one round focal point as a look. Columns read as "gel electric recess DNA".
- The average of a section. Short sounds faded into dark, and dark has to mean that nothing is there.
- A formal model (TLA+). The user judged it too much ceremony.

## Limits to know about
- Agents cannot run Live or Max. Anything about CPU, clicks or real tracks needs the user to run it.
- Still unknown: the CPU cost of analysis, more than 16 inputs per device, plugins that delay the sound, and whether the picture truly helps choose a pan position. See `GAPS.md`.

## Working with this user
- **Do not be eager to build.** The user's rule: think it through and look for holes first. Building early and iterating wastes tokens and invites slop.
- A musician who thinks in mixing terms. Explain technical choices in plain words.
- Wants to agree on the thinking before code is written, and wants simple designs.
- Wants claims checked, and wants to know what is proven and what is a guess.
