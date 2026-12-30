// The moving picture while the song plays: WALKTHROUGHS.md 2 and "Details", DESIGN.md decisions 9 and 15, INTERFACE.md "Small print".
// It is smoothed the way studies/moving_picture.py does it: what was heard a second ago counts 1/e as much as what is heard now.
import * as fc from 'fast-check'
import { describe, expect, test } from 'vitest'
import { inLufs } from '../src/core/make'
import { choose, look, type Model } from '../src/core/model'
import type { Picture } from '../src/core/types'
import { click, click_, clock, everything, inDrums, level, mixer, named, play, playback, playDrums, playSound, rowOf, set, song, sources, type Part } from './messages'
import { steady, seconds } from './steady-sounds'
import { atRest, differences, listed, lit, loop, looping, send, type Dot } from './song'

type Id = Parameters<typeof play>[0]
/** A bar in eight stretches of a quarter of a second each. `energies` says how much each would be if it went on for the whole bar. */
const steps = (id: Id, bar: number, energies: readonly number[], part: Part = {}) =>
  energies.map((energy, i) => play(id, bar, energy / 8, { from: i / 2, to: (i + 1) / 2, pass: 2, ...part }))
const always = (energy: number) => Array.from({ length: 8 }, () => energy)
/** Bar 1 was heard before, and the click made zero dB there. */
const heard = send(set, [...everything(1, 2, 3, 4), clock(50_000)])
const playing = send(heard, [playback(true)])
const now = (messages: readonly object[], from = playing) => look(send(from, messages))
const loudness = (shown: Picture, id: string) => {
  const found = shown.track(named(id))
  if (found === 'not heard') throw new Error(`${id} was not heard`)
  return found.loudness === 'silent' ? 'silent' : inLufs(found.loudness)
}

describe('when it shows', () => {
  test('once something is heard while the song plays, and the average again after a stop', () => {
    expect(look(playing).shows.kind).toBe('average')
    const model = send(playing, steps('guitar', 1, [100]))
    expect(look(model).shows).toEqual({ kind: 'right now' })
    expect(level(look(model), 'guitar')).toBe(-10)
    // Only the guitar has been heard since the start.
    expect(level(look(model), 'reverb')).toBe('silent')
    const stopped = look(send(model, [playback(false)]))
    expect(stopped.shows).toMatchObject({ kind: 'average', barsHeard: 4 })
    expect([level(stopped, 'guitar'), level(stopped, 'reverb')]).toEqual([-20, -20])
    expect(look(send(model, [playback(false), playback(true)])).shows.kind).toBe('average')
  })
  test('not during a solo, when the picture stays the average it was', () => {
    const solo = { pass: 2, soloed: ['guitar'] }
    const soloed = send(playing, steps('guitar', 1, [100], solo))
    expect(lit(look(soloed))).toEqual(lit(look(playing)))
    expect(look(soloed).shows.kind).toBe('average')
    // Also when the solo starts or ends while the song goes on.
    const partway = send(playing, [...steps('guitar', 1, [100]), ...steps('reverb', 1, [100], solo)])
    expect(lit(look(partway))).toEqual(lit(look(playing)))
    expect(level(look(send(partway, steps('guitar', 1, [1]))), 'guitar')).toBe(-30)
  })
  test('nothing that cannot be drawn makes it show', () => {
    const split = send(heard, [sources([click_, listed('guitar', { drawable: 'split pan' })]), playback(true)])
    expect(now(steps('guitar', 1, [100]), split).shows.kind).toBe('average')
  })
})

