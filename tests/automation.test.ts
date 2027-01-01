// On/off switches that automation moves, and automation that is turned back on after a move by hand. Agreed by the user on 2026-12-28.
// Automated sends are in heard.test.ts and solo.test.ts, with the other sends.
import * as fc from 'fast-check'
import { describe, expect, test } from 'vitest'
import { inLufs, look, place, row, type Model, type Picture } from '../src/core'
import { click, click_, clock, drums, everything, everythingWith, level, mixer, named, play, playback, playDrums, playSound, rowOf, set, sources } from './messages'
import { listed, lit, loop, send, type Knobs } from './song'

const lufs = (shown: Picture, id: string) => {
  const found = shown.track(named(id))
  return found === 'not heard' || found.loudness === 'silent' ? NaN : inLufs(found.loudness)
}

describe('an on/off switch that automation moves', () => {
  const isOn = { onAutomation: 'active' } as const
  const isOff = { onAutomation: 'active', on: false } as const
  /** The song played twice. Automation has this on in bar 1 and off in bar 2. */
  const played = (who: 'guitar' | 'drum' | 'drums' | 'reverb') => send(set, [1, 2].flatMap((pass) => [
    playback(true), mixer(who, isOn), ...everythingWith(1, { [who]: isOn }, { pass }), mixer(who, isOff), ...everythingWith(2, { [who]: isOff }, { pass }), playback(false),
  ]))

  const everyone = [
    { name: 'a track', who: 'guitar', heardAs: 'guitar' }, { name: 'a track in a group', who: 'drum', heardAs: 'drum' },
    { name: 'a group', who: 'drums', heardAs: 'drum' }, { name: 'a return', who: 'reverb', heardAs: 'reverb' },
  ] as const
  const cases = everyone.flatMap((one) => [{ ...one, stopped: 'on', now: isOn }, { ...one, stopped: 'off', now: isOff }] as const)
  test.each(cases)('$name: it is in the bar where it was on and silent where it was off, stopped while $stopped', ({ who, heardAs, now }) => {
    const model = send(played(who), [mixer(who, now)])
    const shown = { 'bar 1': loop(model, 1), 'bar 2': loop(model, 2), both: loop(model, 1, 2) }
    const levels = Object.fromEntries(Object.entries(shown).map(([bars, picture]) => [bars, level(picture, heardAs)]))
    expect(levels).toEqual({ 'bar 1': -20, 'bar 2': 'silent', both: -20 })
    // Silent for half of the time, so LUFS have half the energy: 3 dB less.
    expect(lufs(shown.both, heardAs) - lufs(shown['bar 1'], heardAs)).toBeCloseTo(-3.01, 2)
  })
  test.each(cases)('$name: no line asks for a replay after one, stopped while $stopped', ({ who, now }) => {
    const { changed, reverbBehind } = loop(send(played(who), [mixer(who, now)]), 1, 2)
    expect({ changed, reverbBehind }).toEqual({ changed: [], reverbBehind: false })
  })
  test('off partway through a bar: the bar counts, with what played before', () => {
    const halves = [mixer('guitar', isOn), play('guitar', 1, 10, { to: 2, then: [isOn] }), mixer('guitar', isOff), play('guitar', 1, 0, { from: 2, then: [isOff] })]
    const model = send(set, [playback(true), ...everything(1).filter((message) => message.source !== 'guitar'), ...halves, playback(false)])
    expect(level(loop(model, 1), 'guitar')).toBe(-20)
    expect(loop(model, 1).changed).toEqual([])
  })
  test.each([{ sent: 'nothing', energy: 0 }, { sent: 'what it played', energy: 5 }])('a group that goes off partway through a bar: half the energy, if Live sends $sent of its track then', ({ energy }) => {
    const half = (knobs: Knobs, part: { readonly from?: number; readonly to?: number }, drum: number, group: number) =>
      [mixer('drums', knobs), play('drum', 1, drum, { ...part, then: [{}, { group: 'drums', ...knobs }] }), playDrums(1, { ...part, then: [knobs] }, group)]
    const model = send(set, [playback(true), play('click', 1, 1000), ...half(isOn, { to: 2 }, 5, 5), ...half(isOff, { from: 2 }, energy, 0), playback(false)])
    expect(level(loop(model, 1), 'drum')).toBe(-23.01)
    expect(loop(model, 1).changed).not.toContain('drums')
  })
  test('an outer group that goes off partway: half the energy, although the group inside it stays on', () => {
    const outer = (knobs: Knobs) => ({ group: 'band', ...knobs })
    const half = (knobs: Knobs, part: { readonly from?: number; readonly to?: number }, energy: number) => [
      mixer('band', knobs), play('drum', 1, 5, { ...part, then: [{}, { group: 'drums' }, outer(knobs)] }), playDrums(1, { ...part, then: [{}, outer(knobs)] }, 5),
      { ...playDrums(1, { ...part, then: [knobs] }, energy), group: 'band' },
    ]
    const model = send(set, [
      sources([click_, listed('drum', { groups: ['drums', 'band'] })], [drums, { ...drums, id: 'band' }]), mixer('band', isOn),
      playback(true), play('click', 1, 1000), ...half(isOn, { to: 2 }, 5), ...half(isOff, { from: 2 }, 0), playback(false),
    ])
    expect(level(loop(model, 1), 'drum')).toBe(-23.01)
    expect(loop(model, 1).changed).toEqual([])
  })
  test('the moving picture after a bar where a group was off: its track is there, as loud as it is', () => {
    const bar = (number: number, knobs: Knobs, pass: number) => [mixer('drums', knobs), ...everythingWith(number, { drums: knobs }, { pass })]
    const playing = send(set, [playback(true), ...bar(1, isOn, 1), ...bar(2, isOff, 1)])
    expect(level(look(send(playing, bar(3, isOn, 1).slice(0, -1))), 'drum')).toBe(-20)
    // The bar where it was off, turned on by hand. Nothing is drawn twice either: the group adds no sound of its own.
    const again = send(playing, [playback(false), playback(true), ...bar(2, { onAutomation: 'overridden' }, 2).slice(0, -1), playDrums(2, { pass: 2, to: 2, then: [{ onAutomation: 'overridden' }] }, 5)])
    expect(level(look(again), 'drum')).toBe(-20)
  })
  test('with everything off while the song plays, it is the moving picture, and silent', () => {
    const shown = look(send(set, [...everything(1), playback(true), mixer('guitar', isOn), play('guitar', 1, 10, { pass: 2, then: [isOn] }), mixer('guitar', isOff)]))
    expect([shown.shows.kind, level(shown, 'guitar')]).toEqual(['right now', 'silent'])
  })
  test('the sound of its group still sets zero dB, also when the song stops where its only track is off', () => {
    const loudDrums = { ...playDrums(1), sound: playSound('drum', 1, [{ row: 40, step: 16, energy: 100_000 }]).sound }
    const model = send(set, [mixer('drum', isOn), playback(true), ...everythingWith(1, { drum: isOn }).slice(0, -1), loudDrums, playback(false)])
    for (const now of [isOn, isOff]) expect(level(loop(send(model, [mixer('drum', now)]), 1), 'click')).toBe(-20)
  })
  test('the "played" line counts it, also when the song stops where it is off', () => {
    const [first, ...rest] = [play('guitar', 1, 10, { then: [isOn] }), ...everything(1).filter((message) => message.source !== 'guitar')]
    const model = send(set, [playback(true), mixer('guitar', isOn), clock(500), first, clock(900), ...rest, playback(false)])
    for (const now of [isOn, isOff]) expect(loop(send(model, [mixer('guitar', now)]), 1).oldest).toBe(500)
  })
  test('what it played sets zero dB, also when the song stops where it is off', () => {
    const loud = send(played('guitar'), [playback(true), mixer('guitar', isOn), play('guitar', 1, 10_000, { pass: 3, then: [isOn] }), playback(false), mixer('guitar', isOff)])
    expect(level(loop(loud, 2), 'click')).toBe(-10)
  })
  test('its spread is there when the song stops where it is off', () => {
    expect(loop(played('guitar'), 1).track(named('guitar'))).toMatchObject({ spread: { from: 50, to: 50 } })
  })

  test('by hand it still leaves at once, and comes back at once', () => {
    for (const model of [send(set, everything(1)), played('guitar')]) {
      for (const onAutomation of ['none', 'overridden'] as const) {
        const off = send(model, [mixer('guitar', { onAutomation, on: false })])
        expect(level(loop(off, 1), 'guitar')).toBe('silent')
        // Also right after it was seen while its automation had it off.
        const seen = send(model, [mixer('guitar', isOff)])
        expect([level(loop(seen, 1), 'guitar'), level(loop(send(seen, [mixer('guitar', { onAutomation, on: false })]), 1), 'guitar')]).toEqual([-20, 'silent'])
        expect(level(loop(send(off, [mixer('guitar', { onAutomation })]), 1), 'guitar')).toBe(-20)
      }
    }
  })
  test.each(['none', 'overridden'] as const)('off by hand, that silence is never taken as heard: automation %s', (onAutomation) => {
    const off = { onAutomation, on: false }
    const model = send(set, [playback(true), ...everything(1), mixer('guitar', off), ...everythingWith(2, { guitar: off }), playback(false), mixer('guitar', { onAutomation })])
    expect(loop(model, 2).changed).toEqual(['guitar'])
    expect(level(loop(model, 1, 2), 'guitar')).toBe(-20)
    // Only bar 1 was heard, so its LUFS are not 3 dB lower.
    expect(lufs(loop(model, 1, 2), 'guitar')).toBeCloseTo(lufs(loop(model, 1), 'guitar'), 6)
  })
  test('turned on by hand where automation had it off, it has to be heard there first', () => {
    const model = send(played('guitar'), [mixer('guitar', { onAutomation: 'overridden' })])
    expect(loop(model, 2).changed).toEqual(['guitar'])
    expect(loop(model, 1, 2).changed).toEqual(['guitar'])
    // Automation had it on in bar 1.
    expect(loop(model, 1).changed).toEqual([])
    // The same if its automation is deleted, which leaves it on.
    const deleted = send(played('guitar'), [mixer('guitar')])
    expect([loop(deleted, 2).changed, loop(deleted, 1).changed]).toEqual([['guitar'], []])
  })
})

