// Which tracks take in the sound of others: read from Live, and never written.
import { describe, expect, test } from 'vitest'
import { look, place, row, start } from '../src/core'
import { unpacked } from '../src/view/unpack'
import { openSet, tone } from './listening-set'
import type { Manners, PretendLive, Track } from './pretend-live'
import { pretendWindow } from './pretend-window'
import { send } from './song'

const build = (live: PretendLive) => ({ lead: live.addTrack({ name: 'Lead' }), bass: live.addTrack({ name: 'Bass' }), tape: live.addTrack({ name: 'Tape' }), hall: live.addReturn('Hall') })
function opened(before: (set: { readonly live: PretendLive } & ReturnType<typeof build>) => void = () => undefined, manners: Manners = {}) {
  const page = pretendWindow()
  const set = openSet((live) => {
    const made = build(live)
    before({ live, ...made })
    return made
  }, { window: page.window, manners })
  const [tool] = set.tools
  if (!tool) throw new Error('no tool')
  tool.windowSays('hello', [1])
  const answer = () => { page.answer(tool.windowSays) }
  const wait = (milliseconds: number) => { for (let waited = 0; waited < milliseconds; waited += 50) { set.live.wait(Math.min(50, milliseconds)); answer() } }
  wait(1000)
  return {
    ...set, wait, answer,
    /** What the last list says that this takes in. */
    listensTo: ({ id }: Track): string => {
      const list = page.messages().map((message) => JSON.stringify(unpacked(message))).filter((text) => text.includes('"kind":"sources"')).at(-1) ?? ''
      return new RegExp(`"id":"${id}"[^{}]*?"listensTo":"(\\w+)"`).exec(list)?.[1] ?? 'nothing'
    },
    picture: () => look(send(start(), page.messages().map(unpacked))),
  }
}

describe('what a track takes in, when it may pass it on', () => {
  test.each<[string, (live: PretendLive, tape: Track) => void, string]>([
    ['the Master, armed on Auto', (live, tape) => { live.takeIn(tape, live.master); live.arm(tape, true) }, 'everything'],
    ['the Master, monitor In', (live, tape) => { live.takeIn(tape, live.master); live.monitor(tape, 'In') }, 'everything'],
    ['the Master, not armed', (live, tape) => { live.takeIn(tape, live.master) }, 'nothing'],
    ['the Master, armed, monitor Off', (live, tape) => { live.takeIn(tape, live.master); live.arm(tape, true); live.monitor(tape, 'Off') }, 'nothing'],
    ['what can not be read, armed on Auto', (live, tape) => { live.takeIn(tape, 'nothing that can be read'); live.arm(tape, true) }, 'everything'],
    ['what can not be read, monitor In', (live, tape) => { live.takeIn(tape, 'nothing that can be read'); live.monitor(tape, 'In') }, 'everything'],
    ['what can not be read, not armed', (live, tape) => { live.takeIn(tape, 'nothing that can be read') }, 'nothing'],
    ['Resampling, armed', (live, tape) => { live.takeIn(tape, 'Resampling'); live.arm(tape, true) }, 'nothing'],
    ['a microphone, armed', (live, tape) => { live.arm(tape, true) }, 'nothing'],
  ])('%s', (_, set, expected) => {
    const before = opened(({ live, tape }) => { set(live, tape) })
    expect(before.listensTo(before.tape), 'from the start').toBe(expected)
    const after = opened()
    set(after.live, after.tape)
    after.wait(2000)
    expect(after.listensTo(after.tape), 'set later').toBe(expected)
    expect(after.live.problems).toEqual([])
  })
  test('one track, by name, also when that has another name from then on', () => {
    const { live, bass, tape, wait, listensTo } = opened(({ live, bass, tape }) => { live.takeIn(tape, bass); live.monitor(tape, 'In') })
    expect(listensTo(tape)).toBe(bass.id)
    live.rename(bass, 'Sub')
    wait(1000)
    expect(listensTo(tape)).toBe(bass.id)
  })
  test('one of two tracks with the same name can be any of them', () => {
    const { tape, listensTo } = opened(({ live, bass, tape }) => { live.rename(bass, 'Lead'); live.takeIn(tape, bass); live.monitor(tape, 'In') })
    expect(listensTo(tape)).toBe('everything')
  })
  test('a track that cannot be armed: it may be passing its input on, and nothing is asked that Live does not have', () => {
    const { live, tape, listensTo } = opened(({ live, tape }) => { live.takeIn(tape, live.master); tape.frozen = true })
    expect(listensTo(tape)).toBe('everything')
    expect(live.problems).toEqual([])
  })
  test('the end of it', () => {
    const { live, tape, wait, listensTo } = opened(({ live, tape }) => { live.takeIn(tape, live.master); live.arm(tape, true) })
    live.arm(tape, false)
    wait(200)
    expect(listensTo(tape)).toBe('nothing')
    live.arm(tape, true)
    wait(200)
    expect(listensTo(tape)).toBe('everything')
    live.takeIn(tape, 'Ext. In')
    wait(200)
    expect(listensTo(tape)).toBe('nothing')
  })
})

