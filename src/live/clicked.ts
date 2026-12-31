import type { Asking, Hold } from './asking'
import { changedIn, movedEdges, type Clip, type Stretch } from './clips'
import type { Of, Values } from './port'
import type { Track, Tracks } from './tracks'
import { idsIn, numberIn } from './values'

const noChangeAroundAFadeFor = 500

type Clicked = { readonly id: Of; readonly track: Of; readonly hold: Hold; clip: Clip; changedAt: number; wasLeft: boolean; mayBeFading: boolean; hasUnreadChange: boolean }

export function clickedFor({ get, later, once, after, now, hold }: Asking, tracks: Tracks, song: { readonly tempo: number }, edited: (track: Of, stretches: readonly Stretch[]) => void) {
  let detail: Of | undefined
  let clicked: Clicked | undefined

  function unclick(): void {
    clicked?.hold.release()
    clicked = undefined
  }
  function click(): void {
    once('click', () => {
      const id = detail
      if (clicked && clicked.id === id && !clicked.wasLeft) return
      if (clicked?.hasUnreadChange) {
        click()
        return
      }
      unclick()
      const trackInArrangement = tracks.ofSong().filter(({ clips }) => id !== undefined && clips[id] !== undefined)[0]
      if (id === undefined || !trackInArrangement) return
      const { id: track, clips } = trackInArrangement
      const isAudio = numberIn(get(id, 'is_audio_clip')) === 1
      read(id, isAudio, (clip) => {
        const was = clips[id]
        if (!clip || detail !== id || clicked || !was) return
        clicked = { id, track, hold: hold(), clip, changedAt: -Infinity, wasLeft: false, mayBeFading: false, hasUnreadChange: false }
        watchAll(clicked)
        clips[id] = clip
        const movedBeforeItWasWatched = movedEdges(was, clip)
        edited(track, movedBeforeItWasWatched)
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
    const seeWhatChangedBeforeAllWasWatched = readAgain
    add(seeWhatChangedBeforeAllWasWatched)
    if (isAudio) return
    add(() => {
      hold.listen(id, 'notes', () => {
        one.changedAt = now()
        edited(one.track, [one.clip])
      })
    })
  }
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
  function maybeFade(one: Clicked): void {
    if (one.mayBeFading) return
    one.mayBeFading = true
    const from = now() - noChangeAroundAFadeFor
    after(noChangeAroundAFadeFor, () => {
      one.mayBeFading = false
      if (one.changedAt < from && tracks.withId(one.track)?.clips[one.id]) edited(one.track, [one.clip])
    })
  }

  function readWhich(now: Values): void {
    detail = idsIn(now)[0]
    if (clicked && clicked.id !== detail) clicked.wasLeft = true
  }

  return {
    watchWhich: () => { hold().keep('live_set view', 'detail_clip', { read: readWhich, changed: click }) },
    is: (clip: Of) => clicked?.id === clip,
    readAgain,
    found: (clip: Of) => { if (clip === detail) click() },
    lost: (clip: Of) => { if (clicked?.id === clip) unclick() },
    leftTrack: ({ id }: Track) => { if (clicked?.track === id) unclick() },
    changedGroup: ({ id }: Track) => { if (clicked?.track === id) clicked.changedAt = now() },
    changedOrder: () => { if (clicked) clicked.changedAt = now() },
  }
}
