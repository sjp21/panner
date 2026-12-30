import { barsOf, changedIn, movedEdges, type Clip, type Stretch } from './clips'
import type { Sent, SentMixer, SentSource, SentState } from './messages'
import type { LiveSet, Of, Values } from './port'
import { idsIn, isNamed, isSame, levelOf, numberIn, outputIn, sameList, textIn } from './values'
import { workFor } from './work'

export type Following = {
  /** Every track, return and group in the list whose solo is on. */
  readonly soloed: () => readonly string[]
  /** Where tracks send their sound, and how many do. A name that holds the name of a track reads "a track". For the test device. */
  readonly outputs: () => Readonly<Record<string, number>>
  /** Stops watching everything, for when the device is taken out. */
  readonly stop: () => void
}

// All in milliseconds.
const sendEvery = 50
const clockEvery = 500
/** A repeat of a clip's edges is a fade only if nothing really changed this long before and after it. */
const fadeWait = 500
/** Live may announce clips many times a second during a drag. The rest of the time is Live's own. */
const clipsWait = 150
/** How long Live gets to finish a recording once playing stops. A guess. */
const recordingWait = 100

type Stops = (() => void)[]
type Slider = { readonly id: Of; value: number; automation: number }
type Send = Slider & { readonly stops: Stops; state: number; sent: string }
type Track = {
  readonly id: Of
  readonly kind: 'track' | 'return' | 'group'
  readonly mixer: Of
  readonly stops: Stops
  readonly on: Slider; readonly pan: Slider; readonly fader: Slider
  name: string; color: number; solo: number; output: string; panningMode: number; hasOutput: boolean
  group: Of | undefined
  devices: readonly string[] | undefined
  sends: readonly Send[]
  /** The level of the fader, and the number that it was worked out from. */
  level: { readonly value: number; readonly db: number | '-inf' }
  /** Where each clip is. Undefined until that was read. */
  readonly clips: Record<string, Stretch | undefined>
}
type Edited = { isAll: boolean; readonly stretches: Stretch[] }
type Clicked = { readonly id: Of; readonly track: Of; readonly stops: Stops; clip: Clip; changedAt: number; isFade: boolean; isBehind: boolean }

const automations = ['none', 'active', 'overridden'] as const
const automationOf = ({ automation }: Slider) => automations[automation] ?? 'none'

/**
 * Looks at the whole set once, then follows it. Everything it finds goes to `send`, laid out as in INTERFACE.md, "Messages for now".
 * What Live reports is only written down. Reading, working out and sending all happen later, because Live allows none of it inside a report.
 */
