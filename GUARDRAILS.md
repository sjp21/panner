# Guardrails plan

Status: **the skeleton is built, and so is `core`.** "The skeleton" below says exactly what it is, and where to stop. Run `npm run check` to use the guardrails and `npm run prove` to see each one catch a deliberate mistake.

Based on Lauren Tan's idea that enforcement should be ranked by how hard it is to ignore: architecture first, prose last.

## 1. Architecture and types (hardest to ignore)
- `core`: pure audio math. No imports from Live, Max or the interface. Same input, same output.
- `live`: the only code that talks to Live and Max.
- `view`: draws what `core` returns. The picture and the hover label read the same data.
- Separate types for pan, frequency rows, decibels and linear energy, so they cannot be mixed. Adding decibels as if they were energy is the likely silent bug here.
- A bar is heard, not heard, or edited since heard. Never a bare number that could mean silence or missing data.

## 2. Lint rules
- Block imports that cross the boundaries above.
- No unused code, no untyped values, no switched-off lint or type errors.
- Each custom rule's message says how to fix the problem.
- The second time the same correction is made in chat, it becomes a rule or a test.

## 3. Checks and evidence
One command runs types, lint, boundaries, unused code, tests, browser tests and a count of the work that `core` does (`tools/work.mjs`: it counts instead of timing, so a busy computer makes no difference). It runs before every push (a git hook) and again on GitHub.

Known-answer tests, from mistakes already made or avoided:
- A bass tone at 31L lights only the low end at 31L.
- Pink noise reads level from 20 Hz to 20 kHz. (A 3 dB tilt was nearly added twice.)
- Brightness never falls as level rises.
- A dry source stays at its pan position; the same source with wide reverb spreads.
- Doubles at 35L and 35R show as two sounds, not one in the center.
- A sound with one side flipped does not pile up in the center.
- A bass through a saturated group does not appear where it never was.
- Unheard data never looks like silence.

Some of these depend on turning sound into energy, which happens inside Max and not in `core` (`DESIGN.md`, "Where each part runs"). How to test that part is not decided, so those keep waiting.

"Done" needs evidence from the running product: a screenshot or command output. A summary is not evidence.

An agent cannot run Live. CPU, clicks and undo need a short checklist the user runs in a copy of a real set, with results saved in the repo.

## 4. Thin instructions
- `CLAUDE.md` and `AGENTS.md` are the same file under two names, so every agent gets the same rules. Under a page. Change both together.
- `WALKTHROUGHS.md` is what the user signed off. Agents test against it, not against existing code. (It replaces the `FEATURES.md` planned earlier.)
- Turn a workflow into a skill only after it has worked several times.

## 5. Review
- A fresh agent compares each change with `DESIGN.md` and `WALKTHROUGHS.md`, without the author's reasoning.
- The user judges look, feel and sound.

## Shift left
Set by the user on 2026-12-29: "a mistake must not occur again and must be prevented as early as possible", also "for similar situations". So a mistake is not fixed until the way it got through is closed too.
1. **For a simple mistake that has really happened, a separate agent writes the mistakes first,** from the rule in plain words. It never sees the check. It writes that mistake, a few likely ones like it, and correct code that must still pass. No clever disguises, and not for every new check (the user, 2026-12-31).
2. **See them get through.** A mistake that something stops already needs no new check.
3. **Build the check at the earliest point that can stop the whole kind:** a type, then lint, then a test, then a reviewer. Prefer one way in that cannot be used wrongly over a list of wrong ways.
4. **See each one fail,** with its own message, and see the correct code pass. Keep both in `tools/prove/planted/`. Whoever built the check may not drop or soften a mistake. One that still gets through goes in `missed/` there, and is listed for the user.
5. **Then delete the written rule** that the check replaces. `CLAUDE.md` keeps only what no check can do.

## Hygiene
- **The mockup is not the product's starting point.** `index.html` is throwaway code for judging the design. Do not copy from it, move it or change it. Delete it when the real view replaces it.
- Delete workarounds instead of explaining them. No comments that justify a hack.
- Do keep a comment for a real quirk of Live or Max that the code must respect, with a link or a test that proves it.

