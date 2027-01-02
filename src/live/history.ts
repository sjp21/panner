// What was sent, for a page that opens later. The sound is on disk, so that Max's memory hardly grows.
import { inNumbers, spotInNumbers, type InNumbers } from './in-numbers'
import type { Sent, SentMeasured, SentMixer } from './messages'
import { listOf, setByHand, thinned, type Change } from './thinned'
import type { Writer } from './writing'

const lettersInAFile = 1_000_000
const lettersWithoutSound = 100_000
const mostFiles = 500
/** What is playing now, and what can still come in late from before it. */
const playsNotOver = 3
const mostPlaysOfABar = 8
const triesAgainAfter = 1000
const mostWaitingForADisk = 3
const changeNothingHeard: readonly Sent['kind'][] = ['clock', 'loop brace', 'selected', 'help', 'checking', 'session clips']

/** What was sent in one go. */
type Part = {
  /** Until they are in a file. */
  readonly lines: readonly InNumbers[]
  readonly changes: readonly Change[]
  /** The bars that were heard in it, each time apart. None once its sound is let go. */
  readonly plays: readonly string[]
  readonly file?: { readonly number: number; readonly messages: number }
}
/** `whole`: what was heard of it from start to end, and the first switch on its way out that was off by hand, counted from its own. */
type Play = { readonly name: string; readonly startedAt: number; readonly changesBefore: number; calmAt?: number; readonly whole: Record<string, number | undefined> }
type Take = { readonly play: Play; readonly from: number; readonly to: number; readonly edit: number }
/** What a page is given: a file that is there already, or lines. */
export type Kept = { readonly name: string; readonly messages: number } | { readonly lines: readonly InNumbers[] }

type Around = {
  readonly name: string
  readonly after: (milliseconds: number, work: () => void) => void
  readonly write: Writer['write']
  readonly emptyFile: (name: string) => void
  readonly lettersIn?: number
}

const isOffByHand = ({ on, onAutomation }: SentMixer) => !on && onAutomation !== 'active'
const [beforeTheLines, comma, afterTheLines] = [inNumbers('heardBefore(['), inNumbers(','), inNumbers('])')]
/** 400 dB down. It says that something sounded, and nobody can see it. */
const hardlyAnySound = spotInNumbers(0, -4000)
/** What changed before this was heard by it, which has to be known also when its sound is let go. Without its end, no bar comes of it. */
function linesOf(change: Change): readonly InNumbers[] {
  if ('lines' in change) return change.lines
  const { heard, hasSounded } = change
  return [inNumbers(`${JSON.stringify({ ...heard, sound: undefined, to: (heard.from + heard.to) / 2 }).slice(0, -1)},`).concat(inNumbers('   "sound":"'), hasSounded ? hardlyAnySound : [], inNumbers('"}'))]
}
const hasSound = ({ plays }: Part) => plays.length > 0

