# panner

A pan and frequency view for Ableton Live 11: see what is happening across the stereo field, and where a new part would fit.

Status: there is nothing to use yet. The design is agreed and tested against Live. Built so far: the checks, `core` (the math), and the part of `live` that reads the set. Listening to the sound is built on a branch and not merged. `view` can draw the land standing still, but there is no page yet. What comes next is in `GUARDRAILS.md`, "Order".

With Node 22.12 or later: `npm install`, then `npm run check` runs every check. `npm run prove` breaks each rule on purpose and shows that it is caught; `npm run mutate` tests the tests for `core`. Each takes 10 minutes or more, so GitHub runs them only at night, on `main`. To try a part of one: `npm run prove -- "part of a name"`, `npm run mutate -- src/core/mixer/sound.ts`. `npm run browser` runs only the browser tests, and leaves its pictures in `reports/browser`.

| File | What it holds |
|---|---|
| `CLAUDE.md`, `AGENTS.md` | Rules for coding agents. The same text twice |
| `.claude/agents/` | Sets the agent that only searches to medium effort when Claude Code is started inside this folder. Project threads ignore it and get the same setting from the cloud setup |
| `WALKTHROUGHS.md` | What the tool does, signed off by the user, with a worked example |
| `DESIGN.md` | Every decision and its reason, what counts as heard, and where each part runs |
| `INTERFACE.md` | What passes between the parts, with the types |
| `INVARIANTS.md` | What must always be true, and what enforces it |
| `GUARDRAILS.md` | How work is checked, and what is built and next |
| `GAPS.md` | What the user's sets show, the agreed fixes, and what is still unknown |
| `LIVE_CHECKLIST.md` | What was tested in Live, and the results |
| `HANDOFF.md` | What was learned on the way, and how `live` works |
| `src/` | `core`: the types and the math. `live`: reads the set. `view`: the land, not on a page yet |
| `browser/` | The tests that use the page like a person does, and a stand-in page until there is a real one |
| `tests/`, `tools/` | The tests, and the checks with their own lint rules |
| `studies/` | The simulations behind the numbers (Python with numpy) |
| `live-tests/` | Test tones, and two real exports from Live |
| `look.jpg` | The look the user picked, with made-up sounds. The rules for it are in `DESIGN.md` |
| `index.html`, `color-study.png` | An older mockup, for judging the look only |
