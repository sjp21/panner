import * as fc from 'fast-check'
import { expect, test } from 'vitest'
import { start } from '../src/core'
import { clock, inDrums, level, mixer, play, playback, playSound, rowOf, song, sources } from './messages'
import { listed, loop, send, type Knobs } from './song'

const drumAndSynthInPlainGroup = (before: readonly object[] = []) => send(start(), [
  clock(100), song(), sources([listed('click'), listed('drum', { groups: ['drums'] }), listed('synth', { groups: ['drums'] })]),
  ...['click', 'drum', 'synth', 'drums'].map((id) => mixer(id)), ...before, playback(true), play('click', 1, 1000),
])
const plainGroupPlays = (bar: number, drum: number, synth: number, part: object = {}) => ({
  ...playSound('drum', bar, [{ row: rowOf.drum, step: 16, energy: drum }, { row: rowOf.synth, step: 16, energy: synth }], part), kind: 'group measured', group: 'drums',
})
const mutedDrum = { then: [{ on: false }, { group: 'drums' }] }
const synthPlays = play('synth', 1, 10, { then: inDrums })
const levels = (model: Parameters<typeof loop>[0], bar = 1) => { const shown = loop(model, bar); return { drum: level(shown, 'drum'), synth: level(shown, 'synth'), changed: shown.changed } }

test('a drum that is muted partway through a bar stays away once the next bar starts', () => {
  const bar1 = [
    synthPlays, play('drum', 1, 5, { to: 2, then: inDrums }), plainGroupPlays(1, 5, 5, { to: 2 }), mixer('drum', { on: false }),
    play('drum', 1, 0, { from: 2, ...mutedDrum }), plainGroupPlays(1, 0, 5, { from: 2 }),
  ]
  const right = { drum: 'silent', synth: -20, changed: ['drums'] }
  expect(levels(send(drumAndSynthInPlainGroup(), bar1))).toEqual(right)
  expect(levels(send(drumAndSynthInPlainGroup(), [...bar1, play('drum', 2, 0, mutedDrum), play('synth', 2, 10, { then: inDrums }), plainGroupPlays(2, 0, 10)]))).toEqual(right)
})

test('a drum that automation turns on partway through a bar counts once, whichever of the two is reported first', () => {
  const as = (on: boolean): { readonly then: readonly Knobs[] } => ({ then: [{ on, onAutomation: 'active' }, { group: 'drums' }] })
  const before = [mixer('drum', { on: false, onAutomation: 'active' }), synthPlays, play('drum', 1, 0, { to: 2, ...as(false) }), plainGroupPlays(1, 0, 5, { to: 2 }), mixer('drum', { onAutomation: 'active' })]
  const [drum, both] = [play('drum', 1, 10, { from: 2, ...as(true) }), plainGroupPlays(1, 10, 5, { from: 2 })]
  const right = { drum: -20, synth: -20, changed: [] }
  expect(levels(send(drumAndSynthInPlainGroup(), [...before, drum, both]))).toEqual(right)
  expect(levels(send(drumAndSynthInPlainGroup(), [...before, both, drum]))).toEqual(right)
})

test('a drum that is muted by hand exactly at the end of a bar is gone, whichever is reported first', () => {
  const [drum, both, off] = [play('drum', 1, 10, { then: inDrums }), plainGroupPlays(1, 10, 10), mixer('drum', { on: false })]
  const right = { drum: 'silent', synth: -20 }
  expect(levels(send(drumAndSynthInPlainGroup(), [synthPlays, off, drum, both]))).toMatchObject(right)
  expect(levels(send(drumAndSynthInPlainGroup(), [synthPlays, off, both, drum]))).toMatchObject(right)
})

test('a drum that automation turns off exactly at the end of a bar does not ask for another replay each time', () => {
  const on: Knobs = { onAutomation: 'active' }
  const [drum, both, off] = [play('drum', 1, 10, { then: [on, { group: 'drums' }] }), plainGroupPlays(1, 10, 10), mixer('drum', { ...on, on: false })]
  const right = { drum: -20, synth: -20, changed: [] }
  expect(levels(send(drumAndSynthInPlainGroup([mixer('drum', on)]), [synthPlays, off, drum, both]))).toEqual(right)
  expect(levels(send(drumAndSynthInPlainGroup([mixer('drum', on)]), [synthPlays, off, both, drum]))).toEqual(right)
})

