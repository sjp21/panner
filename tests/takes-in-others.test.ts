// A track that takes in the sound of others and plays it again: measured in Live on 2027-01-01, it is in the mix.
import { describe, expect, test } from 'vitest'
import { look, place, row, type Model } from '../src/core'
import { whyNotKnown } from '../src/view/words'
import { click_, clock, delay, drum, edited, guitar, inDrums, mixer, newSet, play, playback, playDrums, reverb, rowOf, sendChanged, song, sources } from './messages'
import { listed, looping, send } from './song'

const all = ['click', 'guitar', 'drum', 'reverb', 'delay', 'drums', 'synth']
const takesIn = 'takes in what changed'
/** The synth is an audio track that takes in this. It sounds on a row of its own. */
const list = (listensTo?: string, more: readonly object[] = []) => sources([click_, guitar, drum, reverb, delay, listed('synth', listensTo === undefined ? {} : { listensTo }), ...more])
const bar = (number: number, pass: number, edits: Partial<Record<'guitar' | 'synth', number>> = {}, off: readonly string[] = []) => [
  play('click', number, 1000, { pass }), play('guitar', number, off.includes('guitar') ? 0 : 10, { pass, edit: edits.guitar ?? 0, then: [{ on: !off.includes('guitar') }] }), play('drum', number, 10, { pass, then: inDrums }),
  play('reverb', number, 10, { pass }), play('delay', number, 10, { pass }), playDrums(number, { pass }), play('synth', number, 10, { pass, edit: edits.synth ?? 0 }),
]
const played = (pass: number, edits = {}, off: readonly string[] = []) => [playback(true), ...bar(1, pass, edits, off), ...bar(2, pass, edits, off), playback(false)]
const heard = (listensTo?: string, more: readonly object[] = []) => send(newSet(), [song({ end: 8 }), list(listensTo, more), mixer('synth'), { kind: 'listening', to: all }, ...played(1)])
const dark = (model: Model) => { const { dark } = look(model); return dark.state === 'open' ? 'open' : dark.why }
const lit = (model: Model, id: keyof typeof rowOf = 'synth') => look(model).use(place(50), row(rowOf[id]))
const unsure = { state: 'not known', why: takesIn }

const changes: readonly (readonly [string, readonly object[]])[] = [
  ['a track is muted', [mixer('guitar', { on: false })]],
  ['a fader', [mixer('guitar', { faderDb: -6 }), clock(5000)]],
  ['a pan', [mixer('guitar', { pan: 20 }), clock(5000)]],
  ['a return is muted', [mixer('reverb', { on: false })]],
  ['its group is turned down', [mixer('drums', { faderDb: -6 }), clock(5000)]],
  ['its group is muted', [mixer('drums', { on: false })]],
  ['a send', [sendChanged('guitar', 'delay')]],
  ['an edit', [edited('guitar', 1)]],
  ['its own fader', [mixer('synth', { faderDb: 6 }), clock(5000)]],
]

describe('a track that takes in the Master', () => {
  test.each(changes)('%s: what is remembered of it may not hold, until it is played again', (_, change) => {
    const before = heard('everything')
    expect([dark(before), lit(before).state]).toEqual(['open', 'used'])
    const model = send(before, change)
    expect(dark(model)).toBe(takesIn)
    expect(lit(model)).toEqual(unsure)
    expect(look(model).takesInChanged.map(String)).toEqual(['synth'])
    expect(look(model).changed.map(String)).toContain('synth')
    const why = whyNotKnown(takesIn, look(model))
    expect(why).toBe('What synth takes in from other tracks has changed since you played it. Play it again.')
    expect(lit(model, 'click').state, 'what it does not play is as certain as before').toBe('used')
    const again = send(model, played(2, { guitar: change.some((message) => 'edit' in message) ? 1 : 0 }, change.some((message) => 'of' in message && message.of === 'guitar' && JSON.stringify(message).includes('"on":false')) ? ['guitar'] : []))
    expect(look(again).takesInChanged).toEqual([])
    expect(lit(again).state).toBe('used')
  })
  test.each(changes.slice(0, -1))('%s: nothing of this for a track that takes in nothing', (_, change) => {
    const model = send(heard(), change)
    expect(dark(model)).not.toBe(takesIn)
    expect(lit(model).state).toBe('used')
  })
  test('while the song plays it is what sounds now, and the bar in which something changed does not count', () => {
    const beats = (from: number) => bar(1, 2).map((message) => ({ ...message, from, to: from + 1 }))
    const model = send(heard('everything'), [playback(true), ...beats(0), ...beats(1), mixer('guitar', { faderDb: -6 }), ...beats(2), ...beats(3)])
    expect(dark(model)).not.toBe(takesIn)
    expect(dark(send(model, [playback(false), clock(5000)]))).toBe(takesIn)
  })
  test('what its own switch does is known: off, it is gone, and on again it is as it was', () => {
    const off = send(heard('everything'), [mixer('synth', { on: false })])
    expect([dark(off), lit(off).state]).toEqual(['open', 'open'])
    const on = send(off, [mixer('synth')])
    expect([dark(on), lit(on).state]).toEqual(['open', 'used'])
  })
  test('it holds nothing up while it is off', () => {
    const model = send(heard('everything'), [mixer('synth', { on: false }), mixer('guitar', { on: false })])
    expect(dark(model)).toBe('open')
    expect(dark(send(model, [mixer('synth')]))).toBe(takesIn)
  })
  test('an edit of one bar says nothing about the others', () => {
    const model = send(heard('everything'), [edited('guitar', 1, [2])])
    expect(dark(looping(model, 1))).toBe('open')
    expect(dark(looping(model, 2))).toBe(takesIn)
  })
  test('what automation moves is the same at every replay', () => {
    const before = send(newSet(), [song({ end: 8 }), list('everything'), mixer('synth'), mixer('guitar', { pan: 1, panAutomation: 'active' }), { kind: 'listening', to: all }, ...played(1)])
    expect(dark(send(before, [mixer('guitar', { pan: 30, panAutomation: 'active' })]))).toBe('open')
  })
  test('what it played into a return may not hold either', () => {
    const wet = sources([click_, { ...guitar, feeds: [] }, drum, { ...reverb, feeds: [] }, delay, listed('synth', { listensTo: 'everything', feeds: ['delay'] })])
    const model = send(send(newSet(), [song({ end: 8 }), wet, mixer('synth'), { kind: 'listening', to: all }, ...played(1)]), [mixer('guitar', { on: false })])
    expect(lit(model, 'delay')).toEqual(unsure)
    expect(lit(model, 'reverb').state).toBe('used')
  })
  test('a track that is deleted or goes into a group', () => {
    const without = sources([click_, drum, reverb, delay, listed('synth', { listensTo: 'everything' })])
    expect(dark(send(heard('everything'), [without]))).toBe(takesIn)
    const inside = sources([click_, { ...guitar, groups: ['drums'] }, drum, reverb, delay, listed('synth', { listensTo: 'everything' })])
    expect(look(send(heard('everything'), [inside])).takesInChanged.map(String)).toEqual(['synth'])
  })
  test('another name or color is no change', () => {
    const renamed = sources([click_, { ...guitar, label: 'Lead' }, drum, reverb, delay, listed('synth', { listensTo: 'everything' })])
    expect(dark(send(heard('everything'), [renamed]))).toBe('open')
  })
})

