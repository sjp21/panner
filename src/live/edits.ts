import type { Asking } from './asking'
import { clickedFor } from './clicked'
import { barsOf, changedIn, movedEdges, type Clip, type Found, type Stretch } from './clips'
import type { Played } from './played'
import type { Of } from './port'
import type { Track, Tracks } from './tracks'
import { unclickedFor } from './unclicked'
import { idsIn, numberIn } from './values'

const leastRestBetweenReadings = 150
const liveFinishesARecordingIn = 100

type Edit = { readonly source: Of; readonly edit: number; readonly bars: readonly number[] | 'all' }
type Song = { readonly tempo: number; readonly numerator: number; readonly denominator: number; readonly isPlaying: boolean; readonly isLooping: boolean; readonly loopStart: number; readonly loopLength: number }
export type Edits = ReturnType<typeof editsFor>
export function editsFor(asking: Asking, tracks: Tracks, song: Song, played: Played, changed: () => void) {
  const { get, later, after, now } = asking
  /** Nobody knows whether a clip was another before it was first read. So what was heard of it until then counts as changed. */
  const changedSince = (was: Found, clip: Clip): readonly Stretch[] =>
    (was.isAudio === undefined ? movedEdges(was, clip).concat(played.since(clip, was.foundAt, now())) : changedIn(was, clip, song.tempo))
  const clicked = clickedFor(asking, tracks, song, changedSince, (track, stretches, clip) => {
    add(track, stretches)
    if (stretches.length > 0) unclicked.remember(track, clip)
  }, () => { unclicked.lookAtSelected() })
  const unclicked = unclickedFor(asking, tracks, { song, played, isClicked: clicked.is, isNoneClicked: clicked.isNone, changedSince, edited: add, changed })
  let editedParts: Record<Of, Stretch[] | undefined> = {}
  let editedWhole: Record<Of, boolean> = {}
  const lastNumber: Record<Of, number | undefined> = {}
  let trackOfGrowingClip: Record<Of, Of> = {}

  function add(track: Of, more: readonly Stretch[]): void {
    if (more.length === 0) return
    editedParts[track] = (editedParts[track] ?? []).concat(more)
    changed()
  }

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
      else if (was && was.isAudio !== undefined) {
        if (movedEdges(was, at).length > 0) later(() => { unclicked.read({ track: track.id, clip }) })
      } else if (was) {
        track.clips[clip] = { ...at, foundAt: was.foundAt }
        add(track.id, movedEdges(was, at))
      }
    })
  }
  function readClips(track: Track, isNew: boolean): void {
    const there = idsIn(get(track.id, 'arrangement_clips'))
    for (const clip of Object.keys(track.clips)) {
      if (there.indexOf(clip) >= 0) continue
      const was = track.clips[clip]
      delete track.clips[clip]
      if (was) add(track.id, [was])
      clicked.lost(clip)
      unclicked.lost(clip)
    }
    for (const clip of there) {
      if (clip in track.clips) continue
      track.clips[clip] = undefined
      readPlace(track, clip, (at) => {
        track.clips[clip] = { ...at, foundAt: now() }
        unclicked.found(track, clip)
        if (song.isPlaying) trackOfGrowingClip[clip] = track.id
        if (!isNew) add(track.id, [at])
      })
    }
  }

  let announcedOn: Record<Of, boolean> = {}
  let state: 'quiet' | 'waiting' | 'reading' = 'quiet'
  let readFrom = 0
  let readNext = 0
  function readClipsOfAllTracksSoon(): void {
    state = 'waiting'
    after(Math.max(0, readNext - now()), () => { later(readClipsOfAllTracks) })
  }
  function readClipsOfAllTracks(): void {
    const wasAnnounced = announcedOn
    announcedOn = {}
    state = 'reading'
    readFrom = now()
    for (const track of tracks.ofSong()) {
      if (track.kind === 'track') later(() => {
        if (!tracks.isHere(track)) return
        const before = Object.keys(track.clips)
        readClips(track, false)
        if (wasAnnounced[track.id]) for (const clip of before) if (track.clips[clip]) readPlaceAgain(track, clip)
      })
    }
  }
  function doneReading(): void {
    if (state !== 'reading') return
    state = 'quiet'
    const twiceAsLongAsItTook = 2 * (now() - readFrom)
    readNext = now() + Math.max(leastRestBetweenReadings, twiceAsLongAsItTook)
    if (Object.keys(announcedOn).length > 0) readClipsOfAllTracksSoon()
  }
  function readGrownClips(): void {
    for (const clip of Object.keys(trackOfGrowingClip)) {
      const track = tracks.withId(trackOfGrowingClip[clip] ?? '')
      if (track) readPlaceAgain(track, clip)
    }
    trackOfGrowingClip = {}
    unclicked.wake()
  }

  return {
    doneReading, watchClicked: clicked.watchWhich, select: unclicked.select, start: unclicked.start, lookAtUndo: unclicked.lookAtUndo, areAllRead: unclicked.areAllRead,
    left: (track: Track) => {
      clicked.leftTrack(track)
      unclicked.left(track)
    }, changedGroup: clicked.changedGroup, changedOrder: clicked.changedOrder,
    met: (track: Track) => {
      const announced = () => {
        announcedOn[track.id] = true
        if (state === 'quiet') readClipsOfAllTracksSoon()
      }
      track.hold.listen(track.id, 'arrangement_clips', announced)
      readClips(track, true)
    },
    numberOf: (id: Of) => lastNumber[id] ?? 0,
    changedDevices: ({ id }: Track) => { editedWhole[id] = true },
    stoppedPlaying: () => { after(liveFinishesARecordingIn, readGrownClips) },
    end: () => tracks.ofSong().reduce((end, { clips }) => Object.keys(clips).reduce((end, clip) => Math.max(end, clips[clip]?.to ?? 0), end), 0),
    handOver: (ids: readonly Of[], beatsPerBar: number, take: (edit: Edit) => void) => {
      for (const source of ids) {
        const bars = editedWhole[source] ? 'all' as const : barsOf(editedParts[source] ?? [], beatsPerBar)
        if (bars.length === 0) continue
        const edit = lastNumber[source] = (lastNumber[source] ?? 0) + 1
        take({ source, edit, bars })
        editedParts[source] = undefined
        editedWhole[source] = false
      }
      editedParts = {}
      editedWhole = {}
    },
  }
}