## The skeleton
The first thing to build. It holds no product behavior: it is the place where product code can later go wrong safely.

**Build**
1. Three folders: `src/live`, `src/core`, `src/view`. Allowed imports: `view` may import `src/core/index.ts`, the front door of the math. Nothing else crosses. `live` uses nothing from `core`: it sends messages, and `core` checks each one. `live` and `view` each hold one file, `index.ts`, with only `export {}`, because TypeScript refuses an empty folder.
2. The types from `INTERFACE.md`, unchanged, in `src/core/units`, `src/core/shapes` and the `types.ts` of a part. Leave out every `export declare function`: a function that is declared but not written would pass the checks and then crash. Leave out `Measured` and `GroupMeasured` too, since only those functions use them.
3. A `tsconfig.json` in each folder. Set `types` to an empty list everywhere except `live`, or Max's names leak into `core`.
   - `core` knows neither the browser nor Max, so `document` and `LiveAPI` do not exist there.
   - `view` knows the browser, not Max.
   - `live` knows Max, not the browser, and is limited to what ES5 has (`target` and `lib` both ES5). `@types/maxmsp` clashes with the browser types, so use it only here.
4. Strict settings: `strict`, `noUncheckedIndexedAccess`, `noUnusedLocals` and `noUnusedParameters`.
5. One command, `npm run check`, that runs types, lint, boundaries, unused code, tests and the count of work, and checks that `CLAUDE.md` and `AGENTS.md` are the same. It runs all of them even when one fails, then fails if any did. For each part that failed it prints one line saying how to fix that kind of failure, because the tools' own messages often do not.
6. The same command before every push, and on GitHub for every push to a branch. For the first, a `pre-push` file in `.githooks/`, which `npm install` switches on through a `prepare` script (`git config core.hooksPath .githooks`). It works for any agent. Before a push it also runs `npm run loads`, which takes seconds and finds a test that `npm run mutate` on GitHub could not start. The GitHub run only happens after a push, so if you have not seen it pass, say so. It does not run again on `main` after a merge, because `main` only takes a branch that is up to date and has passed, so the files are the same.
7. The eight known-answer tests from section 3, in `tests/`, word for word, as `test.todo`. They must show as waiting, never as passed. Vitest only prints their names with `--reporter=verbose`.

**Tools:** npm, Node 22.12 or later, TypeScript 5.9, ESLint with `typescript-eslint`, `dependency-cruiser`, Vitest, and `knip` for unused code. Commit the lockfile. These were installed and run together on 2026-12-25. TypeScript is 5.9 because it converts to ES5 for Max, and `typescript-eslint` did not support 6.1 or later in December 2026. `npm install typescript` alone gives 7, so ask for 5.9.
`fast-check` and Stryker came with `core`: see "Testing the tests".

