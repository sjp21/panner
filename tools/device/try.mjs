import assert from 'node:assert/strict'
import { loadTypeScript } from './load.mjs'
import { pretendMax } from './max.mjs'
import { rows } from './patch.mjs'

/** @param {string} code */
export async function tryOut(code) {
  const { pretendLive } = /** @type {typeof import('../../tests/pretend-live')} */ (await loadTypeScript('tests/pretend-live.ts'))
  const live = pretendLive({ first: 'later', tool: 'in racks', questionTakes: 1 })
  const [vocal, kick] = [live.addTrack({ name: 'Lead vox' }), live.addTrack({ name: 'Kick 808' })]
  live.makeGroup('Drum bus', [kick])
  live.addReturn('Big hall')
  for (let i = 0; i < 90; i++) live.addClip(live.addTrack({ name: `Layer ${i}` }), i, i + 4)
  const clip = live.addClip(vocal, 112, 144)
  live.select(vocal)
  live.wait(1000)

  const max = pretendMax()
  const { seen: { saved }, seen, nonsense } = max
  const { screen, run, leave } = max.start(code, live, '1-listening')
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
  shows(/^62 tracks, groups and returns do not fit\. Add another copy/m)
  const second = max.start(code, live.addCopy(), '2-listening')
  second.run('samplerate(48000); bang()')
  live.wait(10_000)
  run('setup()')
  live.wait(20_000)
  shows(/^31 tracks, groups and returns do not fit/m)
  assert.match(second.screen[0] ?? '', /Another copy of Panner is in charge/)
  assert.equal(live.listensTo().filter((what) => what.endsWith(', Post FX')).length, 62)
  second.leave()
  live.wait(1000)
  assert.doesNotMatch(screen.join('\n'), /Something failed/, 'a copy was deleted')

  run('savereport("Macintosh HD:/report.txt")')
  const report = saved.join('\n')
  assert.match(report, /track 1: pan 35R/)
  assert.deepEqual(report.match(/.{0,20}(?:vox|kick|\b808\b|drum|hall|layer).{0,20}/gi), null, 'the report leaves the computer of the user')
  assert.doesNotMatch(report, /problem/i)
  assert.match(report, /Made [1-9] readers/, 'thousands of readers slow Max down')

  nonsense.words = 'very quiet'
  live.turn(vocal.fader, 0.2)
  live.wait(1500)
  assert.match(screen[3] ?? '', /Something failed.*very quiet/)
  live.turn(vocal.pan, 0.5)
  live.wait(1500)
  assert.match(screen[9] ?? '', /Lead vox: pan 25R$/, 'one failure stops nothing else')

  nonsense.report = [{ valueOf() { throw new Error('a strange report') } }]
  live.turn(vocal.pan, 0.2)
  nonsense.report = undefined
  run('savereport("Macintosh HD:/report.txt")')
  assert.match(saved.join('\n'), /PROBLEM Error: a strange report/, 'Max stops the script without a word')

  assert.equal(seen.tasks, 2, 'Max never clears a Task away')
  assert.deepEqual(live.problems, [])
  assert.ok(live.busiest() <= 20, `one piece of work asked Live ${live.busiest()} things`)
  leave()
  const timesBefore = seen.wokeTasks
  live.wait(2000)
  assert.equal(seen.wokeTasks, timesBefore, 'nothing runs in a device that is gone')
  assert.deepEqual(live.watching(), [])

  let hasFailed = false
  const failsAtFirst = max.start(code, live, '3-listening', (given) => ({ ...given, outlet: (/** @type {Parameters<typeof given.outlet>} */ ...words) => {
    if (hasFailed) return given.outlet(...words)
    hasFailed = true
    throw new Error('no screen yet')
  } }))
  failsAtFirst.run('bang()')
  live.wait(1000)
  assert.match(failsAtFirst.screen[3] ?? '', /Something failed.*no screen yet/)
  failsAtFirst.leave()
}
