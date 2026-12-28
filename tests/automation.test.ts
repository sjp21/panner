// On/off switches that automation moves, and automation that is turned back on after a move by hand. Agreed by the user on 2026-12-28.
// Automated sends are in heard.test.ts and solo.test.ts, with the other sends.
import { describe, expect, test } from 'vitest'
import { click_, drums, everything, everythingWith, level, mixer, named, play, playback, playDrums, set, sources } from './messages'
import { listed, loop, send, type Knobs } from './song'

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
    // Silent for half of the time, so half the energy: 3 dB less.
    expect(levels).toEqual({ 'bar 1': -20, 'bar 2': 'silent', both: -23.01 })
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
        expect(level(loop(send(off, [mixer('guitar', { onAutomation })]), 1), 'guitar')).toBe(-20)
      }
    }
  })
  test.each(['none', 'overridden'] as const)('off by hand, that silence is never taken as heard: automation %s', (onAutomation) => {
    const off = { onAutomation, on: false }
    const model = send(set, [playback(true), ...everything(1), mixer('guitar', off), ...everythingWith(2, { guitar: off }), playback(false), mixer('guitar', { onAutomation })])
    expect(loop(model, 2).changed).toEqual(['guitar'])
    // Only bar 1 was heard, so it is not made 3 dB quieter.
    expect(level(loop(model, 1, 2), 'guitar')).toBe(-20)
  })
  test('turned on by hand where automation had it off, it has to be heard there first', () => {
    const model = send(played('guitar'), [mixer('guitar', { onAutomation: 'overridden' })])
    expect(loop(model, 2).changed).toEqual(['guitar'])
    expect(loop(model, 1, 2).changed).toEqual(['guitar'])
    // Automation had it on in bar 1.
    expect(loop(model, 1).changed).toEqual([])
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
  test('held by hand for only a part of the bar', () => {
    const [active, held] = [{ faderAutomation: 'active', faderDb: -10 }, { faderAutomation: 'overridden', faderDb: 0 }] as const
    const halves = [mixer('guitar', active), play('guitar', 1, 5, { to: 2, then: [active] }), mixer('guitar', held), play('guitar', 1, 5, { from: 2, then: [held] })]
    const model = send(set, [playback(true), ...everything(1).filter((message) => message.source !== 'guitar'), ...halves, playback(false)])
    expect(loop(model, 1).changed).toEqual([])
    expect(loop(send(model, [mixer('guitar', active)]), 1).changed).toEqual(['guitar'])
  })

  describe('of a group, when not everything in it was heard with it', () => {
    const [active, held] = [{ faderAutomation: 'active', faderDb: -10 }, { faderAutomation: 'overridden', faderDb: 0 }] as const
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
