import type { Asking, Hold } from './asking'
import { readClip, type Clip, type Found, type Stretch } from './clips'
import type { Played } from './played'
import type { Of } from './port'
import type { Track, Tracks } from './tracks'
import { undoIn } from './undo'
import { numberIn } from './values'

/** How much of the time reading clips may take. While the song plays, only clips that were never read are read. */
const [shareOfTheTime, shareWhilePlaying] = [0.1, 0.04]
const leastRest = 10
/** What is changed while all clips are read, on a track that was read already, is found in the next round. */
const roundsAtFullSpeed = 2
/** Once that is done, and nothing happened since that can go with a change. All of Panner may ask 150 questions a second then. */
const mostQuestionsInASecondAtRest = 50
/** The track that is most likely to change is read this often. Until all clips were read it never takes more than every other turn, and at rest three of four. */
const nearEvery = 1000
/** How long that holds after something was clicked. Later it shares the questions at rest. */
const nearStaysNearFor = 60_000
const mostRemembered = 50
const afterAll = 1e9
const mostWatchedForNotes = 64

type One = { readonly track: Of; readonly clip: Of }
/** A smaller `due` has to be read sooner. */
type Unread = One & { readonly due: number }
type Around = {
  readonly song: { readonly numerator: number; readonly denominator: number; readonly isPlaying: boolean; readonly isLooping: boolean; readonly loopStart: number; readonly loopLength: number }
  readonly played: Played
  readonly isClicked: (clip: Of) => boolean
  /** No clip is clicked: several may be selected, and all of them be changed together. */
  readonly isNoneClicked: () => boolean
  /** What the first reading of a clip, or another one, says that changed. */
  readonly changedSince: (was: Found, clip: Clip) => readonly Stretch[]
  readonly edited: (track: Of, stretches: readonly Stretch[]) => void
  readonly changed: () => void
}

/**
 * Edits of clips that are not clicked. Live tells only who watches the clip, and watching all of them makes every undo and paste slow: GAPS.md, "Clips that are changed together".
 * So while the song is stopped all clips are read in turn, one at a time, round after round: at full speed until each was read after the last thing that happened, and then a few each second.
 * What was never read goes first, in the order in which it will sound, and is also read while the song plays. So little is heard before Panner knows what it was.
 */