describe('automation that is turned back on after a move by hand', () => {
  const sliders: readonly { readonly slider: string; readonly automated: Knobs; readonly held: Knobs }[] = [
    { slider: 'pan', automated: { panAutomation: 'active', pan: -30 }, held: { panAutomation: 'overridden', pan: 40 } },
    { slider: 'fader', automated: { faderAutomation: 'active', faderDb: -10 }, held: { faderAutomation: 'overridden', faderDb: 0 } },
    { slider: 'on/off switch', automated: { onAutomation: 'active', on: false }, held: { onAutomation: 'overridden', on: true } },
  ]
  const all = (['guitar', 'drums', 'reverb'] as const).flatMap((who) => sliders.map((one) => ({ who, ...one })))
  test.each(all)('the $slider of $who: the bars heard in between are out of date until a replay', ({ who, automated, held }) => {
    const take = (bar: number, pass: number, knobs: Knobs) => [playback(true), mixer(who, knobs), ...everythingWith(bar, { [who]: knobs }, { pass }), playback(false)]
    const holding = send(set, [...take(1, 1, automated), ...take(2, 1, automated), ...take(1, 2, held)])
    // While it is held, what was heard is what it does.
    expect(loop(holding, 1).changed).toEqual([])
    const back = send(holding, [mixer(who, automated)])
    expect(loop(back, 1).changed).toEqual([who])
    // Bar 2 was only heard with its automation.
    expect(loop(back, 2).changed).toEqual([])
    expect(loop(send(back, take(1, 3, automated)), 1).changed).toEqual([])
  })
  test('nothing was heard in between, so what was heard before holds again', () => {
    const model = send(set, [mixer('guitar', { onAutomation: 'active' }), ...everythingWith(1, { guitar: { onAutomation: 'active' } })])
    const off = { onAutomation: 'overridden', on: false } as const
    const back = send(model, [mixer('guitar', off), playback(true), ...everythingWith(1, { guitar: off }, { pass: 2 }), playback(false), mixer('guitar', { onAutomation: 'active' })])
    expect(level(loop(back, 1), 'guitar')).toBe(-20)
    expect(loop(back, 1).changed).toEqual([])
  })
  const [active, held] = [{ faderAutomation: 'active', faderDb: -10 }, { faderAutomation: 'overridden', faderDb: 0 }] as const
  test.each([{ part: 'last', first: active, second: held }, { part: 'first', first: held, second: active }])('held by hand for only the $part part of the bar', ({ first, second }) => {
    const halves = [mixer('guitar', first), play('guitar', 1, 5, { to: 2, then: [first] }), mixer('guitar', second), play('guitar', 1, 5, { from: 2, then: [second] })]
    const model = send(set, [playback(true), ...everything(1).filter((message) => message.source !== 'guitar'), ...halves, playback(false)])
    expect(loop(send(model, [mixer('guitar', held)]), 1).changed).toEqual([])
    expect(loop(send(model, [mixer('guitar', active)]), 1).changed).toEqual(['guitar'])
  })

  describe('of a group, when not everything in it was heard with it', () => {
    const band = { id: 'band', label: 'Band', color: 0 }
    const both = ['guitar', 'drum'] as const
    /** The guitar and the drum are in the drums, and the drums are in the band. One of the two groups has this. */
    const take = (who: 'drums' | 'band', pass: number, knobs: Knobs, tracks: readonly ('guitar' | 'drum')[]) => {
      const [drums, around] = [{ group: 'drums', ...(who === 'drums' && knobs) }, { group: 'band', ...(who === 'band' && knobs) }]
      return [
        mixer(who, knobs), ...both.map((id) => mixer(id, { on: tracks.includes(id) })), playback(true), play('click', 1, 1000, { pass }),
        ...tracks.map((id) => play(id, 1, 10, { pass, then: [{}, drums, around] })),
        playDrums(1, { pass, then: [drums, around] }, 10 * tracks.length), { ...playDrums(1, { pass, then: [around] }, 10 * tracks.length), group: 'band' }, playback(false),
      ]
    }
    const inBand = ['drums', 'band']
    const nested = send(set, [sources([click_, listed('guitar', { groups: inBand }), listed('drum', { groups: inBand })], [drums, band]), mixer('band')])
    test.each(['drums', 'band'] as const)('the fader of the %s was held while one track was off', (who) => {
      const model = send(nested, [...take(who, 1, active, both), ...take(who, 2, held, ['guitar']), mixer('drum'), mixer(who, active)])
      expect(loop(model, 1).changed).toEqual([who])
    })
    test.each(['drums', 'band'] as const)('one track was off when the %s was replayed with its automation, so that track is still from before', (who) => {
      const model = send(nested, [...take(who, 1, held, both), ...take(who, 2, active, ['guitar'])])
      expect(loop(model, 1).changed).toEqual([])
      expect(loop(send(model, [mixer('drum')]), 1).changed).toEqual([who])
    })
    test('a track that has left the group since says nothing about it', () => {
      const left = send(nested, [...take('band', 1, held, both), sources([click_, listed('guitar', { groups: inBand }), listed('drum')], [drums, band]), ...take('band', 2, active, ['guitar']), mixer('drum')])
      expect(loop(left, 1).changed).toEqual(['drum'])
    })
  })
})

