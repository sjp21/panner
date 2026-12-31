import { inputs, listening, tableSizes, type Listening, type PlayedBar } from './listening/index'
import { tablesInMax } from './max-buffers'

autowatch = 0
inlets = 1
outlets = 1

const barsInParts = 4
const detailedInputs = 2
const lines: string[] = [`Max ${max.version}, ${max.os}`]
const sounding: number[] = []
let ears: Listening | undefined
let sampleRate = 0
let isReady = false
let barsHeard = 0
let longestRead = 0

const show = (text: string) => { outlet(0, 'show', text) }
const now = () => new Date().getTime()
const beats = (from: number, to: number) => `${from.toFixed(4)} ${to.toFixed(4)}`

function writeSound(sound: readonly number[]): void {
  const loudest = sound.reduce((most, energy) => Math.max(most, energy), 0)
  for (let row = 0; row < 60; row++) {
    const spots: string[] = []
    for (let position = 0; position < 33; position++) {
      const energy = sound[row * 33 + position] ?? 0
      if (energy > loudest * 1e-6) spots.push(`${position}:${Math.round(1000 * Math.log(energy) / Math.LN10)}`)
    }
    if (spots.length > 0) lines.push(`ROW ${row} ${spots.join(' ')}`)
  }
}

function hear(bar: PlayedBar, listener: Listening): void {
  barsHeard++
  lines.push(`BAR ${beats(bar.fromBeat, bar.toBeat)} ${bar.startsWithJump ? 'jump' : 'on'} ${bar.parts.length}`)
  for (let input = 0; input < inputs; input++) {
    const from = now()
    const stretches = listener.heard(input, bar)
    longestRead = Math.max(longestRead, now() - from)
    if (stretches === 'asked too late') {
      lines.push(`LATE ${input}`)
      continue
    }
    for (const { fromBeat, toBeat, sound } of stretches) {
      const total = sound.reduce((sum, energy) => sum + energy, 0)
      if (total === 0) continue
      if (sounding.indexOf(input) < 0) sounding.push(input)
      lines.push(`HEARD ${input} ${beats(fromBeat, toBeat)} ${total.toExponential(4)}`)
      if (sounding.indexOf(input) < detailedInputs) writeSound(sound)
    }
  }
  if (barsHeard === barsInParts) for (let input = 0; input < inputs; input++) listener.hearInPartsFromNextBar(input, false)
}

function guard(work: () => void): void {
  try {
    work()
  } catch (problem) {
    lines.push(`PROBLEM ${String(problem)}`)
    show(`Something failed. Press Save report and send it. ${String(problem)}`)
  }
}

function look(): void {
  guard(() => {
    const bars = ears?.finishedSinceLastAsked() ?? []
    for (const bar of bars) if (ears) hear(bar, ears)
    if (bars.length > 0) show(`Heard ${barsHeard} bars. Sound on ${sounding.length} of ${inputs} inputs.`)
  })
}

function startOnceReady(): void {
  if (!isReady || sampleRate === 0) return
  guard(() => {
    const listener = listening(tablesInMax(String(jsarguments[1])), sampleRate)
    if (listener === 'sample rate too high') {
      ears = undefined
      show(`Panner cannot read a set at ${sampleRate} Hz. Set it to 44100 or 48000 in Live's Audio settings.`)
      return
    }
    ears = listener
    listener.follow({ beatsPerBar: 4, samplesTheSoundIsLate: 0 })
    for (let input = 0; input < inputs; input++) listener.hearInPartsFromNextBar(input, true)
    lines.push(`RATE ${sampleRate}`)
    show('Ready. Press play.')
  })
}

export function bang(): void {
  if (isReady) return
  isReady = true
  show('Waiting for the sample rate. Is the audio on?')
  startOnceReady()
  const looking = new Task(look)
  looking.interval = 100
  looking.repeat()
}

export function samplerate(rate: number): void {
  if (rate === sampleRate) return
  sampleRate = rate
  startOnceReady()
}

const host = { playing: 'never told', beats: 'never told' }
export function hostplaying(isPlaying: number): void { host.playing = String(isPlaying) }
export function hostbeats(count: number): void { host.beats = String(count) }

function state(): string[] {
  const prefix = String(jsarguments[1])
  const tables = tablesInMax(prefix)
  const highest = (list: readonly number[]) => list.reduce((most, value) => Math.max(most, value), 0)
  const sizes = Object.keys(tableSizes).map((table) => {
    const buffer = new Buffer(`${prefix}-${table}`)
    return `${table} ${buffer.framecount()} x ${buffer.channelcount()}`
  })
  const stamps: number[] = []
  for (let input = 0; input < inputs; input++) stamps.push(highest(tables.read('tStamp', input, 0, tableSizes.tStamp.frames)))
  const steps = tableSizes.tRows.frames
  const averages = [0, 1].map((input) => [1, 2].map((side) => highest(tables.read('tBlend', side, input * steps, steps)).toExponential(2)).join(' '))
  return [
    `READ ${longestRead} ms at most`, `HOST playing ${host.playing}, beats ${host.beats}`, `TABLES ${sizes.join(', ')}`,
    `NOW ${tables.read('tNow', 0, 0, tableSizes.tNow.frames).join(' ')}, bars heard ${barsHeard}`,
    `STAMPS ${stamps.join(' ')}`, `AVERAGES input 0: ${averages[0] ?? ''}, input 1: ${averages[1] ?? ''}`,
  ]
}

export function savereport(...path: readonly string[]): void { guard(() => { save(path.join(' ')) }) }
function save(path: string): void {
  const file = new File(path, 'write', 'TEXT')
  if (!file.isopen) {
    show('Could not write there. Try the Desktop.')
    return
  }
  file.eof = 0
  for (const line of lines.concat(state())) file.writeline(line)
  file.close()
  show('Saved. Send me that file.')
}
