import type { Listening, PlayedBar } from './listening/index'
import type { SentMeasured, SentMixer, SentMixers } from './messages'
import type { LiveSet, Of } from './port'
import { positionOverTime, timelineOf, type Timeline } from './timeline'
import type { Track, Tracks } from './tracks'

export type Copy = { readonly name: string; readonly ears: Listening; readonly inputs: readonly (Of | undefined)[] }
type Song = { readonly tempo: number; readonly numerator: number; readonly denominator: number; readonly isPlaying: boolean }
type Around = {
  readonly tracks: Tracks; readonly song: Song
  readonly listed: () => readonly Track[]; readonly soloed: () => readonly Of[]
  readonly editOf: (id: Of) => number; readonly samplesTheSoundIsLate: () => number
  readonly send: (message: SentMeasured) => void
}
type State = { readonly mixers: SentMixers; readonly edit: number }
type Piece = { readonly from: number; readonly to: number; readonly sound: readonly number[]; readonly state: State }

const lookEvery = 100
const lateStart = 0.1
const patienceWithOtherCopies = 1500
const longestTimeNotLooked = 250
const quietestThatMatters = -60
const [sameFader, samePan] = [1, 2]
const restForEachMillisecond = 0.5

const slidersIn = ({ own, groups }: SentMixers) => [own, ...groups.map(({ mixer }) => mixer)]
const isAutomated = ({ onAutomation, faderAutomation, panAutomation }: SentMixer) => [onAutomation, faderAutomation, panAutomation].indexOf('active') >= 0
const switches = ({ mixers }: State) => slidersIn(mixers).map(({ on, onAutomation }) => (onAutomation === 'active' ? 'automated' : on)).join()
const modes = ({ mixers }: State) => slidersIn(mixers).map(({ on, onAutomation, faderAutomation, panAutomation }) => [on, onAutomation, faderAutomation, panAutomation].join()).join()
const whoseGroups = ({ mixers }: State) => mixers.groups.map(({ id }) => id).join()
const areAlike = (all: readonly string[]) => all.every((one) => one === all[0])
const level = ({ faderDb }: SentMixer) => (faderDb === '-inf' ? quietestThatMatters : Math.max(quietestThatMatters, faderDb))

function isCloseTo(first: State, next: State): boolean {
  const now = slidersIn(next.mixers)
  return modes(first) === modes(next) && slidersIn(first.mixers).every((one, i) => {
    const other = now[i]
    return other !== undefined && Math.abs(level(one) - level(other)) <= sameFader && Math.abs(one.pan - other.pan) <= samePan
  })
}
function joined(pieces: readonly Piece[]): Piece[] {
  const runs: Piece[][] = []
  for (const piece of pieces) {
    const run = runs[runs.length - 1]
    if (run?.[0] && isCloseTo(run[0].state, piece.state)) run.push(piece)
    else runs.push([piece])
  }
  return runs.map((run) => run.reduce((all, piece) => ({
    from: all.from, to: piece.to, sound: all.sound.map((energy, i) => energy + (piece.sound[i] ?? 0)), state: run[Math.floor(run.length / 2)]?.state ?? all.state,
  })))
}

