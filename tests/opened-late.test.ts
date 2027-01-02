// A page that opens at any time has to show what one shows that was open all along.
import * as fc from 'fast-check'
import { describe, expect, test } from 'vitest'
import { look, places, rows, start, type Model } from '../src/core'
import { inNumbers, pictureFor, spotInNumbers } from '../src/live/without-max'
import { lookingFor } from '../src/view/looking'
import type { Answer } from '../src/view/scene'
import { unpacked } from '../src/view/unpack'
import { textIn } from '../tools/playthrough.mjs'
import { openSet, tone } from './listening-set'
import type { Sound } from './pretend-audio'
import type { PretendLive } from './pretend-live'
import { pretendWindow } from './pretend-window'
import { listed, send } from './song'

const mixerMessage = (knobs: Partial<Record<'faderDb' | 'pan', number>> & { readonly on?: boolean } = {}) => ({ on: true, faderDb: 0, pan: 0, onAutomation: 'none', faderAutomation: 'none', panAutomation: 'none', ...knobs } as const)
type Messages = readonly Readonly<Record<string, unknown>>[]
const modelOf = (messages: Messages): Model => send(start(), messages.map(unpacked))

/** Everything that the page shows or says of it. */
function shown(model: Model) {
  const picture = look(model)
  const { dark, shows, listening, changed, reverbBehind, oldest, cannotShow, selected, soloed, moving, everywhere, sounds } = picture
  const names = [...sounds.map(({ id }) => id), ...changed].map(picture.label)
  // What the card says at a tenth of the spots.
  const cards = rows.flatMap((row, i) => places.filter((_, j) => (i + j) % 10 === 0).map((place) => { const use = picture.use(place, row); return use.state === 'not known' ? use.why : use.state }))
  return { about: { cards, dark, shows, listening, changed, reverbBehind, oldest, cannotShow, selected, soloed, moving, names }, levels: everywhere === 'nothing heard yet' ? [] : [...everywhere.all] }
}
function expectSame(late: Model, allAlong: Model): void {
  const [one, other] = [shown(late), shown(allAlong)]
  const [{ oldest, ...about }, { oldest: oldestAllAlong, ...aboutAllAlong }] = [one.about, other.about]
  expect(about).toEqual(aboutAllAlong)
  // Two plays of the same song are a few milliseconds apart.
  if (typeof oldest === 'number' && typeof oldestAllAlong === 'number') expect(Math.abs(oldest - oldestAllAlong)).toBeLessThan(100)
  else expect(oldest).toBe(oldestAllAlong)
  const apart = other.levels.filter((level, spot) => level !== one.levels[spot] && !(Math.abs(level - (one.levels[spot] ?? NaN)) < 1e-4))
  expect(apart, 'spots with another level').toEqual([])
  expect(one.levels.length).toBe(other.levels.length)
}

const until = (end: number, sound: Sound): Sound => (beat) => (beat < end ? sound(beat) : [0, 0])
const aSong = (live: PretendLive) => {
  const [lead, bass, keys] = [live.addTrack({ name: 'Lead' }), live.addTrack({ name: 'Bass' }), live.addTrack({ name: 'Keys' })]
  const hall = live.addReturn('Hall')
  const band = live.makeGroup('Band', [bass, keys])
  live.addClip(lead, 0, 16)
  live.setLoop(0, 8)
  return { lead, bass, keys, hall, band, jam: live.addSessionClip(lead) }
}
/** The window opens when it says hello, and is closed when nobody answers for it. */
function withWindow(opens: 'at the start' | 'later') {
  const page = pretendWindow()
  const set = openSet(aSong, { window: page.window })
  const [tool] = set.tools
  const { live, lead, bass, keys, hall, band } = set
  if (!tool) throw new Error('no tool')
  let isOpen = false
  const answer = () => { if (isOpen) page.answer(tool.windowSays) }
  const wait = (milliseconds: number) => {
    for (let waited = 0; waited < milliseconds; waited += 50) {
      live.wait(50)
      answer()
    }
  }
  const open = () => {
    isOpen = true
    tool.windowSays('hello', [1])
  }
  if (opens === 'at the start') open()
  set.setUp()
  wait(1000)
  const sounds = new Map([[lead, until(12, tone(1000))], [bass, tone(100)], [keys, tone(400)], [hall, tone(3000, -30)], [band, (beat: number) => { const [[one], [other]] = [tone(100)(beat), tone(400)(beat)]; return [one + other, one + other] as const }]])
  return {
    ...set, page, tool, wait, open, close: () => { isOpen = false },
    play: (from: number, to: number, meanwhile: (beat: number) => void = () => undefined) => {
      set.play([{ from, to }], sounds, { meanwhile: (beat) => {
        answer()
        meanwhile(beat)
      } })
      wait(1000)
    },
    model: () => modelOf(page.messages()),
  }
}
type World = ReturnType<typeof withWindow>

