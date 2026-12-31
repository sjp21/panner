import assert from 'node:assert/strict'
import { runInNewContext } from 'node:vm'
import { build } from 'esbuild'
import { rows } from './patch.mjs'

const removeWhatIsNewerThanMax8 = `
  delete Object.assign; delete Object.values; delete Object.entries; delete Object.fromEntries; delete Object.hasOwn; delete Array.from; delete Array.of;
  delete Number.isNaN; delete Number.isInteger; delete Math.sign; delete Math.log2; delete Math.fround;
  ['includes', 'find', 'findIndex', 'findLast', 'flat', 'flatMap', 'fill', 'at', 'toSorted'].forEach(function (name) { delete Array.prototype[name]; });
  ['includes', 'startsWith', 'endsWith', 'padStart', 'padEnd', 'repeat', 'at', 'replaceAll'].forEach(function (name) { delete String.prototype[name]; });
  delete this.Map; delete this.Set; delete this.WeakMap; delete this.WeakSet; delete this.Promise; delete this.Symbol; delete this.Reflect; delete this.Proxy; delete this.globalThis;
`

async function pretend() {
  const { outputFiles: [file] } = await build({ entryPoints: ['tests/pretend-live.ts'], bundle: true, write: false, format: 'esm' })
  /** @type {unknown} */
  const loaded = await import(`data:text/javascript;base64,${Buffer.from(file?.contents ?? '').toString('base64')}`)
  return /** @type {typeof import('../../tests/pretend-live')} */ (loaded)
}

/** @param {string} code */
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

  let isTalkingNonsense = false
  let isReportingNonsense = false
  const nonsense = { valueOf() { throw new Error('a strange report') } }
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
      return isTalkingNonsense ? 'very quiet' : door.words(this.of, value)
    }
    /** @param {string} property */
    set property(property) {
      this.stop()
      if (property !== '') this.stop = door.watch(this.of, property, (values) => { this.told([property, ...isReportingNonsense ? [nonsense] : values]) })
    }
  }
  let tasks = 0
  let timesATaskWoke = 0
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
      door.after(milliseconds, () => {
        if (plan !== this.planned) return
        timesATaskWoke++
        this.work()
      })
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
  runInNewContext(removeWhatIsNewerThanMax8, max)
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

  /** @type {[() => void, RegExp][]} */
  const actionsAndTheNewestLineAfterwards = [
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
  for (const [act, expected] of actionsAndTheNewestLineAfterwards) {
    act()
    live.wait(1500)
    assert.match(screen[9] ?? '', expected)
  }
  assert.equal(screen.length, rows)

  run('savereport("Macintosh HD:/report.txt")')
  const report = saved.join('\n')
  assert.match(report, /track 1: pan 35R/)
  assert.doesNotMatch(report, /vox|kick|808|drum|hall|layer/i, 'the report leaves the computer of the user')
  assert.doesNotMatch(report, /problem/i)
  assert.match(report, /Made [1-9] readers/, 'thousands of readers slow Max down')

  isTalkingNonsense = true
  live.turn(vocal.fader, 0.2)
  live.wait(1500)
  assert.match(screen[3] ?? '', /Something failed.*very quiet/)
  live.turn(vocal.pan, 0.5)
  live.wait(1500)
  assert.match(screen[9] ?? '', /Lead vox: pan 25R$/, 'one failure stops nothing else')

  isReportingNonsense = true
  live.turn(vocal.pan, 0.2)
  isReportingNonsense = false
  run('savereport("Macintosh HD:/report.txt")')
  assert.match(saved.join('\n'), /PROBLEM Error: a strange report/, 'Max stops the script without a word')

  assert.equal(tasks, 1, 'Max never clears a Task away')
  assert.deepEqual(live.problems, [])
  assert.ok(live.busiest() <= 20, `one piece of work asked Live ${live.busiest()} things`)
  run('notifydeleted()')
  const timesBefore = timesATaskWoke
  live.wait(2000)
  assert.equal(timesATaskWoke, timesBefore, 'nothing runs in a device that is gone')
  assert.deepEqual(live.watching(), [])

  let hasFailed = false
  const failsAtFirst = { ...max, outlet: (/** @type {Parameters<typeof max.outlet>} */ ...given) => {
    if (hasFailed) max.outlet(...given)
    hasFailed = true
    if (screen.length === 0) throw new Error('no screen yet')
  } }
  screen.length = 0
  runInNewContext(removeWhatIsNewerThanMax8, failsAtFirst)
  runInNewContext(code, failsAtFirst)
  runInNewContext('bang()', failsAtFirst)
  live.wait(1000)
  assert.match(screen[3] ?? '', /Something failed.*no screen yet/)
  runInNewContext('notifydeleted()', failsAtFirst)
}
