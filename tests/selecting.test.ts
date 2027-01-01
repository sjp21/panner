// Selecting something, and clicking a spot: WALKTHROUGHS.md 7, DESIGN.md decisions 7, 10, 11, 27 and 30. Reverb learned by solo is in solo.test.ts.
import { describe, expect, test } from 'vitest'
import { inDb, inLufs, look, place, places, row, rows, type Model, type Picture } from '../src/core'
import { click, click_, delay, drum, drums, edited, everything, guitar, inDrums, level, mixer, named, play, playDrums, playSound, reverb, set, song, sources } from './messages'
import { seconds, steady } from './steady-sounds'
import { listed, lit, loop, nearby, send, type Dot } from './song'

const at = (row: number, energy: number, step = 16): Dot => ({ row, step, energy })
const details = (shown: Picture, id: string) => {
  const found = shown.track(named(id))
  if (found === 'not heard') throw new Error(`${id} was not heard`)
  return found
}
/** Every spot inside the outline. */
const inside = (shown: Picture, id: string) => {
  const { outline } = details(shown, id)
  return rows.flatMap((row) => places.filter((place) => outline.at(place, row) === 'inside').map((place) => `row ${row}, place ${place}`))
}
const select = (source: string) => ({ kind: 'selected', source })
const spread = (shown: Picture, id: string) => details(shown, id).spread
const lufs = (shown: Picture, id: string) => {
  const { loudness } = details(shown, id)
  return loudness === 'silent' ? 'silent' : inLufs(loudness)
}

describe('the outline', () => {
  test('is a thin shape where a dry sound is, and moves with its pan', () => {
    const heard = send(set, [...click(1), play('guitar', 1, 10)])
    expect(inside(loop(heard, 1), 'guitar')).toEqual(['row 30, place 50'])
    expect(inside(loop(send(heard, [mixer('guitar', { pan: 35 })]), 1), 'guitar')).toEqual(['row 30, place 85'])
  })
  test("ends 22 dB below the track's own loudest spot, however quiet that is in the mix", () => {
    // 21.9 and 22.1 dB down.
    const quiet = playSound('guitar', 1, [at(30, 0.01), at(31, 0.01 * 10 ** -2.19), at(32, 0.01 * 10 ** -2.21)])
    expect(inside(loop(send(set, [...click(1), quiet]), 1), 'guitar')).toEqual(['row 30, place 50', 'row 31, place 50'])
  })
  test('goes by the average of the section', () => {
    // At row 31 it is 20 dB down in bar 1 and silent in bar 2: 23 dB down on average.
    const heard = send(set, [...click(1, 2), playSound('guitar', 1, [at(30, 100), at(31, 1)]), playSound('guitar', 2, [at(30, 100)])])
    expect(inside(loop(heard, 1), 'guitar')).toEqual(['row 30, place 50', 'row 31, place 50'])
    expect(inside(loop(heard, 1, 2), 'guitar')).toEqual(['row 30, place 50'])
  })
  test('of a group is its tracks combined, with what its effects add', () => {
    const kit = send(set, [
      sources([click_, listed('drum', { groups: ['drums'] }), listed('hat', { groups: ['drums'] })]), mixer('hat'), ...click(1),
      // At row 40 each is 24 dB below the drum's loudest spot, and both together 21.
      playSound('drum', 1, [at(20, 100), at(40, 100 * 10 ** -2.4)], { then: inDrums }),
      { ...playSound('guitar', 1, [at(40, 100 * 10 ** -2.4)], { then: inDrums }), source: 'hat' },
      { ...playDrums(1), ...{ sound: playSound('drum', 1, [at(20, 100), at(40, 200 * 10 ** -2.4), at(45, 50)]).sound } },
    ])
    expect(inside(loop(kit, 1), 'drum')).toEqual(['row 20, place 50'])
    expect(inside(loop(kit, 1), 'hat')).toEqual(['row 40, place 50'])
    expect(inside(loop(kit, 1), 'drums')).toEqual(['row 20, place 50', 'row 40, place 50', 'row 45, place 50'])
  })
  test('of a return is its own', () => {
    expect(inside(loop(send(set, everything(1)), 1), 'reverb')).toEqual(['row 10, place 50'])
  })
  test('is empty when the track is off, and there is none when it was not heard', () => {
    const heard = send(set, [...click(1, 2), play('guitar', 1, 10)])
    const off = loop(send(heard, [mixer('guitar', { on: false })]), 1)
    expect(inside(off, 'guitar')).toEqual([])
    expect([spread(off, 'guitar'), lufs(off, 'guitar')]).toEqual(['silent', 'silent'])
    expect(loop(heard, 2).track(named('guitar'))).toBe('not heard')
  })
  test('of a group in which nothing was heard is not there either', () => {
    expect(loop(send(set, click(1)), 1).track(named('drums'))).toBe('not heard')
  })
})