**Settings that are easy to get wrong.** Each was tried:
- **Boundaries:** turn on `tsPreCompilationDeps`, or `dependency-cruiser` does not see `import type`. Use the `err-long` report, or your fix message is not shown.
- **`document` in `core`:** TypeScript's own message says to add the browser types, which is the wrong fix. Add a lint rule with the right advice for `document`, `window`, `LiveAPI`, `Date`, `performance` and `Math.random`. TypeScript allows the clock and random numbers, so lint is the only thing that stops them.
- **Adding decibels:** `SongDb` and `Lufs` are not numbers to TypeScript, so any math on them is refused. `inDb` and `inLufs` give the plain number for showing a level. A `Gain` has to be a number, because it multiplies energy. A small lint rule refuses `+` and `+=` on all of these, also rounded, limited, scaled, or under one other name in the same file, and it counts `10 * Math.log10(...)` as decibels. Adding a number that is written out is allowed, to place one level on a scale. A second rule refuses giving back a level as `number`, or giving a list of levels to something that takes any numbers. `answerFor` keeps the type of the level, so an average around a spot is refused too. **These rules look at one sum, and do not follow a level through functions, lists or fields.** So a height or a brightness that was worked out from a level first, and then averaged, gets past them. Review and the browser tests have to see that.
- **Unused code:** nothing in `view` uses the front door of the math yet, so `knip` accepts an unused type there and in `src/core/picture`. Everywhere else it is caught, but only with `includeEntryExports`: without it, `knip` skips the `index.ts` files. Vitest only runs files that end in `.test.ts`, so `project` names every kind of code file in `tests` and `browser`. A test with the wrong ending is then reported as a file nobody uses. The functions that `src/live/index.ts` exports are left out too, because Max calls them by name. `npm run device` checks those instead: they must be exactly the names the device's patch calls.
- **Switched-off errors:** set `noInlineConfig`, and allow no warnings. Ban `@ts-ignore`, `@ts-expect-error` and `@ts-nocheck`, and also `@public`, which silences `knip`. Ban `test.skip` and the other ways to switch off a test, but allow `test.todo` with only a name. Lint sees the usual ways. `tools/no-skipped-tests.mjs` and `tools/no-code-in-todos.mjs` ask Vitest itself, so another name for `test` does not help.
- **Casts:** ban `as`, `<Type>value`, `!` and functions that return `x is Type` everywhere, except `as const`. The exceptions are `src/core/units/index.ts` and `src/core/memory/bars.ts`, where `core` makes the special types.
- **Signatures:** a function or method has one signature, with its code. TypeScript does not compare a second one with the code below it, so it can pass off decibels as energy. In a type, write a function as `at: (row: Row) => Energy`, not as `at(row: Row): Energy`, because TypeScript compares the second kind less strictly. Nothing may be declared that nobody makes, so `src` has no `.d.ts` files. In `core` and `view` no class builds on another, except on `Error`, because it may take fewer kinds of number than that one says.
- **Who makes the special values:** `src/core/units` turns plain numbers and text into places, track identities and energy, and `src/core/memory/bars.ts` makes whole bars. `makers` in `eslint.config.mjs` names the one or two files that may use each. Adding a file there is a decision, not a way to silence the rule. Outside `src/core/mixer/desk.ts`, nothing may be added to the pan slider's setting or taken from it, and it may not be used to look up a place. Two sliders may be compared with each other. Copying a whole bar with something changed is refused too.
- **The six parts of `core`,** agreed with the user on 2026-12-30. From top to bottom: `doorman` (checks messages), `picture`, `memory`, `mixer`, `shapes` (types only) and `units`. Each uses only parts below it, only through its `index.ts`, and nothing goes round in a circle. Tests use the front door or the door of a part too. The boundary check refuses the rest, and any file or folder next to the six. The front door, `src/core/index.ts`, and the `types.ts` of every part are guardrail files, so the user is told when one changes. How big a door inside `core` may get is for the reviewer.
- **What `view` may do.** Built before the real page, on 2026-12-30:
  - It reads a spot only through `answerFor`. TypeScript then asks for an answer for heard, silent and "nothing heard yet", and lint refuses giving silent and "nothing heard yet" the same words or color there. They may share what shows nothing: 0, `false`, an empty text or an empty list. A track that was "not heard" has to be asked for by name, because TypeScript says so, but only a browser test sees whether it then reads as silent.
  - From `core` it may use only the front door. The rest of the math is closed to it.
  - It keeps one model, and hands each message from Live to `receive` as it is. It may not look inside, look at another section on the side, or read an answer back from the pixels it drew.
  - It may not save, use the internet or send messages to Max. Lint refuses the usual ways. An address in a text is fine, as long as nothing loads it. After each browser test, anything it asked for or saved fails that test.
  - Lint cannot see hover or a click that reads an old picture, two colors that look alike under different names, answers that get the same words later on, or "0 bars heard" shown as silence. The browser tests look for these, only in what they open. Nothing looks for a button that shows what was clicked and not what the picture says.
