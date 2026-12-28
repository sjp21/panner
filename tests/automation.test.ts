// On/off switches that automation moves, and automation that is turned back on after a move by hand. Agreed by the user on 2026-12-28.
// Automated sends are in heard.test.ts and solo.test.ts, with the other sends.
import { describe, expect, test } from 'vitest'
import { everything, everythingWith, level, mixer, named, play, playback, set } from './messages'
import { loop, send, type Knobs } from './song'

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
    expect(loop(send(played('guitar'), [mixer('guitar', { onAutomation: 'overridden' })]), 2).changed).toEqual(['guitar'])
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
})
