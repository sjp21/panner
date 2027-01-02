// A group that is turned off or on by hand, mostly while the song is stopped. A spot that is free may not look taken, and never the other way round.
import * as fc from 'fast-check'
import { describe, expect, test } from 'vitest'
import { look, place, row, start, type Model } from '../src/core'
import { sourceId } from '../src/core/units'
import { messagesIn, textIn } from '../tools/playthrough.mjs'
import { openSet, tone } from './listening-set'
import { clock, mixer, playback, soloing, song, sources } from './messages'
import type { Sound } from './pretend-audio'
import { listed, looping, measuredMessage, send, type Dot, type Knobs } from './song'

// Every sound has a row to itself, and is wide. The click is always 0 dB. `extra` is what the effects of each group add.
const rowOf = { click: 55, lead: 10, pad: 15, bass: 20, hall: 25, room: 30, echo: 35, Inner: 40, Outer: 45 } as const
type Name = keyof typeof rowOf
type Track = 'lead' | 'pad' | 'bass'
const names: readonly Name[] = ['click', 'lead', 'pad', 'bass', 'hall', 'room', 'echo', 'Inner', 'Outer']
const isGroup = (name: Name) => name === 'Inner' || name === 'Outer'
const isReturn = (name: Name) => name === 'hall' || name === 'room' || name === 'echo'
/** Lead sits in Inner. Inner and Pad sit in Outer. Bass and Click sit in no group. */
const around: Readonly<Record<Name, readonly Name[]>> = { click: [], lead: ['Inner', 'Outer'], pad: ['Outer'], bass: [], hall: [], room: [], echo: [], Inner: ['Outer'], Outer: [] }
const tracks: readonly Track[] = ['lead', 'pad', 'bass']

/** What plays into what. The echo only hears the room. */
type Sends = { readonly hall: readonly Track[]; readonly room: readonly Track[] }
type Switches = Readonly<Record<Name, boolean>>
const allOn: Switches = { click: true, lead: true, pad: true, bass: true, hall: true, room: true, echo: true, Inner: true, Outer: true }
/** How loud each track is in each of the four bars. */
type Song = { readonly sends: Sends; readonly energies: Readonly<Record<Track, readonly number[]>> }

/** What Live plays of each in a bar. Worked out from the song and the switches alone. */
function played({ sends, energies }: Song, on: Switches, bar: number): Readonly<Record<Name, number>> {
  const of = (track: Track) => (on[track] && around[track].every((group) => on[group]) ? energies[track][bar - 1] ?? 0 : 0)
  const sum = (some: readonly Track[]) => some.reduce((total, track) => total + of(track), 0)
  const room = on.room ? sum(sends.room) / 2 : 0
  const inner = on.Outer ? of('lead') : 0
  return {
    click: on.click ? 1000 : 0, lead: of('lead'), pad: of('pad'), bass: of('bass'), hall: on.hall ? sum(sends.hall) / 2 : 0, room, echo: on.echo ? room / 2 : 0,
    Inner: inner / 2, Outer: (of('lead') + of('pad')) / 2,
  }
}
const wide = (inRow: number, energy: number): readonly Dot[] => Array.from({ length: 33 }, (_, step) => ({ row: inRow, step, energy: (energy * (step === 0 || step === 32 ? 2 / 3 : 1)) / 33 }))
/** What is measured of something in a part of a bar. A group has its tracks in it. */
function measured(of: Song, on: Switches, name: Name, bar: number, pass: number, { from, to } = { from: 0, to: 4 }, sounding = on) {
  const now = played(of, sounding, bar)
  const inside = name === 'Inner' ? ['lead' as const] : name === 'Outer' ? ['lead' as const, 'pad' as const, 'Inner' as const] : []
  const dots = [name, ...inside].flatMap((one) => wide(rowOf[one], (now[one] * (to - from)) / 4))
  const { source, ...rest } = { ...measuredMessage(name, bar, { dots, then: [{ on: on[name] }, ...around[name].map((group) => ({ group, on: on[group] }))] }), pass }
  const when = { from: rest.from + from, to: rest.from + to }
  return isGroup(name) ? { ...rest, ...when, kind: 'group measured', group: source } : { ...rest, ...when, source }
}
const isIn = (some: readonly Track[], track: Track) => some.includes(track)
const listOf = ({ sends }: Song) => sources(names.filter((name) => !isGroup(name)).map((name) => listed(name, {
  kind: isReturn(name) ? 'return' : 'track', groups: around[name],
  feeds: name === 'room' ? ['echo'] : (['hall', 'room'] as const).filter((to) => tracks.some((track) => track === name && isIn(sends[to], track))),
})), ['Inner', 'Outer'].map((id) => ({ id, label: id, color: 0 })))
const begun = (of: Song, on: Switches = allOn) => send(start(), [
  clock(100), song(), listOf(of), { kind: 'listening', to: names }, ...names.map((name) => mixer(name, { on: on[name] })),
])
const playing = (of: Song, on: Switches, pass: number, bars: readonly number[], order = names) => [playback(true), ...bars.flatMap((bar) => order.map((name) => measured(of, on, name, bar, pass))), playback(false)]
const turned = (on: Switches, name: Name): Switches => ({ ...on, [name]: !on[name] })