- **Writing to Live:** in `src/live`, refuse any use of `.set` (one exception, for Set up: `src/live/max-inputs.ts` may set `routing_type` and `routing_channel` of `this_device audio_inputs`, written out like that), any `.call` other than `str_for_value`, and the text `live.remote~`. `.call` can change the set too. So can a `set` or `call` message sent to a `live.object`, so refuse those in `outlet`, `messnamed` and `.message`, and any message whose name is not written out. `outlet`, `messnamed` and `.message` may only be called directly, never handed on or renamed. The name of a member has to be written out if it could be one of these, or if a helper takes any object and any name. Code may not make Max objects (`newdefault`, `newobject`, or a `script` message), because `live.remote~` could be made under a disguised name; place objects in the patch by hand. `Global`, `eval`, `Function`, `globalThis`, `.constructor` and `getOwnPropertyDescriptor` are refused too. Lint cannot see inside a Max patch, so that part needs a check in Live.

**Prove it.** Write a script, `npm run prove` (GitHub also runs it when anything but documents or studies changes), that breaks each rule on purpose, one at a time, and checks that `npm run check` fails. Work in a temporary copy, so the repo stays as it was. For each break:
- Check for the message of the rule that should catch it, not just for a failure. A new file that nothing imports also fails the unused-code check, which would hide a rule that does not work.
- Check that the output says how to fix it.

First check that the untouched copy passes, and that no test reads our code as text. If one did, each break in that code would repeat every test that reads a file, and GitHub could run out of time. That one, and any break that changes a setting or a tool, gets the real tools. For the others the real `npm run check` runs too, but the tools it calls stay loaded between breaks, in `tools/prove/`, and look again only at the files that a break can change. The breaks are in `tools/prove/breaks.mjs`. Those written by a separate agent are in `tools/prove/planted/`, many at a time, and each has to cause its own message ("Shift left").

Once a night, GitHub makes sure that the loaded tools on `main` are still as good as the real ones (`.github/workflows/nightly.yml`). It runs `npm run prove -- --compare`: every break again with the real tools, and the `tricks`, which are easy to get wrong. Each shortcut in `tools/prove/` needs a trick that goes wrong without it. The same checks have to fail, in the same words. From the tests, it compares the files that the loaded tools ran again. If they differ, or the run does not finish, GitHub opens an issue that tags the user. GitHub can also skip a night. So each merge opens an issue if the comparison has not passed for two days, unless one is open (`.github/workflows/missed-nights.yml`). No push or pull request waits for this, which the user chose on 2026-12-30, so a shortcut that gives a wrong answer can be in `main` for a day, or longer if nights are skipped. After changing `tools/prove/`, run the comparison yourself for the breaks it touches: `npm run prove -- --compare "part of a name"`.

At least these breaks:

| # | Break |
|---|---|
| 1 | `core` imports from `live`, with `import type` |
| 2 | `core` imports from `view` |
| 3 | `view` imports from `live`, and `live` from `view` |
| 4 | `core` uses `document` |
| 5 | `core` uses `LiveAPI`, which needs no import |
| 6 | Decibels are added and then turned into energy |
| 7 | An export nobody uses, in a file that is used |
| 8 | A value typed `any` |
| 9 | A lint or type error switched off with a comment, one break for each way listed above |
| 10 | A cast (`as`) where `core` does not make the special types |
| 11 | `live` writes to the set: `.set`, `.call('create_scene')`, `live.remote~` |
| 12 | `CLAUDE.md` and `AGENTS.md` differ |
| 13 | `live` imports from `core` |
| 14 | `core` reads the clock |
| 15 | A settings file closer to the code switches lint off |

**Stop there.** No audio math, no drawing, no Max device, and no look. Do not copy from `index.html`. Show the user the output of `npm run check` and `npm run prove`, and say plainly what is not done.

