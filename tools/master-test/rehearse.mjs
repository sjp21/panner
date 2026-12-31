import assert from 'node:assert/strict'
import { loadTypeScript } from '../device/load.mjs'
import { pretendMax } from '../device/max.mjs'
import { script } from '../device/script.mjs'
import { judge } from './judge.mjs'
import { beatsOfSong, knownSound } from './known.mjs'

export const masterTestScript = () => script('src/live/master-test', ['bang', 'samplerate', 'savereport', 'setup'])
const [name, quieterByTheEffects, quieterByTheFader] = ['9-listening', 10 ** (-12 / 20), 10 ** (-6 / 20)]

/** @param {string} code @param {boolean} hearsTheEffects @returns {Promise<string>} the report */
async function reportOf(code, hearsTheEffects) {
  const { pretendLive } = /** @type {typeof import('../../tests/pretend-live')} */ (await loadTypeScript('tests/pretend-live.ts'))
  const { playInto } = /** @type {typeof import('../../tests/pretend-audio')} */ (await loadTypeScript('tests/pretend-audio.ts'))
  const live = pretendLive()
  const { buffers, seen, start } = pretendMax()
  const { run, screen } = start(code, live, name)
  run('bang(); samplerate(48000)')
  live.wait(500)
  run('setup()')
  live.wait(10_000)
  assert.equal(screen[0], '4 of 4 ways to hear the Master were accepted. Press play.')
  assert.deepEqual(live.listensTo().filter((what) => what !== 'No Input'), ['The tool, Pre FX', 'Master, Pre FX', 'Master, Post FX', 'Master, Post Mixer', 'Resampling'])

  const ofThisDevice = Object.fromEntries(Object.entries(buffers).map(([table, buffer]) => [table.replace(`${name}-`, ''), buffer]))
  const effects = hearsTheEffects ? quieterByTheEffects : 1
  const sounds = [1, 1, effects, quieterByTheEffects * quieterByTheFader, quieterByTheEffects * quieterByTheFader].map((gain, input) => ({
    buffers: ofThisDevice, input,
    /** @param {number} beat @returns {readonly [number, number]} */
    sound: (beat) => {
      const [left, right] = knownSound(beat)
      return [left * gain, right * gain]
    },
  }))
  const [roundWithASolo, rounds] = [3, 3]
  let [round, last] = [0, Infinity]
  playInto(sounds, Array.from({ length: rounds }, () => ({ from: 0, to: beatsOfSong })), {}, (beat = Infinity) => {
    if (beat < last) round++
    last = beat
    if (round === roundWithASolo && beat > 2 && beat < 4) live.setSolo(live.toolTrack, true)
    live.wait(100)
  })
  run('savereport("Macintosh HD:/report.txt")')
  assert.deepEqual(live.problems, [])
  return seen.saved.join('\n')
}

/** @param {string} code */
export async function rehearse(code) {
  const [right, wrong] = [judge(await reportOf(code, true)), judge(await reportOf(code, false))]
  assert.deepEqual(right.lines.filter((line) => line.endsWith('FAILED')), [])
  assert.ok(right.canHearTheMaster)
  assert.ok(!wrong.canHearTheMaster, 'it says yes when what comes in is the Master before its effects')
  assert.match(wrong.lines.join('\n'), /Master, Post FX, whole bars: .* off by 1[12]\.\d+ dB, .*: FAILED/)
  assert.ok(!judge('RATE 48000\nPIECE 0.0000 1.0000 normal').canHearTheMaster, 'it says yes when nothing was heard')
  return right.lines
}
