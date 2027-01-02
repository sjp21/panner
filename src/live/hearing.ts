import type { Listening, PlayedPiece, QuartersPerPiece } from './listening/index'
import type { SentMeasured, SentMixer, SentMixers } from './messages'
import type { LiveSet, Of } from './port'
import { positionOverTime, timelineOf, type Timeline } from './timeline'
import type { Track, Tracks } from './tracks'

export type Copy = { readonly name: string; readonly ears: Listening; readonly inputs: readonly (Of | undefined)[]; /** The track it is on, if it is another copy than this one. */ readonly otherIsOn: Of | undefined }
type Song = { readonly tempo: number; readonly numerator: number; readonly denominator: number; readonly isPlaying: boolean; readonly isArrangement: boolean }
type Around = {
  readonly tracks: Tracks; readonly song: Song
  readonly listed: () => readonly Track[]; readonly soloed: () => readonly Of[] | 'elsewhere'; readonly tellListening: (inputs: readonly (Of | undefined)[]) => void
  readonly editOf: (id: Of) => number; readonly samplesLate: () => Readonly<Record<Of, number>>
  readonly noteTime: (now: number, song: { readonly beat: number; readonly tempo: number; readonly isPlaying: boolean }) => void
  readonly isChangedSince: (moment: number) => boolean
  readonly send: (message: SentMeasured) => void
}
type State = { readonly mixers: SentMixers; readonly edit: number }
type Cut = { readonly from: number; readonly to: number; readonly sound: readonly number[]; readonly state: State }

const quartersPerBar = 4
const lookEvery = 100
const lateStart = 0.1
const patienceWithOtherCopies = 1500
const longestTimeNotLooked = 250
const longestInTheQueue = 1000
/** A launch is seen at the next look, and a little after Live did it. */
const latestToldOf = 250
const quietestThatMatters = -60
const [sameFader, samePan] = [1, 2]

const slidersIn = ({ own, groups }: SentMixers) => [own, ...groups.map(({ mixer }) => mixer)]
const isAutomated = ({ onAutomation, faderAutomation, panAutomation }: SentMixer) => [onAutomation, faderAutomation, panAutomation].indexOf('active') >= 0
const isSwitchedByAutomation = ({ onAutomation }: SentMixer) => onAutomation === 'active'
const isLetThrough = (id: Of, { mixers: { own, groups } }: State, soloed: readonly Of[]) => [{ id, mixer: own }, ...groups].every((one) => one.mixer.on || soloed.indexOf(one.id) >= 0)
const switches = ({ mixers }: State) => slidersIn(mixers).map(({ on, onAutomation }) => (onAutomation === 'active' ? 'automated' : on)).join()
const modes = ({ mixers }: State) => slidersIn(mixers).map(({ on, onAutomation, faderAutomation, panAutomation }) => [on, onAutomation, faderAutomation, panAutomation].join()).join()
const whoseGroups = ({ mixers }: State) => mixers.groups.map(({ id }) => id).join()
const areAlike = (all: readonly string[]) => all.every((one) => one === all[0])
const level = ({ faderDb }: SentMixer) => (faderDb === '-inf' ? quietestThatMatters : Math.max(quietestThatMatters, faderDb))

