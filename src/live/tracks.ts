import type { Asking, Hold } from './asking'
import type { Stretch } from './clips'
import type { Automation, SentMixer } from './messages'
import type { Of } from './port'
import { idsIn, isNamed, levelOf, numberIn, outputIn, textIn } from './values'

type Slider = { readonly id: Of; value: number; automation: Automation }
export type Send = Slider & { readonly hold: Hold; state: number }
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
  level: { readonly value: number; readonly db: number | '-inf' }
  readonly clips: Record<Of, Stretch | undefined>
}

const automations = ['none', 'active', 'overridden'] as const

type Listener = {
  readonly met: (track: Track) => void
  readonly left: (track: Track) => void
  readonly changedGroup: (track: Track) => void
  readonly changedOrder: () => void
  readonly changedDevices: (track: Track) => void
}
export type Tracks = ReturnType<typeof tracksFor>
export function tracksFor(asking: Asking, changed: () => void, listener: () => Listener) {
  const { get, later, once } = asking
  const tracks: Record<string, Track | undefined> = {}
  let order: readonly string[] = []
  let returns: readonly string[] = []
  let trackOfTool: Of | undefined
  let wentMissing: Record<string, boolean> = {}

  function keepSlider(hold: Hold, slider: Slider, moved?: () => void): void {
    hold.keepNumber(slider.id, 'value', (now) => { slider.value = now }, moved)
    hold.keepNumber(slider.id, 'automation_state', (now) => { slider.automation = automations[now] ?? 'none' })
  }
  const soon = ({ id }: Track, what: string, job: (track: Track) => void) => {
    once(`${what} of ${id}`, () => {
      const trackNow = tracks[id]
      if (trackNow) job(trackNow)
    })
  }

  function watchLists(): void {
    const hold = asking.hold()
    const keepList = (property: string, ids: () => readonly string[]) => {
      later(() => {
        hold.keep('live_set', property, {
          read: (now) => {
            const there = idsIn(now)
            for (const id of ids()) if (there.indexOf(id) < 0) wentMissing[id] = true
          },
          changed: () => {
            listener().changedOrder()
            look()
          },
          repeated: look,
        })
      })
    }
    keepList('tracks', () => order)
    keepList('return_tracks', () => returns)
  }
  function look(): void {
    once('look', () => {
      const [before, returnsBefore] = [order.concat(returns), returns]
      order = idsIn(get('live_set', 'tracks'))
      returns = idsIn(get('live_set', 'return_tracks'))
      const all = order.concat(returns)
      const areReturnsNew = returns.join() !== returnsBefore.join() || returns.some((id) => wentMissing[id])
      for (const id of before) if (wentMissing[id] || all.indexOf(id) < 0) forget(id)
      wentMissing = {}
      findTrackOfTool()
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
  function findTrackOfTool(): void {
    once('track of the tool', () => {
      const master = idsIn(get('live_set', 'master_track'))[0]
      const up = (id: Of) => {
        const above = idsIn(get(id, 'canonical_parent'))[0]
        if (above === undefined || above === master || order.concat(returns).indexOf(above) >= 0) trackOfTool = above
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

  function meet(id: Of, isReturn: boolean): void {
    const isGroup = !isReturn && numberIn(get(id, 'is_foldable')) === 1
    const mixer = idsIn(get(id, 'mixer_device'))[0]
    if (mixer === undefined) return
    const slider = (name: string): Slider => ({ id: idsIn(get(mixer, name))[0] ?? '', value: 0, automation: 'none' })
    const track: Track = {
      id, kind: isReturn ? 'return' : isGroup ? 'group' : 'track', mixer, hold: asking.hold(),
      on: slider('track_activator'), pan: slider('panning'), fader: slider('volume'),
      name: '', color: 0, solo: 0, output: '', panningMode: 0, hasOutput: true,
      group: undefined, devices: undefined, sends: [], level: { value: NaN, db: '-inf' }, clips: {},
    }
    tracks[id] = track
    watch(track)
  }
  const isHere = (track: Track) => tracks[track.id] === track
  function watch(track: Track): void {
    const { id, kind, mixer, hold } = track
    const add = (job: () => void) => { later(() => { if (isHere(track)) job() }) }
    const readWhenAnnounced = (of: Of, property: string, read: (track: Track) => void) => {
      const readAgain = () => { soon(track, property, read) }
      hold.keep(of, property, { changed: readAgain, repeated: readAgain })
      read(track)
    }
    add(() => {
      readWhenAnnounced(id, 'name', readName)
      hold.keepNumber(id, 'color', (now) => { track.color = now })
      hold.keepNumber(id, 'solo', (now) => { track.solo = now })
    })
    add(() => {
      readWhenAnnounced(id, 'output_routing_type', readOutput)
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
        soon(track, 'level', readLevel)
        changed()
      })
      readLevel(track)
      readSound(track)
    })
    add(() => { readWhenAnnounced(mixer, 'sends', readSends) })
    if (kind === 'track') add(() => { listener().met(track) })
  }

  function readSends(track: Track, areNew = false): void {
    const before = track.sends
    const now = idsIn(get(track.mixer, 'sends'))
    for (const { id, hold } of before) if (areNew || now.indexOf(id) < 0) hold.release()
    track.sends = now.map((id) => {
      const known = before.filter((one) => one.id === id)[0]
      if (known && !areNew) return known
      const one: Send = { id, hold: asking.hold(), value: 0, automation: 'none', state: 0 }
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
    soon(track, 'sound', readSound)
    findTrackOfTool()
  }
  function readGroup(track: Track): void {
    const group = idsIn(get(track.id, 'group_track'))[0]
    if (group === track.group) return
    track.group = group
    listener().changedGroup(track)
    readOutputSoon(track)
  }
  function readName(track: Track): void {
    const name = textIn(get(track.id, 'name'))
    if (name === track.name) return
    track.name = name
    if (track.kind !== 'group') return
    for (const inside of ofSong()) if (inside.group === track.id) readOutputSoon(inside)
  }
  const readOutput = (track: Track) => { track.output = outputIn(get(track.id, 'output_routing_type')) }
  const readOutputSoon = (track: Track) => { soon(track, 'output_routing_type', readOutput) }
  function readSound(track: Track): void {
    if (track.kind === 'track') track.hasOutput = numberIn(get(track.id, 'has_audio_output')) !== 0
  }
  function readLevel(track: Track): void {
    const { id, value } = track.fader
    if (track.level.value === value) return
    const db = levelOf(value, (now) => asking.words(id, now))
    if (db !== 'gone') track.level = { value, db }
  }

  const known = (ids: readonly string[]) => ids.map((id) => tracks[id]).filter((track) => track !== undefined)
  const ofSong = () => known(order)
  const groupsAround = ({ group }: Track): readonly Track[] => {
    const around = group === undefined ? undefined : tracks[group]
    return around ? [around, ...groupsAround(around)] : []
  }

  const mixerOf = ({ on, pan, fader, level }: Track): SentMixer => ({
    on: on.value === 1, faderDb: level.db, pan: pan.value * 50,
    onAutomation: on.automation, faderAutomation: fader.automation, panAutomation: pan.automation,
  })

  return {
    mixerOf, watchLists, look, ofSong, groupsAround, isHere,
    returns: () => returns,
    withId: (id: Of) => tracks[id],
    places: () => order.concat(returns).map((id) => ({ id, name: tracks[id]?.name ?? '' })),
    listed: () => known(order.concat(returns)).filter(({ id, kind, hasOutput }) => (id !== trackOfTool || kind === 'group') && hasOutput),
    goesOn: ({ output, group }: Track) => (group === undefined ? output === 'Master' : isNamed(output, tracks[group]?.name ?? '')),
  }
}
