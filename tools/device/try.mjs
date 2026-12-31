import assert from 'node:assert/strict'
import { runInNewContext } from 'node:vm'
import { pretendBuffersOfMax } from './buffers.mjs'
import { loadTypeScript } from './load.mjs'
import { rows } from './patch.mjs'

export const removeWhatIsNewerThanMax8 = `
  delete Object.assign; delete Object.values; delete Object.entries; delete Object.fromEntries; delete Object.hasOwn; delete Array.from; delete Array.of;
  delete Number.isNaN; delete Number.isInteger; delete Math.sign; delete Math.log2; delete Math.fround;
  ['includes', 'find', 'findIndex', 'findLast', 'flat', 'flatMap', 'fill', 'at', 'toSorted'].forEach(function (name) { delete Array.prototype[name]; });
  ['includes', 'startsWith', 'endsWith', 'padStart', 'padEnd', 'repeat', 'at', 'replaceAll'].forEach(function (name) { delete String.prototype[name]; });
  delete this.Map; delete this.Set; delete this.WeakMap; delete this.WeakSet; delete this.Promise; delete this.Symbol; delete this.Reflect; delete this.Proxy; delete this.globalThis;
`

/** @param {string} code */
export async function tryOut(code) {
  const { pretendLive } = /** @type {typeof import('../../tests/pretend-live')} */ (await loadTypeScript('tests/pretend-live.ts'))
  const live = pretendLive({ first: 'later', tool: 'in racks' })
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
  const { Buffer } = pretendBuffersOfMax()
  /** @type {((words: string) => void)[]} */
  const copies = []
  let tasks = 0
  let timesATaskWoke = 0
  /** @type {string[]} */
  const saved = []

  /** @param {Pick<typeof live, 'door' | 'choose'>} copy @param {string} name @param {string[]} screen */
  function maxFor({ door, choose }, name, screen) {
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
    /** @param {'routing_type' | 'routing_channel'} property @param {{ display_name: string, identifier: unknown }} choice */
    set(property, choice) {
      const [, place] = /^this_device audio_inputs (\d+)$/.exec(this.of) ?? []
      assert.ok(place, `the tool wrote to ${this.of}`)
      choose(Number(place), property, choice)
    }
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
  return {
    LiveAPI, Task, Buffer, jsarguments: ['script', name], max: { version: '8.5.8', os: 'pretend' }, Date: class { getTime() { return live.now() } },
    outlet: (/** @type {number} */ outlet, /** @type {number | (string | number)[]} */ first, /** @type {string} */ text) => {
      if (outlet === 0 && typeof first === 'number') screen[first] = text
      if (outlet !== 1 || typeof first === 'number') return
      const [call, ...words] = first
      for (const run of copies) run(`${call}(${words.map((word) => JSON.stringify(word)).join()})`)
    },
    File: class {
      isopen = true
      /** @param {string} text */
      writeline(text) { saved.push(text) }
      close() {}
    },
  }
  }
  /** @type {string[]} */
  const screen = []
  const max = maxFor(live, '1-listening', screen)
  runInNewContext(removeWhatIsNewerThanMax8, max)
  const run = (/** @type {string} */ words) => { runInNewContext(words, max) }
  run(code)
  copies.push(run)
  run('samplerate(48000)')
  run('bang()')
  live.wait(2250)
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

  shows(/^Hears 0 of 93 tracks, groups and returns\. Stop playback and press Set up\.$/m)
  run('setup()')
  live.wait(20_000)
  shows(/^61 tracks, groups and returns do not fit\. Add another copy/m)
  /** @type {string[]} */
  const otherScreen = []
  const secondCopy = maxFor(live.addCopy(), '2-listening', otherScreen)
  runInNewContext(`${removeWhatIsNewerThanMax8}; ${code}; samplerate(48000); bang()`, secondCopy)
  copies.push((words) => { runInNewContext(words, secondCopy) })
  live.wait(10_000)
  run('setup()')
  live.wait(20_000)
  shows(/^29 tracks, groups and returns do not fit/m)
  assert.match(otherScreen[0] ?? '', /Another copy of Panner is in charge/)
  assert.equal(live.listensTo().filter((what) => what.endsWith(', Post FX')).length, 64)
  copies.pop()?.('notifydeleted()')

  run('savereport("Macintosh HD:/report.txt")')
  const report = saved.join('\n')
  assert.match(report, /track 1: pan 35R/)
  assert.deepEqual(report.match(/.{0,20}(?:vox|kick|\b808\b|drum|hall|layer).{0,20}/gi), null, 'the report leaves the computer of the user')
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

  assert.equal(tasks, 2, 'Max never clears a Task away')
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
