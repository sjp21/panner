import { expect, test } from 'vitest'
import { look, parse, receive } from '../src/core'
import { click, click_, delay, drum, drums, everything, guitar, level, mixer, named, play, playback, playDrums, playSound, reverb, rowOf, sendChanged, set, sources } from './messages'
import { lit, loop, nearby, send } from './song'

test('a solo teaches the delay of a track while its other return is off', () => {
  const solo = { pass: 2, soloed: ['guitar'] }
  const model = send(set, [
    sources([click_, { ...guitar, feeds: ['reverb', 'delay'] }, { ...reverb, feeds: [] }, delay], []), ...everything(1).slice(0, 2),
    mixer('reverb', { on: false }), playback(true), play('guitar', 1, 10, solo), play('delay', 1, 5, solo), playback(false), mixer('reverb'),
  ])
  const track = loop(model, 1).track(named('guitar'))
  expect(track !== 'not heard' && track.outline.reverbMissing).toEqual(['reverb'])
})

test('a send that is changed while its track is off makes the learned reverb unknown', () => {
  const learned = send(set, [
    sources([click_, guitar, { ...reverb, feeds: [] }], []), playback(true), ...click(1), play('guitar', 1, 100), play('reverb', 1, 10), playback(false),
    playback(true), play('reverb', 1, 10, { pass: 2, soloed: ['guitar'] }), playback(false),
  ])
  const missing = (messages: readonly object[]) => {
    const details = loop(send(learned, messages), 1).track(named('guitar'))
    return details === 'not heard' ? details : details.outline.reverbMissing
  }
  expect(missing([])).toEqual([])
  expect(missing([mixer('guitar', { on: false }), mixer('guitar')])).toEqual([])
  expect(missing([mixer('guitar', { on: false }), sendChanged('guitar', 'reverb'), mixer('guitar')])).toEqual(['reverb'])
})

test('a learned reverb follows the fader also where the song stopped with the track muted by its automation', () => {
  const isOn = { onAutomation: 'active' } as const
  const isOff = { ...isOn, on: false }
  const room = (part: object) => playSound('reverb', 1, [{ row: rowOf.reverb, step: 0, energy: 5 }], part)
  const model = send(set, [
    sources([click_, guitar, { ...reverb, feeds: [] }], []), mixer('guitar', isOn), playback(true), ...click(1), play('guitar', 1, 100, { then: [isOn] }), room({}), playback(false),
    playback(true), room({ pass: 2, soloed: ['guitar'] }), mixer('guitar', isOff), playback(false),
  ])
  const spread = (faderDb: number) => {
    const details = loop(send(model, [mixer('guitar', { ...isOff, faderDb })]), 1).track(named('guitar'))
    return details === 'not heard' ? details : details.spread
  }
  expect(spread(0)).toEqual({ from: 50, to: 50 })
  expect(spread(-10)).toEqual({ from: 50, to: 50 })
})

test('a set with a delay that feeds itself is drawn like any other', () => {
  const messages = [sources([click_, guitar, { ...delay, id: 'reverb', feeds: ['reverb'] }], []), mixer('reverb'), play('click', 1, 1000), play('guitar', 1, 10), play('reverb', 1, 100)]
  let model = set
  const refused: string[] = []
  for (const raw of messages) {
    const message = parse(raw)
    if ('refused' in message) refused.push(message.refused)
    else model = receive(model, message)
  }
  expect(refused).toEqual([])
  const shown = look(model)
  expect([level(shown, 'guitar'), level(shown, 'reverb')]).toEqual([-20, -10])
})

test('a group in which everything is off has been heard once the bar has played', () => {
  const off = { on: false }
  const model = send(set, [
    sources([click_, { ...drum, feeds: [] }]), mixer('drum', off),
    playback(true), ...click(1), play('drum', 1, 0, { then: [off, { group: 'drums' }] }), playDrums(1, {}, 0), playback(false),
  ])
  const shown = loop(model, 1)
  expect(shown.shows).toMatchObject({ barsHeard: 1, barsTotal: 1 })
  expect(shown.changed).toEqual([])
})

test('what the band adds goes when the only group in it is turned off', () => {
  const inBand = { group: 'band' }
  const added = { row: 40, step: 16, energy: 100 }
  const heard = send(set, [
    sources([click_, { ...drum, groups: ['drums', 'band'], feeds: [] }], [{ ...drums, id: 'band', label: 'Band' }, drums]), mixer('band'), playback(true),
    play('click', 1, 1000), play('drum', 1, 100, { then: [{}, { group: 'drums' }, inBand] }), playDrums(1, { then: [{}, inBand] }, 100),
    { ...playDrums(1, {}), group: 'band', sound: playSound('drum', 1, [{ row: rowOf.drum, step: 16, energy: 100 }, added]).sound }, playback(false),
  ])
  expect(lit(loop(heard, 1)).get('row 40, place 50')).toBeCloseTo(-10, 5)
  expect([...lit(loop(send(heard, [mixer('drums', { on: false })]), 1)).keys()]).toEqual([...nearby(new Map([[`row ${rowOf.click}, place 50`, 0]])).keys()])
})
