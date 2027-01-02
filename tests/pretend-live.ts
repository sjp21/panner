import { plannerFor, type ChooseForAnInput, type LiveSet } from '../src/live/without-max'

export type Values = ReturnType<LiveSet['get']>

type ByBeat = (beat: number) => number
export type Slider = {
  readonly kind: 'slider'; readonly what: 'pan' | 'fader' | 'switch' | 'send'
  id: string; value: number; automation: 0 | 1 | 2; state: 0 | 1 | 2
  curve: ByBeat | undefined
}
export type Clip = {
  readonly kind: 'clip'; id: string; track: Track; readonly audio: boolean
  start: number; end: number; startMarker: number; endMarker: number; loopStart: number; loopEnd: number
  looping: boolean; muted: boolean; warping: boolean; warpMode: number; gain: number; pitch: number; detune: number
}
type ClipChange = Partial<Omit<Clip, 'kind' | 'id' | 'track' | 'audio'>>
export type Slot = { readonly kind: 'slot'; id: string; clip: Clip | undefined }
export type Device = { readonly kind: 'device'; id: string; inside: Track | Chain; readonly instrument: boolean; latency: number; chains: Chain[]; inputs: Input[] }
export type Chain = { readonly kind: 'chain'; id: string; readonly rack: Device; devices: Device[] }
type Input = { readonly kind: 'input'; id: string; readonly device: Device; type: Track | 'Ext. In' | 'Resampling' | 'No Input'; channel: string }
type Mixer = { readonly kind: 'mixer'; id: string; readonly track: Track }
export type Track = {
  readonly kind: 'track' | 'group' | 'return' | 'master'
  id: string; name: string; color: number; solo: boolean; output: string; split: boolean; readonly midi: boolean
  /** `monitor`: 0 is In, 1 is Auto and 2 is Off. */
  takesIn: string | Track; armed: boolean; monitor: 0 | 1 | 2
  /** It can't be armed then. That Live has no arm button and no monitor for it is how it is for a group. */
  frozen: boolean
  group: Track | undefined; clips: Clip[]; slots: Slot[]; devices: Device[]
  readonly mixer: Mixer; readonly pan: Slider; readonly fader: Slider; readonly switch: Slider; sends: Slider[]
}
type Thing = Track | Mixer | Slider | Clip | Slot | Device | Chain | Input | { readonly kind: 'song' | 'view'; id: string }

export type Manners = {
  readonly first?: 'at once' | 'later'
  readonly undone?: 'same number' | 'new number'
  readonly trimsTellTheTrack?: boolean
  readonly tool?: 'on its track' | 'in racks'
  readonly trimsMoveTheHiddenLoop?: boolean
  readonly tellsWhereAMovedTrackGoes?: boolean
  readonly tellsWhatInputsHear?: boolean
  readonly namesGroups?: 'plainly' | 'with a number'
  readonly questionTakes?: number
  readonly positionIsOldByUpTo?: number
  /** After another place was clicked, Live goes on telling the place of the last stop until this long after play. Seen in Live 11.3.43. */
  readonly tellsTheLastStopFor?: number
}

type Watch = { readonly told: (values: Values) => void; readonly property: string; thing: Thing | undefined; hadFirst: boolean; stopped: boolean; uselessSince: number | undefined }
type Job = { readonly at: number; readonly work: () => void; readonly wakes: { next: number } | undefined }

const plainClip = { looping: false, muted: false, warping: true, warpMode: 0, gain: 0.4, pitch: 0, detune: 0 }
const named: Readonly<Record<keyof ClipChange, string>> = { start: 'start_time', end: 'end_time', startMarker: 'start_marker', endMarker: 'end_marker', loopStart: 'loop_start', loopEnd: 'loop_end', looping: 'looping', muted: 'muted', warping: 'warping', warpMode: 'warp_mode', gain: 'gain', pitch: 'pitch_coarse', detune: 'pitch_fine' }
const changeable = ['start', 'end', 'startMarker', 'endMarker', 'loopStart', 'loopEnd', 'looping', 'muted', 'warping', 'warpMode', 'gain', 'pitch', 'detune'] as const
const lateFirstReport = 9
/** Max runs the tool's next piece of work at its next wake-up, and not sooner: LIVE_CHECKLIST.md, "Keeping up with a real song". */
const betweenWakes = 10
/** Of clips that are not clicked, only their notes may be watched, and only of so many. */
const mostNotesWatched = 64
const leaksAfter = 5000
const betweenAutomationReports = 27
const meansSomethingWhenRepeated = ['loop_start', 'loop_end', 'notes']
/** What Live answers is then no name of an input. */
const unreadable = 'nothing that can be read'
const neverAnnounced = ['current_song_time', 'master_track', 'mixer_device', 'has_audio_output', 'has_midi_input', 'has_audio_input', 'can_be_armed', 'is_foldable', 'group_track', 'panning', 'volume', 'track_activator', 'canonical_parent', 'start_time', 'is_audio_clip', 'can_undo', 'can_redo']
/** Read, these are text. Announced, they are an object of which nothing is known. Seen in Live 11.3.43 on 2027-01-02 for the input of a track; the others are of the same kind, which Live calls "dict". */
const announcedAsAnObject = ['input_routing_type', 'output_routing_type', 'routing_type', 'routing_channel']
const madeUp = [0, -80] as const
const inputsOfTheTool = 32
const scenesAtTheStart = 8
const placesToListen = ['Pre FX', 'Post FX', 'Post Mixer']
const keepsAChoiceAfter = 15
const choice = (display_name: string, identifier: number) => ({ display_name, identifier })
const asText = (property: string, found: unknown): Values => [JSON.stringify({ [property]: found })]
const measuredFader = [[0.4, -18], [0.3024, -24], [0.157, -40], madeUp] as const

