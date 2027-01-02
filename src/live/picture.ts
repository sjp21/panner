import { inNumbers, type InNumbers } from './in-numbers'
import { historyFor, type Kept } from './history'
import type { Sent } from './messages'
import { writerWith } from './writing'

const filesInTurn = 8
const mostOnTheirWay = 2
const sendsEvery = 100
const [mostFilesOnTheirWay, sendsFilesEvery] = [6, 10]
/** A page that is there says so before this. */
const saysItIsThereWithin = 700
const asksAgainAfter = 3500
const mostAsked = 2
const titlesBeforeBegin = 3
const mostTries = 20
const isTakenAfter = 400
const isQuietAfter = 2000
const isGoneAfter = 10_000
const mostTimes = 20_000
const saidByPage = ['hello', 'got', 'shown', 'settled', 'still', 'numbers', 'trouble']

/** How the page answers: in words, in its title, or not at all. */
type Way = 'words' | 'title' | 'nothing'
type OpenFile = { readonly add: (text: InNumbers) => void; readonly close: () => void }
export type PictureWindow = {
  readonly open: () => void
  readonly load: () => void
  /** Lets what the page says through, where jweb refuses it. */
  readonly letSpeak: () => void
  /** What came before the window opened ends with `lastFile`. Until that is there, the page shows nothing. */
  readonly begin: (firstFile: number, answersBy: Way, lastFile: number) => void
  readonly fileIs: (file: number, name: string) => void
  readonly startFile: (name: string) => OpenFile
  readonly emptyFile: (name: string) => void
  /** Goes through everything in the folder that the files are in. */
  readonly lookInFolder: () => { readonly next: () => FileThere | undefined; readonly close: () => void }
}
type FileThere = { readonly name: string; readonly changedAt: number }
type Around = { readonly name: string; readonly now: () => number; readonly after: (milliseconds: number, work: () => void) => void; readonly window: PictureWindow; readonly lettersInAFile?: number }
type Line = { readonly text: InNumbers; readonly at: number }
type SentFile = { readonly file: number; readonly at: number; readonly writtenAt: number; readonly messages: number; readonly isAnswered: boolean }

function spreadOf(all: readonly number[]): string {
  const sorted = all.slice().sort((a, b) => a - b)
  const at = (part: number) => `${sorted[Math.min(sorted.length - 1, Math.floor(part * sorted.length))]} ms`
  return all.length === 0 ? 'not measured' : `${at(0.5)} typical, ${at(0.95)} for 95%, ${at(1)} worst, of ${all.length}`
}
const inWords = (milliseconds: number) => (isNaN(milliseconds) ? 'not measured' : `${milliseconds} ms`)

const comma = inNumbers(',')
const noTimes = { played: NaN, stopped: NaN, firstSound: NaN, toMoving: NaN, toStill: NaN }