describe('what it shows', () => {
  test('a steady sound reads the same as in the average, from the start and however long the stretches are', () => {
    for (const from of [playing, send(playing, [song({ tempo: 60 })])]) {
      for (const count of [1, 2, 8]) expect(level(now(steps('guitar', 1, always(100).slice(0, count)), from), 'guitar')).toBe(-10)
      expect(level(now([...steps('guitar', 1, [100, 100]), play('guitar', 1, 75, { from: 1, to: 4, pass: 2 })], from), 'guitar')).toBe(-10)
    }
  })
  test('one second after a sound stops it is 4.3 dB down', () => {
    // After twenty seconds of it. e to the power of -1 is 0.368, which is 4.34 dB.
    const long = Array.from({ length: 10 }, (_, i) => play('guitar', i + 1, 100, { pass: 2 }))
    expect(level(now([...long, ...steps('guitar', 11, [0, 0, 0, 0])]), 'guitar')).toBeCloseTo(-14.34, 2)
  })
  test('a single hit after a second of silence', () => {
    // A quarter of a second at 100 counts 1 - 0.7788 = 0.2212, out of 1 - 0.2865 = 0.7135 for the second and a quarter so far. That is 31.
    expect(level(now(steps('guitar', 1, [0, 0, 0, 0, 100])), 'guitar')).toBeCloseTo(-15.09, 2)
  })
  test('can go above zero dB', () => {
    expect(level(now(steps('guitar', 1, [10_000])), 'guitar')).toBe(10)
  })
  test('the first time through, the loudest spot right now is zero dB until a bar is full', () => {
    const first = send(set, [playback(true), play('click', 1, 50, { to: 2 }), play('guitar', 1, 5, { to: 2 })])
    expect([level(look(first), 'click'), level(look(first), 'guitar')]).toEqual([0, -10])
    const full = send(first, [play('guitar', 1, 495, { from: 2 }), play('click', 1, 50, { from: 2 })])
    // The guitar's bar adds up to 500.
    expect(level(look(full), 'click')).toBe(-6.99)
  })
  test('sound that was only silent has no zero dB either', () => {
    const quiet = send(set, [play('guitar', 1, 0), playback(true), play('guitar', 2, 5, { to: 2, pass: 2 })])
    expect(level(look(quiet), 'guitar')).toBe(0)
    expect(level(look(send(quiet, [play('guitar', 2, 5, { from: 2, pass: 2 })])), 'guitar')).toBe(0)
  })
  test('has nothing to do with the section', () => {
    const model = send(playing, [...steps('guitar', 1, [100]), { kind: 'loop brace', from: 12, to: 16 }])
    expect(level(look(choose(model, { kind: 'loop' })), 'guitar')).toBe(-10)
  })
  test('pans, faders and switches count at once, automated or not', () => {
    const model = send(playing, steps('guitar', 1, [100], { then: [{ pan: -20, faderDb: -20 }] }))
    const after = (...messages: readonly object[]) => lit(look(send(model, messages))).get(`row ${rowOf.guitar}, place 60`)
    for (const automation of ['none', 'active'] as const) {
      const knobs = { pan: 10, faderDb: -5, panAutomation: automation, faderAutomation: automation }
      expect(after(mixer('guitar', knobs), clock(60_000))).toBeCloseTo(-15, 5)
    }
    expect(level(look(send(model, [mixer('guitar', { on: false })])), 'guitar')).toBe('silent')
    // While the user moves it, it loses its color here too.
    expect(level(look(send(model, [mixer('guitar', { pan: 10 })])), 'guitar')).toBe('silent')
    expect(look(send(model, [mixer('guitar', { pan: 10 })])).sounds).toEqual([])
  })
  test('something deleted is gone, and comes back empty', () => {
    const model = send(playing, [...steps('guitar', 1, [100]), ...steps('click', 1, [100])])
    const gone = send(model, [sources([click_])])
    expect([level(look(gone), 'guitar'), level(look(gone), 'click')]).toEqual(['silent', -10])
    expect(level(look(send(gone, [sources(), mixer('guitar')])), 'guitar')).toBe('silent')
  })
  test('each sound on its own, and the loudest at a spot', () => {
    const shown = now([...steps('guitar', 1, [100]), ...steps('click', 1, [1000]), ...steps('delay', 1, [0])])
    expect(shown.sounds.map((sound) => [sound.id, [...lit(sound).values()].map((db) => Math.round(db))])).toEqual([['click', [0]], ['guitar', [-10]]])
  })
})