const withOtherLastDigits = (value: unknown) => (typeof value === 'number' && !Number.isInteger(value) ? value + 1e-9 : value)
const flag = (yes: boolean) => [yes ? 1 : 0]
const idOf = (thing: { readonly id: string } | undefined): Values => ['id', thing ? Number(thing.id) : 0]
const idsOf = (things: readonly { readonly id: string }[]): Values => things.flatMap(idOf)

function wordsFor(value: number): string {
  if (value === 0) return '-inf dB'
  const next = measuredFader.findIndex(([at]) => at <= value)
  const [above, below] = [measuredFader[next - 1], measuredFader[next]]
  if (!above || !below) return `${(40 * (value - 0.85)).toFixed(1)} dB`
  return `${(below[1] + ((value - below[0]) / (above[0] - below[0])) * (above[1] - below[1])).toFixed(1)} dB`
}

export type PretendLive = ReturnType<typeof pretendLive>

export function pretendLive({ first = 'at once', undone = 'same number', trimsTellTheTrack = false, trimsMoveTheHiddenLoop = true, tellsWhereAMovedTrackGoes = true, tellsWhatInputsHear = true, tool = 'on its track', namesGroups = 'plainly', questionTakes = 0, positionIsOldByUpTo = 0, tellsTheLastStopFor = 0 }: Manners = {}) {
  const problems: string[] = []
  const complain = (problem: string) => { if (!problems.includes(problem)) problems.push(problem) }

  let lowestNumber = 90_000
  const newId = () => String((lowestNumber -= 7))
  const things = new Map<string, Thing>()
  const deleted = new Set<string>()
  const add = <T extends Thing>(thing: T): T => {
    things.set(thing.id, thing)
    return thing
  }

  let now = 1_800_000_000_000
  let busyUntil = now
  let jobs: Job[] = []
  let inPiece = 0
  let busiest = 0
  let asked = 0
  const later = (milliseconds: number, work: () => void, wakes?: { next: number }) => { jobs.push({ at: now + milliseconds, work, wakes }) }
  const whenRun = ({ at, wakes }: Job) => (wakes ? Math.max(at, busyUntil, wakes.next) : at)
  const endPiece = () => {
    busiest = Math.max(busiest, inPiece)
    inPiece = 0
  }

  const watches = new Map<Thing | undefined, Set<Watch>>()
  let reporting = false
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
    report(watch, watch.thing && things.get(watch.thing.id) === watch.thing ? announced(watch.thing, watch.property) : [])
  }
  const announced = (thing: Thing, property: string): Values => {
    const values = read(thing, property) ?? []
    if (announcedAsAnObject.includes(property)) return [{}]
    return property === 'name' ? values.map((name) => (typeof name === 'string' && name.includes(' ') ? `"${name}"` : name)) : values
  }
  const tell = (thing: Thing, ...properties: readonly string[]) => {
    for (const property of properties) {
      for (const watch of [...watches.get(thing) ?? []].filter((watch) => watch.property === property)) {
        giveFirst(watch)
        report(watch, announced(thing, property))
      }
    }
  }
  const tellTwice = (thing: Thing, ...properties: readonly string[]) => tell(thing, ...properties, ...properties)

  const song = add({ kind: 'song', id: newId() })
  const view = add({ kind: 'view', id: newId() })
  const slider = (what: Slider['what'], value: number): Slider => add({ kind: 'slider', what, id: newId(), value, automation: 0, state: 0, curve: undefined })
  const send = (kind: Track['kind']): Slider => {
    const made = slider('send', 0)
    const startsSwitchedOff = kind === 'return'
    if (startsSwitchedOff) made.state = 1
    return made
  }
  let tracks: Track[] = []
  let returns: Track[] = []
  let [tempo, numerator, denominator, loopStart, loopLength, looping, playing, position] = [120, 4, 4, 0, 16, false, false, 0]
  let detail: Clip | undefined
  let recording: Clip | undefined
  let scenes = scenesAtTheStart
  let isAwayFromArrangement = false
  const makeSlot = () => add<Slot>({ kind: 'slot', id: newId(), clip: undefined })
  const makeTrack = (kind: Track['kind'], name: string, midi = false): Track => {
    const mixerId = newId()
    const track: Track = {
      kind, id: newId(), name, color: 0x3c78d8, solo: false, output: 'Master', split: false, midi, takesIn: midi ? 'All Ins' : 'Ext. In', armed: false, monitor: 1, frozen: false, group: undefined, clips: [], slots: kind === 'track' ? Array.from({ length: scenes }, makeSlot) : [], devices: [],
      get mixer() { return mixer }, pan: slider('pan', 0), fader: slider('fader', 0.85), switch: slider('switch', 1), sends: returns.map(() => send(kind)),
    }
    const mixer: Mixer = add({ kind: 'mixer', id: mixerId, track })
    return add(track)
  }
  const master = makeTrack('master', 'Master')
  const toolTrack = makeTrack('track', 'The tool')
  tracks.push(toolTrack)
  const makeDevice = (inside: Track | Chain, instrument = false) => add<Device>({ kind: 'device', id: newId(), inside, instrument, latency: 0, chains: [], inputs: [] })
  const makeChain = (rack: Device): Chain => {
    const chain = add<Chain>({ kind: 'chain', id: newId(), rack, devices: [] })
    rack.chains = [...rack.chains, chain]
    return chain
  }
  const makeCopy = (inside: Track | Chain): Device => {
    const copy = makeDevice(inside)
    copy.inputs = Array.from({ length: inputsOfTheTool }, (_, i) => add<Input>({ kind: 'input', id: newId(), device: copy, type: i === 0 ? toolTrack : 'No Input', channel: i === 0 ? 'Pre FX' : '' }))
    inside.devices.push(copy)
    return copy
  }
  const thisDevice = ((): Device => {
    if (tool === 'on its track') return makeCopy(toolTrack)
    const top = makeDevice(toolTrack)
    toolTrack.devices.push(top)
    const inner = makeDevice(makeChain(top))
    return makeCopy(makeChain(inner))
  })()
  let selected: Track = toolTrack

  const hasSound = (track: Track) => !track.midi || track.devices.some(({ instrument }) => instrument)
  const outputOf = (track: Track) => {
    if (!hasSound(track)) return 'No Output'
    return track.output === 'Group' ? `${namesGroups === 'with a number' ? '7-' : ''}${track.group?.name ?? ''}` : track.output
  }

  const trackAround = (inside: Track | Chain): Track => (inside.kind === 'chain' ? trackAround(inside.rack.inside) : inside)
  const typesOffered = ({ inside }: Device): Input['type'][] => ['Ext. In', ...[...tracks, ...returns].filter((track) => hasSound(track) && track !== trackAround(inside)), master, 'Resampling', 'No Input']
  const choiceOf = (type: Input['type']) => {
    if (typeof type === 'string') return choice(type, ['Ext. In', 'Resampling', 'No Input'].indexOf(type))
    return choice(`${namesGroups === 'with a number' && tracks.includes(type) ? `${tracks.indexOf(type) + 1}-` : ''}${type.name}`, Number(type.id))
  }

  function read(thing: Thing, property: string): Values | undefined {
    const properties = propertiesOf(thing)
    return Object.hasOwn(properties, property) ? properties[property] : undefined
  }
  function propertiesOf(thing: Thing): Readonly<Record<string, Values>> {
    switch (thing.kind) {
      case 'song':
        return {
          tracks: idsOf(tracks), return_tracks: idsOf(returns), master_track: idOf(master), tempo: [tempo], signature_numerator: [numerator], signature_denominator: [denominator],
          loop_start: [loopStart], loop_length: [loopLength], loop: flag(looping), is_playing: flag(playing), back_to_arranger: flag(isAwayFromArrangement), current_song_time: [positionTold()], canonical_parent: idOf(undefined), can_undo: flag(past.steps > 0), can_redo: flag(past.undone > 0),
        }
      case 'view':
        return { selected_track: idOf(selected), detail_clip: idOf(detail) }
      case 'master':
        return { name: [thing.name], color: [thing.color], canonical_parent: idOf(song), mixer_device: idOf(thing.mixer), devices: idsOf(thing.devices) }
      case 'track':
      case 'group':
      case 'return':
        return {
          name: [thing.name], color: [thing.color], solo: flag(thing.solo), devices: idsOf(thing.devices), mixer_device: idOf(thing.mixer), has_audio_output: flag(hasSound(thing)), has_midi_input: flag(thing.midi),
          output_routing_type: [`{"output_routing_type": {"display_name": ${JSON.stringify(outputOf(thing))}, "identifier": 7}}`], canonical_parent: idOf(song),
          ...(thing.kind !== 'return' && { is_foldable: flag(thing.kind === 'group'), group_track: idOf(thing.group) }),
          ...(thing.kind === 'track' && { has_audio_input: flag(!thing.midi), can_be_armed: flag(!thing.frozen), ...(!thing.frozen && { arm: flag(thing.armed), current_monitoring_state: [thing.monitor] }), input_routing_type: thing.takesIn === unreadable ? [''] : asText('input_routing_type', choice(typeof thing.takesIn === 'string' ? thing.takesIn : thing.takesIn.name, 3)) }),
          ...(thing.kind === 'track' && { arrangement_clips: idsOf(thing.clips), clip_slots: idsOf(thing.slots) }),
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
          ...(thing.audio ? { warping: flag(thing.warping), warp_mode: [thing.warpMode], gain: [thing.gain], pitch_coarse: [thing.pitch], pitch_fine: [thing.detune] } : { notes: ['bang'] }),
        }
      case 'slot':
        return { has_clip: flag(thing.clip !== undefined) }
      case 'device':
        return {
          canonical_parent: idOf(thing.inside), latency_in_samples: [thing.latency], can_have_chains: flag(thing.chains.length > 0), chains: idsOf(thing.chains),
          ...(thing.inputs.length > 0 && { audio_inputs: idsOf(thing.inputs) }),
        }
      case 'chain':
        return { canonical_parent: idOf(thing.rack), devices: idsOf(thing.devices) }
      case 'input':
        return {
          available_routing_types: asText('available_routing_types', typesOffered(thing.device).map(choiceOf)), routing_type: asText('routing_type', choiceOf(thing.type)),
          available_routing_channels: asText('available_routing_channels', typeof thing.type === 'string' ? [] : placesToListen.map(choice)),
          routing_channel: asText('routing_channel', choice(thing.channel, placesToListen.indexOf(thing.channel))),
        }
    }
  }

  const paths: Readonly<Record<string, Thing>> = { live_set: song, 'live_set view': view }
  const thingAt = (device: Device, path: string): Thing | undefined => {
    if (path === 'this_device') return device
    const [, list, number] = /^(this_device audio_inputs|live_set tracks) (\d+)$/.exec(path) ?? []
    if (list) return (list === 'live_set tracks' ? tracks : device.inputs)[Number(number)]
    return Object.hasOwn(paths, path) ? paths[path] : things.get(path)
  }
  const doorOf = (device: Device): LiveSet => {
    const ask = (doing: string, of: string, property: string): Thing | undefined => {
      inPiece += 1
      asked += 1
      now += questionTakes
      if (reporting) complain(`${doing} ${property} from inside a report`)
      const thing = thingAt(device, of)
      if (!thing && !deleted.has(of) && !(of === '0' && doing === 'read')) complain(`${doing} ${property} of "${of}", which never existed`)
      return thing
    }
    const wakes = { next: now }
    let lastWake = 0
    const wakeOnce = (milliseconds: number, work: () => void) => {
      const wake = ++lastWake
      later(milliseconds, () => { if (wake === lastWake) work() }, wakes)
    }
    const after = plannerFor(() => now, wakeOnce, (work) => {
      movePosition()
      work()
      endPiece()
    })
    return {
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
        if (thing && neverAnnounced.includes(property)) {
          complain(`watched ${property}, which Live never announces`)
          return () => undefined
        }
        const watch: Watch = { told, property, thing, hadFirst: false, stopped: false, uselessSince: thing ? undefined : now }
        const together = watches.get(thing) ?? new Set()
        watches.set(thing, together.add(watch))
        if (first === 'at once') giveFirst(watch)
        else later(lateFirstReport, () => giveFirst(watch))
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
      after,
    }
  }
  const door = doorOf(thisDevice)
  const listenTo = (input: Input, type: Input['type'], channel = typeof type === 'string' ? '' : 'Post Mixer') => {
    input.type = type
    input.channel = channel
    if (tellsWhatInputsHear) tell(input, 'routing_type', 'available_routing_channels', 'routing_channel')
  }
  let choices = 0
  const chooserOf = (device: Device): ChooseForAnInput => (place, property, { display_name, identifier }) => {
    const input = device.inputs[place]
    choices += 1
    if (!input) return complain(`chose for input ${place}, which does not exist`)
    if (place === 0) complain('changed the sound that the device passes on')
    if (playing) complain('changed an input while the song plays')
    if (property === 'routing_channel') {
      if (!placesToListen.includes(display_name)) return complain(`chose ${display_name}, which was not offered`)
      return later(keepsAChoiceAfter, () => { listenTo(input, input.type, display_name) })
    }
    const type = typesOffered(device).find((one) => choiceOf(one).identifier === identifier)
    if (!type) return complain(`chose ${display_name}, which was not offered`)
    later(keepsAChoiceAfter, () => { listenTo(input, type) })
  }

  const isWatchedForNotes = (thing: Thing | undefined) => thing?.kind === 'clip' && thing !== detail && [...watches.get(thing) ?? []].length > 0
  const areNotesOfAFew = (clip: Clip) => [...watches.get(clip) ?? []].every(({ property }) => property === 'notes') && [...watches.keys()].filter(isWatchedForNotes).length <= mostNotesWatched
  const lookForLeaks = () => {
    for (const [thing, together] of watches) {
      const useless = !thing || things.get(thing.id) !== thing || (thing.kind === 'clip' && thing !== detail && !areNotesOfAFew(thing))
      for (const watch of together) {
        watch.uselessSince = useless ? watch.uselessSince ?? now : undefined
        if (watch.uselessSince !== undefined && now - watch.uselessSince > leaksAfter) {
          complain(`still watching ${watch.property} of a ${thing?.kind ?? 'thing'} that is ${thing?.kind === 'clip' ? 'gone or not the clicked clip' : 'gone'}`)
        }
      }
    }
    later(1000, lookForLeaks)
  }
  later(1000, lookForLeaks)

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
  let dice = 1
  let stoppedAt: { readonly beat: number; until: number } | undefined
  const positionTold = () => {
    if (stoppedAt && now < stoppedAt.until) return stoppedAt.beat
    dice = (dice * 48_271) % 2_147_483_647
    return playing ? Math.max(0, position - (dice / 2_147_483_647) * (positionIsOldByUpTo / 60_000) * tempo) : position
  }
  let starts = 0
  const tick = (start: number) => {
    if (!playing || start !== starts) return
    followCurves()
    later(betweenAutomationReports, () => tick(start))
  }
  const wait = (milliseconds: number) => {
    endPiece()
    const [began, until] = [now, now + milliseconds]
    for (;;) {
      const next = jobs.reduce<Job | undefined>((first, job) => {
        const isSooner = !first || whenRun(job) < whenRun(first) || (whenRun(job) === whenRun(first) && job.at < first.at)
        return whenRun(job) <= until && isSooner ? job : first
      }, undefined)
      if (!next) break
      jobs = jobs.filter((job) => job !== next)
      now = Math.max(now, whenRun(next))
      if (now < began) throw new Error('The clock went back')
      movePosition()
      if (next.wakes) next.wakes.next = now + betweenWakes
      next.work()
      inPiece = 0
    }
    now = Math.max(now, until)
    movePosition()
  }
  const freeze = (milliseconds: number) => { busyUntil = now + milliseconds }
  const work = (milliseconds: number) => { now += milliseconds }

  let undos: (() => void)[] = []
  let redos: (() => void)[] = []
  /** How many steps Live's Edit menu can undo and redo. None in a set that was just opened, and a drop, a duplicate and a paste are one each: seen in Live 11.3.43 on 2027-01-01. */
  let past = { steps: 0, undone: 0 }
  const did = () => {
    past = { steps: past.steps + 1, undone: 0 }
    redos = []
  }
  /** What can't be taken back here ends what could be taken back before. */
  const isNewEdit = (takeBack?: () => void) => {
    did()
    undos = takeBack ? [...undos, takeBack] : []
  }
  const partsOf = (track: Track): Thing[] => [track, track.mixer, track.pan, track.fader, track.switch, ...track.sends, ...track.clips, ...track.slots, ...track.devices]
  const vanish = (parts: readonly Thing[]) => {
    const left = parts.flatMap((thing) => [...watches.get(thing) ?? []])
    for (const thing of parts) {
      things.delete(thing.id)
      deleted.add(thing.id)
      const together = watches.get(thing)
      if (together) {
        const neverComesBack = { ...thing }
        watches.delete(thing)
        watches.set(neverComesBack, together)
        for (const watch of together) watch.thing = neverComesBack
      }
    }
    const saysNothing = () => left.forEach((watch) => report(watch, []))
    saysNothing()
    for (const wait of [40, 400]) later(wait, saysNothing)
    if (detail && !things.has(detail.id)) {
      detail = undefined
      tell(view, 'detail_clip')
    }
  }
  const comeBack = (parts: readonly Thing[]) => {
    for (const thing of parts) {
      if (undone === 'new number') thing.id = newId()
      add(thing)
    }
  }

  const setClip = (clip: Clip, change: ClipChange) => {
    Object.assign(clip, change)
    for (const key of changeable) if (key in change && !neverAnnounced.includes(named[key])) tell(clip, named[key])
  }
  const within = (track: Track | undefined, group: Track): boolean => track?.group !== undefined && (track.group === group || within(track.group, group))
  const withEverythingInIt = (track: Track) => tracks.filter((one) => one === track || within(one, track))
  const repeatAlmostEverything = (track: Track) => {
    tell(track, 'name', 'color', 'solo', 'devices')
    if (tellsWhereAMovedTrackGoes) tell(track, 'output_routing_type')
    if (track.kind === 'track') tell(track, 'arrangement_clips')
    if (detail?.track === track) tell(detail, 'loop_start', 'loop_end')
    tell(track.mixer, 'panning_mode', 'sends')
    for (const one of [track.pan, track.fader, track.switch, ...track.sends]) tell(one, 'value', 'automation_state', 'state')
  }
  const tellReturns = () => {
    for (const { mixer } of [...tracks, ...returns]) tell(mixer, 'sends')
    tell(song, 'return_tracks')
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

  const changeDevices = (track: Track, devices: Device[]) => {
    const before = outputOf(track)
    track.devices = devices
    tell(track, 'devices')
    if (outputOf(track) !== before) tell(track, 'output_routing_type')
  }

  return {
    freeze, work, door, choose: chooserOf(thisDevice), choices: () => choices,
    addCopy: (): { readonly door: LiveSet; readonly choose: ChooseForAnInput } => {
      const copy = makeCopy(thisDevice.inside)
      did()
      return { door: doorOf(copy), choose: chooserOf(copy) }
    },
    /** What Live's Edit menu offers now. */
    offers: ({ canUndo, canRedo }: { readonly canUndo: boolean; readonly canRedo: boolean }) => { past = { steps: canUndo ? 1 : 0, undone: canRedo ? 1 : 0 } },
    /** The user's own choice, or an undo of one. So it can also come while the song plays. */
    listenByHand: (number: number, to: Track | 'No Input', channel = to === 'No Input' ? '' : 'Post FX') => {
      const input = [...things.values()].filter((thing) => thing.kind === 'input')[number]
      if (!input) throw new Error(`the tool has no input ${number}`)
      listenTo(input, to, channel)
    },
    listensTo: () => [...things.values()].filter((thing) => thing.kind === 'input').map(({ type, channel }) => (typeof type === 'string' ? type : `${type.name}, ${channel}`)),
    addChain: makeChain,
    addDeviceTo: (chain: Chain, latency: number): Device => {
      const device = makeDevice(chain)
      device.latency = latency
      chain.devices = [...chain.devices, device]
      return device
    },
    setLatency: (device: Device, samples: number) => {
      device.latency = samples
      tell(device, 'latency_in_samples')
    },
    problems, tracks: (): readonly Track[] => tracks, returns: (): readonly Track[] => returns, toolTrack, master, wait,
    now: () => now,
    song: () => ({ tempo, numerator, denominator, loopStart, loopLength, playing, position }),
    clicked: () => detail,
    busiest: () => {
      endPiece()
      return busiest
    },
    asked: () => asked,
    wasDeleted: (id: string) => deleted.has(id),
    watching: () => [...watches].flatMap(([thing, together]) => [...together].map(({ property }) => `${thing?.kind ?? 'nothing'} ${property} ${thing?.id ?? ''}`)),

    addTrack: ({ name = 'Track', midi = false, inside }: { readonly name?: string; readonly midi?: boolean; readonly inside?: Track } = {}): Track => {
      isNewEdit()
      const track = makeTrack('track', name, midi)
      regroup(track, inside)
      putAfter([track], inside && withEverythingInIt(inside).at(-1))
      tellTwice(song, 'tracks')
      return track
    },
    addReturn: (name = 'Reverb'): Track => {
      isNewEdit()
      for (const track of [...tracks, ...returns]) track.sends = [...track.sends, send(track.kind)]
      const made = makeTrack('return', name)
      returns = [...returns, made]
      made.sends = returns.map(() => send('return'))
      tellReturns()
      return made
    },
    makeGroup: (name: string, inside: readonly Track[]): Track => {
      isNewEdit()
      const group = makeTrack('group', name)
      const top = inside[0]
      if (!top) throw new Error('a group needs a track')
      regroup(group, top.group)
      const block = inside.flatMap(withEverythingInIt)
      tracks.splice(tracks.indexOf(top), 0, group)
      for (const track of inside) regroup(track, group)
      putAfter(block, group)
      tell(song, 'tracks')
      block.forEach(repeatAlmostEverything)
      return group
    },
    moveToGroup: (track: Track, group: Track | undefined) => {
      isNewEdit()
      const block = withEverythingInIt(track)
      const near = group ?? track.group
      regroup(track, group)
      putAfter(block, near && withEverythingInIt(near).filter((one) => !block.includes(one)).at(-1))
      tell(song, 'tracks')
      block.forEach(repeatAlmostEverything)
    },
    ungroup: (group: Track) => {
      isNewEdit()
      const inside = tracks.filter((track) => track.group === group)
      for (const track of inside) regroup(track, group.group)
      tracks = tracks.filter((track) => track !== group)
      if (selected === group) selected = inside[0] ?? toolTrack
      vanish(partsOf(group))
      tell(song, 'tracks')
      inside.forEach(repeatAlmostEverything)
      tell(view, 'selected_track')
    },
    remove: (track: Track) => {
      const before = { tracks, returns, sends: new Map([...tracks, ...returns].map((one) => [one, one.sends])), selected }
      const isReturn = track.kind === 'return'
      const tellList = () => { if (isReturn) tellReturns(); else tell(song, 'tracks') }
      const block = isReturn ? [track] : withEverythingInIt(track)
      const number = returns.indexOf(track)
      const lost = [...tracks, ...returns].filter((one) => one !== track).flatMap(({ sends }) => sends.filter((_, i) => i === number))
      const parts = [...block.flatMap(partsOf), ...lost]
      const below = tracks.slice(tracks.indexOf(track)).find((one) => !block.includes(one))
      tracks = tracks.filter((one) => !block.includes(one))
      returns = returns.filter((one) => one !== track)
      for (const one of [...tracks, ...returns]) one.sends = one.sends.filter((_, i) => i !== number)
      if (block.includes(selected)) selected = below ?? tracks.at(-1) ?? toolTrack
      vanish(parts)
      tellList()
      if (selected !== before.selected) tell(view, 'selected_track')
      isNewEdit(() => {
        ({ tracks, returns } = before)
        comeBack(parts)
        for (const [one, sends] of before.sends) one.sends = sends
        tellList()
      })
    },
    undo: () => {
      if (past.steps > 0) past = { steps: past.steps - 1, undone: past.undone + 1 }
      undos.pop()?.()
    },
    redo: () => {
      if (past.undone > 0) past = { steps: past.steps + 1, undone: past.undone - 1 }
      redos.pop()?.()
    },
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
    takeIn: (track: Track, from: Track | 'Ext. In' | 'Resampling' | 'No Input' | typeof unreadable) => {
      track.takesIn = from
      tell(track, 'input_routing_type')
    },
    arm: (track: Track, on: boolean) => {
      track.armed = on
      tell(track, 'arm')
    },
    monitor: (track: Track, how: 'In' | 'Auto' | 'Off') => {
      track.monitor = how === 'In' ? 0 : how === 'Auto' ? 1 : 2
      tell(track, 'current_monitoring_state')
    },
    setSplitPan: (track: Track, on: boolean) => {
      track.split = on
      tellTwice(track.mixer, 'panning_mode')
    },
    sendOutputTo: (track: Track, output: string) => {
      track.output = output
      tellTwice(track, 'output_routing_type')
    },

    turn: (one: Slider, value: number) => {
      one.value = value
      tellTwice(one, 'value')
      if (one.automation !== 1) return
      one.automation = 2
      tell(one, 'automation_state')
    },
    switchSend: (one: Slider, on: boolean) => {
      one.state = on ? 0 : 1
      tellTwice(one, 'state')
    },
    automate: (one: Slider, curve: ByBeat) => {
      one.curve = curve
      one.automation = 1
      one.value = curve(position)
      tell(one, 'automation_state', 'value')
    },
    /** From then on, what plays is not what the Arrangement has, until the user goes back to it. */
    launch: (clip: Clip) => {
      if (!clip.track.slots.some((slot) => slot.clip === clip)) throw new Error('that clip is in no scene')
      isAwayFromArrangement = true
      tell(song, 'back_to_arranger')
    },
    backToArrangement: () => {
      isAwayFromArrangement = false
      tell(song, 'back_to_arranger')
      for (const one of everySlider().filter(({ automation }) => automation === 2)) {
        one.automation = 1
        one.value = one.curve?.(position) ?? one.value
        tell(one, 'value', 'automation_state')
      }
    },

    addClip: (track: Track, start: number, end: number, more: Partial<Pick<Clip, 'looping' | 'warping' | 'gain'>> & { readonly loopLength?: number } = {}): Clip => {
      isNewEdit()
      const { loopLength: length = end - start, ...rest } = more
      const clip = add<Clip>({
        kind: 'clip', id: newId(), track, audio: !track.midi, start, end, startMarker: 0, endMarker: length, loopStart: 0, loopEnd: length,
        ...plainClip, ...rest,
      })
      track.clips = [...track.clips, clip]
      tell(track, 'arrangement_clips')
      return clip
    },
    addScene: () => {
      scenes++
      for (const track of tracks.filter(({ kind }) => kind === 'track')) {
        track.slots = [...track.slots, makeSlot()]
        tell(track, 'clip_slots')
      }
    },
    removeScene: () => {
      scenes--
      const withScene = tracks.filter(({ kind }) => kind === 'track')
      const gone = withScene.flatMap(({ slots }) => slots.slice(-1))
      for (const track of withScene) track.slots = track.slots.slice(0, -1)
      vanish(gone.flatMap((slot): Thing[] => (slot.clip ? [slot, slot.clip] : [slot])))
      for (const track of withScene) tell(track, 'clip_slots')
    },
    addSessionClip: (track: Track, scene = 0): Clip => {
      const slot = track.slots[scene]
      if (!slot) throw new Error(`there is no scene ${scene}`)
      slot.clip = add<Clip>({
        kind: 'clip', id: newId(), track, audio: true, start: 0, end: 8, startMarker: 0, endMarker: 8, loopStart: 0, loopEnd: 8, ...plainClip, looping: true,
      })
      tell(slot, 'has_clip')
      return slot.clip
    },
    removeSessionClip: (clip: Clip) => {
      const slot = clip.track.slots.find((one) => one.clip === clip)
      if (!slot) throw new Error('that clip is in no scene')
      slot.clip = undefined
      vanish([clip])
      tell(slot, 'has_clip')
    },
    removeClip: (clip: Clip) => {
      const { track } = clip
      const before = track.clips
      track.clips = before.filter((one) => one !== clip)
      vanish([clip])
      tell(track, 'arrangement_clips')
      isNewEdit(() => {
        track.clips = before
        comeBack([clip])
        tell(track, 'arrangement_clips')
      })
    },
    moveClip: (clip: Clip, start: number, track = clip.track): Clip => {
      isNewEdit()
      const moved = add<Clip>({ ...clip, id: newId(), track, start, end: start + clip.end - clip.start })
      const wasClicked = clip === detail
      clip.track.clips = clip.track.clips.filter((one) => one !== clip)
      track.clips = [...track.clips, moved]
      vanish([clip])
      tell(track, 'arrangement_clips')
      if (wasClicked) {
        detail = moved
        tell(view, 'detail_clip')
      }
      return moved
    },
    trim: (clip: Clip, { start = clip.start, end = clip.end }: { readonly start?: number; readonly end?: number }) => {
      const placeInside = (beats: number) => (clip.audio && !clip.warping ? (beats * 60) / tempo : beats)
      const [left, right] = [placeInside(start - clip.start), placeInside(end - clip.end)]
      clip.startMarker += left
      if (!clip.looping && trimsMoveTheHiddenLoop) {
        clip.loopStart += left
        clip.loopEnd += right
        clip.endMarker += right
      }
      clip.start = start
      clip.end = end
      tell(clip, 'loop_start', 'loop_end')
      if (left !== 0) tell(clip, 'start_marker')
      if (right !== 0) tell(clip, 'end_marker', 'end_time')
      if (clip !== detail || trimsTellTheTrack) tell(clip.track, 'arrangement_clips')
      if (clip === detail) tell(clip, 'loop_start', 'loop_end')
    },
    splitClip: (clip: Clip, at: number): Clip => {
      isNewEdit()
      const rest = add<Clip>({ ...clip, id: newId(), start: at, startMarker: clip.startMarker + at - clip.start, loopStart: clip.looping ? clip.loopStart : clip.loopStart + at - clip.start })
      if (!clip.looping) clip.loopEnd = clip.endMarker = rest.startMarker
      clip.end = at
      clip.track.clips = [...clip.track.clips, rest]
      tell(clip, 'loop_end', 'end_marker', 'end_time')
      tell(clip.track, 'arrangement_clips')
      return rest
    },
    changeClip: (clip: Clip, change: ClipChange) => { setClip(clip, change) },
    /** Nobody is told but who watches one of these clips. Seen in Live 11.3.43 on 2027-01-01, also for the undo, which goes through them from the last to the first. */
    changeClips: (clips: readonly Clip[], change: ClipChange) => {
      const before = clips.map((clip) => ({ clip, was: { ...clip } }))
      const make = () => { for (const clip of clips) setClip(clip, change) }
      const takeBack = () => {
        for (const { clip, was } of [...before].reverse()) setClip(clip, Object.fromEntries(changeable.filter((key) => key in change).map((key) => [key, was[key]])))
        redos.push(() => {
          make()
          undos.push(takeBack)
        })
      }
      make()
      isNewEdit(takeBack)
    },
    /** Live then has no clicked clip, and says so twice. Its track is that of the last one. */
    selectClips: (clips: readonly Clip[]) => {
      const last = clips.at(-1)?.track
      if (last && last !== selected) {
        selected = last
        tellTwice(view, 'selected_track')
      }
      detail = undefined
      tellTwice(view, 'detail_clip')
    },
    editNotes: (clip: Clip) => {
      const make = () => { tell(clip, 'notes') }
      const takeBack = () => {
        make()
        redos.push(() => {
          make()
          undos.push(takeBack)
        })
      }
      make()
      isNewEdit(takeBack)
    },
    fade: (clip: Clip) => {
      const repeats = 63
      for (let i = 0; i < repeats; i += 1) later(i * 14, () => tell(clip, 'loop_start', 'loop_end'))
    },
    click: (clip: Clip | undefined) => {
      detail = clip
      tellTwice(view, 'detail_clip')
    },

    addDevice: (track: Track, { instrument = false, at = track.devices.length }: { readonly instrument?: boolean; readonly at?: number } = {}): Device => {
      const device = makeDevice(track, instrument)
      changeDevices(track, [...track.devices.slice(0, at), device, ...track.devices.slice(at)])
      return device
    },
    removeDevice: (track: Track, device: Device) => {
      vanish([device])
      changeDevices(track, track.devices.filter((one) => one !== device))
    },
    moveDevice: (device: Device, from: Track, to: Track, at: number) => {
      from.devices = from.devices.filter((one) => one !== device)
      to.devices = [...to.devices.slice(0, at), device, ...to.devices.slice(at)]
      device.inside = to
      tell(from, 'devices')
      if (from !== to) tell(to, 'devices')
    },
    switchDevice: (track: Track) => tellTwice(track, 'devices'),

    select: (track: Track) => {
      selected = track
      tellTwice(view, 'selected_track')
    },
    play: () => {
      playing = true
      starts += 1
      if (stoppedAt) stoppedAt.until = now + tellsTheLastStopFor
      playedUntil = now
      tellTwice(song, 'is_playing')
      tick(starts)
    },
    stop: () => {
      playing = false
      recording = undefined
      tellTwice(song, 'is_playing')
    },
    clickAt: (beat: number) => {
      if (!playing && tellsTheLastStopFor > 0) stoppedAt = { beat: position, until: Infinity }
      position = beat
      followCurves()
    },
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
    setLooping: (on: boolean) => {
      looping = on
      tell(song, 'loop')
    },
    repeatEverything: () => {
      for (const [thing, together] of [...watches]) {
        if (!thing || things.get(thing.id) !== thing) continue
        for (const watch of [...together]) if (!meansSomethingWhenRepeated.includes(watch.property)) report(watch, announced(thing, watch.property).map(withOtherLastDigits))
      }
    },
  }
}
