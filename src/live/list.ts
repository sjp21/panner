import { follow } from './follow'
import type { Copy } from './hearing'
import type { InNumbers } from './in-numbers'
import type { Sent, SentMixer, SentSource } from './messages'
import { playthroughRecorder } from './playthrough'
import type { LiveSet } from './port'

type Who = { readonly name: string; readonly withoutName: string }
type Line = { readonly at: number; readonly who: Who | undefined; readonly what: string; readonly replaces: string | undefined }

const linesOnScreen = 16
const linesKept = 1000
const sameMoveWithin = 1000
const unknown: Who = { name: 'something unknown', withoutName: 'something unknown' }

const tenth = (n: number) => n.toFixed(1)
function panText(pan: number): string {
  const rounded = Math.round(Math.abs(pan))
  return rounded === 0 ? 'C' : `${rounded}${pan < 0 ? 'L' : 'R'}`
}
const faderText = (db: number | '-inf') => (db === '-inf' ? '-inf dB' : `${tenth(db)} dB`)
const handText = (automation: string) => (automation === 'none' ? '' : automation === 'active' ? ' (automated)' : ' (automation held by hand)')

function barsText(bars: readonly number[] | 'all'): string {
  if (bars === 'all') return 'all bars'
  const runs: string[] = []
  let from = 0
  bars.forEach((bar, i) => {
    if (bars[i + 1] === bar + 1) return
    const first = bars[from] ?? bar
    runs.push(first === bar ? `${bar}` : `${first} to ${bar}`)
    from = i + 1
  })
  return `${bars.length === 1 ? 'bar' : 'bars'} ${runs.join(', ')}`
}

