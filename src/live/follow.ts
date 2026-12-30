import { askingFor } from './asking'
import { editsFor } from './edits'
import type { Sent } from './messages'
import type { LiveSet, Of } from './port'
import { tellingFor } from './telling'
import { tracksFor, type Tracks } from './tracks'
import { idsIn, numberIn } from './values'

export type Following = {
  readonly soloed: () => readonly string[]
  readonly outputs: () => Readonly<Record<string, number>>
  readonly stop: () => void
}

const millisecondsUntilSending = 50
const millisecondsBetweenClocks = 500

export function follow(live: LiveSet, send: (message: Sent) => void): Following {
  const asking = askingFor(live, sendSoon, noJobIsLeft)
  const { get, later, once, after, now } = asking
  const tracks = tracksFor(asking, sendSoon, () => edits)
  const song = { tempo: NaN, numerator: NaN, denominator: NaN, loopStart: NaN, loopLength: NaN, isPlaying: false, at: 0 }
  const edits = editsFor(asking, tracks, song, sendSoon)
  const telling = tellingFor(tracks, now, send)
  let selected: Of | undefined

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
  const readTime = () => { song.at = Math.max(0, numberIn(get('live_set', 'current_song_time'))) }
  function playingChanged(): void {
    readTime()
    if (!song.isPlaying) edits.stoppedPlaying()
  }

  let isStarted = false
  let isSendingPlanned = false
  let isOverdue = false
  function sendSoon(): void {
    if (isSendingPlanned) return
    isSendingPlanned = true
    after(millisecondsUntilSending, () => {
      isSendingPlanned = false
      if (asking.isDone()) sendChanges()
      else isOverdue = true
      telling.moves()
    })
  }
  function noJobIsLeft(): void {
    edits.doneReading()
    if (isOverdue) sendChanges()
    sendSoon()
  }
  function sendChanges(): void {
    isOverdue = false
    if (!isStarted) telling.clock()
    telling.changes(song, edits, selected)
    if (!isStarted) keepClock()
    isStarted = true
  }
  function keepClock(): void {
    after(millisecondsBetweenClocks, () => {
      telling.clock()
      keepClock()
    })
  }

  look()
  return { soloed: telling.soloed, outputs: () => outputsOf(tracks), stop: asking.stop }
}

function outputsOf(tracks: Tracks): Record<string, number> {
  const found: Record<string, number> = {}
  const all = tracks.listed()
  const names = all.map(({ name }) => name).filter((name) => name !== '')
  for (const track of all) {
    const { output, group } = track
    const shown = group !== undefined && tracks.goesOn(track) ? 'its group' : names.some((name) => output.indexOf(name) >= 0) ? 'a track' : output === '' ? 'nothing that could be read' : output
    found[shown] = (found[shown] ?? 0) + 1
  }
  return found
}
