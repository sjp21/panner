// A pretend Live 11, seen through the door in src/live/port.ts. A test does here what a user does in Live.
// It is as unkind as the real one was seen to be: HANDOFF.md, "What Live gives", and LIVE_CHECKLIST.md.
// Whatever Live would not allow ends up in `problems`. It knows nothing of the tests, so the built device can run against it too.
import type { LiveSet, Values } from '../src/live/port'

/** `automation` and `state` are Live's own numbers: HANDOFF.md, "What Live gives". */
export type Slider = {
  readonly kind: 'slider'; readonly what: 'pan' | 'fader' | 'switch' | 'send'
  id: string; value: number; automation: 0 | 1 | 2; state: 0 | 1 | 2
  /** What its automation does, by beat. */
  curve: ((beat: number) => number) | undefined
}
export type Clip = {
  readonly kind: 'clip'; id: string; track: Track; readonly audio: boolean
  start: number; end: number; startMarker: number; endMarker: number; loopStart: number; loopEnd: number
  looping: boolean; muted: boolean; warping: boolean; gain: number; pitch: number
}
export type Device = { readonly kind: 'device'; id: string; inside: Track | Chain; readonly instrument: boolean }
type Chain = { readonly kind: 'chain'; id: string; readonly rack: Device }
type Mixer = { readonly kind: 'mixer'; id: string; readonly track: Track }
export type Track = {
  readonly kind: 'track' | 'group' | 'return' | 'master'
  id: string; name: string; color: number; solo: boolean; output: string; split: boolean; readonly midi: boolean
  group: Track | undefined; clips: Clip[]; devices: Device[]
  readonly mixer: Mixer; readonly pan: Slider; readonly fader: Slider; readonly switch: Slider; sends: Slider[]
}
type Thing = Track | Mixer | Slider | Clip | Device | Chain | { readonly kind: 'song' | 'view'; id: string }

export type Manners = {
  /** When a watch gives its first report: before `watch` is done, or a little later. */
  readonly first?: 'at once' | 'later'
  /** Whether something that was deleted keeps Live's number for it after an undo. */
  readonly undone?: 'same number' | 'new number'
  /** Whether trimming the clicked clip also announces the clips of its track. Nobody has looked. */
  readonly trimsTellTheTrack?: boolean
  /** Where the tool is: right on its track, or in a rack in a rack. */
  readonly tool?: 'on its track' | 'in racks'
  /** How Live writes the group a track goes to: by its name, or with the number of a track in front. Which one is not known yet. */
  readonly namesGroups?: 'plainly' | 'with a number'
  /** How many milliseconds Live needs for each question. It stands still meanwhile. A watch took about 2 in the real one. */
  readonly cost?: number
}

type Watch = { readonly told: (values: Values) => void; readonly property: string; thing: Thing | undefined; hadFirst: boolean; stopped: boolean; uselessSince: number | undefined }
type Job = { readonly at: number; readonly work: () => void; readonly isPiece: boolean }

/** Watching something that nobody can use any more is a leak after this many milliseconds. */
const longAfter = 5000
/** Never announced by Live, although they can be read. */
const readOnly = ['current_song_time', 'master_track', 'mixer_device', 'has_audio_output', 'is_foldable', 'group_track', 'panning', 'volume', 'track_activator', 'canonical_parent', 'start_time', 'is_audio_clip']
/** The fader below -18 dB, as measured in LIVE_CHECKLIST.md. The last one is made up: nothing was measured there. */
const lowFader = [[0.4, -18], [0.3024, -24], [0.157, -40], [0, -80]] as const

const flag = (yes: boolean) => [yes ? 1 : 0]
const idOf = (thing: { readonly id: string } | undefined): Values => ['id', thing ? Number(thing.id) : 0]
const idsOf = (things: readonly { readonly id: string }[]): Values => things.flatMap(idOf)