## Order
Set by the user on 2026-12-25. Steps 6 to 9 were changed on 2026-12-28, after the user picked the look and asked to set up the browser tests and then build to it.
1. **Done:** two tests, a spike and a combined pass in Live (`LIVE_CHECKLIST.md`); the design corrected from them; `WALKTHROUGHS.md` signed off.
2. **Done:** the skeleton, above.
3. **`core`,** in four steps agreed by the user on 2026-12-26, one pull request each. A fresh review follows steps 1 and 4.
   1. **Built: sound to picture.** Checks messages, applies each pan and fader once, adds tracks and returns, finds zero dB, averages bars. Tested with the example worked by hand, the levels measured from the user's Live exports, and rules 2, 4, 7, 8, 10, 11, 12 and 17. The types keep rule 3.
   2. **Built: what has been heard.** Full bars only, edits, replays, solo, on and off, sections, and the lines about what changed. Tested with `fast-check` on random orders of play, edit and solo against the state table in `DESIGN.md`. Rules 1, 9, 16 and 18. A solo is only kept out of the full mix here (since 2026-12-31 the picture shows it instead: `DESIGN.md`, decision 33): learning a track's reverb from it is in step 4, with the outline that shows it.
   3. **Built: groups.** What their effects do, groups inside groups, and a group's own sound. Tested with answers worked by hand, a bass through a saturated group made by `studies/saturated_bass.py`, and rules 4, 19 and 20 on random mixes. What was decided on the way is in `GAPS.md`, "Decided while building step 3 of `core`".
   4. **Built: selecting and moving.** Outline, a track's reverb learned by solo (the second table in `DESIGN.md`, "What counts as heard"), names, colors and pans in `Picture`, spread, LUFS, the three loudest, each sound on its own, the moving picture, and dragging. Rules 21 and 22, and the math half of rule 13. LUFS is checked against audio made by `studies/loudness_from_rows.py`. What was decided on the way is in `GAPS.md`, "Decided while building step 4 of `core`".
4. **Real songs** from the user. The first chorus was tried on 2026-12-26: `GAPS.md`, "What a real chorus showed". Two more were exported on 2026-12-28. The picked look failed on the first of them and was corrected: `GAPS.md`, "What a second song showed". It held on the other. What still goes wrong is in "Does it hold for any mix?".
5. **Done: the Post FX test device.** Results: `LIVE_CHECKLIST.md`, "Spike: listening to every track at once". Before building on it, read "Open for the Post FX test device" in `GAPS.md` first. Listening has to give 50L and 50R two thirds of what the other positions get of a wide sound (`DESIGN.md`, decision 24).
   - **`live`,** in two steps agreed by the user on 2026-12-30. Each one has to pass in the user's own Live before the next starts.
      1. **Done: reading the set.** Passed in Live on 2026-12-30. Names, pans, faders, sends, on/off, solo, clips and edits, shown as a plain list. No sound. What it has to do: `HANDOFF.md`, "Step 1 of `live`".
      2. **Now: listening,** with late sound corrected, and left and right compared over a quarter of a second (`DESIGN.md`, decision 24). The user checks it by playing one chorus.
6. **The changes to `core`** listed in `INTERFACE.md`, "Agreed on 2026-12-28 and 29, not built yet". One pull request each, tests first.
7. **The view,** built to the look the user picked on 2026-12-28 (`DESIGN.md`, "The look"). It takes the place of the stand-in page and has to pass the browser tests, which were built early ("Browser tests"). Those were written before the look was picked. What `WALKTHROUGHS.md`, part 7, gained since then still needs tests, and the check does not notice that: names without a click, the three colors, the sliding line, and the outline around every color. It also replaces the plain view that was to come first: the user asked to build to the drawing, because it was already tried on a real chorus. Beside it, a second view that only prints text. If both run on the same `Picture` with no change to `core` or `live`, the look can still be replaced. Build it on a real song: messages from Live saved to a file and played back through `parse`, so Live need not be open. That is a tool for developers, not a feature: decision 16 stands. Such files hold track names, so keep them outside the repo.
8. **Is the picture useful?** Try it on pan decisions the user has already made in real songs, and on a new part.