describe('how wide it spreads: the middle 80% of its energy', () => {
  const wide = (energies: readonly (readonly [step: number, energy: number])[]) =>
    spread(loop(send(set, [...click(1), playSound('guitar', 1, energies.map(([step, energy]) => at(30, energy, step)))]), 1), 'guitar')
  test.each([
    { name: 'a dry sound', energies: [[16, 5]], want: { from: 50, to: 50 } },
    { name: '10% on each side is left out', energies: [[0, 10], [16, 80], [32, 10]], want: { from: 50, to: 50 } },
    { name: '11% on each side is not', energies: [[0, 11], [16, 78], [32, 11]], want: { from: 0, to: 100 } },
    { name: 'the sides count on their own', energies: [[0, 11], [16, 80], [32, 9]], want: { from: 0, to: 50 } },
    { name: 'and the other way round', energies: [[0, 9], [16, 80], [32, 11]], want: { from: 50, to: 100 } },
  ] as const)('$name', ({ energies, want }) => {
    expect(wide(energies)).toEqual(want)
  })
  test('counts every frequency, and goes with the pan', () => {
    const heard = send(set, [...click(1), playSound('guitar', 1, [at(10, 11, 0), at(30, 78), at(50, 11, 32)])])
    expect(spread(loop(heard, 1), 'guitar')).toEqual({ from: 0, to: 100 })
    // At 50L nothing is left of the right.
    expect(spread(loop(send(heard, [mixer('guitar', { pan: -50 })]), 1), 'guitar')).toEqual({ from: 0, to: 0 })
  })
})

describe('LUFS', () => {
  // At 120 beats a minute, a bar of four is two seconds. Each sound was measured over all of its seconds.
  const inBar = (sound: readonly number[], share = 1) => sound.map((energy, row) => at(row, (energy * 2 * share) / seconds))
  test.each(steady)('$name: within 1 dB of what was measured from the audio', ({ rows, lufs: measured }) => {
    const shown = lufs(loop(send(set, [playSound('guitar', 1, inBar(rows))]), 1), 'guitar')
    expect(shown).not.toBe('silent')
    // 1 dB is the promise. The rows can do better, so a mistake shows here well before that.
    expect(Math.abs(Number(shown) - measured)).toBeLessThan(0.1)
  })
  const tone = steady[0]
  if (!tone) throw new Error('nothing to test')
  const heard = send(set, [...click(1, 2, 3), playSound('guitar', 1, inBar(tone.rows)), playSound('guitar', 2, [])])
  const inFirst = Number(lufs(loop(heard, 1), 'guitar'))
  /** How far it is from the tone on its own. */
  const shown = (model: Model, from: number, to = from) => Math.round((Number(lufs(loop(model, from, to), 'guitar')) - inFirst) * 10) / 10
  test('is the average of the bars it was heard in', () => {
    expect(inFirst).toBeCloseTo(tone.lufs, 1)
    expect(shown(heard, 1, 2)).toBe(-3)
    expect(shown(heard, 1, 3)).toBe(-3)
    expect(lufs(loop(heard, 2), 'guitar')).toBe('silent')
  })
  test('goes with the fader, and with how long the bar lasted when it was heard', () => {
    expect(shown(send(heard, [mixer('guitar', { faderDb: -6 })]), 1)).toBe(-6)
    // Another tempo changes nothing until a replay, which then takes twice as long for the same sound.
    const slower = send(heard, [song({ tempo: 60 })])
    expect(shown(slower, 1)).toBe(0)
    expect(shown(send(slower, [playSound('guitar', 1, inBar(tone.rows), { pass: 2 })]), 1)).toBe(-3)
    // The loop then has two bars, and the second one is silent.
    expect(shown(send(heard, [song({ beatsPerBar: 2 })]), 1)).toBe(-3)
  })
  test('of a group is that of everything in it', () => {
    const kit = send(set, [
      sources([click_, listed('drum', { groups: ['drums'] }), listed('hat', { groups: ['drums'] })]), mixer('hat'),
      playSound('drum', 1, inBar(tone.rows), { then: inDrums }), { ...playSound('drum', 1, inBar(tone.rows), { then: inDrums }), source: 'hat' },
    ])
    expect(Number(lufs(loop(kit, 1), 'drums')) - Number(lufs(loop(kit, 1), 'drum'))).toBeCloseTo(3.01, 2)
  })
})

