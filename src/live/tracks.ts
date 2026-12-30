// Which tracks, returns and groups there are, and how their sliders are now. Live only says that its lists changed, often without a
// change. What was deleted and brought back is a new track here, also when Live gives it the same number.
import type { Asking, Hold } from './asking'
import type { Stretch } from './clips'
import type { Automation } from './messages'
import type { Of } from './port'
import { idsIn, isNamed, levelOf, numberIn, outputIn, textIn } from './values'

type Slider = { readonly id: Of; value: number; automation: Automation }
/** `told` is what core was told of it last. */
export type Send = Slider & { readonly hold: Hold; state: number; told: string | undefined }
export type Track = {
  readonly id: Of
  readonly kind: 'track' | 'return' | 'group'
  readonly mixer: Of
  readonly hold: Hold
  readonly on: Slider; readonly pan: Slider; readonly fader: Slider
  name: string; color: number; solo: number; output: string; panningMode: number; hasOutput: boolean
  group: Of | undefined
  devices: string | undefined
  sends: readonly Send[]
  /** The level of the fader, and the number that it was worked out from. */
  level: { readonly value: number; readonly db: number | '-inf' }
  /** Where each clip is. Undefined until that was read. */
  readonly clips: Record<Of, Stretch | undefined>
  /** What core was told of its sliders last. */
  told: string | undefined
}

const automations = ['none', 'active', 'overridden'] as const

