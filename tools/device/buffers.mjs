import { pretendBuffer } from './gen.mjs'

/** @returns {{ buffers: Record<string, import('./gen.mjs').PretendBuffer>, Buffer: new (name: string) => object }} */
export function pretendBuffersOfMax() {
  /** @type {Record<string, import('./gen.mjs').PretendBuffer>} */
  const buffers = {}
  class Buffer {
    /** @param {string} name */
    constructor(name) { this.name = name }
    framecount() { return buffers[this.name]?.frames }
    channelcount() { return buffers[this.name]?.channels }
    /** @param {string} message @param {number} frames @param {number} channels */
    send(message, frames, channels) { if (message === 'sizeinsamps') buffers[this.name] = pretendBuffer(frames, channels) }
    /** @param {number} channel @param {number} frame @param {number} count */
    peek(channel, frame, count) {
      const found = Array.from({ length: count }, (_, i) => buffers[this.name]?.peek(frame + i, channel - 1))
      return count === 1 ? found[0] : found
    }
    /** @param {number} channel @param {number} frame @param {readonly number[]} values */
    poke(channel, frame, values) { values.forEach((value, i) => buffers[this.name]?.poke(value, frame + i, channel - 1)) }
  }
  return { buffers, Buffer }
}