describe('the page shows what it would show if it had been open all along', () => {
  const nothing = () => undefined
  const cases: readonly (readonly [string, { readonly before?: (world: World) => void; readonly closed?: (world: World) => void }])[] = [
    ['opened after playing', {}],
    ['played twice, part of it again', { closed: ({ play }) => { play(0, 8) } }],
    ['a pan and a fader moved', { closed: ({ live, lead, bass }) => { live.turn(lead.pan, 0.5); live.turn(bass.fader, 0.5) } }],
    ['panned away and back', { closed: ({ live, lead, wait }) => { live.turn(lead.pan, 0.5); wait(500); live.turn(lead.pan, 0) } }],
    ['panned, and played again', { closed: ({ live, lead, play }) => { live.turn(lead.pan, 0.5); play(0, 16) } }],
    ['panned, and part of it played again', { closed: ({ live, lead, play }) => { live.turn(lead.pan, 0.5); play(4, 8) } }],
    ['muted', { closed: ({ live, lead }) => { live.turn(lead.switch, 0) } }],
    ['muted, played again, and turned on', { closed: ({ live, bass, wait, play }) => { live.turn(bass.switch, 0); wait(500); play(0, 16); live.turn(bass.switch, 1) } }],
    ['a track takes in the Master, and another one is muted', { closed: ({ live, keys, lead, wait, play }) => { live.takeIn(keys, live.master); live.monitor(keys, 'In'); wait(1000); play(0, 16); live.turn(lead.switch, 0) } }],
    ['a track no longer takes in the Master', { before: ({ live, keys }) => { live.takeIn(keys, live.master); live.arm(keys, true) }, closed: ({ live, keys }) => { live.arm(keys, false) } }],
    ['edited', { closed: ({ live, lead }) => { live.addClip(lead, 20, 24) } }],
    ['a new track', { closed: ({ live }) => { live.addTrack({ name: 'New' }) } }],
    ['a deleted track', { closed: ({ live, keys }) => { live.remove(keys) } }],
    ['renamed', { closed: ({ live, lead }) => { live.rename(lead, 'Solo') } }],
    ['soloed', { closed: ({ live, lead }) => { live.setSolo(lead, true) } }],
    ['soloed and played', { closed: ({ live, lead, wait, play }) => { live.setSolo(lead, true); wait(500); play(0, 8) } }],
    ['played with a Session clip', { closed: ({ live, jam, play }) => { live.launch(jam); play(0, 8) } }],
    ['played with a Session clip, and bar 1 again without', { closed: ({ live, jam, play }) => { live.launch(jam); play(0, 8); live.backToArrangement(); play(0, 4) } }],
    ['another tempo', { closed: ({ live }) => { live.setTempo(100) } }],
    ['closed before it was played, and opened again', { before: ({ open, wait, close }) => { open(); wait(1000); close() } }],
  ]
  test.each(cases)('%s', (_, { before = nothing, closed = nothing }) => {
    const [late, allAlong] = (['later', 'at the start'] as const).map((opens) => {
      const world = withWindow(opens)
      before(opens === 'later' ? world : { ...world, open: nothing, close: nothing })
      world.play(0, 16)
      closed(world)
      world.wait(3000)
      if (opens === 'later') world.open()
      world.wait(3000)
      return world
    })
    if (!late || !allAlong) throw new Error('there are two')
    const { about, levels } = shown(allAlong.model())
    expect(levels.length > 0 || about.soloed.length > 0, 'something is shown').toBe(true)
    expectSame(late.model(), allAlong.model())
  })

  test.each(['for the first time', 'again, after it was closed while playing', 'again, loaded anew'])('opened in the middle of playing, %s', (how) => {
    const pictures = (['later', 'at the start'] as const).map((opens) => {
      const world = withWindow(opens)
      if (opens === 'later' && how !== 'for the first time') world.open()
      const during: Model[] = []
      let isLater = false
      world.play(0, 16, (beat) => {
        if (opens === 'later' && how.includes('closed') && beat >= 3 && beat < 7) world.close()
        if (opens === 'later' && !isLater && beat >= 7) {
          isLater = true
          world.open()
        }
        if (beat >= 13 && during.length === 0) during.push(world.model())
      })
      world.wait(2000)
      return [...during, world.model()]
    })
    const [[lateNow, late] = [], [now, still] = []] = pictures
    if (!lateNow || !late || !now || !still) throw new Error('there are four')
    expect(look(lateNow).shows.kind).toBe('right now')
    expectSame(lateNow, now)
    expectSame(late, still)
  })

  test('what its worker draws after that is the song, and never an older picture on the way', () => {
    const { page, play, open, wait, live, lead } = withWindow('later')
    play(0, 16)
    live.rename(lead, 'Newer name')
    wait(1000)
    live.select(lead)
    wait(1000)
    open()
    wait(1000)
    const answers: Answer[] = []
    let now = 0
    const planned: (() => void)[] = []
    const hears = lookingFor({ tell: (answer) => { answers.push(answer) }, now: () => now, after: (_, work) => { planned.push(work) } })
    const goOn = () => {
      for (let i = 0; i < 20; i++) {
        now += 100
        planned.splice(0).forEach((work) => { work() })
        hears({ kind: 'shown' })
      }
    }
    hears({ kind: 'window', width: 320, height: 200, sharpness: 1 })
    hears({ kind: 'begin', lastFileFromBefore: page.lastFromBefore() })
    for (const { file, isBeatWhole, messages } of page.arrived) {
      hears({ kind: 'arrived', file, at: now, isBeatWhole, messages })
      goOn()
    }
    const words = new Set(answers.flatMap((answer) => (answer.kind === 'scene' && answer.isHeard ? [answer.words] : [])))
    expect([...words]).toEqual(['Stopped: the loudest at each spot. 4 of 4 bars heard.'])
    const names = new Set(answers.flatMap((answer) => (answer.kind === 'scene' && answer.isHeard ? [answer.name] : [])))
    expect([...names]).toEqual(['Newer name'])
  })
})

