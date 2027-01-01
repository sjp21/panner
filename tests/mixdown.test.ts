// What the documents say about the loudest bar, zero dB, automation, tracks that are off, and unheard bars.
import { describe, expect, test } from 'vitest'
import { inLufs, place, row, type Picture } from '../src/core'
import { named } from './messages'
import { differences, lit, nearby, picture, type Knobs, type Take } from './song'

const center = (energy: number, row = 30) => ({ row, step: 16, energy })
const one = (id: string, energy: number, now: readonly Knobs[] = [{}]): Take => ({ id, now, bars: { 1: [{ dots: [center(energy)] }] } })
const loud: Take = { id: 'loud', bars: { 1: [{ dots: [center(1000, 5)] }] } }
const loudSpot = ['row 5, place 50', 0] as const
const onlyLoud = nearby(new Map([loudSpot]))
const spot = 'row 30, place 50'

describe('nothing heard is not the same as silence', () => {
  test('nothing in the section was heard', () => {
    const shown = picture([one('drums', 10)], 2, 3)
    expect(shown.at(place(50), row(30))).toEqual({ state: 'nothing heard yet' })
  })
  test('an empty song', () => {
    expect(picture([], 1).at(place(50), row(30))).toEqual({ state: 'nothing heard yet' })
  })
  test('heard, and there was no sound', () => {
    expect(picture([{ id: 'quiet', bars: { 1: [{ dots: [] }] } }], 1).at(place(50), row(30))).toEqual({ state: 'silent' })
  })
  test('one track heard is enough, wherever it is in the list', () => {
    const late: Take = { id: 'late', bars: { 3: [{ dots: [center(10)] }] } }
    for (const takes of [[late, one('early', 10)], [one('early', 10), late]]) {
      expect(lit(picture(takes, 1)).get(spot)).toBe(0)
    }
  })
  test('a track that cannot be drawn does not count as heard', () => {
    expect(picture([{ ...one('split', 10), drawable: 'split pan' }], 1).at(place(50), row(30))).toEqual({ state: 'nothing heard yet' })
  })
})

describe('the loudest bar', () => {
  test('is shown, and LUFS are the average of the bars a track was heard in', () => {
    // Heard in two of three bars, 10 and 30. The loud track sets zero dB at 1000 in bar 1.
    const drums: Take = { id: 'drums', bars: { 1: [{ dots: [center(10)] }], 3: [{ dots: [center(30)] }] } }
    const shown = picture([loud, drums], 1, 3)
    expect(lit(shown).get(spot)).toBeCloseTo(-15.23, 2)
    // The average is 20, twice as much as in bar 1.
    const lufs = (picture: Picture) => { const found = picture.track(named('drums')); return found === 'not heard' || found.loudness === 'silent' ? NaN : inLufs(found.loudness) }
    expect(lufs(shown) - lufs(picture([loud, drums], 1))).toBeCloseTo(3.01, 2)
  })
  test('leaves out bars on either side of the section', () => {
    const drums: Take = { id: 'drums', bars: Object.fromEntries([1, 2, 3, 4].map((bar) => [bar, [{ dots: [center(10 ** bar / 10)] }]])) }
    // Bars 2 and 3 hold 10 and 100. Zero dB is bar 4, at 1000.
    expect(lit(picture([drums], 2, 3)).get(spot)).toBeCloseTo(-10, 5)
  })
})