test.each<[string, string | undefined, string | undefined]>([
  ['armed', undefined, 'everything'], ['no longer armed', 'everything', undefined], ['another input', 'guitar', 'everything'],
])('a track that is %s after it was played has to be played again, and what is remembered of it is not certain', (_, before, after) => {
  const model = send(heard(before), [list(after)])
  expect([dark(model), lit(model)]).toEqual([takesIn, unsure])
  expect(dark(send(model, played(2)))).toBe('open')
})

describe('a track that takes in only one other', () => {
  const muted = (listensTo: string, off: string, more: readonly object[] = []) => dark(send(heard(listensTo, more), [mixer(off, { on: false })]))
  test.each([
    ['guitar', 'guitar', takesIn], ['guitar', 'click', 'open'], ['guitar', 'reverb', 'open'],
    ['drums', 'drum', takesIn], ['drums', 'guitar', 'open'],
    ['delay', 'guitar', takesIn], ['delay', 'drums', takesIn], ['delay', 'reverb', takesIn], ['delay', 'click', 'open'],
  ])('%s: when %s is muted it is %s', (listensTo, off, expected) => {
    expect(muted(listensTo, off)).toBe(expected)
  })
  test('that takes in another itself', () => {
    const chain = sources([click_, { ...guitar, listensTo: 'click' }, drum, reverb, delay, listed('synth', { listensTo: 'guitar' })])
    const before = send(newSet(), [song({ end: 8 }), chain, mixer('synth'), { kind: 'listening', to: all }, ...played(1)])
    expect(look(send(before, [mixer('click', { faderDb: -3 }), clock(5000)])).takesInChanged.map(String)).toEqual(['guitar', 'synth'])
    const circle = sources([click_, { ...guitar, listensTo: 'synth' }, drum, reverb, delay, listed('synth', { listensTo: 'guitar' })])
    const around = send(newSet(), [song({ end: 8 }), circle, mixer('synth'), { kind: 'listening', to: all }, ...played(1)])
    expect(dark(send(around, [mixer('click', { faderDb: -3 }), clock(5000)]))).toBe('open')
  })
})

test('feedback that was turned down again: nothing is open next to the loud bars, and all is right once they were played again', () => {
  const loud = [playback(true), ...bar(1, 2), ...bar(2, 2).map((message) => (message.kind === 'measured' && message.source === 'synth' ? play('synth', 2, 1e9, { pass: 2, then: [{ faderDb: 6 }] }) : message)), playback(false)]
  const after = send(heard('everything'), [mixer('synth', { faderDb: 6 }), clock(5000), ...loud, mixer('synth'), clock(9000), playback(true), ...bar(1, 3)])
  const hidden = { state: 'not known', why: 'the loudest changed' }
  expect([dark(after), lit(after, 'click'), lit(after, 'guitar')]).toEqual([hidden.why, hidden, hidden])
  const again = send(after, bar(2, 3))
  expect([dark(again), lit(again, 'click').state, lit(again, 'guitar').state]).toEqual(['open', 'used', 'used'])
})