const ids = ['1', '2', '3'] as const
const everyone = [...ids, 'r', 'g'] as const
const inGroup = (id: string) => id === '1' || id === '2'
type Who = typeof everyone[number]
const who = fc.constantFrom(...everyone)
const change = fc.oneof(
  fc.record({ do: fc.constant('pan'), of: who, to: fc.constantFrom(-20, 0, 20) }),
  fc.record({ do: fc.constant('fader'), of: who, to: fc.constantFrom(-6, 0) }),
  fc.record({ do: fc.constant('switch'), of: who }),
  fc.record({ do: fc.constant('edit'), of: who, bar: fc.integer({ min: 1, max: 3 }) }),
  fc.record({ do: fc.constant('send'), of: fc.constantFrom(...ids) }),
  fc.record({ do: fc.constant('input'), of: who }),
  fc.record({ do: fc.constant('delete'), of: fc.constantFrom(...ids) }),
  fc.record({ do: fc.constant('group') }),
  fc.record({ do: fc.constant('solo'), of: fc.constantFrom(...ids) }),
  fc.record({ do: fc.constant('rename') }),
  fc.record({ do: fc.constant('tempo') }),
)
const step = fc.oneof(
  { weight: 3, arbitrary: fc.record({ do: fc.constant('play'), from: fc.integer({ min: 1, max: 3 }), bars: fc.integer({ min: 1, max: 4 }), meanwhile: fc.option(fc.record({ at: fc.integer({ min: 0, max: 40 }), change }), { nil: undefined }), stops: fc.boolean(), rests: fc.nat(3).map((one) => one === 0), withSessionClips: fc.nat(3).map((one) => one === 0) }) },
  { weight: 2, arbitrary: change },
)
type Step = typeof step extends fc.Arbitrary<infer S> ? S : never

