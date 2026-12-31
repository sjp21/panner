// Breaks the page on purpose, one way at a time, and runs the real browser tests on it. Every mistake has to be noticed,
// and every test has to notice one. The mistakes know no more about the page than browser/contract.ts says, so they stay
// when the look changes.
import { execFile } from 'node:child_process'
import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { join, resolve } from 'node:path'
import { oldest } from '../browser/old-browsers.mjs'
import { page } from '../browser/page.mjs'
import { limit } from './limit.mjs'

/**
 * `core` gives the page wrong answers: it replaces `look` or `choose`. `before` runs before the page starts, `after` once
 * it has.
 * @typedef {{ readonly name: string, readonly core?: string, readonly before?: string, readonly after?: string }} Mistake
 */

/** Some of the picture is wrong. `changes` is what replaces it, and `was` is what it was. @param {string} name @param {string} changes @returns {Mistake} */
const wrong = (name, changes) => ({ name, core: `look = (model) => { const was = right.look(model); return { ...was, ...${changes} } }` })
/** What is where is wrong, in the whole picture and in each sound in it. @param {string} name @param {string} spot @returns {Mistake} */
const wrongSpots = (name, spot) => wrong(name, `(() => {
  const all = (at) => (place, row) => { const spot = at(place, row); return ${spot} }
  return { at: all(was.at), sounds: was.sounds.map((sound) => ({ ...sound, at: all(sound.at) })) }
})()`)
/** The picture never hears of these. The buttons around it do. @param {string} name @param {readonly string[]} events @returns {Mistake} */
const deaf = (name, events) => ({ name, before: `for (const event of ${JSON.stringify(events)}) window.addEventListener(event, (one) => {
  const [low, high] = [window.whereIs(0, 0), window.whereIs(100, 59)]
  if (one.clientX >= low.x && one.clientX <= high.x && one.clientY <= low.y && one.clientY >= high.y) one.stopImmediatePropagation()
}, true)` })
/** Some messages never arrive. @param {string} name @param {string} which @returns {Mistake} */
const lost = (name, which) => ({ name, before: `{
  const { bindInlet } = window.max
  const seen = new Set()
  window.max.bindInlet = (inlet, listen) => { bindInlet(inlet, (text) => { const message = JSON.parse(text); if (!(${which})) listen(text) }) }
}` })

/** @type {readonly Mistake[]} */
export const mistakes = [
  wrongSpots('left and right are swapped', 'at(100 - place, row)'),
  wrongSpots('low and high are swapped', 'at(place, 59 - row)'),
  wrongSpots('everything is one place too far left', 'at(Math.min(100, place + 1), row)'),
  wrongSpots('the top third is missing', `row > 40 ? { state: 'silent' } : spot`),
  wrongSpots('what is more than 10 dB down is missing', `spot.state === 'heard' && inDb(spot.level) < -10 ? { state: 'silent' } : spot`),
  wrongSpots('silence has a level', `spot.state === 'silent' ? { state: 'heard', level: songDb(-50) } : spot`),
  wrongSpots('everything is as loud as the loudest', `spot.state === 'heard' ? { ...spot, level: songDb(0) } : spot`),
  wrong('before anything is heard, it looks and reads like silence', `(was.oldest === 'nothing heard yet' ? { oldest: 0, at: () => ({ state: 'silent' }) } : {})`),
  wrongSpots('bars that nobody has played look like silence', `was.choices.chosen.section.kind === 'loop' && spot.state === 'nothing heard yet' ? { state: 'silent' } : spot`),
  wrong('a click reads bars that nobody has played as silence', `{ details: (place, row) => { const all = was.details(place, row); return was.choices.chosen.section.kind === 'loop' && all.spot.state === 'nothing heard yet' ? { ...all, spot: { state: 'silent' }, loudest: [] } : all } }`),
  { name: 'a click reads the picture from before the last message', core: `const [before, now] = [{}, {}]
    look = (model) => { const was = right.look(model); before.picture = now.picture ?? was; now.picture = was; const { picture } = before; return { ...was, details: (place, row) => picture.details(place, row) } }` },
  { name: 'the page saves which section was chosen', before: `window.addEventListener('change', () => { localStorage.setItem('section', 'loop') })` },
  wrong('the line about the reverb is missing', '{ reverbBehind: false }'),
  wrong('Loop and Whole song have each other\'s names', `{ choices: { ...was.choices, wholeSong: { ...was.choices.wholeSong, label: was.choices.loop.label }, loop: { ...was.choices.loop, label: was.choices.wholeSong.label } } }`),
  wrong('a click lists the quietest first', `{ details: (place, row) => { const all = was.details(place, row); return { ...all, loudest: all.loudest === 'nothing heard yet' ? all.loudest : [...all.loudest].reverse() } } }`),
  wrong('the selected track has no loudness', `{ track: (id) => { const all = was.track(id); return all === 'not heard' ? all : { ...all, loudness: 'silent' } } }`),
  wrong('a selected track that was not heard reads as silent', `{ track: (id) => { const all = was.track(id); return all === 'not heard' ? { loudness: 'silent', spread: 'silent', outline: { at: () => 'outside' } } : all } }`),
  { name: 'Loop and Whole song do nothing', core: 'choose = (model) => model' },
  { name: 'light and dark are swapped', after: `document.documentElement.style.cssText = 'filter:invert(1);background:#fff'` },
  { name: 'something small looks different every time', after: `{
    const speck = document.createElement('div')
    speck.style.cssText = 'position:fixed;right:0;bottom:0;width:9px;height:9px;pointer-events:none;background:rgb(' + crypto.getRandomValues(new Uint8Array(3)).join() + ')'
    document.body.append(speck)
  }` },
  { ...wrongSpots('the whole picture is mirrored, so left is on the right', 'at(100 - place, row)'), after: '{ const { whereIs } = window; window.whereIs = (place, row) => whereIs(100 - place, row) }' },
  { ...wrongSpots('the whole picture is upside down, so low is at the top', 'at(place, 59 - row)'), after: '{ const { whereIs } = window; window.whereIs = (place, row) => whereIs(place, 59 - row) }' },
  deaf('pointing does nothing', ['mousemove', 'mouseover', 'mouseenter', 'pointermove', 'pointerover', 'pointerenter']),
  deaf('clicking the picture does nothing', ['click', 'mousedown', 'mouseup', 'pointerdown', 'pointerup']),
  lost('a pan or a fader that moves later never arrives', `message.kind === 'mixer moved' && (seen.has(message.of) || !seen.add(message.of))`),
  lost('what is soloed never arrives', `message.kind === 'solo'`),
  wrong('a solo that was not played yet says the same as an empty set', '{ soloed: [] }'),
  lost('a track that is turned off stays', `message.kind === 'mixer moved' && message.mixer.on === false`),
]

