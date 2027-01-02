import { inNumbers } from './in-numbers'
import { tablesInMax } from './max-buffers'
import { chooseInMax } from './max-inputs'
import { startFile, windowInMax } from './max-window'
import { plannerFor } from './planner'
import type { LiveSet, Of, Values } from './port'
import { cut, inTheLineThatSaysWhatIsHeard } from './fits'
import { listeningRow, toolFor, type Tool } from './tool'

const shortestTimeBetweenTwoClicks = 100
const showEvery = shortestTimeBetweenTwoClicks
const rows = 26
const newLine = inNumbers('   \n')

autowatch = 0
inlets = 1
outlets = 4

const count = { reads: 0, watches: 0, reports: 0, pieces: 0, busy: 0, readers: 0 }
let problems: string[] = []
let slowest: { readonly at: number; readonly took: number }[] = []
let startedAt = 0
let tool: Tool | undefined
let sampleRate = 0
let pageInPieces: readonly string[] = []
const shown: string[] = []
let isGone = false
let isPictureWanted = false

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

let onlyTask: Task | undefined
let onWaking: () => void = () => undefined
function wakeOnce(milliseconds: number, work: () => void): void {
  if (isGone) return
  onWaking = work
  onlyTask = onlyTask ?? new Task(() => { if (!isGone) onWaking() })
  onlyTask.cancel()
  onlyTask.schedule(milliseconds)
}
const after = plannerFor(now, wakeOnce, keepGoing)

const isNumber = (of: Of) => /^\d+$/.test(of)
const pathTo = (of: Of) => (isNumber(of) ? `id ${of}` : of)
const asList = (found: unknown): Values => (Array.isArray(found) ? found : found === null || found === undefined ? [] : [found])
const readerOfPath: Record<string, LiveAPI | undefined> = {}
let readerOfNumbers: LiveAPI | undefined
function newReader(of: Of): LiveAPI {
  count.readers++
  return new LiveAPI(() => undefined, pathTo(of))
}
function readerOf(of: Of): LiveAPI {
  if (!isNumber(of)) return readerOfPath[of] = readerOfPath[of] ?? newReader(of)
  if (readerOfNumbers && String(readerOfNumbers.id) !== of) readerOfNumbers.id = Number(of)
  if (!readerOfNumbers || String(readerOfNumbers.id) !== of) readerOfNumbers = newReader(of)
  return readerOfNumbers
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
      noteProblems(() => {
        const values: unknown[] = []
        for (let i = 1; i < report.length; i++) values.push(report[i])
        told(values)
      })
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
  const lines = [...tool?.screen() ?? []]
  if (problems.length > 0) lines[listeningRow] = cut(`Something failed. Press Save report and send it. ${String(problems[0])}`, inTheLineThatSaysWhatIsHeard)
  for (let i = 0; i < rows; i++) {
    const line = lines[i] ?? ''
    if (shown[i] !== line) outlet(0, i, line === '' ? ' ' : line)
    shown[i] = line
  }
}

export function bang(): void {
  if (tool) return
  startedAt = now()
  keepGoing(() => {
    const [name, session] = [String(jsarguments[1]), `s${startedAt.toString(36)}x${Math.floor(Math.random() * 1e9).toString(36)}`]
    tool = toolFor(live, {
      name, session, choose: chooseInMax, tablesOf: tablesInMax, window: windowInMax(`${name}-${session}`, pageInPieces),
      say: {
        here: (...words) => { outlet(1, ['copyhere', ...words]) },
        on: (...words) => { outlet(1, ['copyon', ...words]) },
        setUp: () => { outlet(1, ['copysetup']) },
        open: () => { outlet(1, ['copyopen']) },
        hearing: (words) => { outlet(1, ['copyhearing', words]) },
        fill: (...words) => { outlet(1, ['copyfill', ...words]) },
      },
    })
    tool.setSampleRate(sampleRate)
    if (isPictureWanted) tool.openPicture()
  })
  keepGoing(show)
}

export function samplerate(rate: number): void {
  sampleRate = rate
  tool?.setSampleRate(rate)
}
export function copyhere(...words: Parameters<Tool['here']>): void { keepGoing(() => { tool?.here(...words) }) }
export function copyon(...words: Parameters<Tool['on']>): void { keepGoing(() => { tool?.on(...words) }) }
export function copysetup(): void { keepGoing(() => { tool?.setUpPressed() }) }
export function copyopen(): void { keepGoing(() => { tool?.openPressed() }) }
export function copyhearing(words: string): void { keepGoing(() => { tool?.hearing(words) }) }
export function copyfill(...words: Parameters<Tool['fill']>): void { keepGoing(() => { tool?.fill(...words) }) }
export function page(...pieces: readonly string[]): void { pageInPieces = pieces }
export function openpicture(): void {
  isPictureWanted = true
  keepGoing(() => { tool?.openPicture() })
}
// Max hands on what a page says as "list hello", seen in Live 11 on 2026-12-31. What jweb says by itself, as its title, comes without "list".
export function list(word: string, ...rest: readonly unknown[]): void { keepGoing(() => { tool?.windowSays(word, rest) }) }
export function anything(...rest: readonly unknown[]): void { list(messagename, ...rest) }
export function setup(): void { keepGoing(() => { tool?.setUp() }) }

export function savereport(...path: readonly string[]): void {
  const head = [
    `Max ${max.version}, ${max.os}`,
    `First look: ${tool?.firstLook() ?? 0} ms. Watching ${count.watches} things. Read ${count.reads} times, told ${count.reports} times.`,
    `Work: ${count.pieces} pieces, ${count.busy} ms in all. Made ${count.readers} readers.`,
    `Slowest pieces: ${slowest.map(({ at, took }) => `${took} ms at ${(at / 1000).toFixed(1)} s`).join(', ')}`,
    ...problems.map((problem) => `PROBLEM ${problem}`), '',
    ...tool?.report() ?? [], ...tool?.picture() ?? [], 'PLAYTHROUGH',
  ]
  try {
    const file = startFile(path.join(' '))
    file.add(inNumbers(head.join('\n')))
    for (const line of tool?.playthrough() ?? []) {
      file.add(newLine)
      file.add(line)
    }
    file.add(newLine)
    file.close()
  } catch (problem) {
    outlet(0, 0, `${String(problem)}. Try the Desktop.`)
  }
}

export function notifydeleted(): void {
  tool?.stop()
  isGone = true
  onlyTask?.cancel()
}
