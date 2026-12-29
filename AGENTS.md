# Rules for this repo

A tool for Ableton Live 11 that shows a mix as pan by frequency. The design is agreed. `core`, the math, is built; nothing listens to Live or draws yet. `CLAUDE.md` and `AGENTS.md` hold the same text; change both together.

## Read first, in this order
1. `WALKTHROUGHS.md`: what the tool does. Signed off by the user.
2. `DESIGN.md`: the decisions, what counts as heard, and where each part runs.
3. `INTERFACE.md`: what passes between the parts, and the types.
4. `GUARDRAILS.md`: what to build now, how to prove it, and **where to stop**.

As needed: `INVARIANTS.md`, `GAPS.md`, `LIVE_CHECKLIST.md`, `HANDOFF.md`.
If two files disagree, `WALKTHROUGHS.md` wins, then `DESIGN.md`. Tell the user about it.

## Boundaries
- `core` is pure math. It imports nothing from `live` or `view`, and never touches the browser, Max or a clock.
- `live` is the only code that talks to Live and Max. **It only reads,** with one exception: pressing Set up may fill in the tool's own inputs. Apart from that, the tool never changes the user's set.
- `view` draws what `core` returns.

## How to work
- Build only the current step. Do not start the next one because it seems quick.
- If something is unclear or looks wrong, ask before building around it.
- Do not weaken a check to make it pass. No switched-off lint rules, `any`, or casts to silence an error.
- A test must be able to fail. Its expected answer must not come from the code it tests, and a blank picture must not pass it.
- Fix the cause and delete workarounds. Keep comments for real quirks of Live or Max, with a link or a test.
- Do not copy from `index.html`. It is an old mockup. Leave it alone.

## Done means shown
- Once the skeleton exists, `npm run check` must pass before you say you are finished.
- Show command output or a screenshot. A summary is not evidence.
- Every feature the user can see or use needs a browser test in `browser/`, in the same pull request. How: `GUARDRAILS.md`, "Browser tests".
- For work on the page, "done" comes with a link to a GitHub run that passed, and a screenshot. Without them, say that it is not done.
- You cannot run Ableton Live or Max. Say what is untested, and ask the user to run it.

## Git and privacy
- Work on your own branch from `main`. Do not push to `main` or open a pull request unless the user asks.
- Never commit the user's set files, songs, or track names. Counts and measurements are fine.

## The user
A musician, not a programmer. Use plain words and short answers. Say what is proven and what is a guess.