test('a drum that only told about the end of a bar holds up its group, also if it was off then', () => {
  const [half1, half2] = [{ to: 2 }, { from: 2 }]
  const model = send(drumAndSynthInPlainGroup([mixer('drum', { on: false })]), [synthPlays, plainGroupPlays(1, 5, 5, half1), play('drum', 1, 0, { ...half2, ...mutedDrum }), plainGroupPlays(1, 0, 5, half2)])
  expect(levels(model).changed).toEqual(['drums'])
})

/** The same drum and synth in the group, which is itself in another one: the bus. The bus has no effects either. */
const nested = (before: readonly object[]) => send(start(), [
  clock(100), song(), sources([listed('click'), ...['drum', 'synth'].map((id) => listed(id, { groups: ['drums', 'bus'] }))], ['drums', 'bus'].map((id) => ({ id, label: id, color: 0 }))),
  ...['click', 'drum', 'synth', 'drums', 'bus'].map((id) => mixer(id)), ...before, playback(true), play('click', 1, 1000),
])
const inBoth = (drums: Knobs, bus: Knobs): readonly Knobs[] => [{ ...drums, group: 'drums' }, { ...bus, group: 'bus' }]
const drumsIn = (bus: Knobs, drums: Knobs = {}) => ({ then: [drums, { ...bus, group: 'bus' }] })
const busPlays = (bus: Knobs, energy: number, part: object = {}) => ({ ...plainGroupPlays(1, energy, energy, { ...part, then: [bus] }), group: 'bus' })

test('a drum that is muted partway through a bar stays away too while a group further out is off', () => {
  const [off, on]: readonly [Knobs, Knobs] = [{ on: false, onAutomation: 'active' }, { onAutomation: 'active' }]
  const [half1, half2] = [{ to: 2 }, { from: 2 }]
  const model = send(nested([mixer('bus', off)]), [
    play('drum', 1, 5, { ...half1, then: [{}, ...inBoth({}, off)] }), play('synth', 1, 5, { ...half1, then: [{}, ...inBoth({}, off)] }),
    plainGroupPlays(1, 5, 5, { ...half1, ...drumsIn(off) }), busPlays(off, 0, half1),
    mixer('drum', { on: false }), mixer('bus', on),
    play('drum', 1, 0, { ...half2, then: [{ on: false }, ...inBoth({}, on)] }), play('synth', 1, 5, { ...half2, then: [{}, ...inBoth({}, on)] }),
    plainGroupPlays(1, 0, 5, { ...half2, ...drumsIn(on) }), { ...plainGroupPlays(1, 0, 5, { ...half2, then: [on] }), group: 'bus' },
  ])
  const synthWhileBusIsOn = -23.01
  expect(levels(model)).toEqual({ drum: 'silent', synth: synthWhileBusIsOn, changed: ['drums', 'bus'] })
})

test('a group that is off by hand does not hold up the group around it', () => {
  const off: Knobs = { on: false }
  const model = send(nested([mixer('drums', off)]), [
    ...(['drum', 'synth'] as const).map((id) => play(id, 1, 10, { then: [{}, ...inBoth(off, {})] })), plainGroupPlays(1, 10, 10, drumsIn({}, off)), busPlays({}, 0),
  ])
  expect(loop(model, 1).changed).toEqual([])
})

test('that a drum was off in one bar says nothing about the next one, or about the same bar the next time', () => {
  for (const next of [{ bar: 2, pass: 1 }, { bar: 1, pass: 2 }]) {
    const as = (on: boolean): readonly Knobs[] => [{ on, onAutomation: 'active' }, { group: 'drums' }]
    const synth = play('synth', next.bar, 10, { pass: next.pass, then: inDrums })
    const model = send(drumAndSynthInPlainGroup([mixer('drum', { on: false, onAutomation: 'active' })]), [
      play('drum', 1, 0, { then: as(false) }), play('click', next.bar, 1000, { pass: next.pass }), synth, mixer('drum', { onAutomation: 'active' }),
      plainGroupPlays(next.bar, 10, 10, { pass: next.pass }), play('drum', next.bar, 10, { pass: next.pass, then: as(true) }),
    ])
    expect(levels(model, next.bar)).toEqual({ drum: -20, synth: -20, changed: [] })
  }
})

