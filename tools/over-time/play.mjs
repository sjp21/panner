// Plays a clip into the real page on a clock that only this file moves, and gives the picture at the moments asked for.
import { once } from 'node:events'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { MessageChannel, Worker } from 'node:worker_threads'
import { fieldsOf, listOf, numberIn, textIn } from './given.mjs'

/** @typedef {{ readonly name: string, readonly beats: number, readonly times: number, readonly watchedFrom: number }} Clip name: of the list of sounds in right/. times: how often it plays. Only the last time is watched, from the beat `watchedFrom` on */
/** @typedef {ReturnType<typeof pictureFrom>} Picture */

const clock = readFileSync(new URL('clock.js', import.meta.url), 'utf8')
const inWorker = `{${clock}
const move = heldClock()
addEventListener('message', (event) => {
  if (event.data.moveTo === undefined) return
  event.stopImmediatePropagation()
  move(event.data.moveTo)
  postMessage({ movedTo: event.data.moveTo })
})}
`
const inPage = `{${clock}
const move = heldClock()
const inlets = {}
let answers = [], loading = 0, sent = 0, worker, moved
window.max = { bindInlet: (name, listen) => { inlets[name] = listen }, outlet: (...words) => { answers.push(words) } }
document.addEventListener('load', ({ target }) => { if (target.tagName === 'SCRIPT') loading-- }, true)
const RealBlob = Blob, RealWorker = Worker
window.Blob = class extends RealBlob { constructor(parts, how) { super(how?.type === 'text/javascript' ? [${JSON.stringify(inWorker)}, ...parts] : parts, how) } }
window.Worker = class extends RealWorker {
  constructor(...how) {
    super(...how)
    worker = this
    super.addEventListener('message', (event) => { if (event.data.movedTo !== undefined) { event.stopImmediatePropagation(); moved() } })
  }
  postMessage(...what) { if (what[0]?.moveTo === undefined) sent++; super.postMessage(...what) }
}
const turn = () => new Promise((resolve) => { const { port1, port2 } = new MessageChannel(); port1.onmessage = resolve; port2.postMessage(0) })
async function settle(to) {
  do {
    sent = 0
    move(to)
    if (worker) await new Promise((resolve) => { moved = resolve; worker.postMessage({ moveTo: to }) })
  } while (sent > 0)
}
// Without the lines, the outline and the names that are drawn over the picture.
window.canvasNow = async () => {
  const canvas = document.querySelector('canvas')
  if (!canvas || canvas.width === 0 || canvas.getClientRects().length === 0) return { width: 0, height: 0, pixels: '', where: [] }
  const { width, height } = canvas
  const reader = new FileReader()
  const whole = new Promise((resolve) => { reader.onload = resolve })
  reader.readAsDataURL(new Blob([canvas.getContext('2d').getImageData(0, 0, width, height).data]))
  await whole
  const corner = canvas.getBoundingClientRect(), where = []
  for (let row = 0; row < 60; row++) for (let place = 0; place < 101; place++) { const { x, y } = window.whereIs(place, row); where.push(x - corner.left, y - corner.top) }
  return { width, height, pixels: reader.result.slice(reader.result.indexOf(',') + 1), where }
}
let before
window.hasMoved = () => {
  const canvas = document.querySelector('canvas')
  if (!canvas || canvas.width === 0) return false
  const now = new Uint32Array(canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data.buffer)
  const hasMoved = before?.length !== now.length || now.some((color, i) => color !== before[i])
  before = now
  return hasMoved
}
window.goOn = async (words, milliseconds) => {
  for (const [name, ...rest] of words) { if (name === 'st_file') loading++; inlets[name]?.(...rest) }
  while (loading > 0) await turn()
  await settle(Date.now() + milliseconds)
  return answers.splice(0)
}
}`

/** The canvas as the page gives it: its pixels as text, and x and y of each spot on it. A canvas that isn't there is 0 wide. @param {unknown} given */
function pictureFrom(given) {
  const fields = fieldsOf(given)
  const where = listOf(fields.where).map((v) => { if (typeof v !== 'number') throw new Error('A spot has no place'); return v })
  return { width: numberIn(fields, 'width'), height: numberIn(fields, 'height'), pixels: textIn(fields, 'pixels'), where }
}
/** What the thread with Live has for the page. @param {unknown} given */
function messageFrom(given) {
  const fields = fieldsOf(given), files = fieldsOf(fields.files)
  return {
    words: listOf(fields.words).map(listOf),
    files: Object.keys(files).map((path) => ({ path, text: textIn(files, path) })),
    milliseconds: numberIn(fields, 'milliseconds'),
    song: fields.song === undefined ? undefined : numberIn(fields, 'song'),
  }
}

/** @param {import('@playwright/test').Page} page @param {Clip} clip @param {{ readonly frameAt: (beat: number) => boolean }} how frameAt: whether to keep the picture at this beat */
export async function playInto(page, clip, { frameAt }) {
  const folder = mkdtempSync(join(tmpdir(), 'panner-over-time-'))
  /** @type {string[]} */
  const problems = []
  page.on('pageerror', ({ message }) => problems.push(message))
  page.on('console', (said) => { if (said.type() === 'error') problems.push(said.text()) })
  await page.addInitScript(inPage)
  const canvasNow = async () => pictureFrom(await page.evaluate('window.canvasNow()'))
  const { port1, port2 } = new MessageChannel()
  const gate = new SharedArrayBuffer(4)
  const flag = new Int32Array(gate)
  const live = new Worker(new URL('live.mjs', import.meta.url), { workerData: { port: port2, gate, clip }, transferList: [port2] })
  const failed = once(live, 'error').then((/** @type {unknown[]} */ [error]) => { throw error instanceof Error ? error : new Error(String(error)) })
  let isOpen = false
  /** @type {(Picture & { readonly beat: number })[]} */
  const frames = []
  /** @type {{ readonly from: number, milliseconds: number }[]} */
  const standing = []
  for (;;) {
    /** @type {Promise<unknown[]>} */
    const next = once(port1, 'message')
    const [given] = await Promise.race([next, failed])
    if (fieldsOf(given).isDone) break
    const message = messageFrom(given)
    for (const { path, text } of message.files) writeFileSync(join(folder, basename(path)), text)
    const opens = message.words.find(([word]) => word === 'url')
    if (opens) {
      const [, address] = opens
      if (typeof address !== 'string') throw new Error('The window is sent to no address')
      await page.goto(pathToFileURL(join(folder, basename(address))).href)
      isOpen = true
    }
    const words = message.words.filter(([word]) => word === 'begin' || word === 'st_file')
    /** @type {unknown} */
    const answers = isOpen ? await page.evaluate(`window.goOn(${JSON.stringify(words)}, ${message.milliseconds})`) : []
    if (message.song !== undefined && frameAt(message.song)) frames.push({ beat: message.song, ...await canvasNow() })
    if (message.song !== undefined) {
      const last = standing.at(-1)
      if (!last || await page.evaluate('window.hasMoved()')) standing.push({ from: message.song, milliseconds: 0 })
      else last.milliseconds += message.milliseconds
    }
    port1.postMessage(answers)
    Atomics.store(flag, 0, 1)
    Atomics.notify(flag, 0)
  }
  const stopped = await canvasNow()
  await live.terminate()
  return { frames, problems, standing, stopped }
}
