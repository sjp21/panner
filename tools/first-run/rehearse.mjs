import { runInNewContext } from 'node:vm'
import { pretendBuffer } from '../device/gen.mjs'
import { script } from '../device/script.mjs'
import { removeWhatIsNewerThanMax8 } from '../device/try.mjs'
import { beatsOfSong, knownSound } from './known.mjs'

/** @typedef {typeof import('../../tests/pretend-audio').playInto} PlayInto */

export const firstRunScript = () => script('src/live/first-run', ['bang', 'hostbeats', 'hostplaying', 'samplerate', 'savereport'])

/** @param {PlayInto} playInto @param {string} code @param {number} loops @param {number} [soundIsLate] in samples @returns {string} the report */
export function rehearse(playInto, code, loops, soundIsLate = 0) {
  /** @type {import('../../tests/pretend-audio').Buffers} */
  const buffers = {}
  class Buffer {
    /** @param {string} name */
    constructor(name) { this.table = /** @type {keyof typeof buffers} */ (name.replace('9listening-', '')) }
    framecount() { return buffers[this.table]?.frames }
    channelcount() { return buffers[this.table]?.channels }
    /** @param {string} message @param {number} frames @param {number} channels */
    send(message, frames, channels) { if (message === 'sizeinsamps') buffers[this.table] = pretendBuffer(frames, channels) }
    /** @param {number} channel @param {number} frame @param {number} count */
    peek(channel, frame, count) {
      const found = Array.from({ length: count }, (_, i) => buffers[this.table]?.peek(frame + i, channel - 1))
      return count === 1 ? found[0] : found
    }
    /** @param {number} channel @param {number} frame @param {readonly number[]} values */
    poke(channel, frame, values) { values.forEach((value, i) => buffers[this.table]?.poke(value, frame + i, channel - 1)) }
  }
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
  playInto(buffers, 0, Array.from({ length: loops }, () => ({ from: 0, to: beatsOfSong })), knownSound, { soundIsLate, deviceThinksSoundIsLate: 0 }, () => { look() })
  look()
  runInNewContext('savereport("Macintosh HD:/report.txt")', max)
  return saved.join('\n')
}
