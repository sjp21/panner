import type { Asking, Hold } from './asking'
import type { Of } from './port'
import type { Track, Tracks } from './tracks'
import { idsIn, isNamed, numberIn, outputIn } from './values'

const fromOutside = ['Ext. In', 'Resampling', 'No Input']
const [monitorIn, monitorAuto] = [0, 1]
const automated = 1

type Ear = { input: string; arm: number; monitor: number; isRead: boolean; readonly hold: Hold }

export type Listeners = ReturnType<typeof listenersFor>
/** Which tracks take in the sound of others, and may play it again. Only those are watched. The inputs of the others are read again one at a time. Of the clicked track the input and the monitor are watched, and of all others both are read again when the song starts or stops. */
export function listenersFor(asking: Asking, tracks: Tracks, edited: (track: Track) => void, changed: () => void) {
  const { get, later, lookLater, after } = asking
  const ears: Record<Of, Ear | undefined> = {}
  const isAudio: Record<Of, boolean | undefined> = {}
  /** Whether its monitor is In. Then its clips are silent. */
  const isIn: Record<Of, boolean | undefined> = {}
  let next = 0
  let unread: readonly Track[] = []
  let isReadingAll = false
  let master: Hold | undefined
  let clicked: { readonly id: Of; readonly hold: Hold } | undefined

  const inputOf = ({ id }: Track) => outputIn(get(id, 'input_routing_type'))
  /** What can't be read may be anything. */
  const isInside = (input: string) => fromOutside.indexOf(input) < 0

  function foundMonitor(track: Track, monitor: number): void {
    const was = isIn[track.id]
    const now = isIn[track.id] = monitor === monitorIn
    if (was === undefined || was === now) return
    edited(track)
    changed()
  }
  /** What can't be told apart before and after may be something else now. */
  function foundInput(track: Track, ear: Ear, input: string): void {
    const mayBeAnything = () => listensTo(track, () => true) === 'everything'
    const wasAnything = input !== ear.input && mayBeAnything()
    ear.input = input
    if (wasAnything && mayBeAnything()) edited(track)
  }
  function stopWatching(id: Of): void {
    ears[id]?.hold.release()
    ears[id] = undefined
  }
  function watch(track: Track, input: string): void {
    const { id } = track
    const ear: Ear = ears[id] = { input, arm: NaN, monitor: NaN, isRead: false, hold: asking.hold() }
    const add = (job: () => void) => { later(() => { if (ears[id] === ear && tracks.isHere(track)) job() }) }
    add(() => { ear.hold.keep(id, 'input_routing_type', { read: (answer) => { foundInput(track, ear, outputIn(answer)) } }) })
    add(() => {
      // Live has both for a track that can be armed, and Max complains about a question for what Live does not have. Without them it may be passing its input on.
      if (numberIn(get(id, 'can_be_armed')) === 1) {
        ear.hold.keepNumber(id, 'arm', (now) => { ear.arm = now })
        ear.hold.keepNumber(id, 'current_monitoring_state', (now) => {
          ear.monitor = now
          foundMonitor(track, now)
        })
      }
      ear.isRead = true
      changed()
    })
    if (!master) watchMaster()
  }
  /** What the Master does to the mix is in what such a track takes in too. */
  function watchMaster(): void {
    const hold = master = asking.hold()
    const changedOnMaster = () => {
      for (const track of tracks.ofSong()) if (listensTo(track, () => true) === 'everything') edited(track)
      changed()
    }
    later(() => {
      const id = idsIn(get('live_set', 'master_track'))[0]
      const mixer = id === undefined ? undefined : idsIn(get(id, 'mixer_device'))[0]
      if (id === undefined || mixer === undefined) return
      later(() => { hold.keep(id, 'devices', { changed: changedOnMaster }) })
      for (const name of ['volume', 'panning']) later(() => {
        const slider = idsIn(get(mixer, name))[0]
        if (slider === undefined) return
        let isAutomated = false
        hold.keepNumber(slider, 'automation_state', (now) => { isAutomated = now === automated }, () => undefined)
        hold.keepNumber(slider, 'value', () => undefined, () => { if (!isAutomated) changedOnMaster() })
      })
    })
  }
  function look(track: Track): void {
    const { id } = track
    if (!isAudio[id] || !tracks.isHere(track)) return
    const ear = ears[id]
    if (ear) {
      if (!isInside(ear.input)) stopWatching(id)
      return
    }
    const input = inputOf(track)
    if (isInside(input)) watch(track, input)
  }
  function lookWell(track: Track): void {
    const { id, kind } = track
    if (kind !== 'track' || !tracks.isHere(track)) return
    look(track)
    if (!ears[id] && numberIn(get(id, 'can_be_armed')) === 1) foundMonitor(track, numberIn(get(id, 'current_monitoring_state')))
  }
  function letGoOfClicked(): void {
    clicked?.hold.release()
    clicked = undefined
  }
  /** Whoever changes an input or a monitor has mostly clicked its track, before or after. */
  function lookAtClicked(track: Track): void {
    const { id, kind } = track
    letGoOfClicked()
    if (kind !== 'track' || id === tracks.trackOfTool()) return
    const { hold } = clicked = { id, hold: asking.hold() }
    const lookAgain = () => { later(() => { lookWell(track) }) }
    later(() => {
      if (!tracks.isHere(track)) return
      hold.listen(id, 'input_routing_type', lookAgain)
      if (numberIn(get(id, 'can_be_armed')) === 1) hold.listen(id, 'current_monitoring_state', lookAgain)
      lookWell(track)
    })
  }
  function lookAtNext(): void {
    const all = tracks.ofSong().filter(({ id }) => isAudio[id])
    const track = all[next++ % all.length]
    if (track) look(track)
  }
  /** One track at a time, so that nothing that there is to tell waits for it. */
  function readOn(): void {
    const [track, ...others] = unread
    unread = others
    isReadingAll = track !== undefined
    if (track) lookLater(() => {
      after(0, readOn)
      lookWell(track)
    })
    else changed()
  }

  /** `isListed`: whether the page knows it. Anything else may be anything. */
  function listensTo({ id }: Track, isListed: (id: Of) => boolean): string | undefined {
    const ear = ears[id]
    if (!ear?.isRead || !isInside(ear.input)) return undefined
    const mayPassOn = isNaN(ear.monitor) || ear.monitor === monitorIn || (ear.monitor === monitorAuto && ear.arm !== 0)
    if (!mayPassOn) return undefined
    const named = ear.input === '' ? [] : tracks.listed().filter((one) => one.id !== id && isNamed(ear.input, one.name))
    return ear.input !== 'Master' && named.length === 1 && named[0] && isListed(named[0].id) ? named[0].id : 'everything'
  }

  return {
    listensTo, lookAtClicked, lookAtNext,
    met: (track: Track) => {
      isAudio[track.id] = track.kind === 'track' && numberIn(get(track.id, 'has_audio_input')) !== 0
      lookWell(track)
    },
    /** The name of an input is that of its track. */
    renamed: () => {
      for (const track of tracks.ofSong()) if (ears[track.id]) later(() => {
        const ear = ears[track.id]
        if (ear && tracks.isHere(track)) foundInput(track, ear, inputOf(track))
      })
    },
    left: ({ id }: Track) => {
      stopWatching(id)
      if (clicked?.id === id) letGoOfClicked()
      delete isAudio[id]
      delete isIn[id]
    },
    lookAtAll: () => {
      unread = tracks.ofSong()
      if (isReadingAll) return
      isReadingAll = true
      after(0, readOn)
    },
    /** Whether that is done. Until then, something may be taken in that nobody knows of. */
    areAllRead: () => !isReadingAll,
  }
}