describe('a group with effects', () => {
  const at = (row: number, energy: number): Dot => ({ row, step: 16, energy })
  /** The effects double the drum, and add a sound of their own at row 40. */
  const group = (bar: number, times: number, added: number, part: Part = {}) =>
    ({ ...playDrums(bar, part), sound: playSound('drum', bar, [at(rowOf.drum, 100 * times), at(40, added)]).sound })
  const effects = (bar: number, times: number, added: number, pass = 1) => [play('drum', bar, 100, { then: inDrums, pass }), group(bar, times, added, { pass })]
  const rest = (bar: number, part: Part = {}) => [play('drum', bar, 0, { ...part, then: inDrums }), playDrums(bar, part, 0)]
  const learned = send(set, [...click(1, 2, 3), ...effects(1, 2, 50), ...effects(2, 0.5, 100), playback(true)])
  /** Half a bar of the drum and the group, as loud as before. */
  const half = (bar: number, times: number, added: number) => [
    play('drum', bar, 50, { then: inDrums, pass: 2, to: 2 }), { ...group(bar, times, added), sound: playSound('drum', bar, [at(rowOf.drum, 50 * times), at(40, added / 2)]).sound, to: (bar - 1) * 4 + 2, pass: 2 },
  ]
  const spots = (model: Model) => { const shown = lit(look(model)); return [shown.get(`row ${rowOf.drum}, place 50`), shown.get('row 40, place 50')].map((db) => db !== undefined && Math.round(db * 100) / 100) }
  test('are those of the bar that plays, if it was heard before', () => {
    expect(spots(send(learned, half(1, 2, 50)))).toEqual([-6.99, -13.01])
    expect(spots(send(learned, half(2, 0.5, 100)))).toEqual([-13.01, -10])
  })
  test('and otherwise of the last bar that was heard', () => {
    // Bar 2 was the last. Half of the drum is left then.
    expect(spots(send(learned, half(3, 0.5, 100)))).toEqual([-13.01, -10])
    const again = send(learned, effects(1, 2, 50, 2))
    expect(spots(send(again, half(3, 2, 50)))[0]).toBeCloseTo(-6.99, 1)
  })
  test('after a rest they are those of the last bar that had sound', () => {
    // Bar 2 halves the drum and adds 100 at row 40. Bar 3 is a rest, and in bar 4 the drum is back.
    const again = [playback(false), playback(true)]
    expect(spots(send(learned, [...rest(3), ...again, ...half(4, 0.5, 100)]))).toEqual([-13.01, -10])
    // Also after two rests, or one that was heard in a later pass.
    expect(spots(send(learned, [...rest(3), ...rest(4), ...again, ...half(5, 0.5, 100)]))).toEqual([-13.01, -10])
    expect(spots(send(learned, [...rest(3, { pass: 2 }), ...again, ...half(4, 0.5, 100)]))).toEqual([-13.01, -10])
  })
  test('a rest at one frequency says nothing about that one, also when the group plays at another', () => {
    // In bar 3 the track plays only at row 40, and the effects do nothing there. In bar 4 it plays only at row 20 again, where they halve it.
    const other = playSound('drum', 3, [at(40, 100)], { then: inDrums })
    const model = send(learned, [other, { ...playDrums(3), sound: playSound('drum', 3, [at(40, 100)]).sound }, playback(false), playback(true), ...half(4, 0.5, 0)])
    expect(spots(model)).toEqual([-13.01, false])
  })
  test('a bar where they silenced everything is no rest', () => {
    // The drum plays in bar 3 and nothing comes out, as with a gate. So nothing of it is left in bar 4 either.
    const model = send(learned, [play('drum', 3, 100, { then: inDrums }), playDrums(3, {}, 0), playback(false), playback(true), play('click', 4, 1000, { pass: 2 }), ...half(4, 0, 0)])
    expect([level(look(model), 'click'), ...spots(model)]).toEqual([0, false, false])
  })
  test('fade out with the sound when a rest is played again', () => {
    const model = send(set, [...click(1, 2), ...effects(1, 2, 50), ...rest(2), playback(true), ...effects(1, 2, 50, 2), ...rest(2, { pass: 2, to: 1 })])
    // Two seconds of sound and half a second of silence: (e^-0.5 - e^-2.5) / (1 - e^-2.5) is 0.571, so 2.43 dB below -6.99 and -13.01.
    expect(spots(model)).toEqual([-9.42, -15.44])
  })
  test('the last bar heard is not always the last one in the song', () => {
    const [one, two] = [effects(1, 2, 50, 1), effects(2, 0.5, 100, 2)]
    const start = [...click(1, 2, 3), playback(true)]
    expect(spots(send(set, [...one, ...two, ...start, ...half(3, 0.5, 100)]))).toEqual([-13.01, -10])
    // Bar 2 was heard first, then both in one go.
    expect(spots(send(set, [...effects(2, 1, 0, 1), ...effects(1, 2, 50, 2), ...two, ...start, ...half(3, 0.5, 100)]))).toEqual([-13.01, -10])
  })
  test('are also learned from a bar where automation has the group on for only a part', () => {
    const [isOn, isOff] = [{ onAutomation: 'active' }, { onAutomation: 'active', on: false }] as const
    const [firstDrum, firstGroup] = half(2, 0.5, 100)
    const sliders = (knobs: object) => play('drum', 2, 0, { then: [{}, { group: 'drums', ...knobs }] }).mixers
    const partly = send(learned, [
      { ...firstDrum, mixers: sliders(isOn) }, { ...firstGroup, mixers: playDrums(2, { then: [isOn] }).mixers }, mixer('drums', isOff),
      play('drum', 2, 0, { from: 2, pass: 2, then: [{}, { group: 'drums', ...isOff }] }), playDrums(2, { from: 2, pass: 2, then: [isOff] }, 0), mixer('drums', isOn),
    ])
    // Half of the drum is left, as in the part where the group was on.
    expect(spots(send(partly, [playback(false), playback(true), ...half(3, 0.5, 100)]))[0]).toBe(-13.01)
  })
  test('are known as soon as the bar is full', () => {
    const [firstDrum, firstGroup] = half(1, 2, 50)
    const [lastDrum, lastGroup] = half(1, 2, 50).map((message) => ({ ...message, from: 2, to: 4 }))
    const model = send(set, [...click(1), playback(true), firstDrum, firstGroup, lastDrum])
    expect(spots(model)).toEqual([-10, false])
    expect(spots(send(model, [lastGroup]))).toEqual([-6.99, -13.01])
  })
  test('are left out while none is known', () => {
    const first = send(set, [...click(1), playback(true), ...half(1, 2, 50)])
    expect(spots(first)).toEqual([-10, false])
  })
  test("its own sound goes when everything in it is off", () => {
    expect(spots(send(learned, [...half(1, 2, 50), mixer('drum', { on: false })]))).toEqual([false, false])
  })
})

