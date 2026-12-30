// Runs the audio code of the device, written in GenExpr, one sample at a time. Stricter than Max where its documentation
// says nothing: a History may not be read once it was written, and a variable is known only inside the braces it was made in.
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

/**
 * A buffer~: some channels of numbers. Like Max, it holds 32-bit numbers. Max says nothing when asked for what is not there. This one stops.
 * @param {number} frames @param {number} channels
 */
export function pretendBuffer(frames, channels) {
  const all = new Float32Array(frames * channels)
  const place = (/** @type {number} */ frame, /** @type {number} */ channel) => {
    const isThere = Number.isInteger(frame) && Number.isInteger(channel) && frame >= 0 && frame < frames && channel >= 0 && channel < channels
    if (!isThere) throw new Error(`There is no frame ${frame} of channel ${channel} in a buffer of ${frames} by ${channels}`)
    return frame * channels + channel
  }
  return {
    frames, channels,
    /** @param {number} frame @param {number} channel */
    peek: (frame, channel) => all[place(frame, channel)] ?? 0,
    /** @param {number} value @param {number} frame @param {number} channel */
    poke: (value, frame, channel) => { all[place(frame, channel)] = value },
  }
}
/** @typedef {ReturnType<typeof pretendBuffer>} PretendBuffer */

const operators = `
  const { floor, max, min, sqrt, abs } = Math;
  const peek = (b, frame, channel) => b.peek(frame, channel), poke = (b, value, frame, channel) => b.poke(value, frame, channel);
  let turn = 0;
  const history = (start) => {
    let value = start, written = -1;
    return {
      now: () => { if (written === turn) throw new Error('A History is read after it was written'); return value; },
      write: (next) => { if (written === turn) throw new Error('A History is written twice'); value = Number(next); written = turn; },
    };
  };
  const delay = (size) => {
    const line = new Float64Array(size);
    let at = 0;
    return {
      write: (value) => { at = (at + 1) % size; line[at] = value; },
      read: (samples) => { if (!(samples >= 1 && samples < size)) throw new Error('The delay line cannot give ' + samples); return line[(at - Math.round(samples) + size) % size]; },
    };
  };
`

/**
 * @param {string} file
 * @param {Readonly<Record<string, PretendBuffer>>} buffers
 * @param {Record<string, number>} params which can be changed later, as with a message
 * @returns {(...inputs: number[]) => number} runs one sample with the inputs in order, and gives out1
 */
export function pretendGen(file, buffers, params) {
  /** @type {Map<string, string>} */
  const known = new Map()
  /** @type {string[]} */
  const setUp = []
  /** @type {string[]} */
  const body = []
  /** @type {Set<string>[]} */
  const scopes = [new Set()]
  /** @param {string} text */
  const read = (text) => text.replace(/[A-Za-z_]\w*/g, (name) => {
    const kind = known.get(name)
    if (kind === 'Buffer') return `buffers.${name}`
    if (kind === 'Param') return `params.${name}`
    return kind === 'History' ? `${name}.now()` : name
  })
  for (const whole of readFileSync(file, 'utf8').split('\n')) {
    const line = whole.replace(/\/\/.*$/, '').trim()
    if (line === '') continue
    const [, kind = '', declared = '', start = '0'] = /^(Buffer|Param|History|Delay) (\w+)(?:\((-?[\d.]+)\))?;$/.exec(line) ?? []
    if (declared !== '') {
      if (kind === 'Buffer' && !buffers[declared]) throw new Error(`${file} wants the buffer ${declared}`)
      if (kind === 'Param') params[declared] ??= Number(start)
      if (kind === 'History' || kind === 'Delay') setUp.push(`const ${declared} = ${kind.toLowerCase()}(${start});`)
      known.set(declared, kind)
      continue
    }
    const [, counter = '', from = '', until = '', more = ''] = /^for \((\w+) = (.+); (.+); (.+)\) \{$/.exec(line) ?? []
    if (counter !== '') {
      scopes.push(new Set([counter]))
      body.push(`for (let ${counter} = ${read(from)}; ${read(until)}; ${read(more)}) {`)
      continue
    }
    if (line.startsWith('}')) scopes.pop()
    const [, name = '', value = ''] = /^(\w+) = (.+);$/.exec(line) ?? []
    if (name === '') body.push(read(line))
    else if (known.get(name) === 'History') body.push(`${name}.write(${read(value)});`)
    else {
      const isNew = !scopes.some((scope) => scope.has(name))
      if (isNew) scopes.at(-1)?.add(name)
      body.push(`${isNew ? 'let ' : ''}${name} = Number(${read(value)});`)
    }
    if (line.endsWith('{')) scopes.push(new Set())
  }
  const inputs = Array.from({ length: 8 }, (_, i) => `in${i + 1}`).join(', ')
  /** @type {unknown} */
  const made = runInNewContext(`'use strict'; ${operators} ${setUp.join('\n')}\n(${inputs}) => { turn++;\n${body.join('\n')}\nreturn out1; }`, { buffers, params, Math })
  if (typeof made !== 'function') throw new Error(`${file} did not run`)
  return (...given) => Number(Reflect.apply(made, undefined, given))
}
