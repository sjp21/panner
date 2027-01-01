import type { Sent } from './messages'

const filesInTurn = 8
const mostOnTheirWay = 2
const sendsEvery = 100
const lettersAtOnce = 8000
const longestTurn = 6
const opensIn = 700
const asksAgainAfter = 3500
const mostAsked = 5
const isQuietAfter = 2000
const isGoneAfter = 10_000
const mostTimes = 20_000
const startsWith = ['clock', 'song', 'loop brace', 'sources']

type OpenFile = { readonly add: (text: string) => void; readonly close: () => void }
export type PictureWindow = {
  readonly open: () => void
  readonly load: () => void
  readonly begin: (firstFile: number) => void
  readonly fileIs: (file: number, name: string) => void
  readonly startFile: (name: string) => OpenFile
}
type Around = { readonly name: string; readonly now: () => number; readonly after: (milliseconds: number, work: () => void) => void; readonly window: PictureWindow }
type Line = { readonly text: string; readonly at: number }
type SentFile = { readonly file: number; readonly at: number; readonly messages: number; readonly isAnswered: boolean }

const inAscii = (text: string) => text.replace(/[^\x20-\x7e]/g, (letter) => `\\u${`000${letter.charCodeAt(0).toString(16)}`.slice(-4)}`)

function aboutWhat(message: Sent): { readonly key: string; readonly ids: readonly string[] } {
  switch (message.kind) {
    case 'mixer moved': return { key: `${message.kind} ${message.of}`, ids: [message.of] }
    case 'edited': return { key: `${message.kind} ${message.source}`, ids: [message.source] }
    case 'send changed': return { key: `${message.kind} ${message.from} ${message.to}`, ids: [message.from, message.to] }
    default: return { key: message.kind, ids: [] }
  }
}
function spreadOf(all: readonly number[]): string {
  const sorted = all.slice().sort((a, b) => a - b)
  const at = (part: number) => `${sorted[Math.min(sorted.length - 1, Math.floor(part * sorted.length))]} ms`
  return all.length === 0 ? 'not measured' : `${at(0.5)} typical, ${at(0.95)} for 95%, ${at(1)} worst, of ${all.length}`
}
const inWords = (milliseconds: number) => (isNaN(milliseconds) ? 'not measured' : `${milliseconds} ms`)

const noTimes = { played: NaN, stopped: NaN, firstSound: NaN, toMoving: NaN, toStill: NaN }