/** What the card says of something's own spot: that it is taken, or what it says of a dark one. */
function said(model: Model, name: Name): string {
  const use = look(model).use(place(50), row(rowOf[name]))
  switch (use.state) {
    case 'used': return 'taken'
    case 'open': return use.isReverbBehind ? 'open, apart from reverb' : 'open'
    case 'not known': return use.why
  }
}
const isLit = (model: Model, name: Name) => look(model).at(place(50), row(rowOf[name])).state === 'heard'

const inEveryBar = { lead: [100, 100, 100, 100], pad: [100, 100, 100, 100], bass: [100, 100, 100, 100] }
const four = [1, 2, 3, 4]

describe('a group that is turned off while the song is stopped', () => {
  const own: Song = { sends: { hall: ['lead'], room: ['lead', 'bass'] }, energies: inEveryBar }
  const heard = send(begun(own), playing(own, allOn, 1, four))

  test.each([['Inner'], ['Outer']] as const)('%s: its reverb goes with it, where nothing else plays into that return', (group) => {
    for (const name of ['lead', 'Inner', 'hall', 'room', 'echo'] as const) expect(said(heard, name), name).toBe('taken')
    const off = send(heard, [mixer(group, { on: false })])
    for (const name of ['lead', 'Inner', 'hall'] as const) {
      expect(said(off, name), name).toBe('open, apart from reverb')
    }
    expect([isLit(off, 'lead'), isLit(off, 'hall')]).toEqual([false, false])
    expect(look(off).sounds.map(({ id }) => id)).not.toContain('hall')
    expect(look(off).track(sourceId('hall'))).toMatchObject({ spread: 'silent', loudness: 'silent' })
    expect(said(off, 'bass')).toBe('taken')
  })
  test('of a return that other tracks play into too, nobody knows what is left, so it stays, and is not known', () => {
    const off = send(heard, [mixer('Inner', { on: false })])
    for (const name of ['room', 'echo'] as const) {
      expect(isLit(off, name), name).toBe(true)
      expect(said(off, name), name).toBe('changed since heard')
    }
    const again = send(off, playing(own, turned(allOn, 'Inner'), 2, four))
    for (const name of ['room', 'echo'] as const) expect(said(again, name), name).toBe('taken')
    expect(said(again, 'hall')).toBe('open')
  })
  test('the same for what the effects of a group around it add, as long as another track plays in there', () => {
    expect(said(heard, 'Outer')).toBe('taken')
    const off = send(heard, [mixer('Inner', { on: false })])
    expect([isLit(off, 'Outer'), said(off, 'Outer'), said(off, 'pad')]).toEqual([true, 'changed since heard', 'taken'])
    expect(said(send(off, [mixer('pad', { on: false })]), 'Outer')).toBe('open, apart from reverb')
  })
  test('on again, it is all back as it was', () => {
    const back = send(heard, [mixer('Inner', { on: false }), mixer('Inner')])
    for (const name of names) expect(look(back).at(place(50), row(rowOf[name])), name).toEqual(look(heard).at(place(50), row(rowOf[name])))
    for (const name of names) if (said(heard, name) === 'taken') expect(said(back, name), name).toBe('taken')
  })
  test('where something else is loud enough, the spot is taken all the same', () => {
    const atTheBass = send(heard, [1, 2, 3, 4].map((bar) => ({ ...measured(own, allOn, 'room', bar, 2), sound: measured(own, allOn, 'bass', bar, 2).sound })))
    expect(said(send(atTheBass, [mixer('Inner', { on: false })]), 'bass')).toBe('taken')
  })
  test('only the bars that were heard with it change: what a return plays without it was heard already', () => {
    const off = turned(allOn, 'Inner')
    const some = send(begun(own, off), [...playing(own, off, 1, four), mixer('Inner'), ...playing(own, allOn, 2, [2]), mixer('Inner', { on: false })])
    expect([1, 2].map((bar) => said(looping(some, bar), 'room'))).toEqual(['taken', 'changed since heard'])
  })
  test('turned off while the last bar was still on its way: that bar may have some of it', () => {
    const late = send(begun(own), [playback(true), ...names.filter((name) => name !== 'hall' && name !== 'room').map((name) => measured(own, allOn, name, 1, 1)),
      measured(own, allOn, 'hall', 1, 1, { from: 0, to: 2 }), measured(own, allOn, 'room', 1, 1, { from: 0, to: 2 }), playback(false), mixer('Inner', { on: false }),
      measured(own, allOn, 'hall', 1, 1, { from: 2, to: 4 }), measured(own, allOn, 'room', 1, 1, { from: 2, to: 4 })])
    expect(['hall', 'room'].map((name) => said(late, name === 'hall' ? 'hall' : 'room'))).toEqual(['open, apart from reverb', 'changed since heard'])
  })
  test('a track that cannot be drawn may play into any return, so then no reverb is known to be gone', () => {
    const list = [listed('click'), listed('lead', { groups: ['Inner'], feeds: ['hall'] }), listed('bass', { drawable: 'goes to another track' }), listed('hall', { kind: 'return' })]
    const some = send(heard, [sources(list, [{ id: 'Inner', label: 'Inner', color: 0 }]), mixer('Inner', { on: false })])
    expect(isLit(send(begun(own), [sources(list, [{ id: 'Inner', label: 'Inner', color: 0 }]), ...(['click', 'bass', 'hall'] as const).map((name) => measured(own, allOn, name, 1, 1)), mixer('Inner', { on: false })]), 'hall')).toBe(true)
    expect(said(some, 'hall')).not.toBe('open')
  })
  test('the automation of a group that was off in some bars, and is turned off by hand', () => {
    const automated = (on: boolean): Knobs => ({ on, onAutomation: 'active' })
    const withIt = (message: ReturnType<typeof measured>, on: boolean) => ({ ...message, mixers: { ...message.mixers, groups: message.mixers.groups.map((group) => (group.id === 'Inner' ? { ...group, mixer: { ...group.mixer, ...automated(on) } } : group)),
      own: 'group' in message && message.group === 'Inner' ? { ...message.mixers.own, ...automated(on) } : message.mixers.own } })
    const bar = (number: number, on: boolean) => [mixer('Inner', automated(on)), ...names.map((name) => withIt(measured(own, on ? allOn : turned(allOn, 'Inner'), name, number, 1), on))]
    const some = send(begun(own), [mixer('Inner', automated(true)), playback(true), ...bar(1, true), ...bar(2, false), playback(false)])
    expect(['hall', 'lead'].map((name) => said(some, name === 'hall' ? 'hall' : 'lead'))).toEqual(['taken', 'taken'])
    const off = send(some, [mixer('Inner', { on: false, onAutomation: 'overridden' })])
    expect([isLit(off, 'hall'), isLit(off, 'lead')]).toEqual([false, false])
    expect(said(off, 'room')).toBe('changed since heard')
  })
  test('a track that is turned off itself leaves its reverb until a replay: WALKTHROUGHS.md, 6', () => {
    for (const track of ['lead', 'bass'] as const) {
      const off = send(heard, [mixer(track, { on: false })])
      expect(['room', 'echo'].map((name) => said(off, name === 'room' ? 'room' : 'echo'))).toEqual(['taken', 'taken'])
    }
    expect(said(send(heard, [mixer('lead', { on: false })]), 'hall')).toBe('taken')
  })
  test('so a return with the reverb of both is not known once both are off, and nothing plays into it', () => {
    const off = send(heard, [mixer('Inner', { on: false }), mixer('bass', { on: false })])
    expect([isLit(off, 'room'), said(off, 'room'), isLit(off, 'hall')]).toEqual([true, 'changed since heard', false])
  })
  test('in a solo of something else its reverb is not there to begin with, and after the solo it is still gone', () => {
    const off = send(heard, [mixer('Inner', { on: false }), soloing('bass'), soloing()])
    expect(isLit(off, 'hall')).toBe(false)
  })
})

