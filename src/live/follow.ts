// Looks at the whole set once, then follows it: HANDOFF.md, "Step 1 of `live`".
import { askingFor } from './asking'
import { editsFor } from './edits'
import type { Sent } from './messages'
import type { LiveSet, Of } from './port'
import { tellingFor } from './telling'
import { tracksFor, type Tracks } from './tracks'
import { idsIn, numberIn } from './values'

export type Following = {
  /** Every track, return and group in the list whose solo is on. */
  readonly soloed: () => readonly string[]
  /** Where tracks send their sound, and how many do. A name that holds the name of a track reads "a track". For the test device. */
  readonly outputs: () => Readonly<Record<string, number>>
  /** Stops watching everything, for when the device is taken out. */
  readonly stop: () => void
}

// Both in milliseconds.
const sendEvery = 50
const clockEvery = 500

/** Everything it finds goes to `send`, laid out as in INTERFACE.md, "Messages for now". */
export function follow(live: LiveSet, send: (message: Sent) => void): Following {
  const asking = askingFor(live, sendSoon, jobsDone)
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

  // ---- When it is sent ----

  let isStarted = false
  let isPlanned = false
  let isLate = false
  /** Something is different, so it is sent soon, together with whatever else changes until then. */
  function sendSoon(): void {
    if (isPlanned) return
    isPlanned = true
    after(sendEvery, () => {
      isPlanned = false
      // While something is being read, the parts may not fit together. Sliders that moved always do.
      if (asking.isDone()) sendChanges()
      else isLate = true
      telling.moves()
    })
  }
  function jobsDone(): void {
    edits.doneReading()
    // Work can follow on work without end, as during a drag. So this does not wait for a quiet moment.
    if (isLate) sendChanges()
    // The level of a fader may only be known now.
    sendSoon()
  }
  function sendChanges(): void {
    isLate = false
    if (!isStarted) telling.clock()
    telling.changes(song, edits, selected)
    if (!isStarted) keepClock()
    isStarted = true
  }
  function keepClock(): void {
    after(clockEvery, () => {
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
