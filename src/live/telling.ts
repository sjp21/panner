import type { Edits } from './edits'
import type { Listeners } from './listeners'
import type { Sent, SentSource, SentState } from './messages'
import type { Of } from './port'
import { setByHand } from './thinned'
import type { Send, Track, Tracks } from './tracks'

type Song = {
  readonly tempo: number; readonly numerator: number; readonly denominator: number
  readonly loopStart: number; readonly loopLength: number; readonly isPlaying: boolean; readonly isArrangement: boolean; readonly at: number
}

function lastWords() {
  const all: Record<Of, { readonly track: Track; readonly text: string } | undefined> = {}
  return {
    about: (track: Track, id: Of) => (all[id]?.track === track ? all[id].text : undefined),
    are: (track: Track, id: Of, text: string) => { all[id] = { track, text } },
    forget: (id: Of) => { all[id] = undefined },
  }
}

export function tellingFor(tracks: Tracks, listensTo: Listeners['listensTo'], now: () => number, send: (message: Sent) => void) {
  const nothingSoloed: SentState = { kind: 'solo', soloed: [] }
  const noHelp: SentState = { kind: 'help', words: '' }
  const allDone: SentState = { kind: 'checking', isDone: true }
  const onlyTheArrangement: SentState = { kind: 'session clips', arePlaying: false }
  const states: Record<string, string | undefined> = { solo: JSON.stringify(nothingSoloed), help: JSON.stringify(noHelp), checking: JSON.stringify(allDone), 'session clips': JSON.stringify(onlyTheArrangement) }
  const mixers = lastWords()
  const sends = lastWords()
  let listed: Record<Of, boolean> = {}
  let selected: Of | undefined
  const lastByHand: Record<string, string | undefined> = {}
  let changedAt = -Infinity

  /** What automation does is the same at every replay, so it is no change. */
  function noteByHand(what: string, text: string): void {
    if (lastByHand[what] !== text) changedAt = now()
    lastByHand[what] = text
  }
  const clock = () => { send({ kind: 'clock', now: now() }) }
  function tellState(message: SentState): void {
    const text = JSON.stringify(message)
    if (states[message.kind] === text) return
    states[message.kind] = text
    if (message.kind === 'sources') changedAt = now()
    send(message)
  }

  const hasItsSliders = (track: Track) => mixers.about(track, track.id) !== undefined

  function sourceOf(track: Track): SentSource {
    const groups = tracks.groupsAround(track)
    const whole = [track, ...groups]
    const input = track.kind === 'track' ? listensTo(track, (id) => listed[id] === true) : undefined
    const isUp = (one: Send | undefined) => one !== undefined && one.state !== 1 && (one.value > 0 || one.automation === 'active')
    return {
      id: track.id, label: track.name, color: track.color, kind: track.kind === 'return' ? 'return' : 'track', groups: groups.map(({ id }) => id),
      feeds: tracks.returns().filter((id, i) => listed[id] && whole.some(({ sends }) => isUp(sends[i]))),
      ...(input !== undefined && { listensTo: input }),
      drawable: whole.some(({ panningMode }) => panningMode === 1) ? 'split pan' : whole.every(tracks.goesOn) ? 'yes' : 'goes to another track',
    }
  }
  function tellMixer(track: Track): void {
    const { id } = track
    const mixer = tracks.mixerOf(track)
    const text = JSON.stringify(mixer)
    if (mixers.about(track, id) === text) return
    mixers.are(track, id, text)
    noteByHand(id, setByHand(mixer))
    clock()
    send({ kind: 'mixer moved', of: id, mixer })
  }
  function tellSends(track: Track, before: Record<Of, boolean>): void {
    const from = track.id
    track.sends.forEach((one, i) => {
      const to = tracks.returns()[i]
      if (to === undefined || !listed[to]) return
      const told = sends.about(track, one.id)
      const isNewToCore = told === undefined || !before[from] || !before[to]
      const text = [one.value, one.automation, one.state].join(' ')
      if (!isNewToCore && told === text) return
      sends.are(track, one.id, text)
      noteByHand(one.id, one.automation === 'active' ? one.automation : text)
      const isHeldByHand = one.automation === 'overridden'
      if (!isNewToCore || isHeldByHand) send({ kind: 'send changed', from, to, automation: one.automation })
    })
  }
  function tellSelected(now: Of | undefined): void {
    const before = selected === undefined || listed[selected] ? selected : 'none'
    selected = now !== undefined && listed[now] ? now : before ?? 'none'
    if (selected !== before) send({ kind: 'selected', source: selected })
  }
  const soloed = () => tracks.listed().filter(({ id, solo }) => listed[id] && solo === 1).map(({ id }) => id)
  const isSoloElsewhere = () => soloed().length === 0 && tracks.all().some(({ id, solo }) => !listed[id] && solo === 1)
  function tellSoloed(): readonly Of[] | 'elsewhere' {
    const [now, isElsewhere] = [soloed(), isSoloElsewhere()]
    tellState({ kind: 'solo', soloed: now, ...(isElsewhere && { isElsewhere }) })
    return isElsewhere ? 'elsewhere' : now
  }

  return {
    clock,
    /** Whether something was changed by hand since then, as far as core was told. */
    isChangedSince: (moment: number) => changedAt >= moment,
    soloed, isSoloElsewhere,
    tellSoloed,
    tellListening: (inputs: readonly (Of | undefined)[], sitsOn: Of | undefined) => {
      tellState({
        kind: 'listening', to: tracks.listed().map(({ id }) => id).filter((id) => listed[id] && inputs.indexOf(id) >= 0),
        ...(sitsOn !== undefined && listed[sitsOn] && { sitsOn }),
      })
    },
    tellHelp: (words: string) => { tellState({ kind: 'help', words }) },
    changes: (song: Song, edits: Edits, selectedNow: Of | undefined, isChecked: boolean) => {
      const [all, before] = [tracks.listed(), listed]
      listed = {}
      for (const { id } of all) listed[id] = true
      const beatsPerBar = (song.numerator * 4) / song.denominator
      tellState({ kind: 'song', end: edits.end(), beatsPerBar, tempo: song.tempo })
      tellState({ kind: 'loop brace', from: song.loopStart, to: song.loopStart + song.loopLength })
      tellState({ kind: 'sources',
        list: all.filter(({ kind }) => kind !== 'group').map(sourceOf),
        groups: all.filter(({ kind }) => kind === 'group').map(({ id, name, color }) => ({ id, label: name, color })),
      })
      for (const track of all) {
        const isNewToCore = !before[track.id]
        if (isNewToCore) mixers.forget(track.id)
        if (!hasItsSliders(track)) tellMixer(track)
      }
      for (const track of all) tellSends(track, before)
      edits.handOver(all.map(({ id }) => id).filter((id) => before[id]), beatsPerBar, (edit) => {
        changedAt = now()
        send({ kind: 'edited', ...edit })
      })
      tellSelected(selectedNow)
      tellState({ kind: 'checking', isDone: isChecked })
      tellState({ kind: 'session clips', arePlaying: !song.isArrangement })
      tellState({ kind: 'playback', playing: song.isPlaying, at: song.at })
    },
    moves: () => { for (const track of tracks.listed()) if (hasItsSliders(track)) tellMixer(track) },
    listed: () => tracks.listed().filter((track) => listed[track.id] && hasItsSliders(track)),
  }
}