describe('a group that is turned on while the song is stopped, after it was played without it', () => {
  const all: Song = { sends: { hall: ['lead'], room: ['lead', 'bass'] }, energies: inEveryBar }
  test.each([['Inner'], ['Outer']] as const)('%s: no spot is open until it was played again', (group) => {
    const off = turned(allOn, group)
    const without = send(begun(all, off), playing(all, off, 1, four))
    expect(said(without, 'lead')).toBe('open')
    const on = send(without, [mixer(group)])
    for (const name of ['lead', 'Inner', 'hall'] as const) expect(said(on, name), name).toBe('heard too late')
    const again = send(on, playing(all, allOn, 2, four))
    for (const name of ['lead', 'Inner', 'hall'] as const) expect(said(again, name), name).toBe('taken')
  })
})

/** One thing that the user does, or a part of the song that is played. */
const step = fc.oneof(
  fc.record({ do: fc.constant('turn'), what: fc.constantFrom('Inner', 'Outer') }),
  fc.record({ do: fc.constant('play'), bars: fc.uniqueArray(fc.integer({ min: 1, max: 4 }), { minLength: 1 }), order: fc.shuffledSubarray([...names], { minLength: names.length }), turnsHalfway: fc.constantFrom('none', 'none', 'Inner', 'Outer') }),
)
const energies = fc.array(fc.constantFrom(0, 100), { minLength: 4, maxLength: 4 })
const some = fc.subarray([...tracks])
const songs = fc.record({ sends: fc.record({ hall: some, room: some }), energies: fc.record({ lead: energies, pad: energies, bass: energies }) })