describe('what it costs', () => {
  const inputs = (live: PretendLive) => live.watching().filter((what) => /input_routing|arm |monitoring/.test(what)).length
  test('nothing is watched for it in a set without such a track, and three things and the Master for one', () => {
    const { live, tape, lead, wait } = opened()
    expect(inputs(live)).toBe(0)
    const before = live.watching().length
    live.takeIn(tape, live.master)
    wait(2000)
    expect([inputs(live), live.watching().length - before]).toEqual([3, 8])
    live.takeIn(tape, 'No Input')
    wait(2000)
    expect(inputs(live)).toBe(0)
    live.takeIn(tape, lead)
    wait(2000)
    live.remove(tape)
    wait(7000)
    expect(inputs(live)).toBe(0)
    expect(live.problems).toEqual([])
  })
  test('of the clicked track the input and the monitor are watched, and of no other', () => {
    const { live, tape, lead, wait } = opened()
    const ofClicked = () => live.watching().filter((what) => /input_routing|arm |monitoring/.test(what))
    live.select(tape)
    wait(300)
    const ofTape = ofClicked()
    expect(ofTape).toHaveLength(2)
    live.select(lead)
    wait(300)
    expect(ofClicked()).toHaveLength(2)
    expect(ofClicked()).not.toEqual(ofTape)
    live.remove(lead)
    wait(300)
    expect(ofClicked()).not.toContain(ofTape[0])
    expect(live.problems).toEqual([])
  })
  test('with 60 tracks, a new input is found within half a minute, and at once when its track is clicked, before or after, or the song starts', () => {
    const many = (how: (set: ReturnType<typeof opened>, track: Track) => void, before: typeof how = () => undefined) => {
      const tracks: Track[] = []
      const set = opened(({ live }) => { for (let i = 0; i < 60; i++) tracks.push(live.addTrack({ name: `Take ${i}` })) })
      const [last] = tracks.slice(-1)
      if (!last) throw new Error('no track')
      const asked = set.live.asked()
      set.wait(5000)
      expect(set.live.asked() - asked, 'questions in 5 seconds').toBeLessThan(200)
      before(set, last)
      set.live.takeIn(last, set.live.master)
      set.live.monitor(last, 'In')
      how(set, last)
      expect(set.listensTo(last)).toBe('everything')
    }
    many(({ wait }) => { wait(31_500) })
    many(({ live, wait }, track) => { live.select(track); wait(300) })
    many(({ wait }) => { wait(300) }, ({ live, wait }, track) => { live.select(track); wait(1000) })
    many(({ live, wait }) => { live.play(); wait(500) })
  })
})

test('from Live to the card: a track that takes in the Master, and something else changes while the song is stopped', () => {
  const { live, lead, tape, bass, hall, setUp, play, picture, wait, answer } = opened(({ live, lead, tape }) => { live.addClip(lead, 0, 4); live.takeIn(tape, live.master); live.arm(tape, true) })
  setUp()
  const silence = () => [0, 0] as const
  const sounds = new Map([[lead, tone(1000)], [tape, tone(200)], [bass, silence], [hall, silence]])
  const isOpen = { state: 'open', in: { kind: 'every bar' }, isSolo: false, isReverbBehind: false }
  const isOld = { state: 'not known', why: 'takes in what changed' }
  const seen: unknown[] = []
  const see = () => { const shown = picture(); seen.push([shown.dark, shown.use(place(50), row(20)).state]) }
  const changes = [() => { live.turn(bass.switch, 0) }, () => { live.addDevice(live.master) }, () => { live.turn(live.master.fader, 0.5) }, () => { live.turn(live.master.pan, 0.5) }]
  play(changes.map(() => ({ from: 0, to: 4, thenStopsFor: 4 })), sounds, { meanwhile: answer, atStop: () => {
    wait(1000)
    see()
    changes.shift()?.()
    wait(500)
    see()
  } })
  expect(seen).toEqual(Array.from({ length: 4 }, () => [[isOpen, 'used'], [isOld, 'not known']]).flat())
})

