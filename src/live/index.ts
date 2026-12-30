// The only file that touches Max and Live. It reads and watches for follow.ts, and shows what comes out as a plain list.
import { follow, type Following } from './follow'
import { listFor, type List } from './list'
import type { LiveSet, Of, Values } from './port'

const refreshEvery = 200
const rows = 26

autowatch = 0
inlets = 1
outlets = 1

/** How much work it was, for the report. */
const count = { reads: 0, watches: 0, reports: 0, pieces: 0, longest: 0, busy: 0, firstLook: 0 }
let problems: string[] = []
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
    if (problems.length < 20) problems = problems.concat(String(problem))
  }
  const took = now() - from
  count.pieces++
  count.busy += took
  count.longest = Math.max(count.longest, took)
}
/** Held on to, so that Max does not clear one away before its time. */
const planned: Task[] = []
function after(milliseconds: number, work: () => void): void {
  const task = new Task(() => {
    planned.splice(planned.indexOf(task), 1)
    guard(work)
  })
  planned.push(task)
  task.schedule(milliseconds)
}

const pathTo = (of: Of) => (/^\d+$/.test(of) ? `id ${of}` : of)
const asList = (found: unknown): Values => (Array.isArray(found) ? found : found === null || found === undefined ? [] : [found])
/** Questions about one thing come one after the other, so the last one is kept. */
let reader: { readonly of: Of; readonly api: LiveAPI } | undefined
function readerOf(of: Of): LiveAPI {
  if (reader?.of !== of) reader = { of, api: new LiveAPI(() => undefined, pathTo(of)) }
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
    const text: unknown = readerOf(slider).call('str_for_value', value)
    return String(text)
  },
  now,
  after,
}

/** One line of text at a time, and only those that are different. */
function show(): void {
  if (list && following) list.solo(now(), following.soloed())
  const lines = problems.length > 0 ? ['Something failed. Press Save report and send it.', String(problems[0])] : list?.screen() ?? []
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
  const startedAt = now()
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
  const work = [
    `Max ${max.version}, ${max.os}`,
    `First look: ${count.firstLook} ms. Watching ${count.watches} things. Read ${count.reads} times, told ${count.reports} times.`,
    `Work: ${count.pieces} pieces, ${count.busy} ms in all, the longest ${count.longest} ms.`,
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