test('in any order of playing and soloing, what its automation turns off is the same as a part that rests there', async () => {
  const step = fc.record({ bar: fc.integer({ min: 1, max: 3 }), on: fc.boolean(), soloed: fc.constantFrom('', '', 'guitar', 'drum'), energy: fc.integer({ min: 1, max: 100 }), stops: fc.boolean() })
  const inIt: Readonly<Record<string, readonly string[]>> = { guitar: ['guitar'], drum: ['drum', 'drums'], drums: ['drum', 'drums'], reverb: ['reverb'] }
  await fc.assert(fc.property(fc.constantFrom('guitar', 'drum', 'drums', 'reverb'), fc.array(step, { minLength: 1, maxLength: 12 }), (who, steps) => {
    /** The same song. `off` says how it goes quiet: its automation turns it off, or it rests. Soloed itself, what is off sounds all the same, also on the returns: LIVE_CHECKLIST.md, "What is off, and a solo". */
    const played = (off: Knobs) => send(set, [mixer(who, { onAutomation: 'active' }), ...click(1, 2, 3), ...steps.flatMap(({ bar, on, soloed, energy, stops }, i) => {
      const knobs = { onAutomation: 'active', ...(!on && off) } as const
      const messages = everythingWith(bar, { [who]: knobs }, { pass: i + 1, soloed: soloed === '' ? [] : [soloed] }).map((message) => {
        const id = 'group' in message ? 'drums' : message.source
        const isQuiet = !on && (soloed === who ? off.on !== false && id !== 'click' : inIt[who]?.includes(id))
        return { ...message, sound: message.sound.map((one) => (isQuiet ? 0 : id === 'click' ? one : one * energy)) }
      })
      return [playback(true), mixer(who, knobs), ...messages, ...stops ? [playback(false)] : []]
    })])
    const seen = (model: Model) => [[1, 1], [1, 3]].map(([from = 1, to]) => {
      const shown = loop(model, from, to)
      const { changed, reverbBehind, oldest } = shown
      const details = [shown.track(named('guitar')), shown.track(named('drum'))].map((one) => one === 'not heard' ? one :
        { ...one, outline: { missing: one.outline.reverbMissing, inside: Object.values(rowOf).map((at) => one.outline.at(place(50), row(at))) } })
      return { changed, reverbBehind, oldest, details, lit: [...lit(shown)].map(([spot, db]) => `${spot}: ${db.toFixed(6)}`) }
    })
    expect(seen(played({ on: false }))).toEqual(seen(played({})))
  }), { numRuns: 40 })
})