describe('what a tester did in Live on 2027-01-02', () => {
  const isOpen = { state: 'open', in: { kind: 'every bar' }, isSolo: false, isReverbBehind: false }
  const isOld = { state: 'not known', why: 'takes in what changed' }
  /** The tape takes in the Master, and is armed on Auto. What is done at each stop, and what the card then says of a dark spot and of one that only the tape lights up. */
  function shownAt(stops: readonly ((set: ReturnType<typeof opened>) => void)[]) {
    const set = opened(({ live, lead, tape }) => { live.addClip(lead, 0, 4); live.takeIn(tape, live.master); live.arm(tape, true) })
    const silence = () => [0, 0] as const
    const sounds = new Map([[set.lead, tone(1000)], [set.tape, tone(200)], [set.bass, silence], [set.hall, silence]])
    const seen: unknown[] = []
    const left = [...stops]
    set.setUp()
    set.play(stops.map(() => ({ from: 0, to: 4, thenStopsFor: 8 })), sounds, { meanwhile: set.answer, atStop: () => {
      set.wait(1000)
      left.shift()?.(set)
      // Within this, the tester saw nothing change.
      set.wait(3500)
      const shown = set.picture()
      seen.push([shown.dark, shown.use(place(50), row(20)).state])
    } })
    return seen
  }
  test('another track is muted, all is played again, and it is turned on: not open', () => {
    expect(shownAt([({ live, bass }) => { live.turn(bass.switch, 0) }, ({ live, bass }) => { live.turn(bass.switch, 1) }])).toEqual([[isOld, 'not known'], [isOld, 'not known']])
  })
  test('disarmed, played again, and armed: not open', () => {
    expect(shownAt([({ live, tape }) => { live.arm(tape, false) }, ({ live, tape }) => { live.arm(tape, true) }])).toEqual([[isOld, 'not known'], [isOld, 'not known']])
  })
  test('its monitor is turned off, and after playing again on', () => {
    expect(shownAt([({ live, tape }) => { live.monitor(tape, 'Off') }, () => undefined, ({ live, tape }) => { live.monitor(tape, 'In') }])).toEqual([[isOld, 'not known'], [isOpen, 'used'], [isOld, 'not known']])
  })
})

test.each(['fader', 'pan'] as const)('automation of the %s of the Master is the same at every replay, so it changes nothing', (which) => {
  const { tape, lead, bass, hall, setUp, play, picture, wait, answer } = opened(({ live, lead, tape }) => {
    live.addClip(lead, 0, 4)
    live.takeIn(tape, live.master)
    live.monitor(tape, 'In')
    live.automate(live.master[which], (beat) => 0.5 + 0.05 * beat)
  })
  setUp()
  const silence = () => [0, 0] as const
  play([{ from: 0, to: 4, thenStopsFor: 4 }], new Map([[lead, tone(1000)], [tape, tone(200)], [bass, silence], [hall, silence]]), { meanwhile: answer })
  wait(500)
  expect(picture().dark.state).toBe('open')
})