test('whichever group is turned off or on, and whenever: nothing that sounds looks open, and nothing that is silent looks taken', async () => {
  const seen = { taken: 0, open: 0, 'not known': 0 }
  await fc.assert(fc.property(songs, fc.array(step, { minLength: 2, maxLength: 7 }), (of, steps) => {
    let [on, pass] = [allOn, 0]
    let model = begun(of)
    const bars = new Set<number>()
    const turn = (what: 'Inner' | 'Outer') => { on = turned(on, what); model = send(model, [mixer(what, { on: on[what] })]) }
    for (const one of steps) {
      if (one.do === 'turn') { turn(one.what); continue }
      pass++
      model = send(model, [playback(true)])
      one.bars.forEach((bar, i) => {
        bars.add(bar)
        const isSplit = i === 0 && one.turnsHalfway !== 'none'
        model = send(model, one.order.map((name) => measured(of, on, name, bar, pass, { from: 0, to: isSplit ? 2 : 4 })))
        if (!isSplit || one.turnsHalfway === 'none') return
        turn(one.turnsHalfway)
        model = send(model, one.order.map((name) => measured(of, on, name, bar, pass, { from: 2, to: 4 })))
      })
      model = send(model, [playback(false)])
    }
    if (bars.size === 0) return
    for (const name of names) {
      const sounds = [...bars].some((bar) => played(of, on, bar)[name] > 0)
      const what = said(model, name)
      const isReverb = isReturn(name) && what === 'open, apart from reverb'
      if (sounds && !isReverb) expect(what, `${name} sounds`).not.toMatch(/^open/)
      if (!sounds) expect(what, `${name} is silent`).not.toBe('taken')
      seen[what === 'taken' ? 'taken' : /^open/.test(what) ? 'open' : 'not known']++
    }
  }), { numRuns: 150 })
  for (const count of Object.values(seen)) expect(count).toBeGreaterThan(100)
})

