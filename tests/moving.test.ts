// Following a pan or fader while the user moves it in Live: WALKTHROUGHS.md 9 and "While you move a pan", DESIGN.md decision 20, INVARIANTS.md rule 21.
import * as fc from 'fast-check'
import { describe, expect, test } from 'vitest'
import { places, rows } from '../src/core/make'
import { look, type Model } from '../src/core/model'
import type { Picture } from '../src/core/types'
import { click, click_, clock, delay, drum, drums, everything, guitar, inDrums, level, mixer, named, play, playback, playDrums, playSound, reverb, rowOf, set, sources } from './messages'
import { differences, listed, lit, looping, send, type Dot } from './song'

const at = (row: number, energy: number, step = 16): Dot => ({ row, step, energy })
/** Played a while ago. The guitar is the loudest there is, 10 dB above the click. */
const loudGuitar = send(set, [...everything(1), play('guitar', 1, 10_000, { pass: 2 }), clock(10_000)])
const all = { click: -10, guitar: 0, drum: -30, reverb: -30, delay: -30 }
const levels = (model: Model) => {
  const shown = look(model)
  return { click: level(shown, 'click'), guitar: level(shown, 'guitar'), drum: level(shown, 'drum'), reverb: level(shown, 'reverb'), delay: level(shown, 'delay') }
}
const outline = (shown: Picture, id: string) => {
  const found = shown.track(named(id))
  if (found === 'not heard') throw new Error(`${id} was not heard`)
  return rows.flatMap((row) => places.filter((place) => found.outline.at(place, row) === 'inside').map((place) => `row ${row}, place ${place}`))
}

test('while a pan moves, its color drops out and its outline moves, until it has been still for one second', () => {
  expect(levels(loudGuitar)).toEqual(all)
  const without = { ...all, guitar: 'silent' }
  let model = loudGuitar
  for (const [now, pan] of [[10_100, 5], [10_500, 20], [11_400, 35]] as const) {
    model = send(model, [clock(now), mixer('guitar', { pan })])
    const shown = look(model)
    expect(shown.moving).toEqual(['guitar'])
    expect(levels(model)).toEqual(without)
    expect(outline(shown, 'guitar')).toEqual([`row ${rowOf.guitar}, place ${50 + pan}`])
    expect(shown.sounds.map(({ id }) => id)).toEqual(['click', 'drum', 'reverb', 'delay'])
    expect(shown.pan(named('guitar'))).toBe(pan)
  }
  model = send(model, [clock(12_399)])
  expect([look(model).moving, levels(model)]).toEqual([['guitar'], without])
  model = send(model, [clock(12_400)])
  expect(look(model).moving).toEqual([])
  expect(lit(look(model)).get(`row ${rowOf.guitar}, place 85`)).toBeCloseTo(0, 9)
  expect(level(look(model), 'click')).toBe(-10)
})

test('zero dB updates once, when the pan is let go', () => {
  // All of it on the left, so at 50L Live makes it twice as loud, and at 50R it is gone.
  const left = send(loudGuitar, [playSound('guitar', 1, [at(rowOf.guitar, 10_000, 0)], { pass: 3 })])
  const moved = (pan: number) => send(left, [mixer('guitar', { pan })])
  expect(level(look(moved(-50)), 'click')).toBe(-10)
  expect(level(look(send(moved(-50), [clock(11_000)])), 'click')).toBe(-13.01)
  expect(level(look(moved(50)), 'click')).toBe(-10)
  expect(level(look(send(moved(50), [clock(11_000)])), 'click')).toBe(0)
})

test('while a fader moves, zero dB holds still and the track keeps its color', () => {
  const moved = send(loudGuitar, [mixer('guitar', { faderDb: -20 })])
  expect(look(moved).moving).toEqual([])
  expect(levels(moved)).toEqual({ ...all, guitar: -20 })
  const further = send(moved, [clock(10_900), mixer('guitar', { faderDb: 6 })])
  expect(levels(further)).toEqual({ ...all, guitar: 6 })
  expect(levels(send(further, [clock(11_899)]))).toEqual({ ...all, guitar: 6 })
  expect(levels(send(further, [clock(11_900)]))).toEqual({ click: -16, guitar: 0, drum: -36, reverb: -36, delay: -36 })
})

