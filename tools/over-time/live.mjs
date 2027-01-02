// The built device script in a pretend Max and a pretend Live that plays the clip. It runs in a thread of its own, because it has to stand still until the page has answered.
import { readFileSync } from 'node:fs'
import { MessagePort, receiveMessageOnPort, workerData } from 'node:worker_threads'
import { fieldsOf, listOf, numberIn, textIn } from './given.mjs'
import { soundsOf } from './sounds.mjs'
import { loadTypeScript } from '../device/load.mjs'
import { pretendMax } from '../device/max.mjs'

const { port, gate, clip } = fieldsOf(workerData)
if (!(port instanceof MessagePort) || !(gate instanceof SharedArrayBuffer)) throw new Error('This runs in a thread that play.mjs starts')
const asked = fieldsOf(clip), name = textIn(asked, 'name'), beats = numberIn(asked, 'beats'), times = numberIn(asked, 'times'), watchedFrom = numberIn(asked, 'watchedFrom')
const flag = new Int32Array(gate)
const { pretendLive } = /** @type {typeof import('../../tests/pretend-live')} */ (await loadTypeScript('tests/pretend-live.ts'))
const { playInto } = /** @type {typeof import('../../tests/pretend-audio')} */ (await loadTypeScript('tests/pretend-audio.ts'))

const live = pretendLive({})
const sounds = soundsOf(live, name, beats)
live.wait(1000)
const max = pretendMax()
const { run } = max.start(readFileSync('reports/device/panner-list.js', 'utf8'), live, '1-listening')

let metAt = live.door.now()
/** The file that the window is told to open, if it is. @param {readonly (string | number)[]} words */
function fileIn([word, first, second]) {
  if (word === 'st_file') return `/tmp/${second}`
  if (word !== 'url') return undefined
  if (typeof first !== 'string') throw new Error('The window is sent to no address')
  return first.replace('file://', '')
}
/** Gives the page what Live has for it, and stands still until the page has answered. @param {MessagePort} port @param {number} [song] */
function meet(port, song) {
  /** @type {Record<string, string>} */
  const files = {}
  const words = max.seen.toWindow.splice(0)
  for (const path of words.map(fileIn)) {
    if (path === undefined) continue
    const text = max.files[path]
    if (text === undefined) throw new Error(`The window is told to open ${path}, which was never written`)
    files[path] = text
  }
  Atomics.store(flag, 0, 0)
  port.postMessage({ words, files, song, milliseconds: live.door.now() - metAt })
  metAt = live.door.now()
  Atomics.wait(flag, 0, 0)
  for (const answer of listOf(receiveMessageOnPort(port)?.message)) run(`list(${listOf(answer).map((w) => JSON.stringify(w)).join()})`)
}
const step = 100
/** @param {MessagePort} port @param {number} milliseconds */
function wait(port, milliseconds) {
  for (let t = 0; t < milliseconds; t += step) {
    live.wait(step)
    meet(port)
  }
}

run('samplerate(48000)')
run('bang()')
live.wait(8000)
run('setup()')
live.wait(12_000)
run('openpicture()')
wait(port, 3000)
const buffers = Object.fromEntries(Object.entries(max.buffers).map(([name, buffer]) => [name.replace('1-listening-', ''), buffer]))
const inputs = live.listensTo()
const heard = sounds.map(({ track, sound }) => ({ buffers, input: inputs.indexOf(`${track.name}, Post FX`), sound }))
if (heard.some(({ input }) => input < 0)) throw new Error(`Not every track is heard: ${inputs.join()}`)
let next = live.door.now()
let round = 0
let quiet = 0
let isPlaying = false
// Zero dB is only known once a bar has been heard, so the clip plays twice and the second time counts.
const once = { from: 0, to: beats, thenStopsFor: 1 }
playInto(heard, Array(times).fill(once), {}, (beat) => {
  live.wait(Math.max(0, next - live.door.now()))
  next += step
  if (beat === undefined && isPlaying) live.stop()
  if (beat !== undefined && !isPlaying) {
    round++
    live.clickAt(0)
    live.play()
  }
  isPlaying = beat !== undefined
  // The first time through nobody looks, so the page is moved on in bigger steps. Never in the last one: the page falls behind, and a steady sound doesn't show it.
  const isLast = round === times
  if (isLast || ++quiet % 5 === 0) meet(port, isLast && beat !== undefined && beat >= watchedFrom ? beat : undefined)
})
wait(port, 3000)
port.postMessage({ isDone: true })
