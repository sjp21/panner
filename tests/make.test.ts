// The special numbers cannot hold a value that makes no sense, wherever it comes from.
import { describe, expect, test } from 'vitest'
import { bar, beat, energy, finishBar, gain, liveColor, panSetting, place, row, songDb } from '../src/core/make'
import { parse } from '../src/core/parse'
import { measuredMessage } from './song'

test.each([
  { name: 'place', make: place, good: [0, 50, 100], bad: [-1, 101, 2.5, NaN], range: 'a whole number from 0 to 100' },
  { name: 'row', make: row, good: [0, 59], bad: [-1, 60, 0.5], range: 'a whole number from 0 to 59' },
  { name: 'Live color', make: liveColor, good: [0, 0xffffff], bad: [-1, 0x1000000, 0.5], range: 'a whole number from 0 to 16777215' },
  { name: 'bar', make: bar, good: [1, 400], bad: [0, 1.5, Infinity], range: 'a whole number from 1' },
  { name: 'pan setting', make: panSetting, good: [-50, 0.25, 50], bad: [-50.01, 50.01, NaN], range: 'from -50 to 50' },
  { name: 'energy', make: energy, good: [0, 1e-30, 1e30], bad: [-1e-30, NaN, Infinity], range: '0 or more' },
  { name: 'gain', make: gain, good: [0, 4], bad: [-1, NaN, Infinity], range: '0 or more' },
  { name: 'level', make: songDb, good: [-300, 0, 3], bad: [NaN, Infinity, -Infinity], range: 'a level' },
])('$name', ({ make, good, bad, range }) => {
  for (const value of good) expect(make(value)).toBe(value)
  for (const value of bad) expect(() => make(value)).toThrow(`should be ${range}, not ${value}`)
  // What reading past the end of a list gives. It must not pass for silence.
  expect(() => make(undefined)).toThrow(`should be ${range}, not undefined`)
})

describe('a whole bar can only be made from one good take', () => {
  const stretch = (from: number, to: number, { off = 'none', ...more }: { readonly pass?: number; readonly edit?: number; readonly soloed?: readonly string[]; readonly off?: 'own' | 'group' | 'none' } = {}) => {
    const then = [{ on: off !== 'own' }, { on: off !== 'group' }]
    const message = parse({ ...measuredMessage('7', 2, { dots: [{ row: 1, step: 16, energy: from + 1 }], then }), from, to, ...more })
    if (!('kind' in message) || message.kind !== 'measured') throw new Error(JSON.stringify(message))
    return message
  }
  const second = { from: beat(4), to: beat(8) }
  test('it holds the sound and the sliders of every stretch, in order', () => {
    const parts = [stretch(4, 5), stretch(5, 8)]
    expect(finishBar(parts, second)).toEqual({ pieces: parts.map(({ sound, mixers }) => ({ sound, mixers })) })
  })
  test.each([
    { name: 'nothing at all', parts: [] },
    { name: 'no start', parts: [stretch(5, 8)] },
    { name: 'no end', parts: [stretch(4, 7)] },
    { name: 'past the end', parts: [stretch(4, 9)] },
    { name: 'a gap', parts: [stretch(4, 5), stretch(6, 8)] },
    { name: 'an overlap', parts: [stretch(4, 6), stretch(5, 8)] },
    { name: 'two passes', parts: [stretch(4, 5), stretch(5, 8, { pass: 2 })] },
    { name: 'an edit', parts: [stretch(4, 5), stretch(5, 8, { edit: 1 })] },
    { name: 'a solo', parts: [stretch(4, 5), stretch(5, 8, { soloed: ['8'] })] },
    { name: 'a track that is off', parts: [stretch(4, 5, { off: 'own' }), stretch(5, 8)] },
    { name: 'a group that is off', parts: [stretch(4, 5), stretch(5, 8, { off: 'group' })] },
  ])('refused: $name', ({ parts }) => {
    expect(finishBar(parts, second)).toBe('incomplete')
  })
})
