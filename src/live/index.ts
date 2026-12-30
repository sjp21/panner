// The only file that touches Max and Live. It reads and watches for follow.ts, and shows what comes out as a plain list.
import { follow, type Following } from './follow'
import { listFor, type List } from './list'
import type { LiveSet, Of, Values } from './port'

// Solo is only looked at then, and a quick double click has to show as two lines.
const refreshEvery = 100
const rows = 26

autowatch = 0
inlets = 1
outlets = 1

/** How much work it was, for the report. */
const count = { reads: 0, watches: 0, reports: 0, pieces: 0, busy: 0, firstLook: 0, readers: 0 }
let problems: string[] = []
/** The five pieces of work that kept Live waiting longest. */
let slowest: { readonly at: number; readonly took: number }[] = []
let startedAt = 0
let following: Following | undefined
let list: List | undefined
const shown: string[] = []
let isGone = false

const now = () => new Date().getTime()

/** Without this, Max stops the work and shows nothing on the device. */
function guard(work: () => void): void {
  if (isGone) return
  const from = now()
  try {
    work()
  } catch (problem) {
    const line = typeof problem === 'object' && problem !== null && 'lineNumber' in problem ? `, line ${String(problem.lineNumber)}` : ''
    if (problems.length < 20) problems = problems.concat(String(problem) + line)
  }
  const took = now() - from
  count.pieces++
  count.busy += took
  slowest = slowest.concat({ at: from - startedAt, took }).sort((a, b) => b.took - a.took).slice(0, 5)
}

/** What is to be done, and when. */
const planned: { readonly at: number; readonly work: () => void }[] = []
/** One for everything, because Max never clears a Task away by itself: https://docs.cycling74.com/legacy/max8/vignettes/jstaskobject */
let timer: Task | undefined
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
  timer = timer ?? new Task(doNext)
  timer.cancel()
  timer.schedule(Math.max(1, first.at - now()))
}
/** One thing at a time, so that Live gets a turn in between. */
function doNext(): void {
  const first = planned[0]
  if (first && first.at <= now()) {
    planned.shift()
    guard(first.work)
  }
  wake()
}

const pathTo = (of: Of) => (/^\d+$/.test(of) ? `id ${of}` : of)
const asList = (found: unknown): Values => (Array.isArray(found) ? found : found === null || found === undefined ? [] : [found])
/** One reader that is pointed at one thing after the other. Thousands of them would slow Max down. */
let reader: { of: Of; api: LiveAPI } | undefined
function readerOf(of: Of): LiveAPI {
  if (reader?.of === of) return reader.api
  if (reader && /^\d+$/.test(of)) {
    reader.api.id = Number(of)
    reader.of = of
    if (String(reader.api.id) === of) return reader.api
  }
  count.readers++
  reader = { of, api: new LiveAPI(() => undefined, pathTo(of)) }
  return reader.api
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
      told(values)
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
    const text: unknown = api.call('str_for_value', value)
    return String(text)
  },
  now,
  after,
}

/** One line of text at a time, and only those that are different. */
function show(): void {
  if (list && following) list.solo(now(), following.soloed())
  const lines = [...list?.screen() ?? []]
  // In the empty line under the counts, so that the rest can still be seen.
  if (problems.length > 0) lines[3] = `Something failed. Press Save report and send it. ${String(problems[0])}`
  for (let i = 0; i < rows; i++) {
    const line = lines[i] ?? ''
    if (shown[i] !== line) outlet(0, i, line === '' ? ' ' : line)
    shown[i] = line
  }
  after(refreshEvery, show)
}

/** Max calls this by its name, from live.thisdevice, once Live can be asked. */
export function bang(): void {
  if (list) return
  startedAt = now()
  const lines = list = listFor(startedAt)
  guard(() => {
    following = follow(live, (message) => {
      if (message.kind === 'sources' && count.firstLook === 0) count.firstLook = now() - startedAt
      lines.receive(message)
    })
  })
  show()
}

/** Max calls this by its name, with where to save. */
export function savereport(...path: readonly string[]): void {
  const file = new File(path.join(' '), 'write', 'TEXT')
  if (!file.isopen) {
    outlet(0, 0, 'Could not write there. Try the Desktop.')
    return
  }
  file.eof = 0
  const outputs = following?.outputs() ?? {}
  const work = [
    `Max ${max.version}, ${max.os}`,
    `First look: ${count.firstLook} ms. Watching ${count.watches} things. Read ${count.reads} times, told ${count.reports} times.`,
    `Work: ${count.pieces} pieces, ${count.busy} ms in all. Made ${count.readers} readers.`,
    `Slowest pieces: ${slowest.map(({ at, took }) => `${took} ms at ${(at / 1000).toFixed(1)} s`).join(', ')}`,
    `Outputs: ${Object.keys(outputs).map((name) => `${name} ${outputs[name]}`).join(', ')}`,
    ...problems.map((problem) => `PROBLEM ${problem}`), '',
  ]
  for (const line of work.concat(list?.report() ?? [])) file.writeline(line)
  file.close()
}

/** Max calls this by its name, when the device is taken out. */
export function notifydeleted(): void {
  following?.stop()
  isGone = true
}