describe('zero dB', () => {
  test('is the loudest spot in any single bar of the whole song, not only the section', () => {
    const song: Take = { id: 'song', bars: { 1: [{ dots: [center(1)] }], 9: [{ dots: [center(100)] }] } }
    expect(lit(picture([song], 1)).get(spot)).toBeCloseTo(-20, 5)
  })
  test('counts what the tracks make together', () => {
    expect(lit(picture([one('a', 50), one('b', 50), { ...loud, bars: { 1: [{ dots: [center(10, 5)] }] } }], 1)).get('row 5, place 50')).toBeCloseTo(-10, 5)
  })
  test('leaves out a track that is off', () => {
    expect(lit(picture([one('quiet', 10), one('off', 1000, [{ on: false }])], 1)).get(spot)).toBeCloseTo(0, 5)
  })
  test('leaves out a track that cannot be drawn', () => {
    expect(lit(picture([one('quiet', 10), { ...one('split', 1000), drawable: 'split pan' }], 1)).get(spot)).toBeCloseTo(0, 5)
  })
  test('counts a return', () => {
    const reverb: Take = { ...one('reverb', 60, [{}]), kind: 'return' }
    const guitar: Take = { id: 'guitar', bars: { 1: [{ dots: [center(6, 5)] }] } }
    expect(differences(lit(picture([guitar, reverb], 1)), nearby(new Map([['row 5, place 50', -10], ['row 30, place 50', 0]])))).toEqual([])
  })
  test('is still worked out for a sound almost too quiet for a number to hold', () => {
    expect(lit(picture([loud, one('synth', 1, [{ faderDb: -3230 }])], 1)).get(spot)).toBeCloseTo(-3260, 0)
  })
  test('counts every stretch of a bar', () => {
    const swept: Take = { id: 'swept', bars: { 1: [{ dots: [center(1)] }, { dots: [center(99)] }] } }
    expect(lit(picture([swept, { ...loud, bars: { 1: [{ dots: [center(10, 5)] }] } }], 1)).get('row 5, place 50')).toBeCloseTo(-10, 5)
  })
  test('can be passed where loud sounds are close together, but not if they never met in one bar', () => {
    const inBar = (id: string, bar: number, pan: number): Take => ({ id, now: [{ pan }], bars: { [bar]: [{ dots: [center(100)] }] } })
    expect(lit(picture([inBar('verse', 1, 0), inBar('chorus', 1, 2)], 1, 2)).get(spot)).toBeCloseTo(3.01, 2)
    for (const pan of [0, 2]) expect(lit(picture([inBar('verse', 1, 0), inBar('chorus', 2, pan)], 1, 2)).get(spot)).toBeCloseTo(0, 5)
  })
  test('does not add up different bars', () => {
    const song: Take = { id: 'song', bars: { 1: [{ dots: [center(10)] }], 2: [{ dots: [center(10)] }] } }
    expect(lit(picture([song], 1, 2)).get(spot)).toBeCloseTo(0, 5)
  })
})