/** Puts a mistake in a copy of the project. @param {string} copy @param {Mistake} mistake */
function breakPage(copy, { core, before = '', after = '' }) {
  const main = join(copy, page)
  writeFileSync(main, `${before}\n${readFileSync(main, 'utf8')}\n${after}\n`)
  if (core === undefined) return
  const model = join(copy, 'src/core/index.ts')
  renameSync(model, join(copy, 'src/core/right.ts'))
  writeFileSync(model, `export * from './right'\nimport * as right from './right'\nimport { inDb, songDb } from './units'\nexport let { look, choose } = right\n${core}\n`)
}

/** @typedef {{ readonly title: string, readonly ok: boolean, readonly tests: readonly { readonly results: readonly { readonly errors: readonly { message?: string }[] }[] }[] }} Spec */
/** @typedef {{ readonly title: string, readonly specs?: readonly Spec[], readonly suites?: readonly Suite[] }} Suite */
/** @typedef {{ readonly title: string, readonly ok: boolean, readonly said: string }} Result */

/** @param {readonly Suite[]} suites @returns {Result[]} */
const resultsIn = (suites) => suites.flatMap(({ title, specs = [], suites: inner = [] }) => [
  ...specs.map((spec) => ({ title: `${title} > ${spec.title}`, ok: spec.ok, said: spec.tests.flatMap(({ results }) => results.flatMap(({ errors }) => errors.map(({ message = '' }) => message))).join('\n') })),
  ...resultsIn(inner),
])

/**
 * Runs the browser tests in a copy. One of the browsers is enough to see whether a test notices, and
 * one test at a time leaves a processor for each run.
 * @param {string} copy @returns {Promise<Result[]>}
 */
const run = (copy) => new Promise((done, fail) => {
  execFile(resolve('node_modules/.bin/playwright'), ['test', '--config', 'playwright.config.mjs', '--project', `Chrome ${oldest}`, '--workers', '1', '--reporter', 'json'], { cwd: copy, env: { ...process.env, NO_COLOR: '1' }, maxBuffer: 1e8 }, (_, output, errors) => {
    try {
      /** @type {unknown} */
      const said = JSON.parse(output)
      const { suites, errors: outside } = /** @type {{ suites: readonly Suite[], errors: readonly { message?: string }[] }} */ (said)
      if (outside.length > 0) throw new Error(outside.map(({ message }) => message).join('\n'))
      done(resultsIn(suites))
    } catch (error) {
      fail(new Error(`The browser tests did not run: ${String(error)}\n${errors}`))
    }
  })
})

/**
 * What the tests make of one mistake: which of them notice it, and what is wrong with that.
 * @param {readonly Result[]} results
 */
export function verdictOf(results) {
  const failed = results.filter(({ ok }) => !ok)
  const crash = failed.find(({ said }) => said.includes('The page reported errors'))
  const problem = failed.length === 0 ? 'No browser test notices this. Add an expect that does.'
    // Any test fails on a page that does not work at all, so that would say nothing about the tests.
    : crash ? `The page stops working, instead of being wrong. Correct the mistake in tools/prove/page.mjs.\n${crash.said}`
      : failed.length === results.length ? 'Every test fails, so this says nothing about any of them. Make the mistake in tools/prove/page.mjs smaller.' : undefined
  return { by: failed.map(({ title }) => title), problems: problem === undefined ? [] : [problem] }
}

/**
 * The tests that never noticed anything. A mistake that more than half of the tests notice says little about any of
 * them, so it does not count here.
 * @param {readonly string[]} tests @param {readonly (readonly string[])[]} noticed for each mistake, the tests that did
 */
export const blind = (tests, noticed) => tests.filter((test) => !noticed.some((by) => by.length <= tests.length / 2 && by.includes(test)))

/**
 * Tries each mistake in a copy of its own.
 * @param {readonly Mistake[]} chosen @param {() => string} makeCopy @param {(copy: string) => void} done
 */
export async function breakThePage(chosen, makeCopy, done) {
  const inTurn = limit(availableParallelism())
  return Promise.all(chosen.map((mistake) => inTurn(async () => {
    const copy = makeCopy()
    breakPage(copy, mistake)
    const results = await run(copy)
    done(copy)
    return { name: mistake.name, tests: results.map(({ title }) => title), ...verdictOf(results) }
  })))
}
