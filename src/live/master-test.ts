import { inputs, listening, type Listening, type PlayedPiece } from './listening/index'
import { tablesInMax } from './max-buffers'
import { chooseInMax } from './max-inputs'
import type { RoutingOfAnInput } from './port'
import { choicesIn, type Choice } from './values'

autowatch = 0
inlets = 1
outlets = 1

const piecesPerBar = 4
const barsInParts = 4
const taps = [
  { type: 'Master', channel: 'Pre FX' }, { type: 'Master', channel: 'Post FX' }, { type: 'Master', channel: 'Post Mixer' }, { type: 'Resampling', channel: '' },
] as const
const maySay = ['Ext. In', 'Master', 'Resampling', 'No Input', 'Pre FX', 'Post FX', 'Post Mixer']
const [betweenTries, triesForEach] = [50, 60]

const lines: string[] = [`Max ${max.version}, ${max.os}`]
let ears: Listening | undefined
let sampleRate = 0
let isReady = false
let isSettingUp = false
let piecesHeard = 0

const show = (text: string) => { outlet(0, 'show', text) }
const beats = (from: number, to: number) => `${from.toFixed(4)} ${to.toFixed(4)}`
const read = (path: string, property: string): readonly unknown[] => {
  const found: unknown = new LiveAPI(() => undefined, path).get(property)
  return Array.isArray(found) ? found : [found]
}
const choices = (place: number, property: string) => choicesIn(read(`this_device audio_inputs ${place}`, property))
const named = (list: readonly Choice[], name: string) => list.filter(({ display_name }) => display_name === name)[0]
const isOn = (path: string, property: string) => Number(read(path, property)[0]) === 1

function guard(work: () => void): void {
  try {
    work()
  } catch (problem) {
    lines.push(`PROBLEM ${String(problem)}`)
    show(`Something failed. Press Save report and send it. ${String(problem)}`)
  }
}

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
function hear(piece: PlayedPiece, listener: Listening): void {
  piecesHeard++
  lines.push(`PIECE ${beats(piece.fromBeat, piece.toBeat)} ${isOn('live_set tracks 0', 'solo') ? 'solo' : 'normal'}`)
  for (let input = 0; input <= taps.length; input++) {
    const stretches = listener.heard(input, piece)
    if (stretches === 'asked too late') {
      lines.push(`LATE ${input}`)
      continue
    }
    for (const { fromBeat, toBeat, sound } of stretches) {
      lines.push(`HEARD ${input} ${beats(fromBeat, toBeat)}`)
      writeSound(sound)
    }
  }
  if (piecesHeard === barsInParts * piecesPerBar) for (let input = 0; input < inputs; input++) listener.hearInPartsFromNextPiece(input, false)
}
function look(): void {
  guard(() => {
    const pieces = ears?.finishedSinceLastAsked() ?? []
    for (const piece of pieces) if (ears) hear(piece, ears)
    if (pieces.length > 0) show(`Heard ${Math.floor(piecesHeard / piecesPerBar)} bars.`)
  })
}

function startOnceReady(): void {
  if (!isReady || sampleRate === 0) return
  guard(() => {
    const listener = listening(tablesInMax(String(jsarguments[1])), sampleRate)
    if (listener === 'sample rate too high') {
      show(`Set Live to 48000 Hz in its Audio settings. It is at ${sampleRate}.`)
      return
    }
    ears = listener
    listener.follow({ tempo: 120, beatsPerBar: 4, samplesTheSoundIsLate: 0, quartersPerPiece: 1 })
    for (let input = 0; input < inputs; input++) listener.hearInPartsFromNextPiece(input, true)
    lines.push(`RATE ${sampleRate}`)
    show('Ready. Press Set up.')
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

type Job = { readonly place: number; readonly property: RoutingOfAnInput; readonly name: string; triesLeft: number }
export function setup(): void {
  if (isSettingUp || !isReady) return
  if (isOn('live_set', 'is_playing')) {
    show('Stop playback first. Then press Set up.')
    return
  }
  isSettingUp = true
  show('Setting up.')
  const jobs: Job[] = []
  taps.forEach(({ type, channel }, i) => {
    jobs.push({ place: i + 1, property: 'routing_type', name: type, triesLeft: triesForEach })
    if (channel !== '') jobs.push({ place: i + 1, property: 'routing_channel', name: channel, triesLeft: triesForEach })
  })
  const task = new Task(() => { guard(() => { next(jobs, task) }) })
  task.interval = betweenTries
  task.repeat()
}
function next(jobs: Job[], task: Task): void {
  const [job] = jobs
  if (!job) {
    task.cancel()
    isSettingUp = false
    describeInputs()
    return
  }
  const { place, property, name } = job
  if (choices(place, property)[0]?.display_name === name || job.triesLeft-- === 0) {
    jobs.shift()
    return
  }
  const choice = named(choices(place, property === 'routing_type' ? 'available_routing_types' : 'available_routing_channels'), name)
  if (choice) chooseInMax(place, property, choice)
}
function describeInputs(): void {
  const generic = (list: readonly Choice[]) => list.map(({ display_name }) => (maySay.indexOf(display_name) >= 0 ? display_name : 'other')).join(', ')
  lines.push(`OFFERED types: ${generic(choices(1, 'available_routing_types'))}`)
  let right = 0
  taps.forEach(({ type, channel }, i) => {
    const [gotType, gotChannel] = [generic(choices(i + 1, 'routing_type')), generic(choices(i + 1, 'routing_channel'))]
    if (gotType === type && (channel === '' || gotChannel === channel)) right++
    lines.push(`INPUT ${i + 1} wanted ${type} ${channel} got ${gotType} ${gotChannel}, channels offered: ${generic(choices(i + 1, 'available_routing_channels'))}`)
  })
  show(`${right} of ${taps.length} ways to hear the Master were accepted. Press play.`)
}

export function savereport(...path: readonly string[]): void { guard(() => { save(path.join(' ')) }) }
function save(path: string): void {
  const file = new File(path, 'write', 'TEXT')
  if (!file.isopen) {
    show('Could not write there. Try the Desktop.')
    return
  }
  file.eof = 0
  for (const line of lines) file.writeline(line)
  file.close()
  show('Saved. Send me that file.')
}