/** Plays the part of live, with very small files, and gives what was sent and what a page gets that opens at the end. */
function session(steps: readonly Step[], opens: 'after it stopped' | 'while it plays' = 'after it stopped') {
  let now = 1000
  let planned: { readonly at: number; readonly work: () => void }[] = []
  const page = pretendWindow()
  const picture = pictureFor({ name: 'one', now: () => now, after: (milliseconds, work) => { planned.push({ at: now + milliseconds, work }) }, window: page.window, lettersInAFile: 3000 })
  const wait = (milliseconds: number, each: () => void = () => undefined) => {
    for (const end = now + milliseconds; now < end;) {
      now += 10
      const due = planned.filter(({ at }) => at <= now)
      planned = planned.filter(({ at }) => at > now)
      due.forEach(({ work }) => { work() })
      each()
    }
  }
  const sent: Readonly<Record<string, unknown>>[] = []
  const say = (message: Parameters<typeof picture.note>[0], sound?: string) => {
    const line = { ...message, ...(sound !== undefined && { sound }) }
    sent.push(line)
    picture.note(message, inNumbers(JSON.stringify(line)))
  }

  const knobs: Record<Who, { on: boolean; faderDb: number; pan: number }> = { 1: { on: true, faderDb: 0, pan: 0 }, 2: { on: true, faderDb: 0, pan: 0 }, 3: { on: true, faderDb: 0, pan: 0 }, r: { on: true, faderDb: 0, pan: 0 }, g: { on: true, faderDb: 0, pan: 0 } }
  const edits: Record<Who, number> = { 1: 0, 2: 0, 3: 0, r: 0, g: 0 }
  const deleted = new Set<Who>()
  const lost = new Set<Who>()
  const sends = new Set<Who>(['1', '3'])
  /** Since the last time that something was measured. */
  let isChanged = false
  let [soloed, isGrouped, name, tempo, pass, isPlaying]: [readonly string[], boolean, number, number, number, boolean] = [[], true, 0, 120, 0, false]
  const clock = () => { say({ kind: 'clock', now }) }
  const here = () => everyone.filter((id) => !deleted.has(id))
  const groupsOf = (id: Who) => (isGrouped && inGroup(id) ? ['g'] : [])
  const mixer = (id: Who) => mixerMessage(knobs[id])
  const tellMixer = (id: Who) => {
    clock()
    say({ kind: 'mixer moved', of: id, mixer: mixer(id) })
  }
  const list = () => {
    say({ kind: 'sources', groups: [{ id: 'g', label: 'Band', color: 0 }], list: here().filter((id) => id !== 'g').map((id) => ({
      id, label: `${id} ${name}`, color: 0, kind: id === 'r' ? 'return' : 'track', groups: groupsOf(id), feeds: sends.has(id) ? ['r'] : [], drawable: 'yes' })) })
  }
  const listening = () => { say({ kind: 'listening', to: here().filter((id) => !lost.has(id)) }) }
  const toggle = <T>(set: Set<T>, one: T) => { if (!set.delete(one)) set.add(one) }
  function make(one: Exclude<Step, { do: 'play' }>): void {
    isChanged = true
    switch (one.do) {
      case 'pan':
      case 'fader':
        knobs[one.of] = { ...knobs[one.of], [one.do === 'pan' ? 'pan' : 'faderDb']: one.to }
        if (!deleted.has(one.of)) tellMixer(one.of)
        return
      case 'switch':
        knobs[one.of] = { ...knobs[one.of], on: !knobs[one.of].on }
        if (!deleted.has(one.of)) tellMixer(one.of)
        return
      case 'edit':
        if (!deleted.has(one.of)) say({ kind: 'edited', source: one.of, edit: ++edits[one.of], bars: [one.bar] })
        return
      case 'send':
        toggle(sends, one.of)
        list()
        return
      case 'input':
        toggle(lost, one.of)
        listening()
        return
      case 'delete': {
        const isBack = deleted.has(one.of)
        toggle(deleted, one.of)
        edits[one.of] = 0
        list()
        if (isBack) tellMixer(one.of)
        listening()
        return
      }
      case 'group':
        isGrouped = !isGrouped
        list()
        return
      case 'solo':
        soloed = soloed[0] === one.of ? [] : [one.of]
        say({ kind: 'solo', soloed })
        return
      case 'rename':
        name++
        list()
        return
      case 'tempo':
        tempo = tempo === 120 ? 100 : 120
        say({ kind: 'song', end: 24, beatsPerBar: 4, tempo })
    }
  }
  const soundOf = (id: Who, bar: number) => textIn([0, 1, 2].map((row) => spotInNumbers((10 * (everyone.indexOf(id) + 1) + row) * 33 + 16, 10 * (-10 - bar - (pass % 3)))))
  function play({ from, bars, meanwhile, stops, rests, withSessionClips }: Extract<Step, { do: 'play' }>): void {
    pass++
    if (!isPlaying) {
      isChanged = false
      say({ kind: 'playback', playing: true, at: 4 * (from - 1) })
    }
    isPlaying = true
    let told = 0
    for (let half = 0; half < 2 * bars; half++) {
      wait(100)
      clock()
      const bar = from + Math.floor(half / 2)
      for (const id of here()) {
        if (told++ === meanwhile?.at) make(meanwhile.change)
        if (lost.has(id) || deleted.has(id)) continue
        const mixers = { own: mixer(id), groups: groupsOf(id).map((id) => ({ id, mixer: mixer('g') })) }
        const isSilent = rests || !knobs[id].on && !soloed.includes(id)
        const where = { edit: edits[id], pass, bar, from: 4 * (bar - 1) + 2 * (half % 2), to: 4 * (bar - 1) + 2 * (half % 2) + 2, mixers, soloed, beganBeforeChange: isChanged, sound: isSilent ? [] : [1], ...(withSessionClips && { withSessionClips }) }
        say(id === 'g' ? { kind: 'group measured', group: id, ...where } : { kind: 'measured', source: id, ...where }, isSilent ? '' : soundOf(id, bar))
      }
      isChanged = false
    }
    if (!stops) return
    isPlaying = false
    say({ kind: 'playback', playing: false, at: 0 })
  }

  clock()
  say({ kind: 'song', end: 24, beatsPerBar: 4, tempo })
  list()
  everyone.forEach(tellMixer)
  listening()
  for (const one of steps) {
    wait(200)
    if (one.do === 'play') play(one)
    else make(one)
  }
  if (opens === 'after it stopped') {
    if (isPlaying) say({ kind: 'playback', playing: false, at: 0 })
    wait(3000)
  }
  clock()
  picture.hears('hello', [1])
  wait(3000, () => { page.answer(picture.hears) })
  return { sent, page, picture }
}

