// What counts as an edit, and in which bars: HANDOFF.md. Live has no word for one. It says that the clips of a track changed, not
// always about the right track, and not which clip.
import type { Asking } from './asking'
import { clickedFor } from './clicked'
import { barsOf, movedEdges, type Stretch } from './clips'
import type { Of } from './port'
import type { Track, Tracks } from './tracks'
import { idsIn, numberIn } from './values'

/** Live may announce clips many times a second during a drag. The rest of the time is Live's own. */
const clipsWait = 150
/** How long Live gets to finish a recording once playing stops. A guess. */
const recordingWait = 100

export type Edits = ReturnType<typeof editsFor>
export function editsFor(asking: Asking, tracks: Tracks, song: { readonly tempo: number; readonly isPlaying: boolean }, changed: () => void) {
  const { get, later, after, now } = asking
  const clicked = clickedFor(asking, tracks, song, add)
  /** What was edited since this was last asked, by track. */
  let stretches: Record<Of, Stretch[] | undefined> = {}
  let whole: Record<Of, boolean> = {}
  const numbers: Record<Of, number | undefined> = {}
  /** Clips that appeared while playing, so they may be growing: by clip, the track. */
  let growing: Record<Of, Of> = {}

  function add(track: Of, more: readonly Stretch[]): void {
    if (more.length === 0) return
    stretches[track] = (stretches[track] ?? []).concat(more)
    changed()
  }

  // ---- Where each clip is ----

  function readPlace(track: Track, clip: Of, found: (at: Stretch) => void): void {
    later(() => {
      const at = { from: numberIn(get(clip, 'start_time')), to: numberIn(get(clip, 'end_time')) }
      if (isNaN(at.from) || isNaN(at.to) || !tracks.isHere(track) || !(clip in track.clips)) return
      found(at)
      clicked.found(clip)
    })
  }
  function readPlaceAgain(track: Track, clip: Of): void {
    readPlace(track, clip, (at) => {
      const was = track.clips[clip]
      if (clicked.is(clip)) clicked.readAgain()
      else if (was) {
        track.clips[clip] = at
        add(track.id, movedEdges(was, at))
      }
    })
  }
  function readClips(track: Track, isNew: boolean): void {
    const now = idsIn(get(track.id, 'arrangement_clips'))
    for (const clip of Object.keys(track.clips)) {
      if (now.indexOf(clip) >= 0) continue
      const was = track.clips[clip]
      delete track.clips[clip]
      if (was) add(track.id, [was])
      clicked.lost(clip)
    }
    for (const clip of now) {
      if (clip in track.clips) continue
      track.clips[clip] = undefined
      readPlace(track, clip, (at) => {
        track.clips[clip] = at
        if (isNew) return
        add(track.id, [at])
        if (song.isPlaying) growing[clip] = track.id
      })
    }
  }

  // ---- When clips are read again ----

  /** Tracks whose clips were announced since they were last read. Something may have happened to any clip on them. */
  let told: Record<Of, boolean> = {}
  let state: 'quiet' | 'waiting' | 'reading' = 'quiet'
  let readFrom = 0
  let readNext = 0
  function readAllSoon(): void {
    state = 'waiting'
    after(Math.max(0, readNext - now()), () => { later(readAll) })
  }
  /** Of all tracks, because Live may say nothing about the one that lost a clip. */
  function readAll(): void {
    const isTold = told
    told = {}
    state = 'reading'
    readFrom = now()
    for (const track of tracks.ofSong()) {
      if (track.kind === 'track') later(() => {
        if (!tracks.isHere(track)) return
        const before = Object.keys(track.clips)
        readClips(track, false)
        if (isTold[track.id]) for (const clip of before) if (track.clips[clip]) readPlaceAgain(track, clip)
      })
    }
  }
  function doneReading(): void {
    if (state !== 'reading') return
    state = 'quiet'
    // At least twice as long as it took, so that Live gets most of the time.
    readNext = now() + Math.max(clipsWait, 2 * (now() - readFrom))
    if (Object.keys(told).length > 0) readAllSoon()
  }
  function readGrown(): void {
    for (const clip of Object.keys(growing)) {
      const track = tracks.withId(growing[clip] ?? '')
      if (track) readPlaceAgain(track, clip)
    }
    growing = {}
  }

  return {
    doneReading, watchClicked: clicked.watchWhich, left: clicked.leftTrack, changedGroup: clicked.changedGroup,
    met: (track: Track) => {
      const announced = () => {
        told[track.id] = true
        if (state === 'quiet') readAllSoon()
      }
      track.hold.keep(track.id, 'arrangement_clips', { changed: announced, repeated: announced })
      readClips(track, true)
    },
    /** A device on it changed, which can be heard in every bar. */
    changedDevices: ({ id }: Track) => { whole[id] = true },
    /** Live does not say again how long a recording became. */
    stoppedPlaying: () => { after(recordingWait, readGrown) },
    /** Where the last clip ends. */
    end: () => tracks.ofSong().reduce((end, { clips }) => Object.keys(clips).reduce((end, clip) => Math.max(end, clips[clip]?.to ?? 0), end), 0),
    /** The bars that were edited since this was last asked, and the number of that edit. */
    take: (ids: readonly Of[], beatsPerBar: number) => {
      const found = ids.map((id) => ({ source: id, bars: whole[id] ? 'all' as const : barsOf(stretches[id] ?? [], beatsPerBar) })).filter(({ bars }) => bars.length > 0)
      stretches = {}
      whole = {}
      return found.map(({ source, bars }) => {
        const edit = numbers[source] = (numbers[source] ?? 0) + 1
        return { source, edit, bars }
      })
    },
  }
}