describe('what it passes on changes, though it takes in the same', () => {
  type Set = ReturnType<typeof opened>
  /** What the card says of a dark spot after everything was played, and after something was then changed. */
  function darkBeforeAndAfter(before: Parameters<typeof opened>[0], change: (set: Set) => void, wait = 1500): readonly string[] {
    const set = opened((made) => {
      made.live.addClip(made.lead, 0, 4)
      made.live.addClip(made.tape, 0, 2)
      before?.(made)
    })
    const silence = () => [0, 0] as const
    const seen: string[] = []
    set.setUp()
    set.play([{ from: 0, to: 4, thenStopsFor: 8 }], new Map([[set.lead, tone(1000)], [set.tape, silence], [set.bass, silence], [set.hall, silence]]), { meanwhile: set.answer, atStop: () => {
      set.wait(1000)
      seen.push(set.picture().dark.state)
      change(set)
      set.wait(wait)
      seen.push(set.picture().dark.state)
    } })
    return seen
  }
  const armed = ({ live, tape }: Pick<Set, 'live' | 'tape'>) => { live.takeIn(tape, live.master); live.arm(tape, true) }
  test.each<[string, Parameters<typeof opened>[0], (set: Set) => void, string]>([
    ['Auto to In: its clips go silent', armed, ({ live, tape }) => { live.monitor(tape, 'In') }, 'not known'],
    ['In to Auto: its clips are heard', (set) => { armed(set); set.live.monitor(set.tape, 'In') }, ({ live, tape }) => { live.monitor(tape, 'Auto') }, 'not known'],
    ['its arm button, while the monitor is In and it makes no difference', (set) => { armed(set); set.live.monitor(set.tape, 'In') }, ({ live, tape }) => { live.arm(tape, false) }, 'open'],
    ['Auto to Off, while it is not armed and it makes no difference', ({ live, tape }) => { live.takeIn(tape, live.master) }, ({ live, tape }) => { live.monitor(tape, 'Off') }, 'open'],
    ['from a track that is gone to the Master', ({ live, tape }) => {
      const gone = live.addTrack({ name: 'Gone' })
      live.takeIn(tape, gone)
      live.monitor(tape, 'In')
      live.remove(gone)
    }, ({ live, tape }) => { live.takeIn(tape, live.master) }, 'not known'],
  ])('%s', (_, before, change, expected) => {
    expect(darkBeforeAndAfter(before, change)).toEqual(['open', expected])
  })
  test.each<[string, Parameters<typeof opened>[0], (set: Set) => void, string]>([
    ['In to Auto', ({ live, tape }) => { live.monitor(tape, 'In') }, ({ live, tape }) => { live.monitor(tape, 'Auto') }, 'not known'],
    ['Auto to In', undefined, ({ live, tape }) => { live.monitor(tape, 'In') }, 'not known'],
    ['Auto to Off', undefined, ({ live, tape }) => { live.monitor(tape, 'Off') }, 'open'],
  ])('a track that takes in nothing of the song, as soon as it is clicked, or at once if it was: %s', (_, before, change, expected) => {
    expect(darkBeforeAndAfter(before, (set) => { change(set); set.live.select(set.tape) })).toEqual(['open', expected])
    expect(darkBeforeAndAfter((set) => { before?.(set); set.live.select(set.tape) }, change)).toEqual(['open', expected])
  })
  test('the monitor of such a track that is not clicked, at the next start of the song', () => {
    expect(darkBeforeAndAfter(({ live, tape }) => { live.monitor(tape, 'In') }, ({ live, tape, wait }) => {
      live.monitor(tape, 'Auto')
      live.clickAt(8)
      live.play()
      wait(300)
      live.stop()
    })).toEqual(['open', 'not known'])
  })
})

describe('28 tracks, when Live takes 10 ms for each question: as long as 83 at 3 ms', () => {
  /** How long the page waits to hear of the start and of the stop, and what the card says of a dark spot from the stop on, each time that changes. */
  function startAndStop(whileItPlays: (set: ReturnType<typeof opened>) => void = () => undefined) {
    const others: Track[] = []
    const set = opened(({ live, lead }) => {
      live.addClip(lead, 0, 4)
      for (let i = 0; i < 25; i++) others.push(live.addTrack({ name: `Empty ${i}` }))
    }, { questionTakes: 10 })
    const silence = () => [0, 0] as const
    set.setUp()
    // So often, because Live is too busy for some of the bars. Which ones depends on the moment.
    set.play([...Array.from({ length: 4 }, () => ({ from: 0, to: 4 })), { from: 0, to: 4, thenStopsFor: 2 }], new Map([[set.lead, tone(1000)], ...[set.tape, set.bass, set.hall, ...others].map((track) => [track, silence] as const)]), { meanwhile: set.answer })
    set.wait(1000)
    const waitsFor = (isPlaying: boolean) => {
      const from = set.live.door.now()
      while (set.picture().isPlaying !== isPlaying && set.live.door.now() - from < 3000) set.wait(10)
      return set.live.door.now() - from
    }
    const says = () => { const { dark } = set.picture(); return dark.state === 'open' ? dark.state : dark.why }
    const before = says()
    set.live.clickAt(8)
    set.live.play()
    const started = waitsFor(true)
    set.wait(1500)
    whileItPlays(set)
    set.live.stop()
    const stopped = waitsFor(false)
    const said = [says()]
    for (let waited = 0; waited < 3000; waited += 50) {
      set.wait(50)
      if (says() !== said.at(-1)) said.push(says())
    }
    expect(set.live.problems).toEqual([])
    return { before, started, stopped, said }
  }
  test('the page hears of the start and the stop before the inputs are read, and nothing is open until they are', () => {
    const { before, started, stopped, said } = startAndStop()
    expect(before).toBe('open')
    expect(Math.max(started, stopped)).toBeLessThan(250)
    expect(said).toEqual(['still checking', 'open'])
  })
  test('an input that was chosen while the song played is never followed by a wrong open', () => {
    expect(startAndStop(({ live, tape }) => { live.takeIn(tape, live.master); live.monitor(tape, 'In') }).said).toEqual(['still checking', 'takes in what changed'])
  })
})