export type List = ReturnType<typeof listFor>
export function listFor(live: LiveSet, copies?: () => readonly Copy[], toWindow: (message: Sent, line: InNumbers) => void = () => undefined) {
  const startedAt = live.now()
  const playthrough = playthroughRecorder((id) => withoutNameOf(id))
  const following = follow(live, (message) => {
    receive(message)
    toWindow(message, playthrough.note(message))
  }, copies)
  let now = startedAt
  let isReady = false
  let firstLook = 0
  let sources: readonly SentSource[] = []
  let who: Record<string, Who | undefined> = {}
  let counts = 'Nothing yet'
  let beatsPerBar = 4
  let [song, playing, selected] = ['', 'Stopped', 'none']
  let loop = { from: 0, to: 0 }
  let soloed: readonly string[] = []
  const mixers: Record<string, SentMixer | undefined> = {}
  const lines: Line[] = []

  let automated = 0

  function add(id: string | undefined, what: string, sameMove?: string): void {
    const replaces = sameMove === undefined ? undefined : `${id} ${sameMove}`
    for (let i = lines.length - 1; replaces !== undefined && i >= 0 && now - (lines[i]?.at ?? 0) < sameMoveWithin; i--) {
      if (lines[i]?.replaces !== replaces) continue
      lines.splice(i, 1)
      break
    }
    lines.push({ at: now, who: id === undefined ? undefined : who[id] ?? unknown, what, replaces })
    if (lines.length > linesKept) lines.shift()
  }
  const barAt = (beat: number) => String(Math.round((beat / beatsPerBar) * 100) / 100 + 1)
  const loopText = () => `Loop from bar ${barAt(loop.from)} to bar ${barAt(loop.to)}`

  function sourcesAre(list: readonly SentSource[], groups: readonly { readonly id: string; readonly label: string }[]): void {
    const before = who
    who = {}
    const number = { track: 0, return: 0 }
    for (const { id, label, kind } of list) who[id] = { name: label, withoutName: `${kind} ${++number[kind]}` }
    groups.forEach(({ id, label }, i) => { who[id] = { name: label, withoutName: `group ${i + 1}` } })
    counts = `${number.track} tracks, ${groups.length} groups, ${number.return} returns`
    if (!isReady) firstLook = live.now() - startedAt
    else {
      for (const id of Object.keys(who)) if (!before[id]) add(id, 'is new', 'here')
      for (const id of Object.keys(before)) {
        const was = before[id]
        if (was && !who[id]) lines.push({ at: now, who: was, what: 'is gone', replaces: undefined })
      }
      for (const one of list) {
        const old = sources.filter(({ id }) => id === one.id)[0]
        if (!old) continue
        if (old.groups.join() !== one.groups.join()) add(one.id, one.groups.length > 0 ? `now in ${withoutNameOf(one.groups[0])}` : 'now in no group', 'group')
        if (old.feeds.join() !== one.feeds.join()) add(one.id, `now feeds ${one.feeds.length} returns`, 'feeds')
        if (old.drawable !== one.drawable) add(one.id, one.drawable === 'yes' ? 'can be shown' : `cannot be shown: ${one.drawable}`, 'drawable')
      }
    }
    sources = list
    if (!who[selected]) selected = 'none'
  }
  const withoutNameOf = (id = '') => (who[id] ?? unknown).withoutName

  function moved(id: string, mixer: SentMixer): void {
    const old = mixers[id]
    mixers[id] = mixer
    if (!old || !isReady) return
    const tell = (sameMove: 'pan' | 'fader' | undefined, isDifferent: boolean, before: string, now: string, what: string) => {
      if (isDifferent && before === 'active' && now === 'active') automated++
      else if (isDifferent || before !== now) add(id, `${what}${handText(now)}`, sameMove)
    }
    tell('pan', old.pan !== mixer.pan, old.panAutomation, mixer.panAutomation, `pan ${panText(mixer.pan)}`)
    tell('fader', old.faderDb !== mixer.faderDb, old.faderAutomation, mixer.faderAutomation, `fader ${faderText(mixer.faderDb)}`)
    tell(undefined, old.on !== mixer.on, old.onAutomation, mixer.onAutomation, mixer.on ? 'on' : 'off')
  }

  function selectedLines(): string[] {
    const mixer = mixers[selected]
    const name = who[selected]?.name
    if (name === undefined || !mixer) return ['Selected: nothing yet', '', '']
    const source = sources.filter(({ id }) => id === selected)[0]
    const names = (ids: readonly string[]) => ids.map((id) => who[id]?.name).join(', ') || 'none'
    return [
      `Selected: ${name}`,
      `Pan ${panText(mixer.pan)}${handText(mixer.panAutomation)}   Fader ${faderText(mixer.faderDb)}${handText(mixer.faderAutomation)}   ${mixer.on ? 'On' : 'Off'}${handText(mixer.onAutomation)}   ${soloed.indexOf(selected) >= 0 ? 'Soloed' : 'Not soloed'}`,
      source ? `Sends to: ${names(source.feeds)}   In group: ${names(source.groups)}${source.drawable === 'yes' ? '' : `   Cannot be shown: ${source.drawable}`}` : 'A group',
    ]
  }
  function notShown(): string {
    const why = (['split pan', 'goes to another track'] as const).map((reason) => ({ reason, times: sources.filter(({ drawable }) => drawable === reason).length })).filter(({ times }) => times > 0)
    return `Cannot be shown: ${why.reduce((sum, { times }) => sum + times, 0)}${why.length > 0 ? ` (${why.map(({ reason, times }) => `${reason} ${times}`).join(', ')})` : ''}`
  }
  const text = ({ at, who, what }: Line, name: 'name' | 'withoutName') => `${tenth((at - startedAt) / 1000)} s   ${who ? `${who[name]}: ` : ''}${what}`

  function receive(message: Sent): void {
    switch (message.kind) {
      case 'clock':
        now = message.now
        return
      case 'song':
        beatsPerBar = message.beatsPerBar
        song = `Song ends at bar ${barAt(message.end)}, ${tenth(message.tempo)} BPM, ${message.beatsPerBar} beats in a bar`
        if (isReady) add(undefined, song, 'song')
        return
      case 'loop brace':
        loop = message
        if (isReady) add(undefined, loopText(), 'loop')
        return
      case 'sources':
        sourcesAre(message.list, message.groups)
        return
      case 'mixer moved':
        moved(message.of, message.mixer)
        return
      case 'send changed':
        if (message.automation === 'active') automated++
        else if (isReady) add(message.from, `send to ${withoutNameOf(message.to)} changed${handText(message.automation)}`, `send ${message.to}`)
        return
      case 'edited':
        add(message.source, `edited, ${barsText(message.bars)}`, 'edited')
        return
      case 'measured':
      case 'group measured':
        return
      case 'selected':
        selected = message.source
        return
      case 'playback':
        playing = message.playing ? 'Playing' : 'Stopped'
        if (isReady) add(undefined, `${playing} at bar ${barAt(message.at)}`, 'playing')
        isReady = true
    }
  }
  function lookAtSolo(): void {
    const ids = following.soloed()
    now = Math.max(now, live.now())
    for (const id of ids) if (soloed.indexOf(id) < 0) add(id, 'soloed')
    for (const id of soloed) if (ids.indexOf(id) < 0 && who[id]) add(id, 'no longer soloed')
    soloed = ids
  }

  return {
    stop: following.stop,
    firstLook: () => firstLook,
    isPlaying: () => playing === 'Playing',
    sources: () => (isReady ? following.sources() : undefined),
    heard: following.heard,
    playthrough: playthrough.lines,
    screen: () => {
      lookAtSolo()
      if (!isReady) return ['Looking at your set. This can take several seconds.']
      const last = lines.slice(-linesOnScreen).reverse().map((line) => text(line, 'name'))
      return [`${counts}. ${playing}. Moves by automation: ${automated}`, song, loopText(), '', ...selectedLines(), '', 'What changed, newest first:', ...last]
    },
    report: () => [counts, song, loopText(), `Moves by automation: ${automated}`, notShown(), '', ...lines.map((line) => text(line, 'withoutName'))],
  }
}