describe('the three loudest at a spot', () => {
  const names = ['a', 'b', 'c', 'd', 'e']
  const band = send(set, [sources([click_, ...names.map((id) => listed(id))]), ...names.map((id) => mixer(id)), ...click(1)])
  const everyone = (energies: readonly number[]) => send(band, energies.map((energy, i) => ({ ...play('guitar', 1, energy), source: names[i] })))
  const clicked = (shown: Picture, atRow: number, atPlace = 50) => {
    const { spot, loudest } = shown.details(place(atPlace), row(atRow))
    expect(spot).toEqual(shown.at(place(atPlace), row(atRow)))
    return { spot, loudest: loudest === 'nothing heard yet' ? loudest : loudest.map(({ source, level }) => `${source} ${inDb(level).toFixed(1)}`) }
  }
  test('come loudest first, with their own levels', () => {
    // 100, 30, 1, 200 and 50, below the click at 1000.
    const { spot, loudest } = clicked(loop(everyone([100, 30, 1, 200, 50]), 1), 30)
    expect(loudest).toEqual(['d -7.0', 'a -10.0', 'e -13.0'])
    // All five together are 381.
    expect(spot.state === 'heard' && inDb(spot.level)).toBeCloseTo(-4.19, 2)
  })
  test('are fewer when fewer sound there', () => {
    const shown = loop(send(everyone([100, 30, 0]), [mixer('b', { on: false })]), 1)
    expect(clicked(shown, 30).loudest).toEqual(['a -10.0'])
    // A track reaches 4 places to each side.
    expect(clicked(shown, 30, 54).loudest).toEqual(['a -10.0'])
    expect(clicked(shown, 30, 55)).toEqual({ spot: { state: 'silent' }, loudest: [] })
    expect(clicked(loop(band, 2), 30)).toEqual({ spot: { state: 'nothing heard yet' }, loudest: 'nothing heard yet' })
  })
  test("a group's own sound can be one of them", () => {
    const added = { ...playDrums(1), sound: playSound('drum', 1, [at(20, 10), at(40, 100)]).sound }
    const shown = loop(send(set, [...click(1), play('drum', 1, 10, { then: inDrums }), added]), 1)
    expect(clicked(shown, 40).loudest).toEqual(['drums -10.0'])
    expect(clicked(shown, 20).loudest).toEqual(['drum -20.0'])
  })
})

