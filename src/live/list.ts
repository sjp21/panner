// What the test device shows: what the tool knows of the set, as plain lines of text, to hold next to Live.
import type { Sent, SentMixer, SentSource } from './messages'

/** `name` is for the screen only. `place` says the same without it, for the report. */
type Who = { readonly name: string; readonly place: string }
type Line = { readonly at: number; readonly who: Who | undefined; readonly what: string; readonly about: string }

const seen = 16
const kept = 1000

const tenth = (n: number) => n.toFixed(1)
/** As Live shows it, rounded to a whole number. */
function panText(pan: number): string {
  const shown = Math.round(Math.abs(pan))
  return shown === 0 ? 'C' : `${shown}${pan < 0 ? 'L' : 'R'}`
}
const faderText = (db: number | '-inf') => (db === '-inf' ? '-inf dB' : `${tenth(db)} dB`)
const handText = (automation: string) => (automation === 'none' ? '' : automation === 'active' ? ' (automated)' : ' (automation held by hand)')

/** 29, 30, 31, 36 reads as "bars 29 to 31, 36". */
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

export type List = {
  readonly receive: (message: Sent) => void
  /** Solo is not in any message, because core only needs it with the sound. */
  readonly solo: (now: number, ids: readonly string[]) => void
  readonly screen: () => readonly string[]
  /** Holds no names. */
  readonly report: () => readonly string[]
}

export function listFor(startedAt: number): List {
  let now = startedAt
  let isReady = false
  let sources: readonly SentSource[] = []
  let who: Record<string, Who | undefined> = {}
  let counts = 'Nothing yet'
  let beatsPerBar = 4
  let [song, loop, playing, selected] = ['', '', 'Stopped', 'none']
  let soloed: readonly string[] = []
  const mixers: Record<string, SentMixer | undefined> = {}
  const lines: Line[] = []

  /** How often automation moved each slider. Those moves would push everything else off the list. */
  let automated = 0

  /** What is moved bit by bit stays one line. `about` is left empty for a switch: each time counts. */
  function add(id: string | undefined, about: string, what: string): void {
    const line = { at: now, who: id === undefined ? undefined : who[id] ?? { name: 'something unknown', place: 'something unknown' }, what, about: `${id} ${about}` }
    for (let i = lines.length - 1; about !== '' && i >= 0 && now - (lines[i]?.at ?? 0) < 1000; i--) {
      if (lines[i]?.about !== line.about) continue
      lines.splice(i, 1)
      break
    }
    lines.push(line)
    if (lines.length > kept) lines.shift()
  }
  const barAt = (beat: number) => String(Math.round((beat / beatsPerBar) * 100) / 100 + 1)

  function sourcesAre(list: readonly SentSource[], groups: readonly { readonly id: string; readonly label: string }[]): void {
    const before = who
    who = {}
    const number = { track: 0, return: 0 }
    for (const { id, label, kind } of list) who[id] = { name: label, place: `${kind} ${++number[kind]}` }
    groups.forEach(({ id, label }, i) => { who[id] = { name: label, place: `group ${i + 1}` } })
    counts = `${number.track} tracks, ${groups.length} groups, ${number.return} returns`
    if (isReady) {
      for (const id of Object.keys(who)) if (!before[id]) add(id, 'here', 'is new')
      for (const id of Object.keys(before)) {
        const was = before[id]
        if (was && !who[id]) lines.push({ at: now, who: was, what: 'is gone', about: '' })
      }
      for (const one of list) {
        const old = sources.filter(({ id }) => id === one.id)[0]
        if (!old) continue
        if (old.groups.join() !== one.groups.join()) add(one.id, 'group', one.groups.length > 0 ? `now in ${placeOf(one.groups[0])}` : 'now in no group')
        if (old.feeds.join() !== one.feeds.join()) add(one.id, 'feeds', `now feeds ${one.feeds.length} returns`)
        if (old.drawable !== one.drawable) add(one.id, 'drawable', one.drawable === 'yes' ? 'can be shown' : `cannot be shown: ${one.drawable}`)
      }
    }
    sources = list
  }
  const placeOf = (id: string | undefined) => (id === undefined ? undefined : who[id]?.place) ?? 'something unknown'

  function moved(id: string, mixer: SentMixer): void {
    const old = mixers[id]
    mixers[id] = mixer
    if (!old || !isReady) return
    const tell = (about: 'pan' | 'fader' | '', isDifferent: boolean, before: string, now: string, what: string) => {
      if (isDifferent && before === 'active' && now === 'active') automated++
      else if (isDifferent || before !== now) add(id, about, `${what}${handText(now)}`)
    }
    tell('pan', old.pan !== mixer.pan, old.panAutomation, mixer.panAutomation, `pan ${panText(mixer.pan)}`)
    tell('fader', old.faderDb !== mixer.faderDb, old.faderAutomation, mixer.faderAutomation, `fader ${faderText(mixer.faderDb)}`)
    tell('', old.on !== mixer.on, old.onAutomation, mixer.onAutomation, mixer.on ? 'on' : 'off')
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
  const text = ({ at, who, what }: Line, name: 'name' | 'place') => `${tenth((at - startedAt) / 1000)} s   ${who ? `${who[name]}: ` : ''}${what}`

  return {
    receive: (message) => {
      switch (message.kind) {
        case 'clock':
          now = message.now
          return
        case 'song':
          beatsPerBar = message.beatsPerBar
          song = `Song ends at bar ${barAt(message.end)}, ${tenth(message.tempo)} BPM, ${message.beatsPerBar} beats in a bar`
          if (isReady) add(undefined, 'song', song)
          return
        case 'loop brace':
          loop = `Loop from bar ${barAt(message.from)} to bar ${barAt(message.to)}`
          if (isReady) add(undefined, 'loop', loop)
          return
        case 'sources':
          sourcesAre(message.list, message.groups)
          return
        case 'mixer moved':
          moved(message.of, message.mixer)
          return
        case 'send changed':
          if (message.automation === 'active') automated++
          else if (isReady) add(message.from, `send ${message.to}`, `send to ${placeOf(message.to)} changed${handText(message.automation)}`)
          return
        case 'edited':
          add(message.source, 'edited', `edited, ${barsText(message.bars)}`)
          return
        case 'selected':
          selected = message.source
          return
        case 'playback':
          playing = message.playing ? 'Playing' : 'Stopped'
          if (isReady) add(undefined, 'playing', `${playing} at bar ${barAt(message.at)}`)
          // It is the last one of the first look.
          isReady = true
      }
    },
    solo: (at, ids) => {
      now = Math.max(now, at)
      for (const id of ids) if (soloed.indexOf(id) < 0) add(id, '', 'soloed')
      for (const id of soloed) if (ids.indexOf(id) < 0 && who[id]) add(id, '', 'no longer soloed')
      soloed = ids
    },
    screen: () => {
      if (!isReady) return ['Looking at your set. This can take several seconds.']
      const last = lines.slice(-seen).reverse().map((line) => text(line, 'name'))
      return [`${counts}. ${playing}. Moves by automation: ${automated}`, song, loop, '', ...selectedLines(), '', 'What changed, newest first:', ...last]
    },
    report: () => [counts, song, loop, `Moves by automation: ${automated}`, notShown(), '', ...lines.map((line) => text(line, 'place'))],
  }
}
