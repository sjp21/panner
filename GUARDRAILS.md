# Guardrails plan

Status: **agreed, not built.** The next job is the skeleton. "The skeleton" below says exactly what it is, and where to stop.

Based on Lauren Tan's idea that enforcement should be ranked by how hard it is to ignore: architecture first, prose last.

## 1. Architecture and types (hardest to ignore)
- `core`: pure audio math. No imports from Live, Max or the interface. Same input, same output.
- `live`: the only code that talks to Live and Max.
- `view`: draws what `core` returns. The picture and the hover label read the same data.
- Separate types for pan, hertz, decibels and linear energy, so they cannot be mixed. Adding decibels as if they were energy is the likely silent bug here.
- A bar is heard, not heard, or edited since heard. Never a bare number that could mean silence or missing data.

## 2. Lint rules
- Block imports that cross the boundaries above.
- No unused code, no untyped values, no switched-off lint or type errors.
- Each custom rule's message says how to fix the problem.
- The second time the same correction is made in chat, it becomes a rule or a test.

## 3. Checks and evidence
One command runs types, lint, unused code and tests. It runs before an agent can finish (hook) and again on GitHub (CI).

Known-answer tests, from mistakes already made or avoided:
- A bass tone at 31L lights only the low end at 31L.
- Pink noise reads level from 20 Hz to 20 kHz. (A 3 dB tilt was nearly added twice.)
- Brightness never falls as level rises.
- A dry source stays at its pan position; the same source with wide reverb spreads.
- Doubles at 35L and 35R show as two sounds, not one in the center.
- A sound with one side flipped does not pile up in the center.
- A bass through a saturated group does not appear where it never was.
- Unheard data never looks like silence.

"Done" needs evidence from the running product: a screenshot or command output. A summary is not evidence.

An agent cannot run Live. CPU, clicks and undo need a short checklist the user runs in a copy of a real set, with results saved in the repo.

## 4. Thin instructions
- `CLAUDE.md` and `AGENTS.md` are the same file under two names, so every agent gets the same rules. Under a page. Change both together.
- `WALKTHROUGHS.md` is what the user signed off. Agents test against it, not against existing code. (It replaces the `FEATURES.md` planned earlier.)
- Turn a workflow into a skill only after it has worked several times.

## 5. Review
- A fresh agent compares each change with `DESIGN.md` and `WALKTHROUGHS.md`, without the author's reasoning.
- The user judges look, feel and sound.

## Hygiene
- **The mockup is not the product's starting point.** `index.html` is throwaway code for judging the design. Do not copy from it. Move it to `mockup/`, and delete it when the real view replaces it.
- Delete workarounds instead of explaining them. No comments that justify a hack.
- Do keep a comment for a real quirk of Live or Max that the code must respect, with a link or a test that proves it.

## The skeleton
The first thing to build. It holds no product behavior: it is the place where product code can later go wrong safely.

**Build**
1. Three folders: `src/live`, `src/core`, `src/view`. Allowed imports: `live` may import types from `core`, and `view` may import from `core`. Nothing else crosses.
2. The types from `INTERFACE.md`, in `core`, unchanged. Leave out the functions that need math; they come later.
3. Separate TypeScript settings per folder:
   - `core` knows neither the browser nor Max, so `document` and `LiveAPI` do not exist there.
   - `view` knows the browser, not Max.
   - `live` knows Max, not the browser, and is limited to what ES5 has. `@types/maxmsp` clashes with the browser types, so use it only here.
4. Strict settings: `strict` and `noUncheckedIndexedAccess`.
5. One command, `npm run check`, that runs types, lint, boundaries, unused code and tests, and fails if any of them fails.
6. The same command before every push (a git hook that `npm install` sets up, so it works for any agent) and on GitHub for every push.
7. Known-answer tests from section 3 listed by name as "to do". They must show as waiting, never as passed.

**Tools:** npm, TypeScript 5.9, ESLint with `typescript-eslint`, `dependency-cruiser`, Vitest, `fast-check`. For unused code, choose one. TypeScript 5.9 because it was checked to convert to ES5 for Max, and `typescript-eslint` did not support 6.1 or later in December 2026.

**Prove it.** Write a script, `npm run prove`, that breaks each rule on purpose, one at a time, and checks that `npm run check` fails with a message that says how to fix it. It leaves the repo as it found it. At least these:

| # | Break |
|---|---|
| 1 | `core` imports from `live` |
| 2 | `core` imports from `view` |
| 3 | `view` imports from `live`, and `live` from `view` |
| 4 | `core` uses `document` |
| 5 | `core` uses `LiveAPI`, which needs no import |
| 6 | Decibels are added as energy |
| 7 | An export nobody uses |
| 8 | A value typed `any` |
| 9 | A lint or type error switched off with a comment |
| 10 | A cast (`as`) outside the few functions that make the special types |
| 11 | `live` writes to the set, with `set` or `live.remote~` |
| 12 | `CLAUDE.md` and `AGENTS.md` differ |

**Stop there.** No audio math, no drawing, no Max device, and no look. Do not copy from `index.html`. Show the user the output of `npm run check` and `npm run prove`, and say plainly what is not done.

## Order
Set by the user on 2026-12-25.
1. **Done:** two tests, a spike and a combined pass in Live (`LIVE_CHECKLIST.md`); the design corrected from them; `WALKTHROUGHS.md` signed off.
2. **Next:** the skeleton, above. The user is having several agents build it separately, each on its own branch from `main`, to test whether these documents are enough.
3. **`core`,** starting with the example worked by hand in `WALKTHROUGHS.md` as the first test. Two real exports from Live are the next tests: `live-tests/pan-result.flac` and `live-tests/fader-group-result.flac`, read by `studies/live_curves.py`. Then the state table in `DESIGN.md` as a discriminated union, tested with `fast-check` on random orders of play, edit and solo.
4. **A real chorus** from the user, once `core` can read it.
5. **The Post FX test device.** It answers what is still unknown: the CPU cost of analysis, 32 inputs, and plugins that delay the sound.
6. **`view`,** once the user has picked a look.

No formal model such as TLA+. The user judged it too much ceremony, and it could drift from the code.

Not yet: scheduled agents, auto-merge or agent teams. Get one agent reliable first.