test('from all the way down, there was no zero dB to hold', () => {
  const alone = send(set, [mixer('guitar', { faderDb: '-inf' }), clock(2000), play('guitar', 1, 10)])
  expect(level(look(alone), 'guitar')).toBe('silent')
  expect(level(look(send(alone, [mixer('guitar', { faderDb: -30 })])), 'guitar')).toBe(0)
})

describe('a group or a return', () => {
  const kit = send(loudGuitar, [
    { ...playDrums(1, { pass: 2 }), sound: playSound('drum', 1, [at(rowOf.drum, 10), at(40, 100)]).sound }, play('drum', 1, 10, { pass: 2, then: inDrums }),
  ])
  test('with everything in the group', () => {
    expect(lit(look(kit)).get('row 40, place 50')).toBeCloseTo(-20, 5)
    const shown = look(send(kit, [mixer('drums', { pan: 10 })]))
    expect(shown.moving).toEqual(['drums'])
    expect([level(shown, 'drum'), level(shown, 'guitar'), lit(shown).has('row 40, place 50'), lit(shown).has('row 40, place 60')]).toEqual(['silent', 0, false, false])
    expect(outline(shown, 'drums')).toEqual(['row 20, place 60', 'row 40, place 60'])
  })
  test("a track in it goes alone, and the group's own sound stays", () => {
    const shown = look(send(kit, [mixer('drum', { pan: 10 })]))
    expect([level(shown, 'drum'), lit(shown).has('row 40, place 50')]).toEqual(['silent', true])
  })
  test('a return', () => {
    expect(levels(send(loudGuitar, [mixer('reverb', { pan: 10 })]))).toEqual({ ...all, reverb: 'silent' })
  })
})

describe('what is not a drag', () => {
  test.each([
    { name: 'the first word about a slider', before: [sources([click_, guitar, drum, reverb, delay, listed('synth')])], message: mixer('synth', { pan: 5 }) },
    { name: 'the same values again', before: [], message: mixer('guitar') },
    { name: 'a pan moved by its automation', before: [mixer('guitar', { panAutomation: 'active' })], message: mixer('guitar', { panAutomation: 'active', pan: 20 }) },
    { name: 'a fader moved by its automation', before: [mixer('guitar', { faderAutomation: 'active' })], message: mixer('guitar', { faderAutomation: 'active', faderDb: -20 }) },
    { name: 'something nobody has listed', before: [mixer('ghost')], message: mixer('ghost', { pan: 5 }) },
  ])('$name', ({ before, message }) => {
    const model = send(loudGuitar, before)
    const moved = send(model, [message])
    expect(look(moved).moving).toEqual([])
    expect(level(look(moved), 'guitar')).toBe(0)
    // Zero dB does not hold either: turning the drum up at once shows at once.
    const louder = play('drum', 1, 1e6, { pass: 5, then: inDrums })
    expect(level(look(send(moved, [louder])), 'click')).toBe(-30)
  })
  test('a slider taken over from its automation is one', () => {
    const active = send(loudGuitar, [mixer('guitar', { panAutomation: 'active', faderAutomation: 'active' })])
    expect(look(send(active, [mixer('guitar', { panAutomation: 'overridden', faderAutomation: 'active', pan: 20 })])).moving).toEqual(['guitar'])
  })
  test('automation of the other slider does not make a move last longer', () => {
    const automated = (faderDb: number, pan: number) => mixer('guitar', { faderAutomation: 'active', faderDb, pan })
    const model = send(loudGuitar, [automated(0, 0), automated(-1, 5), clock(10_600), automated(-2, 5)])
    expect(look(model).moving).toEqual(['guitar'])
    expect(look(send(model, [clock(11_000)])).moving).toEqual([])
  })
})