export function pictureFor({ name, now, after, window, lettersInAFile }: Around) {
  const nameOf = (file: number) => `panner-${name}-${file % filesInTurn}.js`
  const { cost, write } = writerWith({ now, after, startFile: window.startFile })
  const history = historyFor({ name, after, write, emptyFile: window.emptyFile, ...(lettersInAFile !== undefined && { lettersIn: lettersInAFile }) })
  /** What was sent before the page began, and is not on its way yet. */
  let earlier: readonly Kept[] = []
  let reporters: readonly string[] = []
  let heardUpTo: Record<string, number | undefined> = {}
  let newestEnd = 0
  let isThere = false
  let isStopped = false
  let heardFromAt = -Infinity
  let opening = 0
  let answersBy: Way = 'nothing'
  let titles = 0
  let heard: Record<string, number | undefined> = {}
  let openedAt = NaN
  let loadedAt = -Infinity
  let beganAfter = NaN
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
    run++
    isThere = true
    if (isNaN(beganAfter)) beganAfter = now() - openedAt
    isWriting = false
    queue = []
    files = []
    confirmed = { sent: 0, taken: 0, refused: 0 }
    toShown = []
    numbers = []
    still = []
    history.isRead()
    earlier = history.all()
    window.begin(next, answersBy, next + Math.max(1, earlier.length) - 1)
    sendInTurn(run)
  }
  function sendInTurn(mine: number): void {
    if (mine !== run || isStopped) return
    if (answersBy === 'nothing') files = files.filter(({ writtenAt }) => now() - writtenAt < isTakenAfter)
    if (answersBy !== 'nothing' && onTheirWay() > 0 && now() - heardFromAt > isGoneAfter) {
      run++
      isThere = false
      queue = []
      earlier = []
      history.isRead()
      return
    }
    const [first] = earlier
    after(first ? sendsFilesEvery : sendsEvery, () => { sendInTurn(mine) })
    if (isWriting) return
    if (!first) {
      if (onTheirWay() === 0) history.isRead()
      if (queue.length > 0 && onTheirWay() < mostOnTheirWay) writeQueue(mine)
    } else if (onTheirWay() < mostFilesOnTheirWay) {
      earlier = earlier.slice(1)
      if ('name' in first) isSent(next++, first.name, first.messages, now())
      else send(mine, first.lines.map((text) => ({ text, at: now() })), () => { earlier = [first, ...earlier] })
    }
  }

  function writeQueue(mine: number): void {
    const lines = queue
    queue = []
    send(mine, lines, () => { queue = lines.concat(queue) })
  }
  function send(mine: number, lines: readonly Line[], takeBack: () => void): void {
    const file = next
    const at = lines[0]?.at ?? now()
    const pieces = [inNumbers(`arrived(${file},${at},${String(isBeatWhole())},[`)]
    for (const { text } of lines) pieces.push(text, comma)
    isWriting = true
    next++
    write(nameOf(file), pieces.concat([inNumbers('])')]), {
      isOver: () => mine !== run || isStopped,
      written: () => {
        isWriting = false
        isSent(file, nameOf(file), lines.length, at)
      },
      failed: () => {
        takeBack()
        isWriting = false
      },
    })
  }
  function isSent(file: number, name: string, messages: number, at: number): void {
    if (answersBy !== 'nothing' && onTheirWay() === 0) heardFromAt = now()
    files = files.concat({ file, at, writtenAt: now(), messages, isAnswered: false })
    window.fileIs(file, name)
  }

  function load(mine: number, times = 1): void {
    if (mine !== opening || isStopped) return
    if (times > mostAsked) {
      begin()
      return
    }
    const at = loadedAt = now()
    answersBy = 'nothing'
    titles = 0
    isThere = false
    run++
    window.load()
    after(asksAgainAfter, () => { if (heardFromAt < at) load(mine, times + 1) })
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

  function fromPage(word: string, rest: readonly unknown[]): void {
    const [first = NaN, second = NaN, third = NaN] = rest.map(Number)
    const inText = () => decodeURIComponent(String(rest[0]))
    if (word === 'trouble') {
      if (troubles.length < 20) troubles = troubles.concat(inText())
      return
    }
    heardFromAt = now()
    if (word === 'hello') history.isLost(String(rest[0]))
    if (word === 'hello' || !isThere) begin()
    else if (word === 'still') still[first] = rest.slice(1).join(' ')
    else if (word === 'numbers') numbers = inText().split('\n')
    else answer(word, first, second, third)
  }
  function fromTitle([word = '', ...rest]: readonly string[]): void {
    if (answersBy === 'words' || saidByPage.indexOf(word) < 0) return
    heardFromAt = now()
    titles++
    if (titles <= mostTries) window.letSpeak()
    if (word === 'hello' && titles < titlesBeforeBegin) return
    answersBy = 'title'
    if (word === 'got') for (const { file, isAnswered } of files) if (!isAnswered && file < Number(rest[0])) answer('got', file, Number(rest[1]), Number(rest[2]))
    fromPage(word, rest)
    if (word === 'got') files = files.filter(({ isAnswered }) => !isAnswered)
  }

  return {
    isThere: () => isThere,
    start: () => {
      history.forget()
      reporters = []
      heardUpTo = {}
      newestEnd = 0
      if (isThere) begin()
    },
    note: (message: Sent, text: InNumbers) => {
      history.note(message, text)
      if (message.kind === 'sources') reporters = [...message.list, ...message.groups].map(({ id }) => id)
      if (message.kind === 'playback') times = message.playing ? { ...noTimes, played: now() } : { ...times, stopped: now() }
      if (message.kind === 'measured' || message.kind === 'group measured') {
        measured(message.kind === 'measured' ? message.source : message.group, message.to)
        if (isNaN(times.firstSound)) times = { ...times, firstSound: next }
      }
      if (isThere) queue.push({ text, at: now() })
    },
    open: () => {
      window.open()
      const isOnItsWay = heardFromAt < loadedAt && now() - loadedAt < asksAgainAfter
      if (isOnItsWay) return
      const mine = ++opening
      openedAt = now()
      beganAfter = NaN
      heard = {}
      after(loadedAt > 0 ? saysItIsThereWithin : 0, () => { if (now() - heardFromAt > isQuietAfter) load(mine) })
    },
    hears: (word: string, rest: readonly unknown[]) => {
      heard[word] = (heard[word] ?? 0) + 1
      if (word === 'title') fromTitle(rest.join(' ').split(' '))
      // A bare word does not show that words with more to them come through.
      if (saidByPage.indexOf(word) < 0 || rest.length === 0) return
      answersBy = 'words'
      fromPage(word, rest)
    },
    report: (): readonly string[] => [
      `window ${isThere ? 'there' : 'not there'}, ${confirmed.sent} messages sent, ${confirmed.taken} taken by core, ${confirmed.refused} refused, ${onTheirWay()} files on their way, ${queue.length} messages waiting`,
      `the window answers by: ${answersBy}. It began ${inWords(beganAfter)} after it was opened. Heard from it: ${Object.keys(heard).map((word) => `${word} ${heard[word]}`).join(', ') || 'nothing'}`,
      `from sent to first shown: ${spreadOf(toShown)}`,
      `from play to first moving picture: ${inWords(times.toMoving)}, from stop to still picture: ${inWords(times.toStill)}`,
      history.report(),
      `work of the script: ${cost.total} ms for ${cost.files} files, longest turn ${cost.longest} ms`,
      ...numbers, ...troubles.map((trouble) => `TROUBLE ${trouble}`),
    ].map((line) => `PICTURE ${line}`).concat(still.map((row, i) => `STILL ${i} ${row ?? ''}`)),
    stop: () => {
      isStopped = true
      history.stop()
      window.emptyFile(`panner-${name}.html`)
      for (let file = 0; file < filesInTurn; file++) window.emptyFile(nameOf(file))
    },
  }
}