export function follow(outside: LiveSet, send: (message: Sent) => void): Following {
  const { live, work } = workFor(outside, workDone)
  const setStops: Stops = []
  const tracks: Record<string, Track | undefined> = {}
  let order: readonly string[] = []
  let returns: readonly string[] = []
  /** The track that holds the tool. It is never listed. */
  let own: Of | undefined
  /** What was missing from the list at some moment. If it is there now, it came back, and nothing watched on it works any more. */
  let gone: Record<string, boolean> = {}

  const song = { tempo: NaN, numerator: NaN, denominator: NaN, loopStart: NaN, loopLength: NaN, isPlaying: 0, at: 0 }
  let selected: Of | undefined
  let detail: Of | undefined
  let clicked: Clicked | undefined
  /** Clips that appeared while playing, so they may be growing: by clip, the track. */
  let growing: Record<string, Of> = {}

  let isStopped = false
  /** Everything was sent once. */
  let isStarted = false
  let isSendPlanned = false
  /** It was time to send, but something was still being read. */
  let isSendDue = false
  // What was sent last, so that only what is different now is sent.
  const sent: Record<string, string | undefined> = {}
  let sentSelected = 'none'
  const sentMixers: Record<string, string | undefined> = {}
  let listed: Record<string, boolean> = {}
  let edited: Record<string, Edited | undefined> = {}
  const edits: Record<string, number | undefined> = {}

  // ---- Watching ----

  type Heard = { readonly read: (now: Values) => void; readonly changed: () => void; readonly repeated?: () => void }
  /** Reads a value and watches it from then on. `read` gets it at once, and then each time that it is really different. */
  function keep(stops: Stops, of: Of, property: string, { read, changed, repeated }: Heard): void {
    let last = live.get(of, property)
    read(last)
    let isFirst = true
    stops.push(live.watch(of, property, (now) => {
      // The first report says what is there already.
      const wasFirst = isFirst
      isFirst = false
      // Nothing is left to stop once it was let go.
      if (isStopped || stops.length === 0) return
      if (!isSame(last, now)) {
        last = now
        read(now)
        changed()
      } else if (!wasFirst) repeated?.()
    }))
  }
  /** Something that is gone has no number. Then the last one stays. */
  const keepNumber = (stops: Stops, of: Of, property: string, write: (now: number) => void, changed = plan) => {
    keep(stops, of, property, { read: (now) => { if (!isNaN(numberIn(now))) write(numberIn(now)) }, changed })
  }
  function keepSlider(stops: Stops, slider: Slider): void {
    keepNumber(stops, slider.id, 'value', (now) => { slider.value = now })
    keepNumber(stops, slider.id, 'automation_state', (now) => { slider.automation = now })
  }
  const release = (stops: Stops) => { stops.splice(0).forEach(work.add) }

  const waiting: Record<string, boolean> = {}
  /** Does it later, but only once if it was already waiting under this name. */
  function soon(name: string, job: () => void): void {
    if (waiting[name]) return
    waiting[name] = true
    work.add(() => {
      waiting[name] = false
      job()
    })
  }

  /** The same for a track. It may have gone and come back by then, so this goes by its number. */
  const soonFor = ({ id }: Track, what: string, job: (track: Track) => void) => {
    soon(`${what} of ${id}`, () => {
      const track = tracks[id]
      if (track) job(track)
    })
  }

  // ---- Tracks ----

  function watchSet(): void {
    const lists = (ids: () => readonly string[]) => ({
      read: (now: Values) => {
        const there = idsIn(now)
        for (const id of ids()) if (there.indexOf(id) < 0) gone[id] = true
      },
      // Live never says that a track changed groups. It only announces the list, often without a change.
      changed: look, repeated: look,
    })
    work.add(() => { keep(setStops, 'live_set', 'tracks', lists(() => order)) })
    work.add(() => { keep(setStops, 'live_set', 'return_tracks', lists(() => returns)) })
    work.add(() => {
      keepNumber(setStops, 'live_set', 'tempo', (now) => { song.tempo = now })
      keepNumber(setStops, 'live_set', 'signature_numerator', (now) => { song.numerator = now })
      keepNumber(setStops, 'live_set', 'signature_denominator', (now) => { song.denominator = now })
    })
    work.add(() => {
      keepNumber(setStops, 'live_set', 'loop_start', (now) => { song.loopStart = now })
      keepNumber(setStops, 'live_set', 'loop_length', (now) => { song.loopLength = now })
      keepNumber(setStops, 'live_set', 'is_playing', (now) => { song.isPlaying = now }, () => { soon('playing', playingChanged) })
      readTime()
    })
    look()
    work.add(() => {
      keep(setStops, 'live_set view', 'selected_track', { read: (now) => { selected = idsIn(now)[0] }, changed: plan })
      keep(setStops, 'live_set view', 'detail_clip', { read: (now) => { detail = idsIn(now)[0] }, changed: click })
    })
  }
  const readTime = () => { song.at = Math.max(0, numberIn(live.get('live_set', 'current_song_time'))) }
  function playingChanged(): void {
    readTime()
    if (song.isPlaying !== 1) live.after(recordingWait, recordingStopped)
  }

  /** Reads which tracks there are, and gets to know the new ones. */
  function look(): void {
    soon('look', () => {
      const [before, returnsBefore] = [order.concat(returns), returns]
      order = idsIn(live.get('live_set', 'tracks'))
      returns = idsIn(live.get('live_set', 'return_tracks'))
      const all = order.concat(returns)
      const areReturnsNew = !sameList(returns, returnsBefore) || returns.some((id) => gone[id])
      for (const id of before) if (gone[id] || all.indexOf(id) < 0) forget(id)
      gone = {}
      findOwn()
      for (const id of all) {
        const track = tracks[id]
        if (!track) meet(id, returns.indexOf(id) >= 0)
        else {
          if (track.kind !== 'return') work.add(() => { readGroup(track) })
          if (areReturnsNew) work.add(() => { readSends(track, true) })
        }
      }
    })
  }
  function readGroup(track: Track): void {
    const group = idsIn(live.get(track.id, 'group_track'))[0]
    // Live then repeats almost everything about the track, which is no fade.
    if (group !== track.group && clicked?.track === track.id) clicked.changedAt = live.now()
    if (group === track.group) return
    track.group = group
    // Not everything that changes with it is sure to be announced.
    soonFor(track, 'output', readOutput)
  }

  /** The tool may sit in a rack, so this goes up until it reaches a track. */
  function findOwn(): void {
    soon('own', () => {
      const master = idsIn(live.get('live_set', 'master_track'))[0]
      const up = (id: Of) => {
        const above = idsIn(live.get(id, 'canonical_parent'))[0]
        if (above === undefined || above === master || order.concat(returns).indexOf(above) >= 0) own = above
        else work.add(() => { up(above) })
      }
      up('this_device')
    })
  }

  function meet(id: Of, isReturn: boolean): void {
    work.add(() => {
      const isGroup = !isReturn && numberIn(live.get(id, 'is_foldable')) === 1
      const mixer = idsIn(live.get(id, 'mixer_device'))[0]
      // It is gone again already. The next list will say so.
      if (mixer === undefined) return
      const slider = (name: string): Slider => ({ id: idsIn(live.get(mixer, name))[0] ?? '', value: 0, automation: 0 })
      const track: Track = {
        id, kind: isReturn ? 'return' : isGroup ? 'group' : 'track', mixer, stops: [],
        on: slider('track_activator'), pan: slider('panning'), fader: slider('volume'),
        name: '', color: 0, solo: 0, output: '', panningMode: 0, hasOutput: true,
        group: undefined, devices: undefined, sends: [], level: { value: NaN, db: '-inf' }, clips: {},
      }
      tracks[id] = track
      watchTrack(track)
    })
  }
  const isHere = (track: Track) => tracks[track.id] === track
  function watchTrack(track: Track): void {
    const { id, kind, mixer, stops } = track
    // It may be gone, or gone and back, before its turn comes.
    const add = (job: () => void) => { work.add(() => { if (isHere(track)) job() }) }
    add(() => {
      // It is announced with quotes around it when it has a space in it, so it is read again.
      keep(stops, id, 'name', { read: () => undefined, changed: () => { soonFor(track, 'name', readName) } })
      readName(track)
      keepNumber(stops, id, 'color', (now) => { track.color = now })
      keepNumber(stops, id, 'solo', (now) => { track.solo = now })
    })
    add(() => {
      // How this is announced is written down nowhere, so it is read again too.
      keep(stops, id, 'output_routing_type', { read: () => undefined, changed: () => { soonFor(track, 'output', readOutput) } })
      readOutput(track)
      keep(stops, id, 'devices', { read: (now) => { devicesAre(track, idsIn(now)) }, changed: plan })
      keepNumber(stops, mixer, 'panning_mode', (now) => { track.panningMode = now })
      if (kind !== 'return') readGroup(track)
    })
    add(() => {
      keepSlider(stops, track.on)
      keepSlider(stops, track.pan)
    })
    add(() => {
      const { fader } = track
      keepNumber(stops, fader.id, 'value', (now) => { fader.value = now }, () => {
        // Only Live knows how loud a low fader is, and it cannot be asked from inside a report.
        soonFor(track, 'level', readLevel)
        plan()
      })
      keepNumber(stops, fader.id, 'automation_state', (now) => { fader.automation = now })
      readLevel(track)
      readSound(track)
    })
    add(() => {
      keep(stops, mixer, 'sends', { read: () => undefined, changed: () => { soonFor(track, 'sends', (track) => { readSends(track, false) }) } })
      readSends(track, false)
    })
    if (kind !== 'track') return
    add(() => {
      const told = () => { clipsTold(track) }
      keep(stops, id, 'arrangement_clips', { read: () => undefined, changed: told, repeated: told })
      for (const clip of idsIn(live.get(id, 'arrangement_clips'))) {
        track.clips[clip] = undefined
        readPlace(track, clip, (at) => { track.clips[clip] = at })
      }
    })
  }
  function forget(id: Of): void {
    const track = tracks[id]
    if (!track) return
    release(track.stops)
    for (const { stops } of track.sends) release(stops)
    if (clicked?.track === id) unclick()
    tracks[id] = undefined
    // If it comes back, core needs all of it again.
    sentMixers[id] = undefined
  }

  /** `areNew`: a return came or went, so nothing that was watched on a send can be counted on. */
  function readSends(track: Track, areNew: boolean): void {
    const before = track.sends
    const now = idsIn(live.get(track.mixer, 'sends'))
    for (const { id, stops } of before) if (areNew || now.indexOf(id) < 0) release(stops)
    track.sends = now.map((id) => {
      const known = before.filter((one) => one.id === id)[0]
      if (known && !areNew) return known
      const one: Send = { id, stops: [], value: 0, automation: 0, state: 0, sent: known?.sent ?? '' }
      work.add(() => {
        if (!isHere(track) || track.sends.indexOf(one) < 0) return
        keepSlider(one.stops, one)
        keepNumber(one.stops, id, 'state', (state) => { one.state = state })
      })
      return one
    })
  }
  /** The first time it only says what is there. */
  function devicesAre(track: Track, now: readonly string[]): void {
    const before = track.devices
    track.devices = now
    if (!before || sameList(before, now)) return
    editOf(track.id).isAll = true
    // An instrument gives a MIDI track its sound. And the tool itself may have come here, or left.
    soonFor(track, 'sound', readSound)
    findOwn()
  }
  function readName(track: Track): void {
    const name = textIn(live.get(track.id, 'name'))
    if (name === track.name) return
    track.name = name
    if (track.kind !== 'group') return
    // What goes to a group says so by the name of the group.
    for (const id of order) {
      const inside = tracks[id]
      if (inside?.group === track.id) soonFor(inside, 'output', readOutput)
    }
  }
  const readOutput = (track: Track) => { track.output = outputIn(live.get(track.id, 'output_routing_type')) }
  function readSound(track: Track): void {
    if (track.kind === 'track') track.hasOutput = numberIn(live.get(track.id, 'has_audio_output')) !== 0
  }
  function readLevel(track: Track): void {
    const { id, value } = track.fader
    if (track.level.value === value) return
    const db = levelOf(value, (now) => live.words(id, now))
    if (db !== 'gone') track.level = { value, db }
  }

  // ---- Clips ----

  const editOf = (track: Of): Edited => edited[track] ?? (edited[track] = { isAll: false, stretches: [] })
  function editedIn(track: Of, stretches: readonly Stretch[]): void {
    if (stretches.length === 0) return
    editOf(track).stretches.push(...stretches)
    plan()
  }
  function readPlace(track: Track, clip: Of, found: (at: Stretch) => void): void {
    work.add(() => {
      const at = { from: numberIn(live.get(clip, 'start_time')), to: numberIn(live.get(clip, 'end_time')) }
      if (isNaN(at.from) || isNaN(at.to) || !isHere(track) || !(clip in track.clips)) return
      found(at)
      if (clip === detail) click()
    })
  }

  /** Tracks whose clips were announced since they were last read. Something may have happened to any clip on them. */
  let told: Record<Of, boolean> = {}
  let clipsState: 'quiet' | 'waiting' | 'reading' = 'quiet'
  let readFrom = 0
  let readNext = 0
  function clipsTold(track: Track): void {
    told[track.id] = true
    if (clipsState === 'quiet') readClipsSoon()
  }
  function readClipsSoon(): void {
    clipsState = 'waiting'
    live.after(Math.max(0, readNext - live.now()), () => { work.add(readAllClips) })
  }
  function readAllClips(): void {
    const isTold = told
    told = {}
    clipsState = 'reading'
    readFrom = live.now()
    // Of all tracks, because Live may say nothing about the one that lost a clip.
    for (const id of order) {
      const track = tracks[id]
      if (track?.kind === 'track') work.add(() => {
        if (!isHere(track)) return
        const before = Object.keys(track.clips)
        readClips(track)
        if (isTold[id]) for (const clip of before) if (track.clips[clip]) readPlace(track, clip, (at) => { clipIsAt(track, clip, at) })
      })
    }
  }
  /** Reads which clips are on the track. */
  function readClips(track: Track): void {
    const now = idsIn(live.get(track.id, 'arrangement_clips'))
    const left = Object.keys(track.clips).filter((clip) => now.indexOf(clip) < 0)
    const came = now.filter((clip) => !(clip in track.clips))
    for (const clip of left) {
      const was = track.clips[clip]
      delete track.clips[clip]
      if (was) editedIn(track.id, [was])
      if (clicked?.id === clip) unclick()
    }
    for (const clip of came) {
      track.clips[clip] = undefined
      readPlace(track, clip, (at) => {
        track.clips[clip] = at
        editedIn(track.id, [at])
        if (song.isPlaying === 1) growing[clip] = track.id
      })
    }
  }
  function clipIsAt(track: Track, clip: Of, at: Stretch): void {
    const was = track.clips[clip]
    if (clicked?.id === clip) readClicked()
    else if (was) {
      track.clips[clip] = at
      editedIn(track.id, movedEdges(was, at))
    }
  }
  function recordingStopped(): void {
    for (const clip of Object.keys(growing)) {
      const track = tracks[growing[clip] ?? '']
      if (track) readPlace(track, clip, (at) => { clipIsAt(track, clip, at) })
    }
    growing = {}
  }

  // ---- The clicked clip ----

  function unclick(): void {
    if (clicked) release(clicked.stops)
    clicked = undefined
  }
  function click(): void {
    soon('click', () => {
      const id = detail
      if (clicked && clicked.id === id) return
      // The clip that was clicked before has something to be read first, or its last change would be missed.
      if (clicked?.isBehind) {
        click()
        return
      }
      unclick()
      // A clip in the Session view is on no track's list, and is not part of the song.
      const track = order.map((one) => tracks[one]).filter((one) => id !== undefined && one?.clips[id] !== undefined)[0]
      if (id === undefined || !track) return
      const isAudio = numberIn(live.get(id, 'is_audio_clip')) === 1
      readClip(id, isAudio, (clip) => {
        const was = track.clips[id]
        if (!clip || detail !== id || clicked || !was) return
        clicked = { id, track: track.id, stops: [], clip, changedAt: -Infinity, isFade: false, isBehind: false }
        watchClicked(clicked)
        // It may have changed together with other clips, which Live does not say.
        track.clips[id] = clip
        editedIn(track.id, movedEdges(was, clip))
      })
    })
  }
  function watchClicked(now: Clicked): void {
    const { id, stops, clip: { isAudio } } = now
    const add = (job: () => void) => { work.add(() => { if (clicked === now) job() }) }
    const both = {
      read: () => undefined,
      changed: () => {
        now.isBehind = true
        readClicked()
      },
    }
    for (const property of ['end_time', 'start_marker', 'end_marker', 'looping', 'muted'].concat(isAudio ? ['warping', 'gain', 'pitch_coarse'] : [])) {
      add(() => { keep(stops, id, property, both) })
    }
    for (const property of ['loop_start', 'loop_end']) add(() => { keep(stops, id, property, { ...both, repeated: () => { maybeFade(now) } }) })
    // Something may have changed before all of it was watched.
    add(readClicked)
    if (isAudio) return
    add(() => {
      let isFirst = true
      stops.push(live.watch(id, 'notes', () => {
        const wasFirst = isFirst
        isFirst = false
        if (wasFirst || isStopped || stops.length === 0) return
        now.changedAt = live.now()
        editedIn(now.track, [now.clip])
      }))
    })
  }
  function readClip(id: Of, isAudio: boolean, found: (clip: Clip | undefined) => void): void {
    const read = (property: string) => numberIn(live.get(id, property))
    work.add(() => {
      const at = { from: read('start_time'), to: read('end_time'), startMarker: read('start_marker'), endMarker: read('end_marker') }
      const loop = { loopStart: read('loop_start'), loopEnd: read('loop_end'), looping: read('looping'), muted: read('muted') }
      work.add(() => {
        const sound = isAudio ? { warping: read('warping'), gain: read('gain'), pitch: read('pitch_coarse') } : { warping: NaN, gain: NaN, pitch: NaN }
        found(isNaN(at.from) || isNaN(at.to) ? undefined : { ...at, ...loop, ...sound, isAudio })
      })
    })
  }
  function readClicked(): void {
    soon('clicked clip', () => {
      const now = clicked
      if (!now) return
      readClip(now.id, now.clip.isAudio, (clip) => {
        const track = tracks[now.track]
        now.isBehind = false
        if (clicked !== now || !track || !clip) return
        const stretches = changedIn(now.clip, clip, song.tempo)
        now.clip = clip
        track.clips[now.id] = clip
        if (stretches.length > 0) now.changedAt = live.now()
        editedIn(now.track, stretches)
      })
    })
  }
  /** Live has no word for a fade. It only repeats both edges of the clip, as it also does during a trim: LIVE_CHECKLIST.md, "What Live reports". */
  function maybeFade(now: Clicked): void {
    if (now.isFade) return
    now.isFade = true
    const from = live.now() - fadeWait
    live.after(fadeWait, () => {
      now.isFade = false
      if (!isStopped && now.changedAt < from && tracks[now.track]?.clips[now.id]) editedIn(now.track, [now.clip])
    })
  }

  // ---- Sending ----

  /** Something is different, so it is sent soon, together with whatever else changes until then. */
  function plan(): void {
    if (isSendPlanned || isStopped) return
    isSendPlanned = true
    live.after(sendEvery, () => {
      isSendPlanned = false
      if (isStopped) return
      if (work.isDone()) sendChanges()
      else isSendDue = true
      // One that just came back is still being read.
      for (const track of all()) if (sentMixers[track.id] !== undefined) sendMixer(track)
    })
  }
  function workDone(): void {
    if (clipsState === 'reading') {
      clipsState = 'quiet'
      // At least twice as long as it took, so that Live gets most of the time.
      readNext = live.now() + Math.max(clipsWait, 2 * (live.now() - readFrom))
      if (Object.keys(told).length > 0) readClipsSoon()
    }
    // Work can follow on work without end, as during a drag. So this does not wait for a quiet moment.
    if (isSendDue) sendChanges()
    // The level of a fader may only be known now.
    plan()
  }

  const clock = () => { send({ kind: 'clock', now: live.now() }) }
  function sendIfNew(message: SentState): void {
    const text = JSON.stringify(message)
    if (sent[message.kind] === text) return
    sent[message.kind] = text
    send(message)
  }

  /** Everything that belongs in the list, in Live's order, the returns last. */
  function all(): readonly Track[] {
    const found: Track[] = []
    for (const id of order.concat(returns)) {
      const track = tracks[id]
      // Its tracks need the group, also when the tool is on it.
      if (track && (id !== own || track.kind === 'group') && track.hasOutput) found.push(track)
    }
    return found
  }
  function groupsAround({ group }: Track): Track[] {
    const around = group === undefined ? undefined : tracks[group]
    return around ? [around, ...groupsAround(around)] : []
  }
  function goesOn({ output, group }: Track): boolean {
    return group === undefined ? output === 'Master' : isNamed(output, tracks[group]?.name ?? '')
  }
  function sourceOf(track: Track): SentSource {
    const groups = groupsAround(track)
    const whole = [track, ...groups]
    const isUp = (one: Send | undefined) => one !== undefined && one.state !== 1 && (one.value > 0 || automationOf(one) === 'active')
    return {
      id: track.id, label: track.name, color: track.color, kind: track.kind === 'return' ? 'return' : 'track', groups: groups.map(({ id }) => id),
      feeds: returns.filter((id, i) => listed[id] && whole.some(({ sends }) => isUp(sends[i]))),
      drawable: whole.some(({ panningMode }) => panningMode === 1) ? 'split pan' : whole.every(goesOn) ? 'yes' : 'goes to another track',
    }
  }

  /** Everything except sliders that moved, and only when nothing is being read, so that the parts fit together. */
  function sendChanges(): void {
    isSendDue = false
    const [now, before] = [all(), listed]
    listed = {}
    for (const { id } of now) listed[id] = true
    const beatsPerBar = (song.numerator * 4) / song.denominator
    if (!isStarted) clock()
    let end = 0
    for (const id of order) {
      const clips = tracks[id]?.clips ?? {}
      for (const clip of Object.keys(clips)) end = Math.max(end, clips[clip]?.to ?? 0)
    }
    sendIfNew({ kind: 'song', end, beatsPerBar, tempo: song.tempo })
    sendIfNew({ kind: 'loop brace', from: song.loopStart, to: song.loopStart + song.loopLength })
    sendIfNew({ kind: 'sources',
      list: now.filter(({ kind }) => kind !== 'group').map(sourceOf),
      groups: now.filter(({ kind }) => kind === 'group').map(({ id, name, color }) => ({ id, label: name, color })),
    })
    for (const track of now) {
      // Core forgets the sliders of what was off the list for a while.
      if (before[track.id] && sentMixers[track.id] !== undefined) continue
      sentMixers[track.id] = undefined
      sendMixer(track)
    }
    for (const track of now) sendSends(track, before)
    for (const { id } of now) if (before[id]) sendEdits(id, beatsPerBar)
    edited = {}
    sendSelected()
    sendIfNew({ kind: 'playback', playing: song.isPlaying === 1, at: song.at })
    if (!isStarted) pulse()
    isStarted = true
  }

  /** The master, the tool's own track and a track without sound are not on the list. What was selected before then stays. */
  function sendSelected(): void {
    // Core forgets a selected track that leaves the list.
    if (sentSelected !== 'none' && !listed[sentSelected]) sent.selected = undefined
    if (selected !== undefined && listed[selected]) sentSelected = selected
    else if (isStarted) return
    sendIfNew({ kind: 'selected', source: sentSelected })
  }
  function sendMixer(track: Track): void {
    const { id, on, pan, fader } = track
    const mixer: SentMixer = {
      on: on.value === 1, faderDb: track.level.db, pan: pan.value * 50,
      onAutomation: automationOf(on), faderAutomation: automationOf(fader), panAutomation: automationOf(pan),
    }
    const text = JSON.stringify(mixer)
    if (sentMixers[id] === text) return
    sentMixers[id] = text
    clock()
    send({ kind: 'mixer moved', of: id, mixer })
  }
  function sendSends({ id: from, sends }: Track, before: Record<string, boolean>): void {
    sends.forEach((one, i) => {
      const to = returns[i]
      if (to === undefined || !listed[to]) return
      // Of a send that is new to core, only what is held by hand matters. The list says where the others go.
      const isNew = one.sent === '' || !before[from] || !before[to]
      const now = [one.value, one.automation, one.state].join(' ')
      if (!isNew && one.sent === now) return
      one.sent = now
      if (!isNew || automationOf(one) === 'overridden') send({ kind: 'send changed', from, to, automation: automationOf(one) })
    })
  }
  function sendEdits(id: Of, beatsPerBar: number): void {
    const what = edited[id]
    if (!what) return
    const bars = what.isAll ? 'all' : barsOf(what.stretches, beatsPerBar)
    if (bars.length === 0) return
    const edit = edits[id] = (edits[id] ?? 0) + 1
    send({ kind: 'edited', source: id, edit, bars })
  }
  function pulse(): void {
    live.after(clockEvery, () => {
      if (isStopped) return
      clock()
      pulse()
    })
  }

  watchSet()
  return {
    outputs: () => {
      const found: Record<string, number> = {}
      const names = all().map(({ name }) => name).filter((name) => name !== '')
      for (const track of all()) {
        const { output, group } = track
        const shown = group !== undefined && goesOn(track) ? 'its group' : names.some((name) => output.indexOf(name) >= 0) ? 'a track' : output === '' ? 'nothing that could be read' : output
        found[shown] = (found[shown] ?? 0) + 1
      }
      return found
    },
    soloed: () => all().filter(({ id, solo }) => listed[id] && solo === 1).map(({ id }) => id),
    stop: () => {
      isStopped = true
      work.stop()
      const stops = setStops.concat(clicked?.stops ?? [])
      for (const id of Object.keys(tracks)) {
        const track = tracks[id]
        if (track) stops.push(...track.stops, ...track.sends.reduce((all: Stops, one) => all.concat(one.stops), []))
      }
      stops.forEach((stop) => { stop() })
    },
  }
}