describe('a group without effects, the first time through', () => {
  // What is in the group plays the same with and without it, so the picture has to be the same too.
  const kit = { kick: 20, hat: 40 }
  type Heard = Readonly<Record<keyof typeof kit, number>>
  /** Half a bar of the click, the kick, the hat, and the group they are in: exactly the two of them together. */
  const half = (bar: number, from: 0 | 2, { kick, hat }: Heard, grouped: boolean) => {
    const part = { from, to: from + 2 }
    const [low, high] = [{ row: kit.kick, step: 16, energy: kick }, { row: kit.hat, step: 16, energy: hat }]
    const inGroup = { ...part, then: grouped ? inDrums : [{}] }
    return [
      play('click', bar, 500, part), { ...playSound('drum', bar, [low], inGroup), source: 'kick' }, { ...playSound('drum', bar, [high], inGroup), source: 'hat' },
      ...(grouped ? [{ ...playDrums(bar, part), sound: playSound('drum', bar, [low, high]).sound }] : []),
    ]
  }
  /** Bar 1 in full and the first half of bar 2. */
  const shown = (one: Heard, two: Heard, grouped = true) => {
    const groups = grouped ? ['drums'] : []
    return look(send(set, [
      sources([click_, listed('kick', { groups }), listed('hat', { groups })]), mixer('kick'), mixer('hat'), playback(true),
      ...half(1, 0, one, grouped), ...half(1, 2, one, grouped), ...half(2, 0, two, grouped),
    ]))
  }
  const heardIn = (picture: Picture) => {
    const levelIn = (row: number) => { const db = lit(picture).get(`row ${row}, place 50`); return db === undefined ? 'silent' : Math.round(db * 100) / 100 }
    return { sounds: picture.sounds.map(({ id }) => id), kick: levelIn(kit.kick), hat: levelIn(kit.hat) }
  }
  const silent = { kick: 0, hat: 0 }

  test('a kick that comes in after a silent bar is heard once', () => {
    const picture = shown(silent, { kick: 50, hat: 0 })
    // 2 seconds of silence, then 1 second of the kick at 100: that counts (1 - e^-1) / (1 - e^-3) = 0.665, so 66.5 against the click's 1000.
    expect(heardIn(picture)).toEqual({ sounds: ['click', 'kick'], kick: -11.77, hat: 'silent' })
    expect(Number(loudness(picture, 'drums'))).toBeCloseTo(Number(loudness(picture, 'kick')), 5)
  })
  test('a hat that comes in after a bar of only the kick is heard once', () => {
    const picture = shown({ kick: 50, hat: 0 }, { kick: 50, hat: 50 })
    expect(heardIn(picture)).toEqual({ sounds: ['click', 'kick', 'hat'], kick: -10, hat: -11.77 })
  })
  test('whatever rests and whatever plays, the picture is the same as without the group', async () => {
    const energy = fc.oneof(fc.constant(0), fc.integer({ min: 1, max: 5000 }))
    const bar = fc.record({ kick: energy, hat: energy })
    await fc.assert(fc.property(bar, bar, (one, two) => {
      const [inGroup, alone] = [shown(one, two), shown(one, two, false)]
      expect(inGroup.sounds.map(({ id }) => id)).toEqual(alone.sounds.map(({ id }) => id))
      expect(differences(lit(inGroup), lit(alone))).toEqual([])
      // So that two blank pictures don't pass. The click always plays.
      expect(lit(inGroup).has(`row ${rowOf.click}, place 50`)).toBe(true)
    }))
  })
})