export function pictureFor({ name, now, after, window }: Around) {
  const nameOf = (file: number) => `panner-${name}-${file % filesInTurn}.js`
  const cost = { total: 0, files: 0, longest: 0 }
  let state: Record<string, { readonly ids: readonly string[]; readonly line: Line } | undefined> = {}
  let reporters: readonly string[] = []
  let heardUpTo: Record<string, number | undefined> = {}
  let newestEnd = 0
  let isThere = false
  let isStopped = false
  let heardFromAt = -Infinity
  let opening = 0
  let run = 0
  let queue: Line[] = []
  let isWriting = false
  let next = 0
  let files: readonly SentFile[] = []
  let confirmed = { sent: 0, taken: 0, refused: 0 }
  let times = noTimes
  let toShown: number[] = []
  let numbers: readonly string[] = []
  let still: (string | undefined)[] = []
  let troubles: readonly string[] = []

  const onTheirWay = () => files.filter(({ isAnswered }) => !isAnswered).length
  const isBeatWhole = () => newestEnd === 0 || reporters.every((id) => heardUpTo[id] === newestEnd)
  function measured(id: string, to: number): void {
    const wentBack = to <= (heardUpTo[id] ?? 0)
    heardUpTo = wentBack ? {} : heardUpTo
    heardUpTo[id] = to
    newestEnd = wentBack ? to : Math.max(newestEnd, to)
  }

  function begin(): void {
    const rest = Object.keys(state).filter((key) => startsWith.indexOf(key) < 0)
    run++
    isThere = true
    isWriting = false
    queue = startsWith.concat(rest).map((key) => state[key]?.line).filter((line) => line !== undefined)
    files = []
    confirmed = { sent: 0, taken: 0, refused: 0 }
    toShown = []
    numbers = []
    still = []
    window.begin(next)
    sendInTurn(run)
  }
  function sendInTurn(mine: number): void {
    if (mine !== run || isStopped) return
    if (onTheirWay() > 0 && now() - heardFromAt > isGoneAfter) {
      run++
      isThere = false
      queue = []
      return
    }
    after(sendsEvery, () => { sendInTurn(mine) })
    if (!isWriting && queue.length > 0 && onTheirWay() < mostOnTheirWay) write(mine)
  }

  function write(mine: number): void {
    const lines = queue
    const file = next
    const at = lines[0]?.at ?? now()
    let text = `arrived(${file},${at},${String(isBeatWhole())},[`
    let line = 0
    let open: OpenFile | undefined
    queue = []
    isWriting = true
    next++

    function fillUp(): boolean {
      for (; text.length < lettersAtOnce && line <= lines.length; line++) {
        const one = lines[line]
        text += one ? (line > 0 ? ',' : '') + one.text : '])'
      }
      return text !== ''
    }
    function writeForAWhile(from: number): void {
      open = open ?? window.startFile(nameOf(file))
      while (fillUp() && now() - from < longestTurn) {
        open.add(text.slice(0, lettersAtOnce))
        text = text.slice(lettersAtOnce)
      }
      if (text === '') open.close()
    }
    function inTurns(): void {
      if (mine !== run || isStopped) {
        open?.close()
        return
      }
      const from = now()
      try {
        writeForAWhile(from)
      } catch (problem) {
        queue = lines.concat(queue)
        isWriting = false
        throw problem
      }
      const took = now() - from
      cost.total += took
      cost.longest = Math.max(cost.longest, took)
      if (text === '') isWritten()
      else after(1, inTurns)
    }
    function isWritten(): void {
      cost.files++
      isWriting = false
      if (onTheirWay() === 0) heardFromAt = now()
      files = files.concat({ file, at, messages: lines.length, isAnswered: false })
      window.fileIs(file, nameOf(file))
    }
    inTurns()
  }

  function load(mine: number, times = 1): void {
    if (mine !== opening || isStopped || times > mostAsked) return
    const loadedAt = now()
    window.load()
    after(asksAgainAfter, () => { if (heardFromAt < loadedAt) load(mine, times + 1) })
  }
  const shownAt = (file: number, milliseconds: number) => (files.filter((one) => one.file === file)[0]?.at ?? NaN) + milliseconds
  function answer(word: string, file: number, number: number, refused: number): void {
    switch (word) {
      case 'got':
        confirmed = { sent: confirmed.sent + (files.filter((one) => one.file === file)[0]?.messages ?? 0), taken: number, refused }
        files = files.map((one) => (one.file === file ? { ...one, messages: 0, isAnswered: true } : one))
        return
      case 'shown':
        if (toShown.length < mostTimes) toShown.push(number)
        if (file >= times.firstSound && isNaN(times.toMoving)) times = { ...times, toMoving: shownAt(file, number) - times.played }
        files = files.filter((one) => one.file >= file || !one.isAnswered)
        return
      case 'settled':
        times = { ...times, toStill: shownAt(file, number) - times.stopped }
    }
  }

  return {
    start: () => {
      state = {}
      reporters = []
      heardUpTo = {}
      newestEnd = 0
      if (isThere) begin()
    },
    note: (message: Sent, text: string) => {
      const line = { text: message.kind === 'measured' || message.kind === 'group measured' ? text : inAscii(text), at: now() }
      if (message.kind === 'sources') {
        reporters = [...message.list, ...message.groups].map(({ id }) => id)
        for (const key of Object.keys(state)) if (state[key]?.ids.some((id) => reporters.indexOf(id) < 0)) state[key] = undefined
      }
      if (message.kind === 'playback') times = message.playing ? { ...noTimes, played: now() } : { ...times, stopped: now() }
      if (message.kind === 'measured' || message.kind === 'group measured') {
        measured(message.kind === 'measured' ? message.source : message.group, message.to)
        if (isNaN(times.firstSound)) times = { ...times, firstSound: next }
      } else {
        const { key, ids } = aboutWhat(message)
        state[key] = { ids, line }
      }
      if (isThere) queue.push(line)
    },
    open: () => {
      const mine = ++opening
      window.open()
      after(opensIn, () => { if (now() - heardFromAt > isQuietAfter) load(mine) })
    },
    hears: (word: string, rest: readonly unknown[]) => {
      const [first = NaN, second = NaN, third = NaN] = rest.map(Number)
      const inText = () => decodeURIComponent(String(rest[0]))
      if (word === 'trouble') {
        if (troubles.length < 20) troubles = troubles.concat(inText())
        return
      }
      heardFromAt = now()
      if (word === 'hello' || !isThere) begin()
      else if (word === 'still') still[first] = rest.slice(1).join(' ')
      else if (word === 'numbers') numbers = inText().split('\n')
      else answer(word, first, second, third)
    },
    report: (): readonly string[] => [
      `window ${isThere ? 'there' : 'not there'}, ${confirmed.sent} messages sent, ${confirmed.taken} taken by core, ${confirmed.refused} refused, ${onTheirWay()} files on their way, ${queue.length} messages waiting`,
      `from sent to first shown: ${spreadOf(toShown)}`,
      `from play to first moving picture: ${inWords(times.toMoving)}, from stop to still picture: ${inWords(times.toStill)}`,
      `work of the script: ${cost.total} ms for ${cost.files} files, longest turn ${cost.longest} ms`,
      ...numbers, ...troubles.map((trouble) => `TROUBLE ${trouble}`),
    ].map((line) => `PICTURE ${line}`).concat(still.map((row, i) => `STILL ${i} ${row ?? ''}`)),
    stop: () => { isStopped = true },
  }
}