type Turned = Exclude<Name, 'click'>
/** Only two switches in a session, so that each is often turned off and on again. */
const anything = ([one, other]: readonly Turned[]) => fc.oneof(
  { weight: 4, arbitrary: fc.record({ do: fc.constant('turn'), what: fc.constantFrom(one ?? 'Inner', other ?? 'Outer') }) },
  { weight: 1, arbitrary: fc.record({ do: fc.constant('give back') }) },
  { weight: 4, arbitrary: fc.record({
    do: fc.constant('play'), solo: fc.constantFrom<readonly Name[]>([], [], [], [], ['lead'], ['Inner']),
    bars: fc.oneof(fc.constant(four), fc.uniqueArray(fc.constantFrom(...four), { minLength: 1 })), order: fc.shuffledSubarray([...names], { minLength: names.length }),
    /** After how many quarters of the first bar something is turned, and whether the messages of that quarter come after it. */
    during: fc.option(fc.record({ after: fc.constantFrom(1, 2, 3), isLate: fc.boolean(), what: fc.constantFrom(one ?? 'Inner', other ?? 'Outer') }), { nil: undefined, freq: 2 }),
  }) },
)
const sessions = fc.uniqueArray(fc.constantFrom<Turned>('Inner', 'Outer', 'lead', 'pad', 'bass', 'hall', 'room', 'echo'), { minLength: 2, maxLength: 2 })
  .chain((two) => fc.array(anything(two), { minLength: 3, maxLength: 8 }))

test('in any order of switches, solos and automation, before, while and after it plays: nothing that sounds looks open', async () => {
  const seen = { taken: 0, open: 0, 'not known': 0 }
  await fc.assert(fc.property(songs, fc.boolean(), sessions, (of, isAutomated, steps) => {
    let [on, pass, hand]: [Switches, number, string] = [allOn, 0, isAutomated ? 'active' : 'none']
    /** The automation of Inner has it off in every other bar. */
    const onIn = (bar: number): Switches => (hand === 'active' ? { ...on, Inner: bar % 2 === 1 } : on)
    const switchOf = (name: Name) => ({ on: on[name], ...(name === 'Inner' && { onAutomation: hand === 'active' ? 'active' as const : hand === 'none' ? 'none' as const : 'overridden' as const }) })
    let model = send(begun(of), [mixer('Inner', switchOf('Inner'))])
    const turn = (what: Turned) => {
      if (what === 'Inner' && hand === 'active') hand = 'overridden'
      on = turned(on, what)
      model = send(model, [mixer(what, switchOf(what))])
    }
    const bars = new Set<number>()
    /** In a solo, what is soloed itself sounds also while it is off. */
    const inSolo = (solo: readonly Name[], now: Switches): Switches => {
      if (solo.length === 0) return now
      const isHeard = (track: Track) => [track, ...around[track]].some((name) => solo.includes(name))
      const all: Switches = { ...now, ...Object.fromEntries(solo.map((name) => [name, true])) }
      return { ...all, click: false, lead: all.lead && isHeard('lead'), pad: all.pad && isHeard('pad'), bass: all.bass && isHeard('bass') }
    }
    const check = (solo: readonly Name[], inBars: ReadonlySet<number>) => {
      for (const name of names) {
        const what = said(model, name)
        const isReverb = isReturn(name) && what === 'open, apart from reverb'
        if (!isReverb && [...inBars].some((bar) => played(of, inSolo(solo, onIn(bar)), bar)[name] > 0)) expect(what, `${name} sounds`).not.toMatch(/^open/)
        seen[what === 'taken' ? 'taken' : /^open/.test(what) ? 'open' : 'not known']++
      }
    }
    for (const one of steps) {
      if (one.do === 'turn') { turn(one.what); continue }
      if (one.do === 'give back') {
        if (hand === 'overridden') { hand = 'active'; model = send(model, [mixer('Inner', switchOf('Inner'))]) }
        continue
      }
      pass++
      model = send(model, [soloing(...one.solo), playback(true)])
      const tell = (bar: number, from: number, to: number) => one.order.map((name) => {
        const message = measured(of, onIn(bar), name, bar, pass, { from, to }, inSolo(one.solo, onIn(bar)))
        const withHand = <K extends { readonly on: boolean }>(mixer: K) => ({ ...mixer, onAutomation: hand })
        const { own, groups } = message.mixers
        return { ...message, soloed: one.solo, mixers: { own: name === 'Inner' ? withHand(own) : own, groups: groups.map((group) => (group.id === 'Inner' ? { ...group, mixer: withHand(group.mixer) } : group)) } }
      })
      one.bars.forEach((bar, i) => {
        if (one.solo.length === 0) bars.add(bar)
        if (hand === 'active') { on = onIn(bar); model = send(model, [mixer('Inner', switchOf('Inner'))]) }
        const { during } = one
        if (i > 0 || !during) { model = send(model, tell(bar, 0, 4)); return }
        const before = tell(bar, 0, during.after)
        if (!during.isLate) model = send(model, before)
        turn(during.what)
        if (during.isLate) model = send(model, before)
        model = send(model, tell(bar, during.after, 4))
      })
      model = send(model, [playback(false)])
      if (one.solo.length > 0) check(one.solo, new Set(one.bars))
      model = send(model, [soloing()])
    }
    if (bars.size > 0) check([], bars)
  }), { numRuns: 150 })
  for (const count of Object.values(seen)) expect(count).toBeGreaterThan(100)
})