export type Hearing = ReturnType<typeof hearingFor>
export function hearingFor(live: LiveSet, copies: () => readonly Copy[], { tracks, song, listed, soloed, editOf, samplesTheSoundIsLate, send }: Around) {
  const position = positionOverTime()
  const songs = timelineOf<{ readonly bar: string; readonly soloed: readonly Of[] }>((one) => JSON.stringify(one))
  const states: Record<Of, Timeline<State> | undefined> = {}
  const waiting: Record<string, { readonly bar: PlayedBar; readonly since: number }[] | undefined> = {}
  const told: Record<string, { readonly ears: Listening; readonly text: string } | undefined> = {}
  const count = { bars: 0, tooLate: 0, liveWasBusy: 0 }
  const jobs: (() => void)[] = []
  let isWorking = false
  let isStopped = false
  let pass = 0
  let lastEnd = 0

  const beatsPerBar = () => (song.numerator * 4) / song.denominator
  const stateOf = (track: Track): State => ({
    mixers: { own: tracks.mixerOf(track), groups: tracks.groupsAround(track).map((group) => ({ id: group.id, mixer: tracks.mixerOf(group) })) },
    edit: editOf(track.id),
  })

  function look(): void {
    if (isStopped) return
    live.after(lookEvery, look)
    const now = live.now()
    position.note(now, { beat: Number(live.get('live_set', 'current_song_time')[0]), tempo: song.tempo, isPlaying: song.isPlaying })
    songs.note(now, { bar: `${song.tempo} ${beatsPerBar()}`, soloed: soloed() })
    const isWantedInParts: Record<Of, boolean> = {}
    for (const track of listed()) {
      const state = stateOf(track)
      const timeline = states[track.id] = states[track.id] ?? timelineOf<State>((one) => JSON.stringify(one))
      timeline.note(now, state)
      isWantedInParts[track.id] = slidersIn(state.mixers).some(isAutomated)
    }
    for (const { name, ears, inputs } of copies()) {
      const wanted = { song: { beatsPerBar: beatsPerBar(), samplesTheSoundIsLate: samplesTheSoundIsLate() }, inParts: inputs.map((id) => id !== undefined && isWantedInParts[id] === true) }
      const text = JSON.stringify(wanted)
      if (told[name]?.ears !== ears || told[name]?.text !== text) {
        ears.follow(wanted.song)
        wanted.inParts.forEach((isWanted, input) => { ears.hearInPartsFromNextBar(input, isWanted) })
      }
      told[name] = { ears, text }
      waiting[name] = (waiting[name] ?? []).concat(ears.finishedSinceLastAsked().map((bar) => ({ bar, since: now })))
    }
    matchBars(now)
    if (!isWorking) work()
  }

  function matchBars(now: number): void {
    const [first, ...others] = copies()
    if (!first) return
    for (let next = waiting[first.name]?.[0]; next; next = waiting[first.name]?.[0]) {
      const { bar, since } = next
      const tolerance = (lateStart * song.tempo) / 60
      const halfABar = (beatsPerBar() * 30_000) / song.tempo
      const isSame = (other: { readonly bar: PlayedBar; readonly since: number }) =>
        Math.abs(other.bar.fromBeat - bar.fromBeat) <= tolerance && Math.abs(other.bar.toBeat - bar.toBeat) <= tolerance && Math.abs(other.since - since) <= halfABar
      const found = others.map((copy) => ({ copy, at: (waiting[copy.name] ?? []).map(isSame).indexOf(true) }))
      if (found.some(({ at }) => at < 0) && now - since < patienceWithOtherCopies) return
      waiting[first.name]?.shift()
      const heardBy = [{ copy: first, bar }]
      for (const { copy, at } of found) {
        const own = at < 0 ? undefined : waiting[copy.name]?.splice(0, at + 1).pop()
        if (own) heardBy.push({ copy, bar: own.bar })
      }
      if (bar.startsWithJump) pass++
      book(bar, heardBy, tolerance)
    }
  }

  function book(bar: PlayedBar, heardBy: readonly { readonly copy: Copy; readonly bar: PlayedBar }[], tolerance: number): void {
    const length = beatsPerBar()
    const number = Math.round(bar.fromBeat / length) + 1
    const [from, to] = [(number - 1) * length, number * length]
    const isWhole = Math.abs(bar.fromBeat - from) <= tolerance && Math.abs(bar.toBeat - to) <= tolerance
    const end = position.whenReached(isWhole ? to : bar.toBeat, lastEnd)
    if (end === undefined) return
    lastEnd = end
    if (!isWhole) return
    const millisecondsPerBeat = 60_000 / song.tempo
    const start = end - length * millisecondsPerBeat
    const [only, ...changes] = songs.during(start, end)
    if (!only || changes.length > 0 || only.bar !== `${song.tempo} ${length}`) return
    if (position.longestTimeNotLooked(start, end) > longestTimeNotLooked) {
      count.liveWasBusy++
      return
    }
    count.bars++
    const thisPass = pass
    const whenAt = (beat: number) => start + (beat - from) * millisecondsPerBeat
    for (const { copy, bar: heard } of heardBy) {
      copy.inputs.forEach((id, input) => {
        if (id !== undefined) jobs.push(() => { tell(copy, input, heard, id, { number, from, to, whenAt, pass: thisPass, soloed: only.soloed }) })
      })
    }
  }

  function tell(copy: Copy, input: number, bar: PlayedBar, id: Of, when: { readonly number: number; readonly from: number; readonly to: number; readonly whenAt: (beat: number) => number; readonly pass: number; readonly soloed: readonly Of[] }): void {
    const track = tracks.withId(id)
    const { number, from, to, whenAt, pass, soloed } = when
    const during = states[id]?.during(whenAt(from), whenAt(to)) ?? []
    const [first] = during
    if (!track || !first || !areAlike(during.map(switches)) || !areAlike(during.map(whoseGroups))) return
    const stretches = copy.ears.heard(input, bar)
    if (stretches === 'asked too late') {
      count.tooLate++
      return
    }
    if (stretches.length === 1 && !areAlike(during.map(modes))) return
    const length = (to - from) / stretches.length
    const pieces = joined(stretches.map(({ sound }, i) => {
      const seenByTheNextLook = whenAt(from + (i + 0.5) * length) + lookEvery
      const state = states[id]?.at(seenByTheNextLook) ?? first
      return { from: from + i * length, to: from + (i + 1) * length, state, sound: state.mixers.own.on ? sound : sound.map(() => 0) }
    }))
    for (const { from, to, sound, state: { mixers } } of pieces) {
      const heard = { edit: first.edit, pass, bar: number, from, to, sound, mixers, soloed }
      send(track.kind === 'group' ? { kind: 'group measured', group: id, ...heard } : { kind: 'measured', source: id, ...heard })
    }
  }

  function work(): void {
    const job = jobs.shift()
    isWorking = job !== undefined
    if (!job || isStopped) return
    const from = live.now()
    try {
      job()
    } finally {
      live.after(Math.max(1, (live.now() - from) * restForEachMillisecond), work)
    }
  }

  look()
  return { count, stop: () => { isStopped = true } }
}
