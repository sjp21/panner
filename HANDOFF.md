# Handoff

Updated 2026-12-25. Read this, then `DESIGN.md` (product decisions), `INVARIANTS.md` (draft rules and types) and `GUARDRAILS.md` (the plan for this next step).

## Goal
A tool for Ableton Live 11 Suite that shows the whole mix as pan (left to right) by frequency (bottom to top), so the user can see what is where and find the best place for a new part among about 100 tracks.

**The order changed later on 2026-12-25.** The user wants data from Live and an agreed interface first, then guardrails, then product code. The Live tests are done (`LIVE_CHECKLIST.md` on the `guardrails` branch). Next, the user agrees `INTERFACE.md` on the same branch. TypeScript is recommended but not approved. The "Next steps" below come after that.

The guardrails still come before any product code. They want checks that force agents to verify their work, because agents without full context tend to make the smallest change and leave slop.

## Current progress
- Design decisions are settled in `DESIGN.md`, with open questions listed there.
- `index.html` is a clickable mockup with made-up tracks. Nothing connects to Live.
- The redesigned mockup is on `main`, with three looks to compare. The user has not picked one yet. **Leave `index.html` alone until they do.**
- `studies/` has two small numeric checks (Python with numpy) that support the scaling and reverb-spread decisions.
- `GUARDRAILS.md` is a proposal. No checks, hooks, CI, `CLAUDE.md` or `FEATURES.md` exist yet.

## What worked
- Rendering ideas with data before agreeing on numbers. It exposed the bad color cutoffs.
- Known-answer checks: pink noise, a dry source against one with reverb.
- Reading primary sources. The Live 11 manual and Cycling '74's reference pages could be read from the cloud session.
- Subagents for large jobs. The user asked for this, to keep the main conversation clean.

## What didn't work
- Instrument categories. The user rejected them; sounds change role.
- Labels such as "crowded" built on placeholder math. The user could not trust them.
- Color cutoffs of 15, 30 and 48 dB: 72% of a dense chorus turned red.
- A 3 dB per octave tilt on top of octave-based rows. It corrects twice.
- Linked left and right doubles. The user wants one track at a time.
- Analyzing only the master output. Doubles at 35L and 35R read as center.
- Link Audio for now. It needs Live 12.4, and the user has Live 11.

## Known limits
- Agents cannot run Live or Max in the cloud. Anything about CPU, clicks, undo or real tracks needs the user to run it.
- Proven in Live: one device can listen to 16 sources at Post FX with no visible CPU cost. Switching sources clicks and adds undo steps, so never switch. Soloing a track isolates its reverb on a return (post-fader sends).
- Unproven: the CPU cost of analysis, and more than 16 sources per device.
- Live 11 runs Max 8. Check what JavaScript its `js` object and Node for Max support before choosing tools.

## Next steps
1. The spike has run; results are in `LIVE_CHECKLIST.md`. The combined pass in `spikes/lom/README.md` is next, run by the user. Record it in `LIVE_CHECKLIST.md`, then delete `spikes/lom/`. The fixes in `GAPS.md` are agreed; two depend on that pass.
2. Follow the order in `GUARDRAILS.md`. No skeleton until the design is corrected and the user has signed off `WALKTHROUGHS.md`.
3. Along with the skeleton: one check command, a hook that runs it before an agent can finish, GitHub CI, a short `CLAUDE.md`, and a draft `FEATURES.md` for the user to correct.
4. Once the user has picked a look, move the mockup to `mockup/`.

## Working with this user
- **Do not be eager to build.** The user's rule: think it through and look for holes first. Building early and iterating wastes tokens and invites slop.
- A musician who thinks in mixing terms. Explain technical choices in plain words.
- Wants to agree on the thinking before code is written, and wants simple designs.
- Wants claims checked, and wants to know what is proven and what is a guess.