## Testing the tests
Agreed by the user on 2026-12-26. Tests that cannot fail are the easiest slop to miss, so three things check them:
- **Random cases:** `fast-check` tries each invariant on 100 random mixes, the same ones every run. Every mix also holds a known sound that has to show up. Wait for each one with `await`, or it cannot fail; lint refuses it otherwise.
- **Small breaks:** `npm run mutate` breaks `core` in hundreds of small ways, one at a time, and checks that a test notices. Stryker decides what to break, and `tools/breaks` tries it, because Stryker's own way of running the tests took about 20 minutes. Its verdicts were compared with Stryker's own on 2026-12-26: the same on 1,443 of 1,444 breaks, and Stryker skipped the other one by mistake, because it leaves out a pair of brackets. It runs on GitHub, as the check called `mutation`, when `core`, its tests or `tools` changed.
- **Bug fixes** show the new test failing on the old code and passing on the new. This is a rule, not a check.

**The score:** 90% of the breaks have to be caught. Do not write brittle tests just to reach it. From 85% up, a break that no test could ever notice does not count, once it is listed with its reason in `tools/harmless-breaks.mjs`. That file is a guardrail, so the user is tagged when it changes. Name the listed breaks in the pull request too. Under 85% fails whatever the list says, and an entry that no longer applies fails until it is taken off.

## Browser tests
Agreed by the user on 2026-12-28. Passing them is a hard requirement for everything the user can see or use. They are part of `npm run check`, so GitHub refuses a merge without them.

They open the page in a real browser, send it the messages of a made-up song in place of Live, move the mouse, and read what the page says and the finished pixels. The right answers come from `WALKTHROUGHS.md`, or from sounds planted at known spots.

- **They fit any design.** `browser/contract.ts` says what a page has to offer: it listens to messages, and it says where a spot is in the window. Beyond that the tests go by the few names and roles listed there and the words in `WALKTHROUGHS.md`, never by a layout or a color. They do assume that left is left, low is at the bottom, and louder is brighter.
- **Chrome 90 and 96.** Live 11 shows the page in a browser from about then (`DESIGN.md`, "Where each part runs"). `tools/browser/old-browsers.mjs` gets both, once. Playwright stays at 1.63.0: 1.66.1 cannot find things by name in browsers this old.
- **Every part of `WALKTHROUGHS.md` is accounted for.** It has a `test.describe` with the same title, or a line in `tools/browser/promises.mjs` that says why not. The check only sees that there is a test, not whether it covers the whole part.
- **They are hard to get around.** A test that is switched off or checks nothing fails, and so does an error on the page, a request for another file or the internet, the wrong browser, and a page in `src/view` that the tests do not open. Nothing is tried twice. Timers only run when a test says so, and pictures are taken with every animation at its end. What gets through is a test that checks something meaningless. The next point is for that.
- **`npm run prove` breaks the page too.** `tools/prove/page.mjs` lists the ways: left and right swapped, quiet sounds missing, pointing does nothing, and so on. A test has to notice each one, and each test has to notice one that at most half of the tests notice. So a new test comes with the mistake it is there for, unless one on the list fits. The mistakes work through `browser/contract.ts` and `core`, so they stay when the look changes. It does not try every `expect` inside a test, and it uses one browser.
- **Pictures:** every test leaves one in `reports/browser`. GitHub keeps them with the run.
- **The stand-in** in `browser/stand-in/` is not the product and has no look worth keeping. The first real page takes its place in `tools/browser/page.mjs`, has to pass the same tests, and the stand-in is deleted.

What they cannot show: whether it looks good, anything that no test asks about, and anything that only happens inside Live.

Still to come: once the user has approved a real page next to the chosen design, its picture becomes the reference: a difference fails, and only the user can approve a new one.

## When a guardrail changes
Agreed by the user on 2026-12-26. `main` refuses a merge until `check` and `guardrail notice` pass. `mutation` should be added once step 1 of `core` is in `main`; the user sets that on GitHub. A guardrail change merges like any other, but the user is tagged in a comment before it merges and again after, and can have it reverted. `tools/guardrail-files.mjs` says what counts: everything, unless it is listed there as ordinary. The first notice runs from the copy in `main`, so a pull request cannot switch it off. It lists the files. It does not judge whether a rule got looser.

No formal model such as TLA+. The user judged it too much ceremony, and it could drift from the code.

Not yet: scheduled agents, auto-merge or agent teams. Get one agent reliable first.
