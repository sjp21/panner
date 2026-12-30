// What core was told, so that it only hears of what is different: INTERFACE.md, "Messages for now". Core forgets by itself what
// leaves the list, so that is told in full when it comes back.
import type { Edits } from './edits'
import type { Sent, SentSource, SentState } from './messages'
import type { Of } from './port'
import type { Send, Track, Tracks } from './tracks'

type Song = {
  readonly tempo: number; readonly numerator: number; readonly denominator: number
  readonly loopStart: number; readonly loopLength: number; readonly isPlaying: boolean; readonly at: number
}

export function tellingFor(tracks: Tracks, now: () => number, send: (message: Sent) => void) {
  const states: Record<string, string | undefined> = {}
  let listed: Record<Of, boolean> = {}
  let selected: Of | undefined

  const clock = () => { send({ kind: 'clock', now: now() }) }
  function tellState(message: SentState): void {
    const text = JSON.stringify(message)
    if (states[message.kind] === text) return
    states[message.kind] = text
    send(message)
  }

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
    const { id, on, pan, fader, level } = track
    const mixer = {
      on: on.value === 1, faderDb: level.db, pan: pan.value * 50,
      onAutomation: on.automation, faderAutomation: fader.automation, panAutomation: pan.automation,
    }
    const text = JSON.stringify(mixer)
    if (track.told === text) return
    track.told = text
    clock()
    send({ kind: 'mixer moved', of: id, mixer })
  }
  function tellSends({ id: from, sends }: Track, before: Record<Of, boolean>): void {
    sends.forEach((one, i) => {
      const to = tracks.returns()[i]
      if (to === undefined || !listed[to]) return
      const isNew = one.told === undefined || !before[from] || !before[to]
      const text = [one.value, one.automation, one.state].join(' ')
      if (!isNew && one.told === text) return
      one.told = text
      // The list says where a new one goes. Only that it is held by hand has to be said.
      if (!isNew || one.automation === 'overridden') send({ kind: 'send changed', from, to, automation: one.automation })
    })
  }
  /** What is not on the list, such as the master and the tool's own track, leaves selected what was selected before. */
  function tellSelected(now: Of | undefined): void {
    const before = selected === undefined || listed[selected] ? selected : 'none'
    selected = now !== undefined && listed[now] ? now : before ?? 'none'
    if (selected !== before) send({ kind: 'selected', source: selected })
  }

  return {
    clock,
    /** Everything that is different, and only for when nothing is being read, so that the parts fit together. */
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
        if (!before[track.id]) track.told = undefined
        if (track.told === undefined) tellMixer(track)
      }
      for (const track of all) tellSends(track, before)
      for (const edit of edits.take(all.map(({ id }) => id).filter((id) => before[id]), beatsPerBar)) send({ kind: 'edited', ...edit })
      tellSelected(selectedNow)
      tellState({ kind: 'playback', playing: song.isPlaying, at: song.at })
    },
    /** Only sliders that moved. What core does not know yet comes with the list. */
    moves: () => { for (const track of tracks.listed()) if (track.told !== undefined) tellMixer(track) },
    soloed: () => tracks.listed().filter(({ id, solo }) => listed[id] && solo === 1).map(({ id }) => id),
  }
}