export function unclickedFor({ get, lookLater, lookLongLater, after, now, hold }: Asking, tracks: Tracks, { song, played, isClicked, isNoneClicked, changedSince, edited, changed }: Around) {
  let selected: Of | undefined
  /** The track of the clips that may be selected now. */
  let near: Of | undefined
  /** The tracks that have to be read once more soon: clips on them were selected until now, or are new. */
  let left: readonly Of[] = []
  let remembered: readonly One[] = []
  let favourites: readonly One[] = []
  let nearSince = -Infinity
  let isTurnOfNear = false
  let turns = 0
  /** When something last happened that can go with a change. */
  let happenedAt = -Infinity
  /** How often every clip still has to be read because of it. */
  let roundsDue = roundsAtFullSpeed
  let asked = 0
  /** A round: the tracks that are still to be read, those that were, and the clips of the one that is being read. */
  let toRead: readonly Of[] = []
  let begun: readonly Of[] = []
  let clipsToRead: readonly One[] = []
  let unread: { readonly isPlaying: boolean; readonly jumps: number; readonly clips: readonly Unread[] } | undefined
  let isChecking = false
  let mustAskForUndo = false
  let mustStartAnew = false
  let canRedo = NaN
  let hasStarted = false
  let isAwake = false
  let notes: { readonly track: Of; readonly hold: Hold; readonly clips: readonly Of[]; toWatch: readonly Of[] } | undefined
  let notesOfRemembered: readonly { readonly clip: Of; readonly hold: Hold }[] = []

  const ask = (of: Of, property: string) => (asked++, get(of, property))
  const undo = undoIn(ask)

  const clipsOf = (track: Of | undefined): readonly One[] => (track === undefined ? [] : Object.keys(tracks.withId(track)?.clips ?? {}).map((clip) => ({ track, clip })))
  /** The tracks with clips, the ones around the selected one first. */
  function nearestFirst(): readonly Of[] {
    const all = tracks.ofSong()
    const from = Math.max(0, all.map(({ id }) => id).indexOf(selected ?? ''))
    return all.map(({ id, clips }, i) => ({ id, clips, away: Math.abs(i - from) })).filter(({ clips }) => Object.keys(clips).length > 0).sort((a, b) => a.away - b.away).map(({ id }) => id)
  }

  function wake(): void {
    if (isAwake || !hasStarted) return
    isAwake = true
    after(leastRest, turn)
  }
  function turn(): void {
    lookLongLater(() => {
      const from = now()
      asked = 0
      const pace = watchNextNotes() ? 'full' : readNext()
      isAwake = pace !== 'nothing left'
      if (!isAwake) return
      const share = song.isPlaying ? shareWhilePlaying : shareOfTheTime
      const rest = Math.max(leastRest, ((now() - from) * (1 - share)) / share)
      const untilNear = isNearStillNear() ? nearSince + nearEvery - now() : Infinity
      after(pace === 'full' ? rest : Math.max(rest, Math.min(untilNear, (asked * 1000) / mostQuestionsInASecondAtRest)), turn)
    })
  }
  const isNearStillNear = () => now() - happenedAt < nearStaysNearFor
  function readNext(): 'full' | 'at rest' | 'nothing left' {
    if (song.isPlaying) {
      mustStartAnew = true
      const next = nextUnread()
      if (next) read(next)
      return next ? 'full' : 'nothing left'
    }
    if (mustStartAnew) {
      happened()
      startRound()
    }
    if (mustAskForUndo) canRedo = undo.canRedo()
    mustAskForUndo = false
    turns++
    const favourite = !isChecking && turns % (roundsDue > 0 ? 2 : 4) > 0 ? nextFavourite() : undefined
    const first = favourite ?? nextUnread()
    const next = first ?? nextOfRound()
    if (next) read(next)
    if (!next) return 'nothing left'
    return roundsDue > 0 || (first && (first !== favourite || isNearStillNear())) ? 'full' : 'at rest'
  }
  /** Something that can go with a change. */
  function happened(): void {
    happenedAt = now()
    roundsDue = roundsAtFullSpeed
  }

  /** While the song plays: how far ahead it will sound, or the next bar that it will sound in, if it sounds already. The bar that is playing can't be saved. Nothing if it will not sound. */
  function soundsIn({ from, to }: Stretch, at: number): number | undefined {
    const beatsPerBar = (song.numerator * 4) / song.denominator
    const nextBar = (Math.floor(at / beatsPerBar) + 1) * beatsPerBar
    const end = song.loopStart + song.loopLength
    const isLooping = song.isLooping && at < end
    const next = from >= at ? from : nextBar
    if (next < to && (!isLooping || next < end)) return next - at
    const again = Math.max(from, song.loopStart)
    return isLooping && again < to && again < end ? end - at + again - song.loopStart : undefined
  }
  function dueOf({ track, clip }: One, at: number): number {
    const was = tracks.withId(track)?.clips[clip]
    if (!was || was.isAudio !== undefined) return Infinity
    const soon = song.isPlaying ? soundsIn(was, at) : undefined
    if (soon !== undefined) return soon
    // What was heard is lost, and reading it while the song plays would cost its track one more bar.
    if (played.since(was, was.foundAt, now()).length > 0) return song.isPlaying ? Infinity : -1
    return was.to > at ? afterAll + Math.max(0, was.from - at) : 2 * afterAll + was.from
  }
  function nextUnread(): One | undefined {
    const at = played.positionAt(now())
    if (!unread || unread.isPlaying !== song.isPlaying || unread.jumps !== played.jumps()) {
      const all = tracks.ofSong().reduce<readonly One[]>((all, { id }) => all.concat(clipsOf(id)), [])
      unread = { isPlaying: song.isPlaying, jumps: played.jumps(), clips: all.map((one) => ({ ...one, due: dueOf(one, at) })).filter(({ due }) => due < Infinity).sort((a, b) => a.due - b.due) }
    }
    const { clips, ...rest } = unread
    for (let i = 0; i < clips.length; i++) {
      const next = clips[i]
      if (!next || isClicked(next.clip) || dueOf(next, at) === Infinity) continue
      unread = { ...rest, clips: clips.slice(i + 1) }
      return next
    }
    unread = { ...rest, clips: [] }
    return undefined
  }
  function nextFavourite(): One | undefined {
    if (favourites.length === 0) {
      isTurnOfNear = !isTurnOfNear
      if (left.length > 0 && !isTurnOfNear) {
        favourites = clipsOf(left[0])
        left = left.slice(1)
      } else if (now() - nearSince >= nearEvery) {
        nearSince = now()
        // The first undo is noticed by `can_redo`, and the next ones are not.
        favourites = clipsOf(near).concat(canRedo === 1 ? remembered : [])
      }
    }
    const [next, ...others] = favourites
    favourites = others
    return next
  }
  function nextOfRound(): One | undefined {
    while (clipsToRead.length === 0) {
      if (toRead.length === 0) {
        if (isChecking) checked()
        roundsDue = Math.max(0, roundsDue - 1)
        startRound()
      }
      const [track, ...others] = toRead
      if (track === undefined) return undefined
      toRead = others
      begun = begun.concat(track)
      clipsToRead = clipsOf(track)
    }
    const [next, ...others] = clipsToRead
    clipsToRead = others
    return next
  }

  function startRound(): void {
    mustStartAnew = false
    mustAskForUndo = isChecking
    const withClips = nearestFirst()
    const ofEdits = remembered.map(({ track }) => track)
    const first = ofEdits.slice(0, 1).concat(near ?? [], ofEdits).filter((one, i, all) => all.indexOf(one) === i && withClips.indexOf(one) >= 0)
    toRead = first.concat(withClips.filter((one) => first.indexOf(one) < 0))
    begun = []
    clipsToRead = isChecking ? remembered : []
  }
  function check(): void {
    isChecking = true
    changed()
    mustStartAnew = true
    happened()
    wake()
  }
  function checked(): void {
    isChecking = false
    changed()
  }
  function read({ track: id, clip }: One): void {
    const track = tracks.withId(id)
    const was = track?.clips[clip]
    if (!track || !was || isClicked(clip)) return
    const found = readClip(ask, clip, was.isAudio ?? numberIn(ask(clip, 'is_audio_clip')) === 1)
    if (!found) return
    track.clips[clip] = found
    const stretches = changedSince(was, found)
    if (stretches.length === 0) return
    edited(id, stretches)
    if (was.isAudio === undefined) return
    remember(id, clip)
    if (!isChecking) check()
    happened()
    // Something changed, so a check has to read every clip after this.
    toRead = toRead.concat(begun)
    begun = []
  }
  function remember(track: Of, clip: Of): void {
    remembered = [{ track, clip }].concat(remembered.filter((one) => one.clip !== clip)).slice(0, mostRemembered)
    lookLater(watchNotesOfRemembered)
  }
  /** Live tells an undo of notes to who watches them, whatever is clicked by then. */
  function watchNotesOfRemembered(): void {
    const isMidi = ({ track, clip }: One) => tracks.withId(track)?.clips[clip]?.isAudio === false
    const still = (clip: Of) => remembered.some((one) => one.clip === clip && isMidi(one))
    for (const { clip, hold } of notesOfRemembered) if (!still(clip)) hold.release()
    notesOfRemembered = notesOfRemembered.filter(({ clip }) => still(clip))
    for (const { track, clip } of remembered.filter(isMidi)) {
      if (notesOfRemembered.some((one) => one.clip === clip)) continue
      const mine = { clip, hold: hold() }
      notesOfRemembered = notesOfRemembered.concat(mine)
      listenToNotes(mine.hold, { track, clip })
    }
  }
  function listenToNotes(hold: Hold, { track, clip }: One): void {
    hold.listen(clip, 'notes', () => {
      const at = tracks.withId(track)?.clips[clip]
      if (!at) return
      edited(track, [at])
      remember(track, clip)
    })
  }

  const readSoon = (track: Of) => { left = [track].concat(left.filter((one) => one !== track)) }
  /** Whatever was selected until now may have been changed since it was last read, so it goes first. */
  function lookAtSelected(): void {
    const was = near
    near = isNoneClicked() ? nearestFirst()[0] : undefined
    if (was !== near) {
      // What is cut off here goes on after the clips that were selected until now.
      const cutOff = favourites[0]?.track
      favourites = []
      nearSince = -Infinity
      if (cutOff !== undefined && cutOff !== near) readSoon(cutOff)
      if (was !== undefined) readSoon(was)
    }
    happened()
    wake()
  }
  function letGoOfNotes(): void {
    notes?.hold.release()
    notes = undefined
  }
  function watchNotesOf(track: Of): void {
    letGoOfNotes()
    const clips = clipsOf(track).slice(0, mostWatchedForNotes).map(({ clip }) => clip)
    notes = { track, hold: hold(), clips, toWatch: clips }
  }
  function watchNextNotes(): boolean {
    if (near !== undefined && near !== notes?.track) watchNotesOf(near)
    const mine = notes
    const [clip, ...others] = mine?.toWatch ?? []
    const at = tracks.withId(mine?.track ?? '')?.clips[clip ?? '']
    if (!mine || clip === undefined) return false
    const isMidi = at && !(at.isAudio ?? numberIn(ask(clip, 'is_audio_clip')) === 1)
    mine.toWatch = isMidi || !at ? others : []
    if (isMidi) listenToNotes(mine.hold, { track: mine.track, clip })
    return true
  }

  /** Live never announces it. After an undo or a redo, any clip may be another. */
  function lookAtUndo(): void {
    const before = canRedo
    canRedo = undo.canRedo()
    if (!isNaN(before) && before !== canRedo) check()
  }

  return {
    read, remember, lookAtSelected, lookAtUndo, wake,
    start: () => {
      hasStarted = true
      wake()
    },
    select: (track: Of | undefined) => {
      selected = track
      lookAtSelected()
    },
    /** One that is new since the start is likely to be changed next. */
    found: ({ id }: Track, clip: Of) => {
      const one = { track: id, clip }
      if (unread) unread = { ...unread, clips: unread.clips.concat({ ...one, due: dueOf(one, played.positionAt(now())) }).sort((a, b) => a.due - b.due) }
      if (!hasStarted) return
      readSoon(id)
      happened()
      wake()
    },
    lost: (clip: Of) => {
      remembered = remembered.filter((one) => one.clip !== clip)
      lookLater(watchNotesOfRemembered)
      if (notes && notes.clips.indexOf(clip) >= 0) letGoOfNotes()
    },
    left: ({ id }: Track) => {
      if (notes?.track === id) letGoOfNotes()
      if (near === id) near = undefined
      remembered = remembered.filter(({ track }) => track !== id)
      lookLater(watchNotesOfRemembered)
    },
    /** Whether every clip was read since the last undo or redo, and since the last change that was found. */
    areAllRead: () => !isChecking,
  }
}
