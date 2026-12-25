# Guardrails plan

Status: **not built, on purpose.** First the spike in Live, then the design is corrected, then the user signs it off. Only then the skeleton, in TypeScript. Set this up before any product code. `DESIGN.md` holds the product decisions.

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
- Unheard data never looks like silence.

"Done" needs evidence from the running product: a screenshot or command output. A summary is not evidence.

An agent cannot run Live. CPU, clicks and undo need a short checklist the user runs in a copy of a real set, with results saved in the repo.

## 4. Thin instructions
- `CLAUDE.md`: how to run the check, the boundaries above, "read `DESIGN.md` first". Under a page.
- `FEATURES.md`: what the user can do, in their words, and how each item is proven. Agents test against this, not against existing code.
- Turn a workflow into a skill only after it has worked several times.

## 5. Review
- A fresh agent compares each change with `DESIGN.md` and `FEATURES.md`, without the author's reasoning.
- The user judges look, feel and sound.

## Hygiene
- **The mockup is not the product's starting point.** `index.html` is throwaway code for judging the design. Do not copy from it. Move it to `mockup/`, and delete it when the real view replaces it.
- Delete workarounds instead of explaining them. No comments that justify a hack.
- Do keep a comment for a real quirk of Live or Max that the code must respect, with a link or a test that proves it.

## Order
Set by the user on 2026-12-25, and flipped the same day so that real output from Live comes first.
1. **Spike.** Done. `spikes/lom/`: a throwaway device, run by the user in Live, that logs what Live reports. Results are in `LIVE_CHECKLIST.md`. One short follow-up is left: jumping during playback, pan automation, and moving a clip to another track. Then it is deleted. Plugins from other makers and CPU in a big set wait until `core` exists.
2. **Correct the design** from what the spike shows, and settle the gaps in `GAPS.md`: `INTERFACE.md`, the state table in `DESIGN.md`, and `WALKTHROUGHS.md`. Look for holes again.
3. **Sign-off** by the user on `WALKTHROUGHS.md`.
4. **Skeleton:** `live`, `core` and `view`, with a boundary check that fails the build if `core` imports from `live` or `view`.
   - Use `dependency-cruiser`, because it follows the real imports however the path is written.
   - Imports are not the only way across. `core` also gets its own TypeScript settings with no browser or Max types, so using Max's `LiveAPI` or the browser's `document` there fails too.
   - Prove each check by breaking it on purpose.
5. **`core`,** starting with the example worked by hand in `WALKTHROUGHS.md` as the first test. Then the state table as a discriminated union, tested with `fast-check` on random orders of play, edit and solo.
6. The Post FX test device. The CPU cost of analysis is still unproven. The user decided to test it once `core` exists.

No formal model such as TLA+. The user judged it too much ceremony, and it could drift from the code.

Not yet: scheduled agents, auto-merge or agent teams. Get one agent reliable first.