describe('sliders', () => {
  test('a track that is off leaves the picture', () => {
    expect(differences(lit(picture([loud, one('synth', 10, [{ on: false }])], 1)), onlyLoud)).toEqual([])
  })
  test('so does a track in a group that is off', () => {
    expect(differences(lit(picture([loud, one('synth', 10, [{}, { on: false }])], 1)), onlyLoud)).toEqual([])
  })

  // Heard at 25R and -10 dB. The slider now says 10L and -20 dB.
  const moved = (now: Knobs): Take =>
    ({ id: 'vocal', now: [{ pan: -10, faderDb: -20, ...now }], bars: { 1: [{ dots: [center(100)], then: [{ pan: 25, faderDb: -10 }] }] } })
  test.each([
    { name: 'no automation: where the sliders are now', now: {}, want: ['row 30, place 40', -30] },
    { name: 'automated pan: where it was then', now: { panAutomation: 'active' }, want: ['row 30, place 75', -30] },
    { name: 'automated fader: where it was then', now: { faderAutomation: 'active' }, want: ['row 30, place 40', -20] },
    { name: 'automation taken over by hand: where it is now', now: { panAutomation: 'overridden', faderAutomation: 'overridden' }, want: ['row 30, place 40', -30] },
  ] as const)('$name', ({ now, want }) => {
    expect(differences(lit(picture([loud, moved(now)], 1)), nearby(new Map([loudSpot, want])))).toEqual([])
  })
  test('groups inside groups: every one counts once', () => {
    // -3, then -10, then -4.
    const drum = one('drum', 1000, [{ faderDb: -3 }, { faderDb: -10 }, { faderDb: -4 }])
    expect(lit(picture([loud, drum], 1)).get(spot)).toBeCloseTo(-17, 5)
    // At 50L the inner group leaves nothing on the right, so the outer one cannot bring it back.
    const panned = one('drum', 1000, [{}, { pan: -50 }, { pan: 50 }])
    expect(differences(lit(picture([loud, panned], 1)), onlyLoud)).toEqual([])
  })
  test('groups inside groups: each keeps its own automation', () => {
    const drum: Take = {
      id: 'drum', now: [{}, { faderDb: -1, faderAutomation: 'active' }, { faderDb: -2, faderAutomation: 'active' }],
      bars: { 1: [{ dots: [center(1000)], then: [{ faderDb: -30 }, { faderDb: -5 }, { faderDb: -8 }] }] },
    }
    expect(lit(picture([loud, drum], 1)).get(spot)).toBeCloseTo(-13, 5)
  })
  test("a return's own pan and fader count too", () => {
    const reverb: Take = { ...one('reverb', 1000, [{ pan: 20, faderDb: -10 }]), kind: 'return' }
    expect(differences(lit(picture([loud, reverb], 1)), nearby(new Map([loudSpot, ['row 30, place 70', -10]])))).toEqual([])
  })
  test('each slider in the chain keeps its own automation', () => {
    const vocal: Take = {
      id: 'vocal', now: [{ faderDb: -20 }, { faderDb: 0, faderAutomation: 'active' }],
      bars: { 1: [{ dots: [center(1000)], then: [{ faderDb: -3 }, { faderDb: -7 }] }] },
    }
    expect(lit(picture([loud, vocal], 1)).get(spot)).toBeCloseTo(-27, 5)
  })
  test('a group the track has joined since is used as it is now', () => {
    const vocal: Take = { id: 'vocal', now: [{}, { faderDb: -6, faderAutomation: 'active' }], bars: { 1: [{ dots: [center(1000)], then: [{}] }] } }
    expect(lit(picture([loud, vocal], 1)).get(spot)).toBeCloseTo(-6, 5)
  })
  test('a group the track has left is forgotten, and the new one is used as it is now', () => {
    const vocal: Take = {
      id: 'vocal', now: [{}, { group: 'B', faderDb: -6, faderAutomation: 'active' }],
      bars: { 1: [{ dots: [center(1000)], then: [{}, { group: 'A', faderDb: -30 }] }] },
    }
    expect(lit(picture([loud, vocal], 1)).get(spot)).toBeCloseTo(-6, 5)
  })
  test('a group keeps its own automation when another group is put between', () => {
    const vocal: Take = {
      id: 'vocal', now: [{}, { group: 'new', faderDb: -1 }, { group: 'A', faderDb: 0, faderAutomation: 'active' }],
      bars: { 1: [{ dots: [center(1000)], then: [{}, { group: 'A', faderDb: -30 }] }] },
    }
    expect(lit(picture([loud, vocal], 1)).get(spot)).toBeCloseTo(-31, 5)
  })
  test('the stretches of a bar are added, each with its own sliders', () => {
    const swept: Take = {
      id: 'swept', now: [{ panAutomation: 'active' }],
      bars: { 1: [{ dots: [center(10)], then: [{ pan: -20 }] }, { dots: [center(10)], then: [{ pan: 20 }] }, { dots: [center(10)], then: [{ pan: 20 }] }] },
    }
    const want = nearby(new Map([loudSpot, ['row 30, place 30', -20], ['row 30, place 70', -16.98970004]]))
    expect(differences(lit(picture([loud, swept], 1)), want)).toEqual([])
  })
})

describe('places', () => {
  // Live shows 30.5 as 31, 10.25 as 10 and 49.5 as 50.
  test.each([[-30.5, 19], [30.5, 81], [-10.25, 40], [10.25, 60], [-49.5, 0], [49.5, 100], [-0.5, 49], [0.5, 51], [0.4, 50], [-30.4, 20]])(
    'a dry sound at %d is at place %d only', (pan, place) => {
      expect(differences(lit(picture([one('dry', 1, [{ pan }])], 1)), nearby(new Map([[`row 30, place ${place}`, 0]])))).toEqual([])
    })
})

