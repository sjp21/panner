import type { Asking, Hold } from './asking'
import { readClip, changedIn, type Clip, type Found, type Stretch } from './clips'
import type { Of } from './port'
import type { Track, Tracks } from './tracks'
import { idsIn, numberIn } from './values'

const noChangeAroundAFadeFor = 500

type Clicked = { readonly id: Of; readonly track: Of; readonly hold: Hold; clip: Clip; changedAt: number; wasLeft: boolean; mayBeFading: boolean; hasUnreadChange: boolean }

export function clickedFor({ get, later, once, after, now, hold }: Asking, tracks: Tracks, song: { readonly tempo: number }, changedSince: (was: Found, clip: Clip) => readonly Stretch[], edited: (track: Of, stretches: readonly Stretch[], clip: Of) => void, selected: () => void) {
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
        edited(track, changedSince(was, clip), id)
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
    for (const property of ['end_time', 'start_marker', 'end_marker', 'looping', 'muted'].concat(isAudio ? ['warping', 'warp_mode', 'gain', 'pitch_coarse', 'pitch_fine'] : [])) {
      add(() => { hold.keepNumber(id, property, () => undefined, changed) })
    }
    for (const property of ['loop_start', 'loop_end']) add(() => { hold.keepNumber(id, property, () => undefined, changed, () => { maybeFade(one) }) })
    const seeWhatChangedBeforeAllWasWatched = readAgain
    add(seeWhatChangedBeforeAllWasWatched)
    if (isAudio) return
    add(() => {
      hold.listen(id, 'notes', () => {
        one.changedAt = now()
        edited(one.track, [one.clip], id)
      })
    })
  }
  function read(id: Of, isAudio: boolean, found: (clip: Clip | undefined) => void): void {
    later(() => { found(readClip(get, id, isAudio)) })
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
        edited(one.track, stretches, one.id)
      })
    })
  }
  function maybeFade(one: Clicked): void {
    if (one.mayBeFading) return
    one.mayBeFading = true
    const from = now() - noChangeAroundAFadeFor
    after(noChangeAroundAFadeFor, () => {
      one.mayBeFading = false
      if (one.changedAt < from && tracks.withId(one.track)?.clips[one.id]) edited(one.track, [one.clip], one.id)
    })
  }

  function watchWhich(): void {
    const which = () => idsIn(get('live_set view', 'detail_clip'))[0]
    const leave = () => { if (clicked) clicked.wasLeft = true }
    const look = () => {
      once('which clip', () => {
        const before = detail
        detail = which()
        if (clicked && clicked.id !== detail) leave()
        if (detail !== before || clicked?.wasLeft) click()
        selected()
      })
    }
    hold().listenToIds('live_set view', 'detail_clip', look, () => (clicked ? [clicked.id] : []), leave)
    detail = which()
  }

  return {
    watchWhich,
    isNone: () => detail === undefined,
    is: (clip: Of) => clicked?.id === clip,
    readAgain,
    found: (clip: Of) => { if (clip === detail) click() },
    lost: (clip: Of) => { if (clicked?.id === clip) unclick() },
    leftTrack: ({ id }: Track) => { if (clicked?.track === id) unclick() },
    changedGroup: ({ id }: Track) => { if (clicked?.track === id) clicked.changedAt = now() },
    changedOrder: () => { if (clicked) clicked.changedAt = now() },
  }
}