describe('LUFS of the last three seconds', () => {
  const tone = steady[0]
  if (!tone) throw new Error('nothing to test')
  /** So many seconds of the tone, as one stretch from the start of a bar. At this tempo a bar lasts ten seconds. */
  const slow = send(set, [song({ tempo: 24, end: 40 }), ...everything(1, 2), playback(true)])
  const stretch = (from: number, to: number, db: number | 'silent', bar = 1) => ({
    ...playSound('guitar', bar, tone.rows.map((energy, row): Dot => ({ row, step: 16, energy: db === 'silent' ? 0 : (energy * 10 ** (db / 10) * (to - from)) / seconds })), { pass: 2 }),
    from: (bar - 1) * 4 + from * 0.4, to: (bar - 1) * 4 + to * 0.4,
  })
  const shown = (...messages: readonly object[]) => loudness(look(send(slow, messages)), 'guitar')
  const steadily = Number(shown(stretch(0, 1, 0)))
  /** How far that is from the tone on its own. */
  const after = (...messages: readonly object[]) => {
    const now = shown(...messages)
    return now === 'silent' ? now : Math.round((now - steadily) * 10) / 10
  }
  test('counts nothing older', () => {
    expect(steadily).toBeCloseTo(tone.lufs, 1)
    expect(after(stretch(0, 2, 0), stretch(2, 5, -10))).toBe(-10)
    // A second and a half of each.
    expect(after(stretch(0, 5, 'silent'), stretch(5, 6.5, 0))).toBe(-3)
    // Only the last second of the first stretch counts, a third of the time.
    expect(after(stretch(0, 5, 0), stretch(5, 7, 'silent'))).toBe(-4.8)
    expect(after(stretch(0, 2, 0), stretch(2, 6, 'silent'))).toBe('silent')
    expect(after(stretch(0, 1, 0), stretch(1, 2, 0), stretch(2, 3, 0), stretch(3, 4, -10), stretch(4, 5, -10), stretch(5, 6, -10))).toBe(-10)
  })
  test('goes by the sliders at the time, and by the average again after a stop', () => {
    const quieter = { ...stretch(0, 3, 0), ...{ mixers: play('guitar', 1, 0, { then: [{ faderDb: -6 }] }).mixers } }
    expect(after(quieter)).toBe(-6)
    const model = send(slow, [quieter])
    expect(loudness(look(atRest(model)), 'guitar')).toBe(loudness(loop(slow, 1), 'guitar'))
  })
  test('of a track that automation turns off: silence counts, and by hand it is gone at once', () => {
    const active = { onAutomation: 'active' } as const
    const then = (message: object, on: boolean) => ({ ...message, mixers: play('guitar', 1, 0, { then: [{ ...active, on }] }).mixers })
    // A second of sound in the last three, so a third of the energy.
    const model = send(slow, [mixer('guitar', active), then(stretch(0, 5, 0), true), mixer('guitar', { ...active, on: false }), then(stretch(5, 7, 'silent'), false)])
    expect(Number(loudness(look(model), 'guitar')) - steadily).toBeCloseTo(-4.77, 1)
    expect(loudness(look(send(model, [mixer('guitar', { onAutomation: 'overridden', on: false })])), 'guitar')).toBe('silent')
  })
  test('of a group is that of everything in it', () => {
    const hat = (message: object) => ({ ...message, source: 'hat' })
    const inGroup = (message: object) => ({ ...message, source: 'drum', mixers: play('drum', 1, 0, { then: inDrums }).mixers })
    const kit = send(slow, [
      sources([click_, listed('drum', { groups: ['drums'] }), listed('hat', { groups: ['drums'] })]), mixer('hat'),
      play('drum', 1, 1, { then: inDrums }), hat(play('drum', 1, 1, { then: inDrums })), inGroup(stretch(0, 3, 0)), hat(inGroup(stretch(0, 3, 0))),
    ])
    expect(Number(loudness(look(kit), 'drum'))).toBeCloseTo(tone.lufs, 1)
    expect(Number(loudness(look(kit), 'drums')) - Number(loudness(look(kit), 'drum'))).toBeCloseTo(3.01, 2)
    // Also of a track that was not heard in the section yet.
    const rest = [play('drum', 2, 1, { then: inDrums }), inGroup(stretch(0, 3, 0, 2)), hat(inGroup(stretch(0, 3, 0, 2)))]
    const shown = look(looping(send(kit, rest), 2))
    expect(shown.track(named('hat'))).toBe('not heard')
    expect(Number(loudness(shown, 'drums')) - Number(loudness(shown, 'drum'))).toBeCloseTo(3.01, 2)
  })
})