describe('each sound on its own', () => {
  const ids = (shown: Picture) => shown.sounds.map(({ id }) => id)
  test('everything that sounds is there once, on the scale of the whole picture', () => {
    const added = { ...playDrums(1, { pass: 2 }), sound: playSound('drum', 1, [at(20, 10), at(40, 100)]).sound }
    const shown = loop(send(set, [...everything(1), play('drum', 1, 10, { pass: 2, then: inDrums }), added]), 1)
    expect(ids(shown)).toEqual(['click', 'guitar', 'drum', 'reverb', 'delay', 'drums'])
    const written = (spots: Map<string, number>) => [...spots].map(([spot, db]) => `${spot}: ${db.toFixed(1)}`)
    expect(shown.sounds.map((sound) => written(lit(sound)))).toEqual(
      ([[50, 0], [30, -20], [20, -20], [10, -20], [5, -20], [40, -10]] as const).map(([row, db]) => written(nearby(new Map([[`row ${row}, place 50`, db]])))),
    )
  })
  test('what is off, silent or not heard in the section is left out', () => {
    const heard = send(set, [...everything(1), ...click(2), play('reverb', 1, 0, { pass: 2 })])
    // The effects of the drum group add nothing, so it has no sound of its own.
    expect(ids(loop(heard, 1))).toEqual(['click', 'guitar', 'drum', 'delay'])
    expect(ids(loop(send(heard, [mixer('guitar', { on: false }), mixer('drums', { on: false })]), 1))).toEqual(['click', 'delay'])
    expect(ids(loop(heard, 2))).toEqual(['click'])
  })
})

describe('names, colors and pans', () => {
  const colored = send(set, [
    sources([click_, { ...guitar, label: 'Guitar', color: 0xff8800 }, drum, reverb, delay], [{ ...drums, color: 0x0088ff }]), mixer('guitar', { pan: -30.5 }), mixer('drums', { pan: 12 }),
  ])
  const facts = (model: Model, id: string) => {
    const shown = look(model)
    return [shown.label(named(id)), shown.color(named(id)), shown.pan(named(id))]
  }
  test('are as they are in Live now', () => {
    expect(facts(colored, 'guitar')).toEqual(['Guitar', 0xff8800, -30.5])
    expect(facts(colored, 'drums')).toEqual(['Drums', 0x0088ff, 12])
    expect(facts(send(colored, [sources([click_, listed('guitar', { label: 'Lead' })]), mixer('guitar', { pan: 3 })]), 'guitar')).toEqual(['Lead', 0, 3])
  })
  test('a slider that Live has not said anything about yet is not at C', () => {
    expect(facts(send(set, [sources([click_, listed('synth')])]), 'synth')).toEqual(['synth', 0, 'not known yet'])
  })
  test('there are none for something that is not in the set', () => {
    const later = look(send(colored, [sources([click_])]))
    for (const ask of [() => later.label(named('guitar')), () => later.color(named('guitar')), () => later.pan(named('guitar'))]) expect(ask).toThrow('guitar is not in the set')
  })
})

describe('what is selected', () => {
  const selected = (...messages: readonly unknown[]) => look(send(set, messages)).selected
  test('follows Live', () => {
    expect(look(set).selected).toBe('none')
    expect(selected(select('guitar'))).toBe('guitar')
    expect(selected(select('guitar'), select('drums'))).toBe('drums')
    expect(selected(select('guitar'), select('none'))).toBe('none')
  })
  test('nothing is, once it is deleted, and it does not come back selected', () => {
    const without = sources([click_, drum, reverb, delay])
    expect(selected(select('guitar'), without)).toBe('none')
    expect(selected(select('guitar'), without, sources(), mixer('guitar'))).toBe('none')
    expect(selected(select('guitar'), sources([click_, { ...guitar, label: 'Lead' }, reverb, delay]))).toBe('guitar')
    // Live may say what is selected before it lists it.
    expect(selected(select('synth'))).toBe('none')
    expect(selected(select('synth'), sources([click_, listed('synth')]))).toBe('synth')
  })
  test('does not change the picture', () => {
    const heard = send(set, [...everything(1), edited('guitar', 1)])
    const [before, after] = [loop(heard, 1), loop(send(heard, [select('guitar')]), 1)]
    expect(level(after, 'guitar')).toBe(-20)
    expect([...lit(after)]).toEqual([...lit(before)])
    expect(after.changed).toEqual(['guitar'])
  })
})
