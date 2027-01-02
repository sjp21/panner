import { askingFor } from './asking'
import { editsFor } from './edits'
import { hearingFor, nothingHeard, type Copy, type Hearing } from './hearing'
import { latenessFor } from './lateness'
import { listenersFor } from './listeners'
import type { Sent } from './messages'
import { playedFor } from './played'
import type { LiveSet, Of } from './port'
import { tellingFor } from './telling'
import { tracksFor } from './tracks'
import { idsIn, numberIn } from './values'

export type Following = {
  readonly soloed: () => readonly string[]
  /** Whether only something that Panner can't hear is soloed. Then nothing that plays counts. */
  readonly isSoloElsewhere: () => boolean
  readonly sources: () => readonly string[]
  /** How many tracks, groups and returns these inputs hear, of everything that can be heard in the song: what the page counts too. */
  readonly hears: (inputs: readonly (Of | undefined)[]) => { readonly heard: number; readonly of: number; readonly isOnASound: boolean }
  readonly isOn: () => Of | undefined
  readonly heard: () => Readonly<typeof nothingHeard>
  readonly stop: () => void
}

const millisecondsUntilSending = 50
const millisecondsBetweenClocks = 500
const millisecondsBetweenLooks = 500

export function follow(live: LiveSet, send: (message: Sent) => void, copies: () => readonly Copy[] = () => [], help: () => string = () => ''): Following {
  const asking = askingFor(live, sendSoon, noJobIsLeft)
  const { get, later, once, after, now } = asking
  const tracks = tracksFor(asking, sendSoon, () => ({
    ...edits, renamed: listeners.renamed,
    met: (track) => {
      edits.met(track)
      later(() => {
        if (!tracks.isHere(track)) return
        listeners.met(track)
        if (track.id === selected) lookAtSelected()
      })
    },
    left: (track) => {
      edits.left(track)
      listeners.left(track)
    },
  }))
  const song = { tempo: NaN, numerator: NaN, denominator: NaN, loopStart: NaN, loopLength: NaN, isLooping: false, isPlaying: false, isArrangement: true, at: 0 }
  const played = playedFor()
  const edits = editsFor(asking, tracks, song, played, sendSoon)
  const listeners = listenersFor(asking, tracks, edits.changedDevices, sendSoon)
  const telling = tellingFor(tracks, listeners.listensTo, now, send)
  const lateness = latenessFor(asking, tracks)
  let selected: Of | undefined
  let hearing: Hearing | undefined

  function look(): void {
    const { keep, keepNumber } = asking.hold()
    tracks.watchLists()
    later(() => {
      keepNumber('live_set', 'tempo', (now) => { song.tempo = now })
      keepNumber('live_set', 'signature_numerator', (now) => { song.numerator = now })
      keepNumber('live_set', 'signature_denominator', (now) => { song.denominator = now })
    })
    later(() => {
      keepNumber('live_set', 'loop_start', (now) => { song.loopStart = now })
      keepNumber('live_set', 'loop_length', (now) => { song.loopLength = now })
      keepNumber('live_set', 'loop', (now) => { song.isLooping = now === 1 })
      keepNumber('live_set', 'is_playing', (now) => { song.isPlaying = now === 1 }, () => { once('playing', playingChanged) })
      keepNumber('live_set', 'back_to_arranger', (now) => { song.isArrangement = now !== 1 })
      readTime()
    })
    tracks.look()
    later(() => {
      keep('live_set view', 'selected_track', { read: (now) => {
        selected = idsIn(now)[0]
        lookAtSelected()
        edits.select(selected)
      } })
      edits.watchClicked()
    })
  }
  const lookAtSelected = () => {
    const track = tracks.withId(selected ?? '')
    if (track) listeners.lookAtClicked(track)
  }
  const readTime = () => {
    const at = numberIn(get('live_set', 'current_song_time'))
    if (!isNaN(at)) song.at = Math.max(0, at)
  }
  let isTurnOfUndo = false
  function lookAtWhatIsNotAnnounced(): void {
    after(millisecondsBetweenLooks, () => {
      asking.lookLater(() => {
        listeners.lookAtNext()
        isTurnOfUndo = !isTurnOfUndo
        if (isTurnOfUndo) edits.lookAtUndo()
      })
      lookAtWhatIsNotAnnounced()
    })
  }
  function playingChanged(): void {
    readTime()
    listeners.lookAtAll()
    if (!song.isPlaying) edits.stoppedPlaying()
  }

  let isStarted = false
  let isSendingPlanned = false
  let mustSendAtTheNextPause = false
  function sendSoon(): void {
    if (isSendingPlanned) return
    isSendingPlanned = true
    after(millisecondsUntilSending, () => {
      isSendingPlanned = false
      if (asking.isDone()) sendChanges()
      else mustSendAtTheNextPause = true
      telling.moves()
    })
  }
  function noJobIsLeft(): void {
    edits.doneReading()
    if (mustSendAtTheNextPause) sendChanges()
    sendSoon()
  }
  function sendChanges(): void {
    mustSendAtTheNextPause = false
    if (!isStarted) telling.clock()
    telling.changes(song, edits, selected, listeners.areAllRead() && edits.areAllRead())
    if (!isStarted) {
      keepClock()
      edits.start()
      hearing = hearingFor(live, copies, { tracks, song, listed: telling.listed, soloed: telling.tellSoloed, tellListening: (inputs) => {
        telling.tellListening(inputs, sitsOn())
        telling.tellHelp(help())
      }, editOf: edits.numberOf, samplesLate: lateness.samples, noteTime: played.note, isChangedSince: telling.isChangedSince, send })
    }
    isStarted = true
  }
  function keepClock(): void {
    after(millisecondsBetweenClocks, () => {
      telling.clock()
      keepClock()
    })
  }

  /** What this copy is on, if that makes sound and no copy on another track can hear it. */
  const sitsOn = () => {
    const id = tracks.sitsOn()
    return id === undefined || copies().some(({ otherIsOn: on }) => on !== undefined && on !== id) ? undefined : id
  }

  look()
  lookAtWhatIsNotAnnounced()
  return {
    soloed: telling.soloed,
    isSoloElsewhere: telling.isSoloElsewhere,
    sources: () => telling.listed().filter(({ id, kind }) => kind === 'group' || id !== sitsOn()).map(({ id }) => id),
    hears: (inputs) => {
      const all = telling.listed()
      const hearable = all.filter((one) => one.kind !== 'group' || all.some((inside) => inside.kind !== 'group' && tracks.groupsAround(inside).indexOf(one) >= 0))
      return { heard: hearable.filter(({ id }) => inputs.indexOf(id) >= 0).length, of: hearable.length, isOnASound: hearable.some(({ id }) => id === sitsOn()) }
    },
    isOn: tracks.trackOfTool,
    heard: () => hearing?.count ?? nothingHeard,
    stop: () => {
      hearing?.stop()
      asking.stop()
    },
  }
}
