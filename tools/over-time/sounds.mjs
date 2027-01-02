import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { fieldsOf, listOf, numberIn, textIn } from './given.mjs'

/** @typedef {ReturnType<typeof toneFrom>} Tone */

const rate = 48000, fade = 240
/** @param {unknown} given */
function toneFrom(given) {
  const fields = fieldsOf(given), number = (/** @type {string} */ name) => numberIn(fields, name)
  return { start: number('start'), end: number('end'), kind: textIn(fields, 'kind'), row: number('row'), pan: number('pan'), level: number('level'), phase: number('phase') }
}
/** Tones as the list says. Level: of left and right together. A flipped tone is the same on both sides, the right one upside down. @param {readonly Tone[]} lines @param {number} samples */
function tonesFrom(lines, samples) {
  const left = new Float64Array(samples), right = new Float64Array(samples)
  for (const { start, end, kind, row, pan, level, phase } of lines) {
    const from = Math.round(start * rate), to = Math.round(end * rate), turn = ((pan + 50) * 0.9 * Math.PI) / 180, size = 10 ** (level / 20)
    const l = kind === 'tone' ? Math.SQRT2 * Math.cos(turn) : 1, r = kind === 'tone' ? Math.SQRT2 * Math.sin(turn) : -1
    const step = (2 * Math.PI * 20 * 2 ** ((row + 0.5) / 6)) / rate
    for (let k = from; k < Math.min(to + fade, samples); k++) {
      const rise = (/** @type {number} */ n) => Math.sin((Math.PI / 2) * ((n + 0.5) / fade)) ** 2
      const y = Math.sin(step * k + phase) * size * (k < from + fade ? rise(k - from) : k >= to ? 1 - rise(k - to) : 1)
      const wasLeft = left[k], wasRight = right[k]
      if (wasLeft === undefined || wasRight === undefined) throw new Error(`A tone starts before the clip, at ${start} s`)
      left[k] = wasLeft + y * l
      right[k] = wasRight + y * r
    }
  }
  return { left, right }
}

/** A packed recording, 24 bits in two channels. @param {URL} file */
function samplesOf(file) {
  const bytes = gunzipSync(readFileSync(file))
  const from = bytes.indexOf('data') + 8
  const many = bytes.readUInt32LE(from - 4) / 6
  const side = (/** @type {number} */ shift) => Float64Array.from({ length: many }, (_, i) => bytes.readIntLE(from + i * 6 + shift, 3) / 2 ** 23)
  return { left: side(0), right: side(3) }
}

/** Puts the clip's tracks into a pretend Live, with what sounds on each. @param {import('../../tests/pretend-live').PretendLive} live @param {string} name @param {number} beats */
export function soundsOf(live, name, beats) {
  /** @type {unknown} */
  const clip = JSON.parse(readFileSync(new URL(`right/${name}.json`, import.meta.url), 'utf8'))
  return listOf(fieldsOf(clip).tracks).map((given, i) => {
    const fields = fieldsOf(given), { kind, isMuted, tones, wav } = fields
    const track = kind === 'return' ? live.addReturn(`${i + 1}`) : live.addTrack({ name: `${i + 1}` })
    live.turn(track.pan, numberIn(fields, 'pan') / 50)
    live.turn(track.fader, 0.85 + numberIn(fields, 'fader') / 40)
    if (isMuted) live.turn(track.switch, 0)
    if (kind !== 'return') live.addClip(track, 0, beats)
    const perBeat = rate / 2
    const { left, right } = wav ? samplesOf(new URL(`right/${textIn(fields, 'wav')}`, import.meta.url)) : tonesFrom(listOf(tones).map(toneFrom), beats * perBeat)
    /** Before and after what it plays, a track is silent. @param {number} beat @returns {[left: number, right: number]} */
    const sound = (beat) => { const at = Math.round(beat * perBeat); return [left[at] ?? 0, right[at] ?? 0] }
    return { track, sound }
  })
}
