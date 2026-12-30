// Runs the script that goes into the device, in a pretend Max with a pretend Live, and does what the user is asked to do in Live.
import assert from 'node:assert/strict'
import { runInNewContext } from 'node:vm'
import { build } from 'esbuild'
import { rows } from './patch.mjs'

/** Everything here came after the JavaScript that Max 8 runs. */
const tooNew = `
  delete Object.assign; delete Object.values; delete Object.entries; delete Object.fromEntries; delete Object.hasOwn; delete Array.from; delete Array.of;
  delete Number.isNaN; delete Number.isInteger; delete Math.sign; delete Math.log2; delete Math.fround;
  ['includes', 'find', 'findIndex', 'findLast', 'flat', 'flatMap', 'fill', 'at', 'toSorted'].forEach(function (name) { delete Array.prototype[name]; });
  ['includes', 'startsWith', 'endsWith', 'padStart', 'padEnd', 'repeat', 'at', 'replaceAll'].forEach(function (name) { delete String.prototype[name]; });
  delete this.Map; delete this.Set; delete this.WeakMap; delete this.WeakSet; delete this.Promise; delete this.Symbol; delete this.Reflect; delete this.Proxy; delete this.globalThis;
`

/** The same pretend Live as in the tests, which is TypeScript. */
async function pretend() {
  const { outputFiles: [file] } = await build({ entryPoints: ['tests/pretend-live.ts'], bundle: true, write: false, format: 'esm' })
  /** @type {unknown} */
  const loaded = await import(`data:text/javascript;base64,${Buffer.from(file?.contents ?? '').toString('base64')}`)
  return /** @type {typeof import('../../tests/pretend-live')} */ (loaded)
}

/**
 * @param {string} code
 * @returns {Promise<void>} fails if anything the user would see is wrong
 */
export async function tryOut(code) {
  const { pretendLive } = await pretend()
  const live = pretendLive({ first: 'later', tool: 'in racks' })
  const { door } = live
  const [vocal, kick] = [live.addTrack({ name: 'Lead vox' }), live.addTrack({ name: 'Kick 808' })]
  live.makeGroup('Drum bus', [kick])
  live.addReturn('Big hall')
  for (let i = 0; i < 90; i++) live.addClip(live.addTrack({ name: `Layer ${i}` }), i, i + 4)
  const clip = live.addClip(vocal, 112, 144)
  live.select(vocal)
  live.wait(1000)

  class LiveAPI {
    stop = () => {}
    /** @param {(report: unknown[]) => void} told @param {string} path */
    constructor(told, path) {
      this.told = told
      this.of = path.replace(/^id /, '')
    }
    get id() { return Number(this.of) }
    set id(id) { this.of = String(id) }
    /** @param {string} property */
    get(property) { return door.get(this.of, property) }
    /** @param {string} name @param {number} value */
    call(name, value) {
      assert.equal(name, 'str_for_value')
      return door.words(this.of, value)
    }
    /** @param {string} property */
    set property(property) {
      this.stop()
      if (property !== '') this.stop = door.watch(this.of, property, (values) => { this.told([property, ...values]) })
    }
  }
  let tasks = 0
  class Task {
    planned = 0
    /** @param {() => void} work */
    constructor(work) {
      this.work = work
      tasks++
    }
    cancel() { this.planned++ }
    /** @param {number} milliseconds */
    schedule(milliseconds) {
      const plan = ++this.planned
      door.after(milliseconds, () => { if (plan === this.planned) this.work() })
    }
  }
  /** @type {string[]} */
  const screen = []
  /** @type {string[]} */
  const saved = []
  const max = {
    LiveAPI, Task, max: { version: '8.5.8', os: 'pretend' }, Date: class { getTime() { return live.now() } },
    outlet: (/** @type {number} */ _, /** @type {number} */ row, /** @type {string} */ text) => { screen[row] = text },
    File: class {
      isopen = true
      /** @param {string} text */
      writeline(text) { saved.push(text) }
      close() {}
    },
  }
  runInNewContext(tooNew, max)
  const run = (/** @type {string} */ words) => { runInNewContext(words, max) }
  run(code)
  run('bang()')
  live.wait(100)
  assert.match(screen[0] ?? '', /Looking at your set/)
  live.wait(20_000)
  const shows = (/** @type {RegExp} */ what) => { assert.match(screen.join('\n'), what) }
  shows(/^92 tracks, 1 groups, 1 returns\. Stopped\./)
  shows(/Song ends at bar 37/)
  shows(/Selected: Lead vox\nPan C {3}Fader 0\.0 dB {3}On {3}Not soloed\nSends to: none {3}In group: none/)

  /** What the user does, and what the newest line then has to say. @type {[() => void, RegExp][]} */
  const steps = [
    [() => { live.turn(vocal.pan, 0.7) }, /s {3}Lead vox: pan 35R$/],
    [() => { live.turn(vocal.fader, 0.7) }, /Lead vox: fader -6\.0 dB$/],
    [() => { live.turn(vocal.fader, 0.3024) }, /Lead vox: fader -24\.0 dB$/],
    [() => { live.turn(vocal.switch, 0) }, /Lead vox: off$/],
    [() => { live.turn(vocal.switch, 1) }, /Lead vox: on$/],
    [() => { live.setSolo(vocal, true) }, /Lead vox: soloed$/],
    [() => { live.setSolo(vocal, false) }, /Lead vox: no longer soloed$/],
    [() => { live.trim(clip, { end: 140 }) }, /Lead vox: edited, bar 36$/],
    [() => { live.addDevice(vocal) }, /Lead vox: edited, all bars$/],
    [() => { live.remove(kick) }, /Kick 808: is gone$/],
  ]
  for (const [act, expected] of steps) {
    act()
    live.wait(1500)
    assert.match(screen[9] ?? '', expected)
  }
  assert.equal(screen.length, rows)

  run('savereport("Macintosh HD:/report.txt")')
  const report = saved.join('\n')
  assert.match(report, /track 1: pan 35R/)
  // The report leaves the user's computer, so it says "track 5" and never a name.
  assert.doesNotMatch(report, /vox|kick|808|drum|hall|layer|problem/i)

  assert.equal(tasks, 1, 'Max never clears a Task away')
  assert.deepEqual(live.problems, [])
  assert.ok(live.busiest() <= 20, `one piece of work asked Live ${live.busiest()} things`)
  run('notifydeleted()')
  live.wait(2000)
  assert.deepEqual(live.watching(), [])
}