describe('more than one slider', () => {
  test('two tracks moved together both lose their color', () => {
    const model = send(loudGuitar, [mixer('guitar', { pan: 5 }), mixer('drum', { pan: 5 }), clock(10_500), mixer('guitar', { pan: 9 })])
    expect(look(model).moving).toEqual(['guitar', 'drum'])
    expect(levels(model)).toEqual({ ...all, guitar: 'silent', drum: 'silent' })
    // The drum has been still since 10,000, and zero dB waits for the guitar.
    const later = send(model, [clock(11_000)])
    expect(look(later).moving).toEqual(['guitar'])
    expect(level(look(later), 'click')).toBe(-10)
  })
  test('a fader moved right after the pan does not bring the color back early', () => {
    const model = send(loudGuitar, [mixer('guitar', { pan: 5 }), clock(10_500), mixer('guitar', { pan: 5, faderDb: -10 })])
    expect(look(model).moving).toEqual(['guitar'])
    const back = send(model, [clock(11_000)])
    expect(look(back).moving).toEqual([])
    // The fader has to be still for a second too, before zero dB updates.
    expect(level(look(back), 'click')).toBe(-10)
    expect(level(look(send(back, [clock(11_500)])), 'click')).toBe(0)
  })
})

describe('what happens during a move', () => {
  const moving = send(loudGuitar, [mixer('guitar', { pan: 50, faderDb: -30 })])
  test('zero dB also holds when something new is heard', () => {
    const heard = send(moving, [play('drum', 1, 1e6, { pass: 2, then: inDrums })])
    expect(level(look(heard), 'drum')).toBe(20)
    expect(level(look(send(heard, [clock(11_000)])), 'drum')).toBe(0)
  })
  test('turning something on or off updates zero dB at once', () => {
    const off = send(moving, [mixer('drum', { on: false })])
    // The guitar is now at 10, so the click is the loudest.
    expect(levels(off)).toEqual({ click: 0, guitar: 'silent', drum: 'silent', reverb: -20, delay: -20 })
    // And then it holds again.
    expect(level(look(send(off, [mixer('guitar', { pan: 50, faderDb: 6 })])), 'click')).toBe(0)
    expect(look(off).moving).toEqual(['guitar'])
  })
  test.each([
    { name: 'against its automation', before: { onAutomation: 'active' }, after: { onAutomation: 'overridden', on: false } },
    { name: 'by turning its automation back on', before: { onAutomation: 'overridden' }, after: { onAutomation: 'active', on: false } },
  ] as const)('also $name', ({ before, after }) => {
    const off = send(loudGuitar, [mixer('drum', before), mixer('guitar', { pan: 50, faderDb: -30 }), mixer('drum', after)])
    expect(level(look(off), 'click')).toBe(0)
  })
  test('but not when its automation does it', () => {
    const active = { onAutomation: 'active' } as const
    const off = send(loudGuitar, [mixer('drum', active), mixer('guitar', { pan: 50, faderDb: -30 }), mixer('drum', { ...active, on: false })])
    expect(level(look(off), 'click')).toBe(-10)
    expect(level(look(send(off, [clock(11_000)])), 'click')).toBe(0)
  })
  test('something that is deleted is no longer moving', () => {
    const gone = look(send(moving, [sources([click_, drum, reverb, delay])]))
    expect(gone.moving).toEqual([])
    expect(level(gone, 'click')).toBe(0)
  })
  test('deleting something else does not end it, and neither does a clock that says the same', () => {
    const still = look(send(moving, [sources([click_, guitar, reverb, delay]), clock(10_000)]))
    expect(still.moving).toEqual(['guitar'])
    expect(level(still, 'click')).toBe(-10)
  })
  test('a computer clock that is set back does not make it last', () => {
    expect(look(send(moving, [clock(5_000)])).moving).toEqual([])
  })
})

test('a slider that already moves when the first bar is heard does not change zero dB either', () => {
  // Both play evenly. Before the move, the guitar is 10 dB above the click.
  const half = (bar: number, part: { readonly from?: number; readonly to?: number }) => [play('click', bar, 500, part), play('guitar', bar, 5000, part)]
  let model = send(set, [playback(true), ...half(1, { to: 2 })])
  const frame = (now: number, faderDb: number, messages: readonly object[] = []) => {
    model = send(model, [clock(now), mixer('guitar', { faderDb }), ...messages])
    return [level(look(model), 'click'), level(look(model), 'guitar')]
  }
  // No bar is full yet, so the loudest spot right now is 0 dB.
  expect(frame(900, -3)).toEqual([-7, 0])
  // From here on, one is. It counts with the fader as it was before the move.
  expect(frame(1700, -6, half(1, { from: 2 }))).toEqual([-10, -6])
  expect(frame(2500, 6, half(2, { to: 2 }))).toEqual([-10, 6])
  expect(frame(3300, -20)).toEqual([-10, -20])
  model = send(model, [clock(4300)])
  expect([level(look(model), 'click'), level(look(model), 'guitar')]).toEqual([0, -10])
})

