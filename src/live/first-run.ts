import { inputs, listening, type Listening, type PlayedBar } from './listening/index'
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
    const listener = ears = listening(tablesInMax(String(jsarguments[1])), sampleRate)
    for (let input = 0; input < inputs; input++) listener.hearInPartsFromNextBar(input, true)
    lines.push(`RATE ${sampleRate}`)
    show('Ready. Press play.')
  })
}

export function bang(): void {
  if (isReady) return
  isReady = true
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

export function savereport(...path: readonly string[]): void {
  const file = new File(path.join(' '), 'write', 'TEXT')
  if (!file.isopen) {
    show('Could not write there. Try the Desktop.')
    return
  }
  file.eof = 0
  for (const line of lines.concat(`READ ${longestRead} ms at most`)) file.writeline(line)
  file.close()
  show('Saved. Send me that file.')
}
