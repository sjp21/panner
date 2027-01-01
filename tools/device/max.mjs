import assert from 'node:assert/strict'
import { runInNewContext } from 'node:vm'
import { textIn } from '../playthrough.mjs'
import { pretendBuffer } from './gen.mjs'

const removeWhatIsNewerThanMax8 = `
  delete Object.assign; delete Object.values; delete Object.entries; delete Object.fromEntries; delete Object.hasOwn; delete Array.from; delete Array.of;
  delete Number.isNaN; delete Number.isInteger; delete Math.sign; delete Math.log2; delete Math.fround;
  ['includes', 'find', 'findIndex', 'findLast', 'flat', 'flatMap', 'fill', 'at', 'toSorted'].forEach(function (name) { delete Array.prototype[name]; });
  ['includes', 'startsWith', 'endsWith', 'padStart', 'padEnd', 'repeat', 'at', 'replaceAll'].forEach(function (name) { delete String.prototype[name]; });
  delete this.Map; delete this.Set; delete this.WeakMap; delete this.WeakSet; delete this.Promise; delete this.Symbol; delete this.Reflect; delete this.Proxy; delete this.globalThis;
`

/** @typedef {Pick<import('../../tests/pretend-live').PretendLive, 'door' | 'choose'>} Copy */

export function pretendMax() {
  /** @type {Record<string, import('./gen.mjs').PretendBuffer>} */
  const buffers = {}
  /** @type {((words: string) => void)[]} */
  const copies = []
  const seen = { tasks: 0, wokeTasks: 0, toWindow: /** @type {(string | number)[][]} */ ([]), opened: 0 }
  /** @type {Record<string, string>} */
  const files = {}
  const disk = { isFull: false }
  /** Every different text that Max was given, and by what. Max keeps each one until Live quits: https://docs.cycling74.com/userguide/strings/ */
  const texts = /** @type {Map<string, string>} */ (new Map())
  /** @param {string} by @param {readonly unknown[]} given */
  const keep = (by, given) => { for (const one of given.flat()) if (typeof one === 'string' && !texts.has(one)) texts.set(one, by) }
  /** @type {{ words: string | undefined, report: unknown[] | undefined }} */
  const nonsense = { words: undefined, report: undefined }
  class Buffer {
    /** @param {string} name */
    constructor(name) { this.name = name }
    framecount() { return buffers[this.name]?.frames }
    channelcount() { return buffers[this.name]?.channels }
    /** @param {string} message @param {number} frames @param {number} channels */
    send(message, frames, channels) { if (message === 'sizeinsamps') buffers[this.name] = pretendBuffer(frames, channels) }
    /** @param {number} channel @param {number} frame @param {number} count */
    peek(channel, frame, count) {
      const buffer = buffers[this.name]
      if (!buffer) return undefined
      const found = Array.from({ length: count }, (_, i) => buffer.peek(frame + i, channel - 1))
      return count === 1 ? found[0] : found
    }
    /** @param {number} channel @param {number} frame @param {readonly number[]} values */
    poke(channel, frame, values) { values.forEach((value, i) => buffers[this.name]?.poke(value, frame + i, channel - 1)) }
  }

  /** @param {Copy} copy @param {string} name @param {string[]} screen */
  function maxFor({ door, choose }, name, screen) {
    class LiveAPI {
      stop = () => {}
      /** @param {(report: unknown[]) => void} told @param {string} path */
      constructor(told, path) {
        keep('LiveAPI', [path])
        this.told = told
        this.of = path.replace(/^id /, '')
      }
      get id() { return Number(this.of) }
      set id(id) { this.of = String(id) }
      /** @param {string} property */
      get(property) {
        const found = door.get(this.of, property)
        keep('LiveAPI get', [property, found])
        return found
      }
      /** @param {'routing_type' | 'routing_channel'} property @param {{ display_name: string, identifier: unknown }} choice */
      set(property, choice) {
        const [, place] = /^this_device audio_inputs (\d+)$/.exec(this.of) ?? []
        assert.ok(place, `the tool wrote to ${this.of}`)
        choose(Number(place), property, choice)
      }
      /** @param {string} name @param {number} value */
      call(name, value) {
        assert.equal(name, 'str_for_value')
        const words = nonsense.words ?? door.words(this.of, value)
        keep('LiveAPI call', [words])
        return words
      }
      /** @param {string} property */
      set property(property) {
        this.stop()
        if (property !== '') this.stop = door.watch(this.of, property, (values) => {
          keep('LiveAPI property', [property, values])
          this.told([property, ...nonsense.report ?? values])
        })
      }
    }
    class Task {
      planned = 0
      /** @param {() => void} work */
      constructor(work) {
        this.work = work
        seen.tasks++
      }
      cancel() { this.planned++ }
      /** @param {number} milliseconds */
      schedule(milliseconds) {
        const plan = ++this.planned
        door.after(milliseconds, () => {
          if (plan !== this.planned) return
          seen.wokeTasks++
          this.work()
        })
      }
      interval = 0
      repeat() {
        const plan = ++this.planned
        const again = () => {
          if (plan !== this.planned) return
          this.work()
          door.after(this.interval, again)
        }
        door.after(this.interval, again)
      }
    }
    return {
      LiveAPI, Task, Buffer, jsarguments: ['script', name], max: { version: '8.5.8', os: 'pretend' }, Date: class { getTime() { return door.now() } },
      outlet: (/** @type {number} */ outlet, /** @type {number | string | (string | number)[]} */ first, /** @type {string} */ text, /** @type {(string | number)[]} */ ...more) => {
        keep(`outlet ${outlet}`, [first, text, ...more])
        if (outlet === 2 && !Array.isArray(first)) seen.toWindow.push([first, text, ...more].filter((word) => word !== undefined))
        if (outlet === 3) seen.opened++
        if (outlet === 0) screen[first === 'show' ? 0 : Number(first)] = text
        if (!Array.isArray(first)) return
        const [call, ...words] = first
        for (const run of copies) run(`${call}(${words.map((word) => JSON.stringify(word)).join()})`)
      },
      File: class {
        isopen = true
        position = 0
        byteorder = 'native'
        /** @param {string} path */
        constructor(path) {
          keep('File', [path])
          this.path = path
        }
        get eof() { return files[this.path]?.length ?? 0 }
        set eof(at) { files[this.path] = (files[this.path] ?? '').slice(0, at) }
        /** @param {readonly number[]} numbers */
        writeint32(numbers) {
          const text = textIn(numbers)
          assert.ok(this.byteorder === 'little' && numbers.length <= 2000 && /^[\x20-\x7e\n]*$/.test(text), 'the page could not read this')
          if (!disk.isFull) files[this.path] += text
        }
        close() {}
      },
    }
  }

  return {
    buffers, seen, nonsense, files, disk, texts,
    /** @param {string} code @param {Copy} copy @param {string} name @param {(given: ReturnType<typeof maxFor>) => object} [changed] */
    start: (code, copy, name, changed = (given) => given) => {
      /** @type {string[]} */
      const screen = []
      const max = changed(maxFor(copy, name, screen))
      const run = (/** @type {string} */ words) => { runInNewContext(words, max) }
      run(removeWhatIsNewerThanMax8)
      run(code)
      copies.push(run)
      return { screen, run, leave: () => {
        copies.splice(copies.indexOf(run), 1)
        run('notifydeleted()')
        for (const table of Object.keys(buffers)) if (table.startsWith(`${name}-`)) delete buffers[table]
      } }
    },
  }
}
