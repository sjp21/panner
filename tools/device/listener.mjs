import { readFileSync } from 'node:fs'
import { drawing, settings } from './patch.mjs'

/** @typedef {typeof import('../../src/live/listening/index').tableSizes} TableSizes */
/** @typedef {typeof import('../../src/live/listening/index').windows} Windows */
/** @typedef {ReturnType<typeof drawing>} Drawing */
/** @typedef {{ name: string, patch: object }} Abstraction */

const tablesOfThisDevice = '---listening'
const files = { input: 'panner-input.maxpat', window: 'panner-window.maxpat', slowWindow: 'panner-slow-window.maxpat' }

/** @param {number} count */
const signals = (count) => Array.from({ length: count }, () => 'signal')
/** @param {Drawing} patch */
const asPatcher = (patch) => ({ ...settings([60, 100, 900, 600]), openinpresentation: 0, boxes: patch.boxes, lines: patch.lines })

/** @param {string} name */
const audioCode = (name) => readFileSync(`src/live/listening/audio/${name}.genexpr`, 'utf8')
export const waitsToWake = Number(/^waitsToWake = (\d+);$/m.exec(audioCode('song'))?.[1])
/** @param {string} name */
const tablesOf = (name) => [...audioCode(name).matchAll(/^Buffer (\w+);/gm)].map(([, table = '']) => table)

/** @param {string} name @param {number} ins */
function gen(name, ins) {
  const patch = drawing()
  const code = audioCode(name).replaceAll('\n', '\r\n')
  const box = patch.box('codebox', ins, [''], { code, fontname: 'Menlo', fontsize: 12, fontface: 0, patching_rect: [20, 60, 700, 400] })
  for (let i = 0; i < ins; i++) patch.wire(patch.object(`in ${i + 1}`, 0, ['']), 0, box, i)
  patch.wire(box, 0, patch.object('out 1', 1, []))
  return { patcher: { ...asPatcher(patch), classnamespace: 'dsp.gen' } }
}

function windowPatch() {
  const patch = drawing()
  const [left, right] = [patch.object('fftin~ 1', 1, signals(3)), patch.object('fftin~ 2', 1, signals(3))]
  const place = patch.object('gen~', 5, signals(1), gen('place', 5))
  patch.wire(left, 0, place, 0)
  patch.wire(left, 1, place, 1)
  patch.wire(right, 0, place, 2)
  patch.wire(right, 1, place, 3)
  patch.wire(left, 2, place, 4)
  const names = [...tablesOf('place').map((table) => `${table} #1-${table}`), 'pSource #2', 'pWindow #3']
  const tell = patch.box('message', 2, [''], { text: names.join(', ') })
  patch.wire(patch.object('loadbang', 1, ['bang']), 0, tell)
  patch.wire(tell, 0, place)
  return asPatcher(patch)
}

/** @param {Windows} windows */
function slowWindowPatch({ long }) {
  const patch = drawing()
  const window = patch.object(`pfft~ ${files.window} ${long.samples} ${long.overlap} #3 0 args #1 #2 1`, 2, signals(1))
  patch.wire(patch.object('in~ 1', 0, signals(1)), 0, window, 0)
  patch.wire(patch.object('in~ 2', 0, signals(1)), 0, window, 1)
  return asPatcher(patch)
}