const hertzOf = { pad: 200, hall: 800, room: 1600 }
/** What the card says after the song was played in a pretend Live, and again once the outermost group was turned on or off. */
function inLive({ isNested, startsOn }: { readonly isNested: boolean; readonly startsOn: boolean }) {
  const wideTone = (hertz: number): Sound => (beat) => [0.2 * Math.sin(Math.PI * hertz * beat), 0.2 * Math.cos(Math.PI * hertz * beat)]
  const { live, tools, setUp, play, click, pad, group, outer, hall, room } = openSet((live) => {
    const [click, pad] = [live.addTrack({ name: 'Click' }), live.addTrack({ name: 'Pad' })]
    const [hall, room] = [live.addReturn('Hall'), live.addReturn('Room')]
    const group = live.makeGroup('Group', [pad])
    const outer = isNested ? live.makeGroup('Outer', [group]) : group
    live.addClip(click, 0, 8)
    for (const send of [...pad.sends, ...click.sends.slice(1)]) live.turn(send, 1)
    if (!startsOn) live.turn(outer.switch, 0)
    return { click, pad, group, outer, hall, room }
  })
  setUp()
  const ofPad = (sound: Sound): Sound => (beat) => (outer.switch.value === 1 ? sound(beat) : [0, 0])
  play([{ from: 0, to: 8.5 }], new Map([
    [click, tone(60)], [pad, wideTone(hertzOf.pad)], [group, wideTone(hertzOf.pad)], [outer, wideTone(hertzOf.pad)], [hall, ofPad(wideTone(hertzOf.hall))], [room, wideTone(hertzOf.room)],
  ]))
  const now = () => {
    const shown = look(looping(send(start(), messagesIn((tools[0]?.playthrough() ?? []).map(textIn))), 1, 2))
    return [hertzOf.pad, hertzOf.hall, hertzOf.room].map((hertz) => {
      const use = shown.use(place(30), row(Math.floor(6 * Math.log2(hertz / 20))))
      return use.state === 'not known' ? use.why : use.state
    })
  }
  const played = now()
  live.turn(outer.switch, startsOn ? 0 : 1)
  live.wait(1000)
  return [played, now()]
}
test.each([{ isNested: false }, { isNested: true }])('the same through the whole tool, with a pretend Live. Nested: $isNested', ({ isNested }) => {
  expect(inLive({ isNested, startsOn: true })).toEqual([['used', 'used', 'used'], ['open', 'open', 'changed since heard']])
  expect(inLive({ isNested, startsOn: false })).toEqual([['open', 'open', 'used'], ['heard too late', 'heard too late', 'used']])
})
