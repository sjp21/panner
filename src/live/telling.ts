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
    if (track.toldMixer === text) return
    track.toldMixer = text
    clock()
    send({ kind: 'mixer moved', of: id, mixer })
  }
  function tellSends({ id: from, sends }: Track, before: Record<Of, boolean>): void {
    sends.forEach((one, i) => {
      const to = tracks.returns()[i]
      if (to === undefined || !listed[to]) return
      const isNewToCore = one.told === undefined || !before[from] || !before[to]
      const text = [one.value, one.automation, one.state].join(' ')
      if (!isNewToCore && one.told === text) return
      one.told = text
      const isHeldByHand = one.automation === 'overridden'
      if (!isNewToCore || isHeldByHand) send({ kind: 'send changed', from, to, automation: one.automation })
    })
  }
  function tellSelected(now: Of | undefined): void {
    const before = selected === undefined || listed[selected] ? selected : 'none'
    selected = now !== undefined && listed[now] ? now : before ?? 'none'
    if (selected !== before) send({ kind: 'selected', source: selected })
  }

  return {
    clock,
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
        if (!before[track.id]) track.toldMixer = undefined
        if (track.toldMixer === undefined) tellMixer(track)
      }
      for (const track of all) tellSends(track, before)
      for (const edit of edits.take(all.map(({ id }) => id).filter((id) => before[id]), beatsPerBar)) send({ kind: 'edited', ...edit })
      tellSelected(selectedNow)
      tellState({ kind: 'playback', playing: song.isPlaying, at: song.at })
    },
    moves: () => { for (const track of tracks.listed()) if (track.toldMixer !== undefined) tellMixer(track) },
    soloed: () => tracks.listed().filter(({ id, solo }) => listed[id] && solo === 1).map(({ id }) => id),
  }
}
