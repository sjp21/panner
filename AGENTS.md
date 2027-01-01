# Rules for this repo

A tool for Ableton Live 11 that shows a mix as pan by frequency. The design is agreed. What is built and what is next: `GUARDRAILS.md`, "Order". `CLAUDE.md` and `AGENTS.md` hold the same text; change both together.

## The freeze
Agreed by the user on 2027-01-01. Until the user has tried the real page, in Live, on a real song: **no new checks, test tools, bug scans or math refinements.** Work goes to one path: listening merged, connected to the math, and the real page drawn in Live. Tests for what you build and for bugs you fix are still required. A new check, also one that "Shift left" or a repeated correction would call for, waits for the user's OK.

## Read first
1. `WALKTHROUGHS.md`: what the tool does. Signed off by the user.
2. `GUARDRAILS.md`, all but "How the checks are set up": how to prove your work, and what to build now.

Then only what your task needs, and the rest when you have to look something up:

| Task | Read |
|---|---|
| `core` | `DESIGN.md`: "Decided by the user", "What counts as heard", "Scaling", "The look". `INTERFACE.md`: "The rest, in plain words", "What `core` expects of `live`", "Small print". `INVARIANTS.md` |
| `live` | `HANDOFF.md`, from "Step 1 of `live`" on. `INTERFACE.md`: "The rest, in plain words", "Messages for now", "What `core` expects of `live`", "Small print". `DESIGN.md`: "Getting audio out of Live 11", "Where each part runs" |
| `view` | `DESIGN.md`: "Decided by the user", from "Scaling" to "Popover", "Where each part runs". `INTERFACE.md`: "Messages for now", "Keeping the look replaceable", "Small print". `GUARDRAILS.md`: "What `view` may do". `GAPS.md`: "Open for `view`" |
| Connecting the three | `DESIGN.md`: "Where each part runs". `INTERFACE.md`: "Messages for now", "What `core` expects of `live`", "Small print". `HANDOFF.md`: "What it sends". `GUARDRAILS.md`: "What `view` may do" |
| Checks | `GUARDRAILS.md`, all of it. `INVARIANTS.md` |
| A test in Live | `LIVE_CHECKLIST.md` |

The types are in the code: `src/core/units`, `src/core/shapes` and each part's `types.ts`. If you change one, change `INTERFACE.md`, "Types", too.
`GAPS.md` has the measurements, known limits and unknowns.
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
- Fix the cause, and delete workarounds instead of explaining them. Keep comments for real quirks of Live or Max, with a link or a test.
- Do not copy from `index.html`. It is an old mockup. Leave it alone.

## Done means shown
- `npm run check` must pass before you say you are finished.
- Show command output or a screenshot. A summary is not evidence.
- Every feature the user can see or use needs a browser test in `browser/`, in the same pull request. How: `GUARDRAILS.md`, "Browser tests".
- For work on the page, "done" comes with a link to a GitHub run that passed, and a screenshot. Without them, say that it is not done.
- You cannot run Ableton Live or Max. Say what is untested, and ask the user to run it.

## Git and privacy
- Work on your own branch from `main`. Do not push to `main` or open a pull request unless the user asks.
- Never commit the user's set files, songs, or track names. Counts and measurements are fine.

## The user
Use plain words, but always give the trade-off, the cost and the simplest alternative, so the user can push back. Say what is proven and what is a guess.