function isCloseTo(first: State, next: State): boolean {
  const now = slidersIn(next.mixers)
  return whoseGroups(first) === whoseGroups(next) && modes(first) === modes(next) && slidersIn(first.mixers).every((one, i) => {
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

export const nothingHeard = { bars: 0, tooLate: 0, liveWasBusy: 0, leftOutToKeepUp: 0, longestPieceInQuarters: 1, soundsNotSilent: 0, workOnThem: 0, longestWork: 0, sent: 0, waitedToBeSent: 0, longestWait: 0 }
export type Hearing = ReturnType<typeof hearingFor>
export function hearingFor(live: LiveSet, copies: () => readonly Copy[], { tracks, song, listed, soloed, tellListening, editOf, samplesLate, noteTime, isChangedSince, send }: Around) {
  const position = positionOverTime()
  const songs = timelineOf<{ readonly bar: string; readonly soloed: readonly Of[] | 'elsewhere' }>((one) => JSON.stringify(one))
  const arrangement = timelineOf<boolean>(String)
  const states: Record<Of, Timeline<State> | undefined> = {}
  const waiting: Record<string, { readonly piece: PlayedPiece; readonly since: number }[] | undefined> = {}
  const lastTold: Record<Of, { readonly bar: string; readonly state: State } | undefined> = {}
  const told: Record<string, { readonly ears: Listening; readonly text: string } | undefined> = {}
  const count = { ...nothingHeard }
  const jobs: { readonly since: number; readonly work: () => void }[] = []
  let isWorking = false
  let isStopped = false
  let pass = 0
  let lastEnd = 0
  let quartersPerPiece: QuartersPerPiece = 1
  let barSoFar = { name: '', quarters: 0, wasBusy: false }

  const beatsPerBar = () => (song.numerator * 4) / song.denominator
  const stateOf = (track: Track): State => ({
    mixers: { own: tracks.mixerOf(track), groups: tracks.groupsAround(track).map((group) => ({ id: group.id, mixer: tracks.mixerOf(group) })) },
    edit: editOf(track.id),
  })

  function look(): void {
    if (isStopped) return
    live.after(lookEvery, look)
    const now = live.now()
    const time = { beat: Number(live.get('live_set', 'current_song_time')[0]), tempo: song.tempo, isPlaying: song.isPlaying }
    position.note(now, time)
    noteTime(now, time)
    songs.note(now, { bar: `${song.tempo} ${beatsPerBar()}`, soloed: soloed() })
    arrangement.note(now, song.isArrangement)
    if (!song.isPlaying) quartersPerPiece = 1
    const isWantedInParts: Record<Of, boolean> = {}
    for (const track of listed()) {
      const state = stateOf(track)
      const timeline = states[track.id] = states[track.id] ?? timelineOf<State>((one) => JSON.stringify(one))
      timeline.note(now, state)
      isWantedInParts[track.id] = slidersIn(state.mixers).some(quartersPerPiece === 1 ? isAutomated : isSwitchedByAutomation)
    }
    const late = samplesLate()
    const latestOfAll = Math.max(0, ...listed().map(({ id }) => late[id] ?? 0))
    const all = copies()
    tellListening(all.reduce<readonly (Of | undefined)[]>((heard, { inputs }) => heard.concat(inputs), []))
    for (const { name, ears, inputs } of all) {
      const ofEachInput = inputs.map((id) => (id === undefined ? 0 : late[id] ?? 0))
      const wanted = { song: { tempo: song.tempo, beatsPerBar: beatsPerBar(), quartersPerPiece, samplesLate: { ofEachInput, latestOfAll } }, inParts: inputs.map((id) => id !== undefined && isWantedInParts[id] === true) }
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
    const quarter = beatsPerBar() / quartersPerBar
    const tolerance = Math.min((lateStart * song.tempo) / 60, quarter / 4)
    const longestApart = Math.max(longestTimeNotLooked, (quarter * 30_000) / song.tempo)
    for (let next = waiting[first.name]?.[0]; next; next = waiting[first.name]?.[0]) {
      const { piece, since } = next
      const isSame = (other: PlayedPiece) => Math.abs(other.fromBeat - piece.fromBeat) <= tolerance && Math.abs(other.toBeat - piece.toBeat) <= tolerance
      const found = others.map((copy) => {
        const apart = (waiting[copy.name] ?? []).map((other) => (isSame(other.piece) ? Math.abs(other.since - since) : Infinity))
        const least = Math.min(...apart)
        return { copy, at: least <= longestApart ? apart.indexOf(least) : -1 }
      })
      if (found.some(({ at }) => at < 0) && now - since < patienceWithOtherCopies) return
      waiting[first.name]?.shift()
      const heardBy = [{ copy: first, piece }]
      for (const { copy, at } of found) {
        const own = at < 0 ? undefined : waiting[copy.name]?.splice(0, at + 1).pop()
        if (own) heardBy.push({ copy, piece: own.piece })
      }
      if (piece.startsWithJump) pass++
      book(piece, heardBy, { quarter, tolerance, now })
    }
  }

  function book(piece: PlayedPiece, heardBy: readonly { readonly copy: Copy; readonly piece: PlayedPiece }[], { quarter, tolerance, now }: { readonly quarter: number; readonly tolerance: number; readonly now: number }): void {
    const [first, end] = [Math.round(piece.fromBeat / quarter), Math.round(piece.toBeat / quarter)]
    const quarters = end - first
    const [from, to] = [first * quarter, end * quarter]
    const isWhole = quarters > 0 && Math.abs(piece.fromBeat - from) <= tolerance && Math.abs(piece.toBeat - to) <= tolerance
    const ended = position.whenReached(isWhole ? to : piece.toBeat, lastEnd)
    if (ended === undefined) return
    lastEnd = ended
    if (!isWhole) return
    const millisecondsPerBeat = 60_000 / song.tempo
    const started = ended - (to - from) * millisecondsPerBeat
    const [only, ...changes] = songs.during(started, ended)
    const soloed = only?.soloed ?? 'elsewhere'
    const isSteady = only !== undefined && soloed !== 'elsewhere' && changes.length === 0 && only.bar === `${song.tempo} ${beatsPerBar()}`
    const wasBusy = position.longestTimeNotLooked(started, ended) > longestTimeNotLooked
    const isTooMuch = isSteady && !wasBusy && jobs[0] !== undefined && now - jobs[0].since >= Math.min(longestInTheQueue, beatsPerBar() * millisecondsPerBeat)
    if (isTooMuch) {
      count.leftOutToKeepUp++
      quartersPerPiece = quarters === 1 ? 2 : 4
    }
    const isAnythingConnected = heardBy.some(({ copy }) => copy.inputs.some((id) => id !== undefined))
    const withSessionClips = arrangement.during(started, ended + latestToldOf).indexOf(false) >= 0
    countBars(first, quarters, isSteady && !isTooMuch && isAnythingConnected && !withSessionClips ? quarters : 0, wasBusy)
    if (!isSteady || wasBusy || isTooMuch) return
    count.longestPieceInQuarters = Math.max(count.longestPieceInQuarters, quarters)
    const whenAt = (beat: number) => started + (beat - from) * millisecondsPerBeat
    const when = { bar: Math.floor(first / quartersPerBar) + 1, from, to, whenAt, pass, soloed, withSessionClips }
    for (const { copy, piece } of heardBy) {
      copy.inputs.forEach((id, input) => { if (id !== undefined) jobs.push({ since: now, work: () => { tell(copy, input, piece, id, when) } }) })
    }
  }

  function countBars(first: number, quarters: number, quartersHeard: number, wasBusy: boolean): void {
    const name = `${pass} ${Math.floor(first / quartersPerBar)} ${beatsPerBar()}`
    if (first % quartersPerBar === 0 || barSoFar.name !== name) barSoFar = { name, quarters: 0, wasBusy: false }
    barSoFar.quarters += quartersHeard
    if (wasBusy) barSoFar.wasBusy = true
    if ((first + quarters) % quartersPerBar > 0 || barSoFar.quarters < quartersPerBar) return
    if (barSoFar.wasBusy) count.liveWasBusy++
    else count.bars++
  }

  function tell(copy: Copy, input: number, piece: PlayedPiece, id: Of, when: { readonly bar: number; readonly from: number; readonly to: number; readonly whenAt: (beat: number) => number; readonly pass: number; readonly soloed: readonly Of[]; readonly withSessionClips: boolean }): void {
    const track = tracks.withId(id)
    const { bar, from, to, whenAt, pass, soloed, withSessionClips } = when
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
      return { from: from + i * length, to: from + (i + 1) * length, state, sound: isLetThrough(id, state, soloed) ? sound : sound.map(() => 0) }
    }))
    const waited = Math.round(live.now() - whenAt(to))
    count.sent++
    count.waitedToBeSent += waited
    count.longestWait = Math.max(count.longestWait, waited)
    for (const { from, to, sound, state: { mixers } } of cuts) {
      const heard = { edit: first.edit, pass, bar, from, to, sound, mixers, soloed, beganBeforeChange: isChangedSince(whenAt(when.from)), ...(withSessionClips && { withSessionClips }) }
      send(track.kind === 'group' ? { kind: 'group measured', group: id, ...heard } : { kind: 'measured', source: id, ...heard })
    }
  }

  function work(): void {
    const job = jobs.shift()
    isWorking = job !== undefined
    if (!job || isStopped) return
    const from = live.now()
    try {
      job.work()
    } finally {
      const took = live.now() - from
      count.workOnThem += took
      count.longestWork = Math.max(count.longestWork, took)
      live.after(0, work)
    }
  }

  look()
  return { count, stop: () => { isStopped = true } }
}
