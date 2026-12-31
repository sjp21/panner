import { runInNewContext } from 'node:vm'
import { pretendBuffersOfMax } from '../device/buffers.mjs'
import { script } from '../device/script.mjs'
import { removeWhatIsNewerThanMax8 } from '../device/try.mjs'
import { beatsOfSong, knownSound } from './known.mjs'

/** @typedef {typeof import('../../tests/pretend-audio').playInto} PlayInto */

export const firstRunScript = () => script('src/live/first-run', ['bang', 'hostbeats', 'hostplaying', 'samplerate', 'savereport'])

/** @param {PlayInto} playInto @param {string} code @param {number} loops @param {number} [soundIsLate] in samples @returns {string} the report */
export function rehearse(playInto, code, loops, soundIsLate = 0) {
  const { buffers, Buffer } = pretendBuffersOfMax()
  let look = () => {}
  /** @type {string[]} */
  const saved = []
  const max = {
    Buffer, max: { version: '8.5.8', os: 'pretend' }, jsarguments: ['script', '9listening'], outlet: () => {},
    Task: class {
      /** @param {() => void} work */
      constructor(work) { this.work = work }
      repeat() { look = this.work }
    },
    File: class {
      isopen = true
      /** @param {string} text */
      writeline(text) { saved.push(text) }
      close() {}
    },
  }
  runInNewContext(removeWhatIsNewerThanMax8, max)
  runInNewContext(code, max)
  runInNewContext('bang(); samplerate(48000)', max)
  const ofThisDevice = Object.fromEntries(Object.entries(buffers).map(([name, buffer]) => [name.replace('9listening-', ''), buffer]))
  playInto([{ buffers: ofThisDevice, input: 0, sound: knownSound }], Array.from({ length: loops }, () => ({ from: 0, to: beatsOfSong })), { soundIsLate }, () => { look() })
  look()
  runInNewContext('savereport("Macintosh HD:/report.txt")', max)
  return saved.join('\n')
}