type Listener = {
  readonly met: (track: Track) => void
  readonly left: (track: Track) => void
  readonly changedGroup: (track: Track) => void
  readonly changedDevices: (track: Track) => void
}
export type Tracks = ReturnType<typeof tracksFor>
export function tracksFor(asking: Asking, changed: () => void, listener: () => Listener) {
  const { get, later, once } = asking
  const tracks: Record<string, Track | undefined> = {}
  let order: readonly string[] = []
  let returns: readonly string[] = []
  /** The track that holds the tool. */
  let own: Of | undefined
  /** What was missing from the list at some moment. If it is there now, it came back, and nothing watched on it works any more. */
  let gone: Record<string, boolean> = {}

  function keepSlider(hold: Hold, slider: Slider, moved?: () => void): void {
    hold.keepNumber(slider.id, 'value', (now) => { slider.value = now }, moved)
    hold.keepNumber(slider.id, 'automation_state', (now) => { slider.automation = automations[now] ?? 'none' })
  }
  /** Reads something about a track later, once. The track may have gone and come back by then, so this goes by its number. */
  const soon = ({ id }: Track, what: string, job: (track: Track) => void) => {
    once(`${what} of ${id}`, () => {
      const track = tracks[id]
      if (track) job(track)
    })
  }

  // ---- Which there are ----

  function watchLists(): void {
    const hold = asking.hold()
    const keepList = (property: string, ids: () => readonly string[]) => {
      later(() => {
        hold.keep('live_set', property, {
          read: (now) => {
            const there = idsIn(now)
            for (const id of ids()) if (there.indexOf(id) < 0) gone[id] = true
          },
          // Live never says that a track changed groups. It only announces the list, often without a change.
          changed: look, repeated: look,
        })
      })
    }
    keepList('tracks', () => order)
    keepList('return_tracks', () => returns)
  }
  /** Reads which tracks there are, and gets to know the new ones. */
  function look(): void {
    once('look', () => {
      const [before, returnsBefore] = [order.concat(returns), returns]
      order = idsIn(get('live_set', 'tracks'))
      returns = idsIn(get('live_set', 'return_tracks'))
      const all = order.concat(returns)
      const areReturnsNew = returns.join() !== returnsBefore.join() || returns.some((id) => gone[id])
      for (const id of before) if (gone[id] || all.indexOf(id) < 0) forget(id)
      gone = {}
      findOwn()
      for (const id of all) {
        const track = tracks[id]
        if (!track) later(() => { meet(id, returns.indexOf(id) >= 0) })
        else {
          if (track.kind !== 'return') later(() => { readGroup(track) })
          if (areReturnsNew) later(() => { readSends(track, true) })
        }
      }
    })
  }
  /** The tool may sit in a rack, so this goes up until it reaches a track. */
  function findOwn(): void {
    once('own', () => {
      const master = idsIn(get('live_set', 'master_track'))[0]
      const up = (id: Of) => {
        const above = idsIn(get(id, 'canonical_parent'))[0]
        if (above === undefined || above === master || order.concat(returns).indexOf(above) >= 0) own = above
        else later(() => { up(above) })
      }
      up('this_device')
    })
  }
  function forget(id: Of): void {
    const track = tracks[id]
    if (!track) return
    track.hold.release()
    for (const { hold } of track.sends) hold.release()
    listener().left(track)
    tracks[id] = undefined
  }

  // ---- One track ----

  function meet(id: Of, isReturn: boolean): void {
    const isGroup = !isReturn && numberIn(get(id, 'is_foldable')) === 1
    const mixer = idsIn(get(id, 'mixer_device'))[0]
    // It is gone again already. The next list will say so.
    if (mixer === undefined) return
    const slider = (name: string): Slider => ({ id: idsIn(get(mixer, name))[0] ?? '', value: 0, automation: 'none' })
    const track: Track = {
      id, kind: isReturn ? 'return' : isGroup ? 'group' : 'track', mixer, hold: asking.hold(),
      on: slider('track_activator'), pan: slider('panning'), fader: slider('volume'),
      name: '', color: 0, solo: 0, output: '', panningMode: 0, hasOutput: true,
      group: undefined, devices: undefined, sends: [], level: { value: NaN, db: '-inf' }, clips: {}, told: undefined,
    }
    tracks[id] = track
    watch(track)
  }
  const isHere = (track: Track) => tracks[track.id] === track
  function watch(track: Track): void {
    const { id, kind, mixer, hold } = track
    // It may be gone, or gone and back, before its turn comes.
    const add = (job: () => void) => { later(() => { if (isHere(track)) job() }) }
    add(() => {
      // It is announced with quotes around it when it has a space in it, so it is read again.
      hold.keep(id, 'name', { changed: () => { soon(track, 'name', readName) } })
      readName(track)
      hold.keepNumber(id, 'color', (now) => { track.color = now })
      hold.keepNumber(id, 'solo', (now) => { track.solo = now })
    })
    add(() => {
      // How this is announced is written down nowhere, so it is read again too.
      hold.keep(id, 'output_routing_type', { changed: () => { soon(track, 'output', readOutput) } })
      readOutput(track)
      hold.keep(id, 'devices', { read: (now) => { readDevices(track, idsIn(now).join()) } })
      hold.keepNumber(mixer, 'panning_mode', (now) => { track.panningMode = now })
      if (kind !== 'return') readGroup(track)
    })
    add(() => {
      keepSlider(hold, track.on)
      keepSlider(hold, track.pan)
    })
    add(() => {
      keepSlider(hold, track.fader, () => {
        // Only Live knows how loud a low fader is, and it cannot be asked from inside a report.
        soon(track, 'level', readLevel)
        changed()
      })
      readLevel(track)
      readSound(track)
    })
    add(() => {
      hold.keep(mixer, 'sends', { changed: () => { soon(track, 'sends', (track) => { readSends(track, false) }) } })
      readSends(track, false)
    })
    if (kind === 'track') add(() => { listener().met(track) })
  }

  /** `areNew`: a return came or went, so nothing that was watched on a send can be counted on. */
  function readSends(track: Track, areNew: boolean): void {
    const before = track.sends
    const now = idsIn(get(track.mixer, 'sends'))
    for (const { id, hold } of before) if (areNew || now.indexOf(id) < 0) hold.release()
    track.sends = now.map((id) => {
      const known = before.filter((one) => one.id === id)[0]
      if (known && !areNew) return known
      const one: Send = { id, hold: asking.hold(), value: 0, automation: 'none', state: 0, told: known?.told }
      later(() => {
        if (!isHere(track) || track.sends.indexOf(one) < 0) return
        keepSlider(one.hold, one)
        one.hold.keepNumber(id, 'state', (state) => { one.state = state })
      })
      return one
    })
  }
  function readDevices(track: Track, now: string): void {
    const before = track.devices
    track.devices = now
    if (before === undefined || before === now) return
    listener().changedDevices(track)
    // An instrument gives a MIDI track its sound. And the tool itself may have come here, or left.
    soon(track, 'sound', readSound)
    findOwn()
  }
  function readGroup(track: Track): void {
    const group = idsIn(get(track.id, 'group_track'))[0]
    if (group === track.group) return
    track.group = group
    listener().changedGroup(track)
    // Not everything that changes with it is sure to be announced.
    soon(track, 'output', readOutput)
  }
  function readName(track: Track): void {
    const name = textIn(get(track.id, 'name'))
    if (name === track.name) return
    track.name = name
    if (track.kind !== 'group') return
    // What goes to a group says so by the name of the group.
    for (const inside of ofSong()) if (inside.group === track.id) soon(inside, 'output', readOutput)
  }
  const readOutput = (track: Track) => { track.output = outputIn(get(track.id, 'output_routing_type')) }
  function readSound(track: Track): void {
    if (track.kind === 'track') track.hasOutput = numberIn(get(track.id, 'has_audio_output')) !== 0
  }
  function readLevel(track: Track): void {
    const { id, value } = track.fader
    if (track.level.value === value) return
    const db = levelOf(value, (now) => asking.words(id, now))
    if (db !== 'gone') track.level = { value, db }
  }

  // ---- What the others see ----

  const known = (ids: readonly string[]) => ids.map((id) => tracks[id]).filter((track) => track !== undefined)
  /** Every track and group, in Live's order. Also those that core is never told about. */
  const ofSong = () => known(order)
  const groupsAround = ({ group }: Track): readonly Track[] => {
    const around = group === undefined ? undefined : tracks[group]
    return around ? [around, ...groupsAround(around)] : []
  }

  return {
    watchLists, look, ofSong, groupsAround, isHere,
    returns: () => returns,
    withId: (id: Of) => tracks[id],
    /** Everything that core is told about, in Live's order, the returns last. The tracks of a group need it, also when the tool is on it. */
    listed: () => known(order.concat(returns)).filter(({ id, kind, hasOutput }) => (id !== own || kind === 'group') && hasOutput),
    /** Whether its sound goes where the picture takes it to go: to its group, or to the Master. */
    goesOn: ({ output, group }: Track) => (group === undefined ? output === 'Master' : isNamed(output, tracks[group]?.name ?? '')),
  }
}
