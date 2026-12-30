// The clicked clip. It is the only one that Live says more about than where it is, and the only one whose sound can be seen to change.
import type { Asking, Hold } from './asking'
import { changedIn, movedEdges, type Clip, type Stretch } from './clips'
import type { Of } from './port'
import type { Track, Tracks } from './tracks'
import { idsIn, numberIn } from './values'

/** A repeat of a clip's edges is a fade only if nothing really changed this long before and after it. */
const fadeWait = 500

type Clicked = { readonly id: Of; readonly track: Of; readonly hold: Hold; clip: Clip; changedAt: number; mayBeFading: boolean; hasUnreadChange: boolean }

export function clickedFor({ get, later, once, after, now, hold }: Asking, tracks: Tracks, song: { readonly tempo: number }, edited: (track: Of, stretches: readonly Stretch[]) => void) {
  /** What Live says is clicked. It becomes `clicked` once everything about it was read. */
  let detail: Of | undefined
  let clicked: Clicked | undefined

  function unclick(): void {
    clicked?.hold.release()
    clicked = undefined
  }
  function click(): void {
    once('click', () => {
      const id = detail
      if (clicked && clicked.id === id) return
      if (clicked?.hasUnreadChange) {
        click()
        return
      }
      unclick()
      // A clip in the Session view is on no track's list, and is not part of the song.
      const track = tracks.ofSong().filter(({ clips }) => id !== undefined && clips[id] !== undefined)[0]
      if (id === undefined || !track) return
      const isAudio = numberIn(get(id, 'is_audio_clip')) === 1
      read(id, isAudio, (clip) => {
        const was = track.clips[id]
        if (!clip || detail !== id || clicked || !was) return
        clicked = { id, track: track.id, hold: hold(), clip, changedAt: -Infinity, mayBeFading: false, hasUnreadChange: false }
        watchAll(clicked)
        // It may have changed together with other clips, which Live does not say.
        track.clips[id] = clip
        edited(track.id, movedEdges(was, clip))
      })
    })
  }
  function watchAll(one: Clicked): void {
    const { id, hold, clip: { isAudio } } = one
    const add = (job: () => void) => { later(() => { if (clicked === one) job() }) }
    const changed = () => {
      one.hasUnreadChange = true
      readAgain()
    }
    for (const property of ['end_time', 'start_marker', 'end_marker', 'looping', 'muted'].concat(isAudio ? ['warping', 'gain', 'pitch_coarse'] : [])) {
      add(() => { hold.keep(id, property, { changed }) })
    }
    for (const property of ['loop_start', 'loop_end']) add(() => { hold.keep(id, property, { changed, repeated: () => { maybeFade(one) } }) })
    // Something may have changed before all of it was watched.
    add(readAgain)
    if (isAudio) return
    add(() => {
      hold.listen(id, 'notes', () => {
        one.changedAt = now()
        edited(one.track, [one.clip])
      })
    })
  }
  /** Finds nothing when the clip is gone. */
  function read(id: Of, isAudio: boolean, found: (clip: Clip | undefined) => void): void {
    const number = (property: string) => numberIn(get(id, property))
    later(() => {
      const at = { from: number('start_time'), to: number('end_time'), startMarker: number('start_marker'), endMarker: number('end_marker') }
      const loop = { loopStart: number('loop_start'), loopEnd: number('loop_end'), looping: number('looping'), muted: number('muted') }
      later(() => {
        const sound = isAudio ? { warping: number('warping'), gain: number('gain'), pitch: number('pitch_coarse') } : { warping: NaN, gain: NaN, pitch: NaN }
        found(isNaN(at.from) || isNaN(at.to) ? undefined : { ...at, ...loop, ...sound, isAudio })
      })
    })
  }
  function readAgain(): void {
    once('clicked clip', () => {
      const one = clicked
      if (!one) return
      read(one.id, one.clip.isAudio, (clip) => {
        const track = tracks.withId(one.track)
        one.hasUnreadChange = false
        if (clicked !== one || !track || !clip) return
        const stretches = changedIn(one.clip, clip, song.tempo)
        one.clip = clip
        track.clips[one.id] = clip
        if (stretches.length > 0) one.changedAt = now()
        edited(one.track, stretches)
      })
    })
  }
  /** Live has no word for a fade. It only repeats both edges of the clip, as it also does during a trim: LIVE_CHECKLIST.md, "What Live reports". */
  function maybeFade(one: Clicked): void {
    if (one.mayBeFading) return
    one.mayBeFading = true
    const from = now() - fadeWait
    after(fadeWait, () => {
      one.mayBeFading = false
      if (one.changedAt < from && tracks.withId(one.track)?.clips[one.id]) edited(one.track, [one.clip])
    })
  }

  return {
    watchWhich: () => { hold().keep('live_set view', 'detail_clip', { read: (now) => { detail = idsIn(now)[0] }, changed: click }) },
    is: (clip: Of) => clicked?.id === clip,
    readAgain,
    /** Where this clip is was just read, so now it can be followed if it is the clicked one. */
    found: (clip: Of) => { if (clip === detail) click() },
    lost: (clip: Of) => { if (clicked?.id === clip) unclick() },
    leftTrack: ({ id }: Track) => { if (clicked?.track === id) unclick() },
    /** Live then repeats almost everything about the track, which is no fade. */
    changedGroup: ({ id }: Track) => { if (clicked?.track === id) clicked.changedAt = now() },
  }
}