test('after any session, the same as if it had been open all along', async () => {
  await fc.assert(fc.property(fc.array(step, { minLength: 1, maxLength: 14 }), (steps) => {
    const { sent, page } = session(steps)
    expectSame(modelOf(page.messages()), modelOf(sent))
  }), { numRuns: 300, seed: 20270101 })
}, 120_000)

test('opened in a long rest while it plays, the page knows that the song sounded before, also when that sound was let go', () => {
  const round = { do: 'play', from: 1, bars: 2, stops: false, meanwhile: undefined, rests: true, withSessionClips: false } as const
  const { sent, page } = session([{ ...round, rests: false }, ...Array.from({ length: 12 }, () => round)], 'while it plays')
  const isSound = ({ sound }: Readonly<Record<string, unknown>>) => typeof sound === 'string' && sound.length > 4
  expect([sent, page.messages()].map((messages) => messages.some(isSound)), 'the page gets none of it').toEqual([true, false])
  const [late, allAlong] = [page.messages(), sent].map((messages) => look(modelOf(messages)).dark)
  expect(late).toEqual(allAlong)
  expect(allAlong).toMatchObject({ state: 'open', in: { kind: 'right now' } })
})

test('hours in a loop take no more files and no more memory than its first rounds', () => {
  const round: Step = { do: 'play', from: 1, bars: 3, stops: false, meanwhile: undefined, rests: false, withSessionClips: false }
  const change: Step = { do: 'pan', of: '1', to: 20 }
  const size = (rounds: number) => {
    const { page, picture } = session([...Array.from({ length: rounds }, (_, i): Step => (i % 5 === 4 ? { ...change, to: i % 2 === 0 ? 20 : -20 } : round)), round])
    const [, inMemory] = /(\d+) letters in memory/.exec(picture.report().join()) ?? []
    return { files: Object.keys(page.files).length, letters: Object.values(page.files).reduce((sum, text) => sum + text.length, 0), inMemory: Number(inMemory) }
  }
  const [few, many] = [size(20), size(400)]
  expect(many.files).toBeLessThanOrEqual(few.files + 1)
  expect(many.letters).toBeLessThan(1.3 * few.letters)
  expect(many.inMemory).toBeLessThan(2 * few.inMemory)
}, 60_000)

test('what it wrote is emptied once the device is gone', () => {
  const page = pretendWindow()
  let now = 0
  let planned: { readonly at: number; readonly work: () => void }[] = []
  const wait = () => {
    for (let i = 0; i < 100; i++) {
      now += 10
      const due = planned.filter(({ at }) => at <= now)
      planned = planned.filter(({ at }) => at > now)
      due.forEach(({ work }) => { work() })
    }
  }
  const picture = pictureFor({ name: 'one', now: () => now, after: (milliseconds, work) => { planned.push({ at: now + milliseconds, work }) }, window: page.window, lettersInAFile: 100 })
  const heard = { kind: 'measured', source: '1', edit: 0, pass: 1, bar: 1, from: 0, to: 4, sound: [], mixers: { own: mixerMessage(), groups: [] }, soloed: [], beganBeforeChange: false } as const
  picture.note({ kind: 'sources', list: [{ ...listed('1'), kind: 'track', groups: [], feeds: [], drawable: 'yes' }], groups: [] }, inNumbers('{"kind":"sources"}'))
  picture.note(heard, inNumbers(JSON.stringify(heard)))
  wait()
  expect(page.files['panner-one-heard-0.js']).toContain('measured')
  picture.stop()
  expect(Object.values(page.files).join('')).toBe('')
})