/** Which plays of each bar a page still needs. Core decides which of them count: src/core/memory/follow.ts. So one is only let go of when whatever core decides, a later one takes its place. */
function newestBars() {
  /** By who it was, in which solo, and the bar. */
  const heardIn: Record<string, readonly Play[] | undefined> = {}
  const timesNeeded: Record<string, number | undefined> = {}
  const takes: Record<string, Take | undefined> = {}
  let groupsOf: Record<string, string | undefined> = {}
  let [changes, changesAtStart] = [0, 0]
  let sliders: Record<string, string | undefined> = {}
  let beatsPerBar = 4
  let latest: readonly Play[] = []
  let hasJustStarted = true

  function count({ name }: Play, more: number): void {
    const times = (timesNeeded[name] ?? 0) + more
    if (times > 0) timesNeeded[name] = times
    else delete timesNeeded[name]
  }
  function keep(key: string, now: readonly Play[]): void {
    for (const play of now) count(play, 1)
    for (const play of heardIn[key] ?? []) count(play, -1)
    if (now.length > 0) heardIn[key] = now
    else delete heardIn[key]
  }
  const isIn = (id: string, group: string) => id === group || `,${groupsOf[id] ?? ''},`.indexOf(`,${group},`) >= 0
  /** What was heard from start to end, and nothing was changed by hand since the bar before it began. Such plays all count, or none does. */
  const isCalm = (play: Play) => play.changesBefore === changes
  function keepWhole(key: string, play: Play, isSure: boolean, heardOf: (play: Play) => number): void {
    const before = (heardIn[key] ?? []).filter((one) => one !== play && !(isCalm(play) && one.calmAt === changes && heardOf(one) <= heardOf(play)))
    const all = isSure && isCalm(play) ? [play] : before.concat(play)
    // The first is the one that counts for what is not heard any more.
    keep(key, all.length > mostPlaysOfABar ? all.slice(0, 1).concat(all.slice(2)) : all)
  }
  function keepGroup(group: string, play: Play, where: string): void {
    const inIt = Object.keys(groupsOf).filter((id) => isIn(id, group))
    /** What is off in the group does not hold it up. */
    const isFine = (id: string) => {
      const offAt = play.whole[id]
      const at = id === group ? -1 : (groupsOf[id] ?? '').split(',').indexOf(group)
      return offAt !== undefined && (offAt === Infinity || offAt <= at)
    }
    if (play.whole[group] !== undefined) keepWhole(group + where, play, inIt.length > 1 && inIt.every(isFine), ({ whole }) => inIt.filter((id) => whole[id] !== undefined).length)
  }
  function playOf(name: string): Play {
    const [known] = latest.filter((play) => play.name === name)
    if (known) return known
    const last = latest[latest.length - 1]
    const play: Play = { name, startedAt: changes, changesBefore: hasJustStarted || !last ? changesAtStart : last.startedAt, whole: {} }
    hasJustStarted = false
    latest = latest.concat(play).slice(-playsNotOver)
    return play
  }
  return {
    isNeeded: ({ plays }: Part) => plays.some((name) => timesNeeded[name] !== undefined || latest.some((play) => play.name === name)),
    /** Gives the name of the play. */
    heard: ({ id, kind, pass, bar, from, to, edit, mixers, soloed }: SentMeasured & { readonly id: string }): string => {
      const solo = soloed.slice().sort().join()
      const play = playOf(`${pass} ${bar} ${solo}`)
      const before = takes[id]
      const take = takes[id] = { play, from: before?.play === play && before.to === from && before.edit === edit ? before.from : from, to, edit }
      if (take.from !== (bar - 1) * beatsPerBar || to !== bar * beatsPerBar) return play.name
      const offAt = [mixers.own, ...mixers.groups.map(({ mixer }) => mixer)].map(isOffByHand).indexOf(true)
      play.whole[id] = offAt < 0 ? Infinity : offAt
      if (isCalm(play)) play.calmAt = changes
      const where = ` ${solo} ${bar}`
      if (kind === 'measured') keepWhole(id + where, play, solo === '' && offAt < 0, () => 1)
      for (const group of (kind === 'group measured' ? [id] : []).concat(groupsOf[id]?.split(',') ?? [])) if (group) keepGroup(group, play, where)
      return play.name
    },
    learn: (message: Sent) => {
      if (message.kind === 'playback') {
        if (message.playing) {
          changesAtStart = changes
          hasJustStarted = true
        }
        return
      }
      if (changeNothingHeard.indexOf(message.kind) >= 0) return
      if (message.kind === 'mixer moved') {
        const now = setByHand(message.mixer)
        if (sliders[message.of] === now) return
        sliders = { ...sliders, [message.of]: now }
      }
      changes++
      if (message.kind === 'song') beatsPerBar = message.beatsPerBar
      if (message.kind !== 'sources') return
      groupsOf = {}
      for (const { id } of message.groups) groupsOf[id] = ''
      for (const { id, groups } of message.list) {
        groupsOf[id] = groups.join()
        groups.forEach((group, i) => { groupsOf[group] = groups.slice(i + 1).join() })
      }
      for (const key of Object.keys(heardIn)) if (groupsOf[key.split(' ')[0] ?? ''] === undefined) keep(key, [])
    },
  }
}

function keyOf(message: Exclude<Sent, SentMeasured>): string {
  switch (message.kind) {
    case 'mixer moved': return `${message.kind} ${message.of}`
    case 'edited': return `${message.kind} ${message.source} ${String(message.bars)}`
    case 'send changed': return `${message.kind} ${message.from} ${message.to} ${message.automation}`
    case 'playback': return `${message.kind} ${String(message.playing)}`
    case 'song':
    case 'solo':
    case 'listening': return JSON.stringify(message)
    case 'sources':
    case 'clock':
    case 'loop brace':
    case 'help':
    case 'checking':
    case 'session clips':
    case 'selected': return message.kind
  }
}

/** What `thinned` has to know of it. */
function about(message: Exclude<Sent, SentMeasured>) {
  switch (message.kind) {
    case 'mixer moved': return { of: message.of, mixer: message.mixer }
    case 'edited': return { of: message.source }
    case 'send changed': return { of: message.from }
    case 'sources': return { list: listOf(message) }
    default: return {}
  }
}

/** What came since the last part ended. */
function newPart() {
  const lines: InNumbers[] = []
  const changes: Change[] = []
  const plays: string[] = []
  return { lines, changes, plays, letters: 0 }
}