function wordsFor(value: number): string {
  if (value === 0) return '-inf dB'
  const next = lowFader.findIndex(([at]) => at <= value)
  const [above, below] = [lowFader[next - 1], lowFader[next]]
  if (!above || !below) return `${(40 * (value - 0.85)).toFixed(1)} dB`
  return `${(below[1] + ((value - below[0]) / (above[0] - below[0])) * (above[1] - below[1])).toFixed(1)} dB`
}

export type PretendLive = ReturnType<typeof pretendLive>

export function pretendLive({ first = 'at once', undone = 'same number', trimsTellTheTrack = false, tool = 'on its track', namesGroups = 'plainly', cost = 0 }: Manners = {}) {
  const problems: string[] = []
  const complain = (problem: string) => { if (!problems.includes(problem)) problems.push(problem) }

  // Numbers go down, so that nothing comes out in the right order by luck.
  let lastNumber = 90_000
  const newId = () => String((lastNumber -= 7))
  const things = new Map<string, Thing>()
  const gone = new Set<string>()
  const everGone = new Set<string>()
  const add = <T extends Thing>(thing: T): T => {
    things.set(thing.id, thing)
    return thing
  }

  // The clock, and work for later. Live's own work and that of `after` take turns, in order.
  let now = 1_800_000_000_000
  let jobs: Job[] = []
  let inPiece = 0
  let busiest = 0
  let asked = 0
  const later = (milliseconds: number, work: () => void, isPiece = false) => { jobs.push({ at: now + milliseconds, work, isPiece }) }
  const endPiece = () => {
    busiest = Math.max(busiest, inPiece)
    inPiece = 0
  }

  // Watching
  const watches = new Map<Thing | undefined, Set<Watch>>()
  let reporting = false
  /** Reports the value to one watch. What the listener does meanwhile happens inside a report. */
  const report = (watch: Watch, values: Values) => {
    if (watch.stopped) return
    const before = reporting
    reporting = true
    try {
      watch.told([...values])
    } finally {
      reporting = before
    }
  }
  const giveFirst = (watch: Watch) => {
    if (watch.hadFirst) return
    watch.hadFirst = true
    report(watch, watch.thing && things.get(watch.thing.id) === watch.thing ? read(watch.thing, watch.property) ?? [] : [])
  }
  const announced = (thing: Thing, property: string): Values => {
    const values = read(thing, property) ?? []
    return property === 'name' ? values.map((name) => (typeof name === 'string' && name.includes(' ') ? `"${name}"` : name)) : values
  }
  /** Live announces a value, also when it did not change. */
  const tell = (thing: Thing, ...properties: readonly string[]) => {
    for (const property of properties) {
      for (const watch of [...watches.get(thing) ?? []].filter((watch) => watch.property === property)) {
        giveFirst(watch)
        report(watch, announced(thing, property))
      }
    }
  }
  /** Most things are announced twice. */
  const tellTwice = (thing: Thing, ...properties: readonly string[]) => tell(thing, ...properties, ...properties)

  // The set
  const song = add({ kind: 'song', id: newId() })
  const view = add({ kind: 'view', id: newId() })
  const slider = (what: Slider['what'], value: number): Slider => add({ kind: 'slider', what, id: newId(), value, automation: 0, state: 0, curve: undefined })
  const send = (kind: Track['kind']): Slider => {
    const made = slider('send', 0)
    // A return does not send to other returns until the user switches that on.
    if (kind === 'return') made.state = 1
    return made
  }
  let tracks: Track[] = []
  let returns: Track[] = []
  let [tempo, numerator, denominator, loopStart, loopLength, playing, position] = [120, 4, 4, 0, 16, false, 0]
  let detail: Clip | undefined
  let recording: Clip | undefined
  const makeTrack = (kind: Track['kind'], name: string, midi = false): Track => {
    const mixerId = newId()
    const track: Track = {
      kind, id: newId(), name, color: 0x3c78d8, solo: false, output: 'Master', split: false, midi, group: undefined, clips: [], devices: [],
      get mixer() { return mixer }, pan: slider('pan', 0), fader: slider('fader', 0.85), switch: slider('switch', 1), sends: returns.map(() => send(kind)),
    }
    const mixer: Mixer = add({ kind: 'mixer', id: mixerId, track })
    return add(track)
  }
  const master = makeTrack('master', 'Master')
  const toolTrack = makeTrack('track', 'The tool')
  tracks.push(toolTrack)
  const makeDevice = (inside: Track | Chain, instrument = false) => add<Device>({ kind: 'device', id: newId(), inside, instrument })
  const thisDevice = ((): Device => {
    const top = makeDevice(toolTrack)
    toolTrack.devices.push(top)
    if (tool === 'on its track') return top
    const inner = makeDevice(add<Chain>({ kind: 'chain', id: newId(), rack: top }))
    return makeDevice(add<Chain>({ kind: 'chain', id: newId(), rack: inner }))
  })()
  let selected: Track = toolTrack

  const hasSound = (track: Track) => !track.midi || track.devices.some(({ instrument }) => instrument)
  /** Live names the group itself. Seen in the real Live on 2026-12-30: "Group" was never said, for 52 tracks that go to theirs. */
  const outputOf = (track: Track) => {
    if (!hasSound(track)) return 'No Output'
    return track.output === 'Group' ? `${namesGroups === 'with a number' ? '7-' : ''}${track.group?.name ?? ''}` : track.output
  }

  /** What can be read, for each kind of thing. A property that is not here does not exist, or the table in HANDOFF.md does not have it. */
  function read(thing: Thing, property: string): Values | undefined {
    const properties = propertiesOf(thing)
    return Object.hasOwn(properties, property) ? properties[property] : undefined
  }
  function propertiesOf(thing: Thing): Readonly<Record<string, Values>> {
    switch (thing.kind) {
      case 'song':
        return {
          tracks: idsOf(tracks), return_tracks: idsOf(returns), master_track: idOf(master), tempo: [tempo], signature_numerator: [numerator], signature_denominator: [denominator],
          loop_start: [loopStart], loop_length: [loopLength], is_playing: flag(playing), current_song_time: [position], canonical_parent: idOf(undefined),
        }
      case 'view':
        return { selected_track: idOf(selected), detail_clip: idOf(detail) }
      case 'master':
        return { name: [thing.name], color: [thing.color], canonical_parent: idOf(song) }
      case 'track':
      case 'group':
      case 'return':
        return {
          name: [thing.name], color: [thing.color], solo: flag(thing.solo), devices: idsOf(thing.devices), mixer_device: idOf(thing.mixer), has_audio_output: flag(hasSound(thing)),
          output_routing_type: [`{"output_routing_type": {"display_name": ${JSON.stringify(outputOf(thing))}, "identifier": 7}}`], canonical_parent: idOf(song),
          ...(thing.kind !== 'return' && { is_foldable: flag(thing.kind === 'group'), group_track: idOf(thing.group) }),
          ...(thing.kind === 'track' && { arrangement_clips: idsOf(thing.clips) }),
        }
      case 'mixer': {
        const { split, sends, pan, fader, switch: on } = thing.track
        return { panning_mode: flag(split), sends: idsOf(sends), panning: idOf(pan), volume: idOf(fader), track_activator: idOf(on) }
      }
      case 'slider':
        return { value: [thing.value], automation_state: [thing.automation], state: [thing.state] }
      case 'clip':
        return {
          start_time: [thing.start], end_time: [thing.end], is_audio_clip: flag(thing.audio), start_marker: [thing.startMarker], end_marker: [thing.endMarker],
          loop_start: [thing.loopStart], loop_end: [thing.loopEnd], looping: flag(thing.looping), muted: flag(thing.muted),
          ...(thing.audio ? { warping: flag(thing.warping), gain: [thing.gain], pitch_coarse: [thing.pitch] } : { notes: ['bang'] }),
        }
      case 'device':
        return { canonical_parent: idOf(thing.inside) }
      case 'chain':
        return { canonical_parent: idOf(thing.rack) }
    }
  }

  // The door
  const paths: Readonly<Record<string, Thing>> = { live_set: song, 'live_set view': view, this_device: thisDevice }
  /** Finds a thing, and counts that it was asked for. */
  const ask = (doing: string, of: string, property: string): Thing | undefined => {
    inPiece += 1
    asked += 1
    now += cost
    if (reporting) complain(`${doing} ${property} from inside a report`)
    const thing = Object.hasOwn(paths, of) ? paths[of] : things.get(of)
    if (!thing && !gone.has(of) && !(of === '0' && doing === 'read')) complain(`${doing} ${property} of "${of}", which never existed`)
    return thing
  }
  const door: LiveSet = {
    get: (of, property) => {
      const thing = ask('read', of, property)
      if (!thing) return []
      const values = read(thing, property)
      if (!values) complain(`read ${property} of a ${thing.kind}, which has none`)
      if (property === 'notes') complain('read notes, which can only be watched')
      return [...values ?? []]
    },
    watch: (of, property, told) => {
      const thing = ask('watched', of, property)
      if (thing && !read(thing, property)) complain(`watched ${property} of a ${thing.kind}, which has none`)
      if (thing && readOnly.includes(property)) {
        complain(`watched ${property}, which Live never announces`)
        return () => undefined
      }
      const watch: Watch = { told, property, thing, hadFirst: false, stopped: false, uselessSince: thing ? undefined : now }
      const together = watches.get(thing) ?? new Set()
      watches.set(thing, together.add(watch))
      if (first === 'at once') giveFirst(watch)
      else later(9, () => giveFirst(watch))
      return () => {
        watch.stopped = true
        together.delete(watch)
      }
    },
    words: (of, value) => {
      const thing = ask('asked for words', of, 'value')
      if (!thing) return ''
      if (thing.kind !== 'slider') complain(`asked for words of a ${thing.kind}, which has no value`)
      return thing.kind === 'slider' && thing.what === 'fader' ? wordsFor(value) : String(value)
    },
    now: () => now,
    after: (milliseconds, work) => later(Math.max(1, milliseconds), work, true),
  }

  /** Every second: is anything watched that nobody can use any more? */
  const lookForLeaks = () => {
    for (const [thing, together] of watches) {
      const useless = !thing || things.get(thing.id) !== thing || (thing.kind === 'clip' && thing !== detail)
      for (const watch of together) {
        watch.uselessSince = useless ? watch.uselessSince ?? now : undefined
        if (watch.uselessSince !== undefined && now - watch.uselessSince > longAfter) {
          complain(`still watching ${watch.property} of a ${thing?.kind ?? 'thing'} that is ${thing?.kind === 'clip' ? 'gone or not the clicked clip' : 'gone'}`)
        }
      }
    }
    later(1000, lookForLeaks)
  }
  later(1000, lookForLeaks)

  // Time passes
  const everySlider = () => [...things.values()].filter((thing) => thing.kind === 'slider')
  const followCurves = () => {
    for (const one of everySlider()) {
      if (!one.curve || one.automation !== 1) continue
      one.value = one.curve(position)
      tell(one, 'value')
    }
  }
  let playedUntil = now
  const movePosition = () => {
    if (playing) position += ((now - playedUntil) / 60_000) * tempo
    playedUntil = now
    if (recording) recording.end = position
  }
  /** Which start of playback this is. A stop ends the ticking of the one before. */
  let start = 0
  const tick = (of: number) => {
    if (!playing || of !== start) return
    followCurves()
    // 35 to 40 times a second.
    later(27, () => tick(of))
  }
  const wait = (milliseconds: number) => {
    endPiece()
    const [began, until] = [now, now + milliseconds]
    for (;;) {
      const next = jobs.reduce<Job | undefined>((first, job) => (job.at <= until && (!first || job.at < first.at) ? job : first), undefined)
      if (!next) break
      jobs = jobs.filter((job) => job !== next)
      now = Math.max(now, next.at)
      if (now < began) throw new Error('The clock went back')
      movePosition()
      next.work()
      if (next.isPiece) endPiece()
      else inPiece = 0
    }
    now = Math.max(now, until)
    movePosition()
  }

  // Deleting, and undoing that
  let undos: (() => void)[] = []
  const partsOf = (track: Track): Thing[] => [track, track.mixer, track.pan, track.fader, track.switch, ...track.sends, ...track.clips, ...track.devices]
  /** Live keeps talking about something that is gone, without any values. */
  const vanish = (parts: readonly Thing[]) => {
    const left = parts.flatMap((thing) => [...watches.get(thing) ?? []])
    for (const thing of parts) {
      things.delete(thing.id)
      gone.add(thing.id)
      everGone.add(thing.id)
      // What watched it stays with a thing that never comes back, also when Live gives out the same number again.
      const together = watches.get(thing)
      if (together) {
        const ghost = { ...thing }
        watches.delete(thing)
        watches.set(ghost, together)
        for (const watch of together) watch.thing = ghost
      }
    }
    for (const wait of [0, 40, 400]) {
      const report = () => left.forEach((watch) => { if (!watch.stopped) watch.told([]) })
      if (wait === 0) inReport(report)
      else later(wait, () => inReport(report))
    }
    if (detail && !things.has(detail.id)) {
      detail = undefined
      tell(view, 'detail_clip')
    }
  }
  const inReport = (work: () => void) => {
    reporting = true
    try {
      work()
    } finally {
      reporting = false
    }
  }
  const comeBack = (parts: readonly Thing[]) => {
    for (const thing of parts) {
      if (undone === 'new number') thing.id = newId()
      gone.delete(thing.id)
      add(thing)
    }
  }

  const within = (track: Track | undefined, group: Track): boolean => track?.group !== undefined && (track.group === group || within(track.group, group))
  /** Moving a track in or out of a group repeats almost everything about it. */
  const repeatAll = (track: Track) => {
    tell(track, 'name', 'color', 'solo', 'devices', 'output_routing_type')
    if (track.kind === 'track') tell(track, 'arrangement_clips')
    tell(track.mixer, 'panning_mode', 'sends')
    for (const one of [track.pan, track.fader, track.switch, ...track.sends]) tell(one, 'value', 'automation_state', 'state')
  }
  const putAfter = (block: readonly Track[], last: Track | undefined) => {
    const others = tracks.filter((track) => !block.includes(track))
    others.splice(last ? others.indexOf(last) + 1 : others.length, 0, ...block)
    tracks = others
  }
  const regroup = (track: Track, group: Track | undefined) => {
    track.group = group
    if (track.output === 'Master' || track.output === 'Group') track.output = group ? 'Group' : 'Master'
  }

  return {
    door, problems, tracks: (): readonly Track[] => tracks, returns: (): readonly Track[] => returns, toolTrack, master, wait,
    now: () => now,
    song: () => ({ tempo, numerator, denominator, loopStart, loopLength, playing, position }),
    selected: () => selected,
    clicked: () => detail,
    /** The most that was read, watched and asked for in one piece of work. */
    busiest: () => {
      endPiece()
      return busiest
    },
    /** How much was read, watched and asked for so far. */
    asked: () => asked,
    /** Whether Live ever deleted what had this number. */
    wasDeleted: (id: string) => everGone.has(id),
    /** What is being watched now, such as "clip gain 89993". */
    watching: () => [...watches].flatMap(([thing, together]) => [...together].map(({ property }) => `${thing?.kind ?? 'nothing'} ${property} ${thing?.id ?? ''}`)),

    // Tracks
    addTrack: ({ name = 'Track', midi = false, inside }: { readonly name?: string; readonly midi?: boolean; readonly inside?: Track } = {}): Track => {
      undos = []
      const track = makeTrack('track', name, midi)
      regroup(track, inside)
      putAfter([track], inside && tracks.filter((one) => one === inside || within(one, inside)).at(-1))
      tellTwice(song, 'tracks')
      return track
    },
    addReturn: (name = 'Reverb'): Track => {
      undos = []
      // Everything gets a send for it first.
      for (const track of [...tracks, ...returns]) track.sends = [...track.sends, send(track.kind)]
      const made = makeTrack('return', name)
      returns = [...returns, made]
      made.sends = returns.map(() => send('return'))
      for (const { mixer } of [...tracks, ...returns]) tell(mixer, 'sends')
      tell(song, 'return_tracks')
      return made
    },
    /** Puts tracks that are next to each other in a new group, at the place of the first one. */
    makeGroup: (name: string, inside: readonly Track[]): Track => {
      undos = []
      const group = makeTrack('group', name)
      const top = inside[0]
      if (!top) throw new Error('a group needs a track')
      regroup(group, top.group)
      const block = tracks.filter((track) => inside.some((one) => one === track || within(track, one)))
      tracks.splice(tracks.indexOf(top), 0, group)
      for (const track of inside) regroup(track, group)
      putAfter(block, group)
      tell(song, 'tracks')
      block.forEach(repeatAll)
      return group
    },
    /** Into the group, as the last one in it, or out of the one it is in, right below it. */
    moveToGroup: (track: Track, group: Track | undefined) => {
      undos = []
      const block = tracks.filter((one) => one === track || within(one, track))
      const [from, others] = [track.group, tracks.filter((one) => !block.includes(one))]
      const near = group ?? from
      regroup(track, group)
      putAfter(block, near && others.filter((one) => one === near || within(one, near)).at(-1))
      tell(song, 'tracks')
      block.forEach(repeatAll)
    },
    ungroup: (group: Track) => {
      undos = []
      const inside = tracks.filter((track) => track.group === group)
      for (const track of inside) regroup(track, group.group)
      tracks = tracks.filter((track) => track !== group)
      if (selected === group) selected = inside[0] ?? toolTrack
      vanish(partsOf(group))
      tell(song, 'tracks')
      inside.forEach(repeatAll)
      tell(view, 'selected_track')
    },
    /** A track or group with everything in it, or a return. */
    remove: (track: Track) => {
      const before = { tracks, returns, sends: new Map([...tracks, ...returns].map((one) => [one, one.sends])), selected }
      const block = track.kind === 'return' ? [track] : tracks.filter((one) => one === track || within(one, track))
      const number = returns.indexOf(track)
      const lost = number < 0 ? [] : [...tracks, ...returns].filter((one) => one !== track).flatMap(({ sends }) => sends.slice(number, number + 1))
      const parts = [...block.flatMap(partsOf), ...lost]
      const below = tracks.slice(tracks.indexOf(track)).find((one) => !block.includes(one))
      tracks = tracks.filter((one) => !block.includes(one))
      returns = returns.filter((one) => one !== track)
      if (number >= 0) for (const one of [...tracks, ...returns]) one.sends = one.sends.filter((_, i) => i !== number)
      if (block.includes(selected)) selected = below ?? tracks.at(-1) ?? toolTrack
      vanish(parts)
      if (number >= 0) for (const { mixer } of [...tracks, ...returns]) tell(mixer, 'sends')
      tell(song, number < 0 ? 'tracks' : 'return_tracks')
      if (selected !== before.selected) tell(view, 'selected_track')
      undos.push(() => {
        ({ tracks, returns } = before)
        comeBack(parts)
        for (const [one, sends] of before.sends) one.sends = sends
        if (number >= 0) for (const { mixer } of [...tracks, ...returns]) tell(mixer, 'sends')
        tell(song, number < 0 ? 'tracks' : 'return_tracks')
      })
    },
    /** Takes back the last thing that was deleted, unless something was added or moved since. */
    undo: () => undos.pop()?.(),
    rename: (track: Track, name: string) => {
      track.name = name
      tellTwice(track, 'name')
    },
    recolor: (track: Track, color: number) => {
      track.color = color
      tellTwice(track, 'color')
    },
    setSolo: (track: Track, on: boolean) => {
      track.solo = on
      tellTwice(track, 'solo')
    },
    setSplitPan: (track: Track, on: boolean) => {
      track.split = on
      tellTwice(track.mixer, 'panning_mode')
    },
    sendOutputTo: (track: Track, output: string) => {
      track.output = output
      tellTwice(track, 'output_routing_type')
    },

    // Sliders and switches
    /** By hand. That takes it over from its automation. */
    turn: (one: Slider, value: number) => {
      one.value = value
      tellTwice(one, 'value')
      if (one.automation !== 1) return
      one.automation = 2
      tell(one, 'automation_state')
    },
    /** Switches a send on or off, by its own switch. */
    switchSend: (one: Slider, on: boolean) => {
      one.state = on ? 0 : 1
      tellTwice(one, 'state')
    },
    automate: (one: Slider, curve: (beat: number) => number) => {
      one.curve = curve
      one.automation = 1
      one.value = curve(position)
      tell(one, 'automation_state', 'value')
    },
    /** Live's own button: gives back everything that was taken over by hand. */
    backToArrangement: () => {
      for (const one of everySlider().filter(({ automation }) => automation === 2)) {
        one.automation = 1
        one.value = one.curve?.(position) ?? one.value
        tell(one, 'value', 'automation_state')
      }
    },

    // Clips
    addClip: (track: Track, start: number, end: number, more: Partial<Pick<Clip, 'looping' | 'warping' | 'gain'>> & { readonly loopLength?: number } = {}): Clip => {
      undos = []
      const { loopLength: length = end - start, ...rest } = more
      const clip = add<Clip>({
        kind: 'clip', id: newId(), track, audio: !track.midi, start, end, startMarker: 0, endMarker: length, loopStart: 0, loopEnd: length,
        looping: false, muted: false, warping: true, gain: 0.4, pitch: 0, ...rest,
      })
      track.clips = [...track.clips, clip]
      tell(track, 'arrangement_clips')
      return clip
    },
    removeClip: (clip: Clip) => {
      const { track } = clip
      const before = track.clips
      track.clips = before.filter((one) => one !== clip)
      vanish([clip])
      tell(track, 'arrangement_clips')
      undos.push(() => {
        track.clips = before
        comeBack([clip])
        tell(track, 'arrangement_clips')
      })
    },
    /** Live puts a new clip in its place. A track that lost one to another track is not told. */
    moveClip: (clip: Clip, start: number, track = clip.track): Clip => {
      undos = []
      const moved = add<Clip>({ ...clip, id: newId(), track, start, end: start + clip.end - clip.start })
      const wasClicked = clip === detail
      clip.track.clips = clip.track.clips.filter((one) => one !== clip)
      track.clips = [...track.clips, moved]
      vanish([clip])
      tell(track, 'arrangement_clips')
      if (wasClicked) detail = moved
      if (wasClicked) tell(view, 'detail_clip')
      return moved
    },
    /** Drags an edge. What is left plays the same as before. */
    trim: (clip: Clip, { start = clip.start, end = clip.end }: { readonly start?: number; readonly end?: number }) => {
      // Without Warp, Live gives the places inside a clip in seconds.
      const inside = (beats: number) => (clip.audio && !clip.warping ? (beats * 60) / tempo : beats)
      const [left, right] = [inside(start - clip.start), inside(end - clip.end)]
      clip.startMarker += left
      if (!clip.looping) {
        clip.loopStart += left
        clip.loopEnd += right
        clip.endMarker += right
      }
      clip.start = start
      clip.end = end
      // The loop points are repeated, also when they did not change.
      tell(clip, 'loop_start', 'loop_end')
      if (left !== 0) tell(clip, 'start_marker')
      if (right !== 0) tell(clip, 'end_marker', 'end_time')
      if (clip !== detail || trimsTellTheTrack) tell(clip.track, 'arrangement_clips')
      if (clip === detail) tell(clip, 'loop_start', 'loop_end')
    },
    /** The first part stays what it was, and the rest becomes a new clip. */
    splitClip: (clip: Clip, at: number): Clip => {
      undos = []
      const rest = add<Clip>({ ...clip, id: newId(), start: at, startMarker: clip.startMarker + at - clip.start, loopStart: clip.looping ? clip.loopStart : clip.loopStart + at - clip.start })
      if (!clip.looping) clip.loopEnd = clip.endMarker = rest.startMarker
      clip.end = at
      clip.track.clips = [...clip.track.clips, rest]
      tell(clip, 'loop_end', 'end_marker', 'end_time')
      tell(clip.track, 'arrangement_clips')
      return rest
    },
    /** What the panel of the clicked clip can change. */
    changeClip: (clip: Clip, change: Partial<Pick<Clip, 'gain' | 'muted' | 'warping' | 'pitch' | 'looping' | 'loopStart' | 'loopEnd' | 'startMarker'>>) => {
      Object.assign(clip, change)
      const names = { gain: 'gain', muted: 'muted', warping: 'warping', pitch: 'pitch_coarse', looping: 'looping', loopStart: 'loop_start', loopEnd: 'loop_end', startMarker: 'start_marker' }
      for (const [key, name] of Object.entries(names)) if (Object.hasOwn(change, key)) tell(clip, name)
    },
    /** All that Live says is that something about the notes changed. */
    editNotes: (clip: Clip) => tell(clip, 'notes'),
    /** The only sign is that Live repeats the loop points: 63 times in under a second. */
    fade: (clip: Clip) => {
      for (let i = 0; i < 63; i += 1) later(i * 14, () => tell(clip, 'loop_start', 'loop_end'))
    },
    click: (clip: Clip | undefined) => {
      detail = clip
      tellTwice(view, 'detail_clip')
    },

    // Devices
    addDevice: (track: Track, { instrument = false, at = track.devices.length }: { readonly instrument?: boolean; readonly at?: number } = {}): Device => {
      const device = makeDevice(track, instrument)
      const before = outputOf(track)
      track.devices = [...track.devices.slice(0, at), device, ...track.devices.slice(at)]
      tell(track, 'devices')
      if (outputOf(track) !== before) tell(track, 'output_routing_type')
      return device
    },
    removeDevice: (track: Track, device: Device) => {
      const before = outputOf(track)
      track.devices = track.devices.filter((one) => one !== device)
      vanish([device])
      tell(track, 'devices')
      if (outputOf(track) !== before) tell(track, 'output_routing_type')
    },
    /** To another place on the same track, or to another track. */
    moveDevice: (device: Device, from: Track, to: Track, at: number) => {
      from.devices = from.devices.filter((one) => one !== device)
      to.devices = [...to.devices.slice(0, at), device, ...to.devices.slice(at)]
      device.inside = to
      tell(from, 'devices')
      if (from !== to) tell(to, 'devices')
    },
    /** Nothing that is watched changes. Live repeats the list. */
    switchDevice: (track: Track) => tellTwice(track, 'devices'),

    // The song
    select: (track: Track) => {
      selected = track
      tellTwice(view, 'selected_track')
    },
    play: () => {
      playing = true
      start += 1
      playedUntil = now
      tellTwice(song, 'is_playing')
      tick(start)
    },
    stop: () => {
      playing = false
      // What was recorded is not announced again.
      recording = undefined
      tellTwice(song, 'is_playing')
    },
    /** Clicking somewhere in the song while it is stopped moves automated sliders to what they are there. */
    clickAt: (beat: number) => {
      position = beat
      followCurves()
    },
    /** Starts playing, and makes a clip that grows until the song stops. */
    record(track: Track) {
      recording = this.addClip(track, position, position)
      this.play()
    },
    setTempo: (to: number) => {
      tempo = to
      tellTwice(song, 'tempo')
    },
    setSignature: (over: number, under: number) => {
      numerator = over
      tell(song, 'signature_numerator')
      denominator = under
      tell(song, 'signature_denominator')
    },
    setLoop: (from: number, to: number) => {
      loopStart = from
      tell(song, 'loop_start')
      loopLength = to - from
      tell(song, 'loop_length')
    },
    /** Live says everything again. Only the loop points of a clip and its notes are left out, because there a repeat means something. */
    repeatEverything: () => {
      for (const [thing, together] of [...watches]) {
        if (!thing || things.get(thing.id) !== thing) continue
        for (const { property } of [...together]) if (!['loop_start', 'loop_end', 'notes'].includes(property)) tell(thing, property)
      }
    },
  }
}