test('walkthrough 9: placing a new part', () => {
  const recorded = send(loudGuitar, [
    sources([click_, guitar, drum, reverb, delay, listed('synth')], [drums]), mixer('synth'), playback(true), play('synth', 1, 10, { pass: 2 }), playback(false), { kind: 'selected', source: 'synth' },
  ])
  const model = looping(recorded, 1)
  expect(level(look(model), 'synth')).toBe(-30)
  const moved = send(model, [mixer('synth', { pan: 24 })])
  expect(level(look(moved), 'guitar')).toBe(0)
  expect([look(moved).selected, look(moved).moving, outline(look(moved), 'synth'), level(look(moved), 'synth')]).toEqual(['synth', ['synth'], [`row ${rowOf.synth}, place 74`], 'silent'])
  const still = look(send(moved, [clock(11_000)]))
  expect(lit(still).get(`row ${rowOf.synth}, place 74`)).toBeCloseTo(-30, 5)
})

test('rule 21: zero dB holds still through any move, and only what is moved by its pan leaves the picture', async () => {
  const names = ['guitar', 'drum', 'reverb', 'drums'] as const
  const slider = fc.record({ pan: fc.integer({ min: -50, max: 50 }), faderDb: fc.integer({ min: -30, max: 6 }) })
  const move = fc.record({ what: fc.constantFrom(...names), to: slider, wait: fc.integer({ min: 0, max: 999 }) })
  const energies = fc.record({ guitar: fc.integer({ min: 1, max: 1e5 }), drum: fc.integer({ min: 1, max: 1e5 }), reverb: fc.integer({ min: 1, max: 1e5 }) })
  await fc.assert(fc.property(energies, fc.array(move, { minLength: 1, maxLength: 12 }), (energy, moves) => {
    const heard = send(set, [
      clock(10_000), ...click(1), play('guitar', 1, energy.guitar), play('drum', 1, energy.drum, { then: inDrums }), playDrums(1, {}, energy.drum), play('reverb', 1, energy.reverb),
    ])
    const zero = Math.max(1000, ...Object.values(energy))
    const now = { guitar: { pan: 0, faderDb: 0 }, drum: { pan: 0, faderDb: 0 }, reverb: { pan: 0, faderDb: 0 }, drums: { pan: 0, faderDb: 0 } }
    const panned = new Map<string, number>()
    let [model, time] = [heard, 10_000]
    for (const { what, to, wait } of moves) {
      // The same values again are no move, and would let the last one end.
      if (now[what].pan === to.pan && now[what].faderDb === to.faderDb) continue
      time += wait
      if (now[what].pan !== to.pan) panned.set(what, time)
      now[what] = to
      model = send(model, [clock(time), mixer(what, to)])
      const shown = look(model)
      const isMoving = (name: string) => time - (panned.get(name) ?? -Infinity) < 1000
      expect(new Set(shown.moving)).toEqual(new Set(names.filter(isMoving)))
      // Every move comes less than a second after the last. So zero dB is still what it was before all of them.
      const want = new Map([[`row ${rowOf.click}, place 50`, 10 * Math.log10(1000 / zero)]])
      for (const name of ['guitar', 'reverb'] as const) {
        if (!isMoving(name)) want.set(`row ${rowOf[name]}, place ${50 + now[name].pan}`, 10 * Math.log10(energy[name] / zero) + now[name].faderDb)
      }
      // Where the drum is depends on two pans, which other tests cover. Here it only has to be there or not.
      const spots = lit(shown)
      const drumSpots = [...spots.keys()].filter((spot) => spot.startsWith(`row ${rowOf.drum},`))
      expect(drumSpots.length > 0).toBe(!isMoving('drum') && !isMoving('drums') && Math.abs(now.drum.pan - now.drums.pan) < 100)
      drumSpots.forEach((spot) => spots.delete(spot))
      expect(differences(spots, want)).toEqual([])
    }
    expect(look(send(model, [clock(time + 1000)])).moving).toEqual([])
  }))
})