export function historyFor({ name, after, write, emptyFile, lettersIn = lettersInAFile }: Around) {
  const nameOf = (file: number) => `panner-${name}-heard-${file}.js`
  let parts: readonly Part[] = []
  let part = newPart()
  let hasSounded = false
  let newest = newestBars()

  let files = 0
  let free: readonly number[] = []
  let freeOnceRead: readonly number[] | undefined
  let isWriting = false
  let isStopped = false
  let run = 0

  function letGoOf(file: number): void {
    if (freeOnceRead) freeOnceRead = freeOnceRead.concat(file)
    else free = free.concat(file)
  }
  function withoutSound({ changes, file }: Part): Part {
    if (file) letGoOf(file.number)
    return { lines: [], changes, plays: [] }
  }
  /** Lets go of what was heard anew since. What changed in between stays, as far as it still matters. */
  function tidy(): void {
    let tooMany = parts.filter(hasSound).length - mostFiles
    const all: Part[] = []
    for (const one of parts) {
      const now = hasSound(one) && (tooMany-- > 0 || !newest.isNeeded(one)) ? withoutSound(one) : one
      const last = all[all.length - 1]
      if (hasSound(now)) all.push(now)
      else if (last && !hasSound(last)) all[all.length - 1] = { ...now, changes: thinned(last.changes.concat(now.changes), all.length === 1) }
      else all.push(all.length > 0 && now === one ? now : { ...now, changes: thinned(now.changes, all.length === 0) })
    }
    parts = all
  }
  function endPart(): void {
    const { lines, changes, plays } = part
    parts = parts.concat({ lines: plays.length > 0 ? lines : [], changes: thinned(changes, false), plays })
    part = newPart()
    tidy()
    writeNext()
  }

  function writeNext(): void {
    const waiting = parts.filter((one) => hasSound(one) && !one.file)
    const [next] = waiting
    if (isWriting || isStopped || !next) return
    isWriting = true
    const mine = run
    const [number = files++] = free
    free = free.filter((file) => file !== number)
    const pieces = [beforeTheLines]
    for (const line of next.lines) pieces.push(line, comma)
    write(nameOf(number), pieces.concat([afterTheLines]), {
      isOver: () => mine !== run || isStopped,
      written: () => {
        isWriting = false
        const isStillThere = parts.indexOf(next) >= 0
        parts = parts.map((one) => (one === next ? { ...one, lines: [], file: { number, messages: one.lines.length } } : one))
        if (!isStillThere) letGoOf(number)
        writeNext()
      },
      failed: () => {
        isWriting = false
        letGoOf(number)
        // A disk that is full must not fill the memory of Max too.
        if (waiting.length > mostWaitingForADisk) parts = parts.map((one) => (one === next ? withoutSound(one) : one))
        after(triesAgainAfter, () => { if (mine === run) writeNext() })
      },
    })
  }

  function forget(): void {
    run++
    parts = []
    part = newPart()
    hasSounded = false
    newest = newestBars()
    isWriting = false
    freeOnceRead = undefined
    free = []
    for (let file = 0; file < files; file++) free = free.concat(file)
  }
  return {
    forget,
    note: (message: Sent, line: InNumbers) => {
      part.lines.push(line)
      part.letters += line.length * 4
      if (message.kind === 'measured' || message.kind === 'group measured') {
        const id = message.kind === 'measured' ? message.source : message.group
        hasSounded = hasSounded || message.sound.some((energy) => energy > 0)
        const play = newest.heard({ ...message, id })
        if (part.plays.indexOf(play) < 0) part.plays.push(play)
        part.changes.push({ kind: 'heard', key: `heard ${id} ${message.soloed.join()}`, heard: { ...message, sound: [] }, hasSounded })
      } else {
        newest.learn(message)
        if (message.kind === 'playback' && message.playing) hasSounded = false
        part.changes.push({ kind: message.kind, key: keyOf(message), lines: [line], ...about(message) })
      }
      if (part.letters > (part.plays.length > 0 ? lettersIn : lettersWithoutSound)) endPart()
    },
    /** Everything, in the order that it came. Its files stay as they are until `isRead`. */
    all: (): readonly Kept[] => {
      freeOnceRead = freeOnceRead ?? []
      const all: Kept[] = []
      const add = (lines: readonly InNumbers[]) => {
        const last = all[all.length - 1]
        if (last && 'lines' in last) all[all.length - 1] = { lines: last.lines.concat(lines) }
        else if (lines.length > 0) all.push({ lines })
      }
      for (const one of parts) {
        if (one.file) all.push({ name: nameOf(one.file.number), messages: one.file.messages })
        else if (hasSound(one)) add(one.lines)
        else for (const change of one.changes) add(linesOf(change))
      }
      add(part.lines)
      return all
    },
    isRead: () => {
      free = free.concat(freeOnceRead ?? [])
      freeOnceRead = undefined
    },
    /** Without the sound of a file that is gone: a Mac empties /tmp by itself. */
    isLost: (file: string) => {
      parts = parts.map((one) => (one.file && nameOf(one.file.number) === file ? withoutSound(one) : one))
      tidy()
    },
    report: () => `${parts.filter(({ file }) => file).length} files of ${files} hold what was heard, ${parts.filter(hasSound).reduce((sum, { plays }) => sum + plays.length, 0)} bars, ${part.letters + parts.reduce((sum, { lines, changes }) => sum + 4 * lines.concat(...changes.map((change) => ('lines' in change ? change.lines : []))).reduce((sum, line) => sum + line.length, 0), 0)} letters in memory`,
    stop: () => {
      isStopped = true
      for (let file = 0; file < files; file++) emptyFile(nameOf(file))
    },
  }
}