/** Half a bar: what is on in it, and in which order the three tell about it. */
const half = fc.record({ drum: fc.boolean(), synth: fc.boolean(), order: fc.shuffledSubarray(['drum', 'synth', 'both'], { minLength: 3, maxLength: 3 }) })
const halves = fc.array(half, { minLength: 2, maxLength: 8 }).filter(({ length }) => length % 2 === 0)
const by = fc.constantFrom<NonNullable<Knobs['onAutomation']>>('none', 'active')

test('whatever is switched on or off in a group without effects, and whoever tells first, the group never has a sound of its own', async () => {
  await fc.assert(fc.property(halves, by, by, fc.boolean(), (plan, drumBy, synthBy, isLoop) => {
    const knobs = (on: boolean, onAutomation: NonNullable<Knobs['onAutomation']>): Knobs => ({ on, onAutomation })
    const first = [mixer('drum', knobs(true, drumBy)), mixer('synth', knobs(true, synthBy))]
    let model = send(start(), [
      clock(100), song(), sources([listed('click'), listed('drum', { groups: ['drums'] }), listed('synth', { groups: ['drums'] })]),
      ...['click', 'drums'].map((id) => mixer(id)), ...first, playback(true),
    ])
    let was = { drum: true, synth: true }
    const tell = (bar: number, pass: number, isSecond: boolean, { drum, synth, order }: { readonly drum: boolean; readonly synth: boolean; readonly order: readonly string[] }) => {
      const [name, part] = [{ drum, synth }, { pass, ...(isSecond ? { from: 2 } : { to: 2 }) }]
      const track = (id: 'drum' | 'synth', on: boolean, how: NonNullable<Knobs['onAutomation']>) => play(id, bar, on ? 5 : 0, { ...part, then: [knobs(on, how), { group: 'drums' }] })
      const told: Readonly<Record<string, object>> = {
        drum: track('drum', drum, drumBy), synth: track('synth', synth, synthBy),
        both: { ...playSound('drum', bar, [{ row: rowOf.drum, step: 16, energy: drum ? 5 : 0 }, { row: rowOf.synth, step: 16, energy: synth ? 5 : 0 }], part), kind: 'group measured', group: 'drums' },
      }
      model = send(model, [
        play('click', bar, 500, part),
        ...(was.drum === drum ? [] : [mixer('drum', knobs(drum, drumBy))]), ...(was.synth === synth ? [] : [mixer('synth', knobs(synth, synthBy))]),
        ...order.flatMap((one) => told[one] ?? []),
      ])
      was = name
    }
    const isRight = (bar: number) => {
      const shown = loop(model, bar)
      for (const [id, how] of [['drum', drumBy], ['synth', synthBy]] as const) {
        const heard = level(shown, id)
        if (!was[id] && how === 'none') expect(heard).toBe('silent')
        else if (heard !== 'silent') expect(heard).toBeLessThanOrEqual(-20)
      }
    }
    const place = (i: number) => ({ bar: isLoop ? 1 : Math.floor(i / 2) + 1, pass: isLoop ? Math.floor(i / 2) + 1 : 1 })
    plan.forEach((one, i) => {
      const { bar, pass } = place(i)
      tell(bar, pass, i % 2 === 1, one)
      const heard = Math.floor((i + 1) / 2)
      for (let earlier = 1; earlier <= (isLoop ? Math.min(1, heard) : heard); earlier++) isRight(earlier)
    })
    const replayWithBothOn = () => {
      const order = plan[0]?.order ?? []
      model = send(model, [playback(false), mixer('drum', knobs(true, drumBy)), mixer('synth', knobs(true, synthBy)), playback(true)])
      was = { drum: true, synth: true }
      for (const isSecond of [false, true]) tell(1, 99, isSecond, { drum: true, synth: true, order })
    }
    replayWithBothOn()
    const shown = loop(model, 1)
    expect([level(shown, 'drum'), level(shown, 'synth'), shown.changed]).toEqual([-20, -20, []])
  }), { numRuns: 300 })
})
