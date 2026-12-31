import type { Edits } from './edits'
import type { Sent, SentSource, SentState } from './messages'
import type { Of } from './port'
import type { Send, Track, Tracks } from './tracks'

type Song = {
  readonly tempo: number; readonly numerator: number; readonly denominator: number
  readonly loopStart: number; readonly loopLength: number; readonly isPlaying: boolean; readonly at: number
}

function lastWords() {
  const all: Record<Of, { readonly track: Track; readonly text: string } | undefined> = {}
  return {
    about: (track: Track, id: Of) => (all[id]?.track === track ? all[id].text : undefined),
    are: (track: Track, id: Of, text: string) => { all[id] = { track, text } },
    forget: (id: Of) => { all[id] = undefined },
  }
}

export function tellingFor(tracks: Tracks, now: () => number, send: (message: Sent) => void) {
  const nothingSoloed: SentState = { kind: 'solo', soloed: [] }
  const states: Record<string, string | undefined> = { solo: JSON.stringify(nothingSoloed) }
  const mixers = lastWords()
  const sends = lastWords()
  let listed: Record<Of, boolean> = {}
  let selected: Of | undefined

  const clock = () => { send({ kind: 'clock', now: now() }) }
  function tellState(message: SentState): void {
    const text = JSON.stringify(message)
    if (states[message.kind] === text) return
    states[message.kind] = text
    send(message)
  }

  const hasItsSliders = (track: Track) => mixers.about(track, track.id) !== undefined

  function sourceOf(track: Track): SentSource {
    const groups = tracks.groupsAround(track)
    const whole = [track, ...groups]
    const isUp = (one: Send | undefined) => one !== undefined && one.state !== 1 && (one.value > 0 || one.automation === 'active')
    return {
      id: track.id, label: track.name, color: track.color, kind: track.kind === 'return' ? 'return' : 'track', groups: groups.map(({ id }) => id),
      feeds: tracks.returns().filter((id, i) => listed[id] && whole.some(({ sends }) => isUp(sends[i]))),
      drawable: whole.some(({ panningMode }) => panningMode === 1) ? 'split pan' : whole.every(tracks.goesOn) ? 'yes' : 'goes to another track',
    }
  }
  function tellMixer(track: Track): void {
    const { id } = track
    const mixer = tracks.mixerOf(track)
    const text = JSON.stringify(mixer)
    if (mixers.about(track, id) === text) return
    mixers.are(track, id, text)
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
  function tellSoloed(): readonly Of[] {
    const now = soloed()
    tellState({ kind: 'solo', soloed: now })
    return now
  }

  return {
    clock,
    soloed,
    tellSoloed,
    changes: (song: Song, edits: Edits, selectedNow: Of | undefined) => {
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
      edits.handOver(all.map(({ id }) => id).filter((id) => before[id]), beatsPerBar, (edit) => { send({ kind: 'edited', ...edit }) })
      tellSelected(selectedNow)
      tellState({ kind: 'playback', playing: song.isPlaying, at: song.at })
    },
    moves: () => { for (const track of tracks.listed()) if (hasItsSliders(track)) tellMixer(track) },
    listed: () => tracks.listed().filter((track) => listed[track.id] && hasItsSliders(track)),
  }
}