/** @param {Windows} windows */
function inputPatch({ short, long }) {
  const patch = drawing()
  const awake = patch.object('gen~', 2, signals(1), gen('awake', 2))
  const window = patch.object(`pfft~ ${files.window} ${short.samples} ${short.overlap} #3 0 args #1 #2 0`, 2, signals(1))
  const slowWindow = patch.object(`poly~ ${files.slowWindow} 1 down ${long.slower} args #1 #2 #4`, 2, signals(1))
  for (const side of [0, 1]) {
    const inlet = patch.box('inlet', 0, ['signal'], { index: side + 1, comment: '', patching_rect: [20 + 200 * side, 20, 30, 30] })
    const wait = patch.object(`delay~ ${waitsToWake} ${waitsToWake}`, 2, signals(1))
    patch.wire(inlet, 0, awake, side)
    patch.wire(inlet, 0, wait)
    patch.wire(wait, 0, window, side)
    patch.wire(wait, 0, slowWindow, side)
  }
  const turns = patch.object('edge~', 1, ['bang', 'bang'])
  patch.wire(awake, 0, turns)
  for (const [outlet, muted] of [[0, 0], [1, 1]]) {
    for (const [text, box] of [[`mute ${muted}`, window], [`mute 0 ${muted}`, slowWindow]]) {
      const message = patch.box('message', 2, [''], { text })
      patch.wire(turns, outlet ?? 0, message)
      patch.wire(message, 0, box ?? '')
    }
  }
  return asPatcher(patch)
}

/** @param {Windows} windows @returns {Abstraction[]} */
export const abstractions = (windows) => [
  { name: files.input, patch: inputPatch(windows) },
  { name: files.window, patch: windowPatch() },
  { name: files.slowWindow, patch: slowWindowPatch(windows) },
]

/** @param {Drawing} patch @param {string} scriptName @param {number} outlets */
export function addScript(patch, scriptName, outlets) {
  const js = patch.object(`js ${scriptName} ${tablesOfThisDevice}`, 1, Array.from({ length: outlets }, () => ''), { saved_object_attributes: { filename: scriptName, parameter_enable: 0 } })
  const ready = patch.object('live.thisdevice', 1, ['bang', 'int', 'int'])
  const engine = patch.object('dspstate~', 1, ['int', 'float', 'int', 'int'])
  const rate = patch.object('prepend samplerate', 1, [''])
  patch.wire(ready, 0, js)
  patch.wire(ready, 0, engine)
  patch.wire(engine, 1, rate)
  patch.wire(rate, 0, js)
  return js
}

/** @param {Drawing} patch @param {TableSizes} sizes @param {number} inputs */
export function addListener(patch, sizes, inputs) {
  for (const [table, { channels }] of Object.entries(sizes)) patch.object(`buffer~ ${tablesOfThisDevice}-${table} 100 ${channels}`, 1, ['float', 'bang'])

  const song = patch.object('gen~', 1, signals(1), gen('song', 1))
  for (const table of tablesOf('song')) patch.wire(patch.object(`loadmess ${table} ${tablesOfThisDevice}-${table}`, 1, ['']), 0, song)
  patch.wire(patch.object('plugphasor~', 1, signals(1)), 0, song)
  const outletsOfPlugsync = { isPlaying: 0, beats: 6 }
  const host = patch.object('plugsync~', 1, ['int', 'int', 'int', 'float', 'list', 'float', 'float', 'int', 'int'])
  for (const [outlet, param] of /** @type {const} */ ([[outletsOfPlugsync.isPlaying, 'pPlaying'], [outletsOfPlugsync.beats, 'pBeatsToldLate']])) {
    const tell = patch.object(`prepend ${param}`, 1, [''])
    patch.wire(host, outlet, tell)
    patch.wire(tell, 0, song)
  }

  const channels = Array.from({ length: inputs * 2 }, (_, i) => i + 1)
  const sound = patch.object(`plugin~ ${channels.join(' ')}`, channels.length, signals(channels.length))
  const out = patch.object('plugout~ 1 2', 2, signals(2))
  for (let input = 0; input < inputs; input++) {
    const [startOfWindow, startOfSlowWindow] = [(input % 16) * 64, input * 8]
    const box = patch.object(`${files.input} ${tablesOfThisDevice} ${input} ${startOfWindow} ${startOfSlowWindow}`.replace('.maxpat', ''), 2, [])
    patch.wire(sound, input * 2, box, 0)
    patch.wire(sound, input * 2 + 1, box, 1)
  }
  for (const side of [0, 1]) patch.wire(sound, side, out, side)
}
