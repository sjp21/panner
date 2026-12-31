import { listFor, type List } from './list'
import type { LiveSet, Of, Values } from './port'

const shortestTimeBetweenTwoClicks = 100
const showEvery = shortestTimeBetweenTwoClicks
const rows = 26
const emptyRow = 3

autowatch = 0
inlets = 1
outlets = 1

const count = { reads: 0, watches: 0, reports: 0, pieces: 0, busy: 0, readers: 0 }
let problems: string[] = []
let slowest: { readonly at: number; readonly took: number }[] = []
let startedAt = 0
let list: List | undefined
const shown: string[] = []
let isGone = false

const now = () => new Date().getTime()

function noteProblems(work: () => void): void {
  try {
    work()
  } catch (problem) {
    const line = typeof problem === 'object' && problem !== null && 'lineNumber' in problem ? `, line ${String(problem.lineNumber)}` : ''
    if (problems.length < 20) problems = problems.concat(String(problem) + line)
  }
}
function keepGoing(work: () => void): void {
  if (isGone) return
  const from = now()
  noteProblems(work)
  const took = now() - from
  count.pieces++
  count.busy += took
  slowest = slowest.concat({ at: from - startedAt, took }).sort((a, b) => b.took - a.took).slice(0, 5)
}

const planned: { readonly at: number; readonly work: () => void }[] = []
let onlyTask: Task | undefined
function after(milliseconds: number, work: () => void): void {
  const at = now() + milliseconds
  let i = planned.length
  while (i > 0 && (planned[i - 1]?.at ?? 0) > at) i--
  planned.splice(i, 0, { at, work })
  if (i === 0) wake()
}
function wake(): void {
  const [first] = planned
  if (!first || isGone) return
  onlyTask = onlyTask ?? new Task(doNext)
  onlyTask.cancel()
  onlyTask.schedule(Math.max(1, first.at - now()))
}
function doNext(): void {
  const first = planned[0]
  if (first && first.at <= now()) {
    planned.shift()
    keepGoing(first.work)
  }
  wake()
}

const isNumber = (of: Of) => /^\d+$/.test(of)
const pathTo = (of: Of) => (isNumber(of) ? `id ${of}` : of)
const asList = (found: unknown): Values => (Array.isArray(found) ? found : found === null || found === undefined ? [] : [found])
let sharedReader: { of: Of; api: LiveAPI } | undefined
function readerOf(of: Of): LiveAPI {
  if (sharedReader?.of === of) return sharedReader.api
  if (sharedReader && isNumber(of)) {
    sharedReader.api.id = Number(of)
    sharedReader.of = of
    if (String(sharedReader.api.id) === of) return sharedReader.api
  }
  count.readers++
  sharedReader = { of, api: new LiveAPI(() => undefined, pathTo(of)) }
  return sharedReader.api
}

const live: LiveSet = {
  get: (of, property) => {
    count.reads++
    const api = readerOf(of)
    return String(api.id) === '0' ? [] : asList(api.get(property))
  },
  watch: (of, property, told) => {
    count.watches++
    const api = new LiveAPI((report: Values) => {
      if (report[0] !== property || isGone) return
      count.reports++
      const values: unknown[] = []
      for (let i = 1; i < report.length; i++) values.push(report[i])
      noteProblems(() => { told(values) })
    }, pathTo(of))
    api.property = property
    return () => {
      count.watches--
      api.property = ''
    }
  },
  words: (slider, value) => {
    const api = readerOf(slider)
    if (String(api.id) === '0') return ''
    return String(api.call('str_for_value', value))
  },
  now,
  after,
}

function show(): void {
  after(showEvery, show)
  const lines = [...list?.screen() ?? []]
  if (problems.length > 0) lines[emptyRow] = `Something failed. Press Save report and send it. ${String(problems[0])}`
  for (let i = 0; i < rows; i++) {
    const line = lines[i] ?? ''
    if (shown[i] !== line) outlet(0, i, line === '' ? ' ' : line)
    shown[i] = line
  }
}

export function bang(): void {
  if (list) return
  startedAt = now()
  keepGoing(() => { list = listFor(live) })
  keepGoing(show)
}

export function savereport(...path: readonly string[]): void {
  const file = new File(path.join(' '), 'write', 'TEXT')
  if (!file.isopen) {
    outlet(0, 0, 'Could not write there. Try the Desktop.')
    return
  }
  file.eof = 0
  const work = [
    `Max ${max.version}, ${max.os}`,
    `First look: ${list?.firstLook() ?? 0} ms. Watching ${count.watches} things. Read ${count.reads} times, told ${count.reports} times.`,
    `Work: ${count.pieces} pieces, ${count.busy} ms in all. Made ${count.readers} readers.`,
    `Slowest pieces: ${slowest.map(({ at, took }) => `${took} ms at ${(at / 1000).toFixed(1)} s`).join(', ')}`,
    ...problems.map((problem) => `PROBLEM ${problem}`), '',
  ]
  for (const line of work.concat(list?.report() ?? [])) file.writeline(line)
  file.close()
}

export function notifydeleted(): void {
  list?.stop()
  isGone = true
  onlyTask?.cancel()
}
