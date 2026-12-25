# Handoff

Updated 2026-12-25. Read this, then `DESIGN.md` (product decisions), `INVARIANTS.md` (draft rules and types) and `GUARDRAILS.md` (the plan for this next step).

## Goal
A tool for Ableton Live 11 Suite that shows the whole mix as pan (left to right) by frequency (bottom to top), so the user can see what is where and find the best place for a new part among about 100 tracks.

**The order changed later on 2026-12-25.** The user wants data from Live and an agreed interface first, then guardrails, then product code. The Live tests are done (`LIVE_CHECKLIST.md` on the `guardrails` branch), except one follow-up about solo and returns. Next, the user agrees `INTERFACE.md` on the same branch. TypeScript is recommended but not approved. The "Next steps" below come after that.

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
- Proven in Live: one device can listen to 16 sources at Post FX with no visible CPU cost. Switching sources clicks and adds undo steps, so never switch.
- Unproven: the CPU cost of analysis, more than 16 sources per device, and whether a solo isolates one track's reverb on a return.
- Live 11 runs Max 8. Check what JavaScript its `js` object and Node for Max support before choosing tools.

## Next steps
1. Research and recommend the language and tools for `core`, `live` and `view`, given Max 8. Agree this with the user before building on it: it decides the linter, test runner and layout.
2. Build the skeleton from `GUARDRAILS.md`: boundaries, types, one check command, a hook that runs it before an agent can finish, and GitHub CI.
3. Prove each guardrail by breaking it on purpose and showing that the check fails with a useful message.
4. Write a short `CLAUDE.md`, and draft `FEATURES.md` in the user's words for them to correct.
5. Write the known-answer tests. Then stop and show the user before starting `core` or the Post FX test device.
6. Once the redesign has landed and the user has picked a look, move the mockup to `mockup/`.

## Working with this user
- A musician who thinks in mixing terms. Explain technical choices in plain words.
- Wants to agree on the thinking before code is written, and wants simple designs.
- Wants claims checked, and wants to know what is proven and what is a guess.