describe('gaps between the 33 positions', () => {
  const at = (levels: Record<number, number>): Take =>
    ({ id: 'wide', bars: { 1: [{ dots: Object.entries(levels).map(([step, energy]) => ({ row: 30, step: Number(step), energy })) }] } })
  // Row 5 is at energy 1000, so energy = 1000 * 10 ** (dB / 10).
  const toEnergies = (spots: Map<string, number>) => new Map([...spots].filter(([name]) => !onlyLoud.has(name))
    .map(([name, db]) => [Number(name.split('place ')[1]), Math.round(1000 * 10 ** (db / 10) * 1e4) / 1e4]))
  const energies = (take: Take) => toEnergies(lit(picture([loud, take], 1)))
  /** Levels in row 30 for these energies at single places. */
  const levels = (single: readonly (readonly [place: number, energy: number])[]) =>
    nearby(new Map(single.map(([place, energy]) => [`row 30, place ${place}`, 10 * Math.log10(energy / 1000)])))

  test('are left empty next to silence', () => {
    // Positions 8, 10 and 12, with nothing at 9 and 11.
    expect(energies(at({ 8: 4, 10: 4, 12: 4 }))).toEqual(toEnergies(levels([[25, 4], [31, 4], [37, 4]])))
  })
  test('are filled with what two neighbors share', () => {
    // Positions 16 and 17 sit at places 50 and 53. Each gives 3, spread as 1, 2, 2, 1.
    // That leaves 7 at the first and 3 at the second.
    expect(energies(at({ 16: 10, 17: 6 }))).toEqual(toEnergies(levels([[50, 8], [51, 2], [52, 2], [53, 4]])))
  })
  test('are filled the same when half of the bars are silent', () => {
    const { bars: { 1: wide = [] } } = at({ 16: 10, 17: 6 })
    const shown = lit(picture([loud, { id: 'wide', bars: { 1: wide, 2: [{ dots: [] }], 3: wide, 4: [{ dots: [] }] } }], 1, 4))
    expect(differences(shown, new Map([...onlyLoud, ...levels([[50, 8], [51, 2], [52, 2], [53, 4]])]))).toEqual([])
  })
  test('do not reach from the far right of one row to the far left of the next', () => {
    const edges: Take = { id: 'edges', bars: { 1: [{ dots: [{ row: 30, step: 32, energy: 10 }, { row: 31, step: 0, energy: 10 }] }] } }
    expect(differences(lit(picture([loud, edges], 1)), nearby(new Map([loudSpot, ['row 30, place 100', -20], ['row 31, place 0', -20]])))).toEqual([])
  })
  test('are filled the same when the bar was heard in two stretches', () => {
    // The same sound as above. Its fader moved while it was heard, but is still now, so that no longer matters.
    const [low, high] = [16, 17].map((step, i) => ({ dots: [{ row: 30, step, energy: i === 0 ? 10 : 6 }], then: [{ faderDb: -1 - i }] }))
    if (!low || !high) throw new Error('nothing to test')
    expect(energies({ id: 'wide', bars: { 1: [low, high] } })).toEqual(toEnergies(levels([[50, 8], [51, 2], [52, 2], [53, 4]])))
  })
  test('are filled the same when only the fader moves from one stretch to the next', () => {
    // 20 at -3.0103 dB is 10, and 6 at 0 dB is 6.
    const stretches = [{ dots: [{ row: 30, step: 16, energy: 20 }], then: [{ faderDb: -3.010299957 }] }, { dots: [{ row: 30, step: 17, energy: 6 }] }]
    expect(energies({ id: 'wide', now: [{ faderAutomation: 'active' }], bars: { 1: stretches } })).toEqual(toEnergies(levels([[50, 8], [51, 2], [52, 2], [53, 4]])))
  })
  test('do not fail for wide sound almost too quiet for a number to hold', () => {
    const dots = Array.from({ length: 33 }, (_, step) => ({ row: 30, step, energy: 1 }))
    for (let faderDb = -3229; faderDb <= -3208; faderDb++) {
      expect(() => picture([loud, { id: 'wide', now: [{ pan: 7, faderDb }], bars: { 1: [{ dots }] } }], 1)).not.toThrow()
    }
  })
  test('close up when a pan pushes neighbors into one place', () => {
    const pushed = { ...at({ 16: 4, 17: 4 }), now: [{ pan: -50 }] }
    expect([...energies(pushed).keys()]).toEqual([...toEnergies(levels([[0, 1]])).keys()])
  })
})
