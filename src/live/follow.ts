import { askingFor } from './asking'
import { editsFor } from './edits'
import { hearingFor, type Copy, type Hearing } from './hearing'
import { latenessFor } from './lateness'
import type { Sent } from './messages'
import type { LiveSet, Of } from './port'
import { tellingFor } from './telling'
import { tracksFor } from './tracks'
import { idsIn, numberIn } from './values'

export type Following = {
  readonly soloed: () => readonly string[]
  readonly sources: () => readonly string[]
  readonly heard: () => { readonly bars: number; readonly tooLate: number; readonly liveWasBusy: number }
  readonly stop: () => void
}

const millisecondsUntilSending = 50
const millisecondsBetweenClocks = 500

export function follow(live: LiveSet, send: (message: Sent) => void, copies: () => readonly Copy[] = () => []): Following {
  const asking = askingFor(live, sendSoon, noJobIsLeft)
  const { get, later, once, after, now } = asking
  const tracks = tracksFor(asking, sendSoon, () => edits)
  const song = { tempo: NaN, numerator: NaN, denominator: NaN, loopStart: NaN, loopLength: NaN, isPlaying: false, at: 0 }
  const edits = editsFor(asking, tracks, song, sendSoon)
  const telling = tellingFor(tracks, now, send)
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
      keepNumber('live_set', 'is_playing', (now) => { song.isPlaying = now === 1 }, () => { once('playing', playingChanged) })
      readTime()
    })
    tracks.look()
    later(() => {
      keep('live_set view', 'selected_track', { read: (now) => { selected = idsIn(now)[0] } })
      edits.watchClicked()
    })
  }
  const readTime = () => {
    const at = numberIn(get('live_set', 'current_song_time'))
    if (!isNaN(at)) song.at = Math.max(0, at)
  }
  function playingChanged(): void {
    readTime()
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
    telling.changes(song, edits, selected)
    if (!isStarted) {
      keepClock()
      hearing = hearingFor(live, copies, { tracks, song, listed: telling.listed, soloed: telling.soloed, editOf: edits.numberOf, samplesTheSoundIsLate: lateness.samples, send })
    }
    isStarted = true
  }
  function keepClock(): void {
    after(millisecondsBetweenClocks, () => {
      telling.clock()
      keepClock()
    })
  }

  look()
  return {
    soloed: telling.soloed,
    sources: () => telling.listed().map(({ id }) => id),
    heard: () => hearing?.count ?? { bars: 0, tooLate: 0, liveWasBusy: 0 },
    stop: () => {
      hearing?.stop()
      asking.stop()
    },
  }
}
