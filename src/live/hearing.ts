import type { Listening, PlayedPiece } from './listening/index'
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
type Cut = { readonly from: number; readonly to: number; readonly sound: readonly number[]; readonly state: State }

const piecesPerBar = 4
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
function joined(cuts: readonly Cut[]): Cut[] {
  const all: Cut[] = []
  for (const cut of cuts) {
    const last = all[all.length - 1]
    if (last?.state !== cut.state) all.push(cut)
    else all[all.length - 1] = { ...last, to: cut.to, sound: last.sound.map((energy, i) => energy + (cut.sound[i] ?? 0)) }
  }
  return all
}

export const nothingHeard = { bars: 0, tooLate: 0, liveWasBusy: 0, soundsNotSilent: 0, workOnThem: 0, longestWork: 0, sent: 0, waitedToBeSent: 0, longestWait: 0 }
export type Hearing = ReturnType<typeof hearingFor>
export function hearingFor(live: LiveSet, copies: () => readonly Copy[], { tracks, song, listed, soloed, editOf, samplesTheSoundIsLate, send }: Around) {
  const position = positionOverTime()
  const songs = timelineOf<{ readonly bar: string; readonly soloed: readonly Of[] }>((one) => JSON.stringify(one))
  const states: Record<Of, Timeline<State> | undefined> = {}
  const waiting: Record<string, { readonly piece: PlayedPiece; readonly since: number }[] | undefined> = {}
  const lastTold: Record<Of, { readonly bar: string; readonly state: State } | undefined> = {}
  const told: Record<string, { readonly ears: Listening; readonly text: string } | undefined> = {}
  const count = { ...nothingHeard }
  const jobs: (() => void)[] = []
  let isWorking = false
  let isStopped = false
  let pass = 0
  let lastEnd = 0
  let barSoFar = { pass: 0, pieces: 0, wasBusy: false }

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
        wanted.inParts.forEach((isWanted, input) => { ears.hearInPartsFromNextPiece(input, isWanted) })
      }
      told[name] = { ears, text }
      waiting[name] = (waiting[name] ?? []).concat(ears.finishedSinceLastAsked().map((piece) => ({ piece, since: now })))
    }
    matchPieces(now)
    if (!isWorking) work()
  }

  function matchPieces(now: number): void {
    const [first, ...others] = copies()
    if (!first) return
    const length = beatsPerBar() / piecesPerBar
    const tolerance = Math.min((lateStart * song.tempo) / 60, length / 4)
    const halfAPiece = (length * 30_000) / song.tempo
    for (let next = waiting[first.name]?.[0]; next; next = waiting[first.name]?.[0]) {
      const { piece, since } = next
      const isSame = (other: { readonly piece: PlayedPiece; readonly since: number }) =>
        Math.abs(other.piece.fromBeat - piece.fromBeat) <= tolerance && Math.abs(other.piece.toBeat - piece.toBeat) <= tolerance && Math.abs(other.since - since) <= halfAPiece
      const found = others.map((copy) => ({ copy, at: (waiting[copy.name] ?? []).map(isSame).indexOf(true) }))
      if (found.some(({ at }) => at < 0) && now - since < patienceWithOtherCopies) return
      waiting[first.name]?.shift()
      const heardBy = [{ copy: first, piece }]
      for (const { copy, at } of found) {
        const own = at < 0 ? undefined : waiting[copy.name]?.splice(0, at + 1).pop()
        if (own) heardBy.push({ copy, piece: own.piece })
      }
      if (piece.startsWithJump) pass++
      book(piece, heardBy, length, tolerance)
    }
  }

  function book(piece: PlayedPiece, heardBy: readonly { readonly copy: Copy; readonly piece: PlayedPiece }[], length: number, tolerance: number): void {
    const place = Math.round(piece.fromBeat / length)
    const bar = Math.floor(place / piecesPerBar) + 1
    const [from, to] = [place * length, (place + 1) * length]
    const isWhole = Math.abs(piece.fromBeat - from) <= tolerance && Math.abs(piece.toBeat - to) <= tolerance
    const end = position.whenReached(isWhole ? to : piece.toBeat, lastEnd)
    if (end === undefined) return
    lastEnd = end
    if (!isWhole) return
    const millisecondsPerBeat = 60_000 / song.tempo
    const start = end - length * millisecondsPerBeat
    const [only, ...changes] = songs.during(start, end)
    const isSteady = only !== undefined && changes.length === 0 && only.bar === `${song.tempo} ${beatsPerBar()}`
    const wasBusy = position.longestTimeNotLooked(start, end) > longestTimeNotLooked
    countBars(place, isSteady, wasBusy)
    if (!isSteady || wasBusy) return
    const whenAt = (beat: number) => start + (beat - from) * millisecondsPerBeat
    const when = { bar, from, to, whenAt, pass, soloed: only.soloed }
    for (const { copy, piece } of heardBy) {
      copy.inputs.forEach((id, input) => { if (id !== undefined) jobs.push(() => { tell(copy, input, piece, id, when) }) })
    }
  }

  function countBars(place: number, isSteady: boolean, wasBusy: boolean): void {
    if (place % piecesPerBar === 0) barSoFar = { pass, pieces: 0, wasBusy: false }
    if (barSoFar.pass !== pass) return
    if (isSteady) barSoFar.pieces++
    if (wasBusy) barSoFar.wasBusy = true
    if (place % piecesPerBar < piecesPerBar - 1 || barSoFar.pieces < piecesPerBar) return
    if (barSoFar.wasBusy) count.liveWasBusy++
    else count.bars++
  }

  function tell(copy: Copy, input: number, piece: PlayedPiece, id: Of, when: { readonly bar: number; readonly from: number; readonly to: number; readonly whenAt: (beat: number) => number; readonly pass: number; readonly soloed: readonly Of[] }): void {
    const track = tracks.withId(id)
    const { bar, from, to, whenAt, pass, soloed } = when
    const during = states[id]?.during(whenAt(from), whenAt(to)) ?? []
    const [first] = during
    if (!track || !first || !areAlike(during.map(switches)) || !areAlike(during.map(whoseGroups))) return
    const stretches = copy.ears.heard(input, piece)
    if (stretches === 'asked too late') {
      count.tooLate++
      return
    }
    if (stretches.length === 1 && !areAlike(during.map(modes))) return
    count.soundsNotSilent += stretches.filter(({ sound }) => sound.some((energy) => energy > 0)).length
    const thisBar = `${pass} ${bar}`
    const length = (to - from) / stretches.length
    const cuts = joined(stretches.map(({ sound }, i) => {
      const seenByTheNextLook = whenAt(from + (i + 0.5) * length) + lookEvery
      const now = states[id]?.at(seenByTheNextLook) ?? first
      const before = lastTold[id]
      const state = before?.bar === thisBar && isCloseTo(before.state, now) ? before.state : now
      lastTold[id] = { bar: thisBar, state }
      return { from: from + i * length, to: from + (i + 1) * length, state, sound: state.mixers.own.on ? sound : sound.map(() => 0) }
    }))
    const waited = Math.round(live.now() - whenAt(to))
    count.sent++
    count.waitedToBeSent += waited
    count.longestWait = Math.max(count.longestWait, waited)
    for (const { from, to, sound, state: { mixers } } of cuts) {
      const heard = { edit: first.edit, pass, bar, from, to, sound, mixers, soloed }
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
      const took = live.now() - from
      count.workOnThem += took
      count.longestWork = Math.max(count.longestWork, took)
      live.after(Math.max(1, took * restForEachMillisecond), work)
    }
  }

  look()
  return { count, stop: () => { isStopped = true } }
}
