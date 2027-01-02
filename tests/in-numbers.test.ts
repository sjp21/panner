import { expect, test } from 'vitest'
import { inBytes, inNumbers, spotInNumbers } from '../src/live/without-max'
import { unpacked } from '../src/view/unpack'
import { messagesIn, textIn } from '../tools/playthrough.mjs'

const textOf = (...spots: readonly (readonly [place: number, tenths: number])[]) => textIn(spots.map(([place, tenths]) => spotInNumbers(place, tenths)))
const silent = Array.from({ length: 60 * 33 }, () => 0)
const everyLevel = Array.from({ length: 5331 }, (_, i) => i - 4500)

test('text goes into numbers as it is, filled up with spaces', () => {
  expect([...inNumbers('abcd')]).toEqual([0x64636261])
  expect(textIn(inNumbers('{"a":1}'))).toBe('{"a":1} ')
  expect(JSON.parse(textIn(inNumbers('"Bäss 低"')))).toBe('Bäss 低')
})
test('a file gets one number for each letter', () => {
  expect(inBytes(inNumbers('abcd{"e'))).toEqual([97, 98, 99, 100, 123, 34, 101, 32])
})
test('a spot is four letters, worked out by hand', () => {
  expect(textOf([0, -4500])).toBe('####')
  expect(textOf([0, -4499], [0, -4443])).toBe('$###' + '#$##')
  expect(textOf([1979, -342])).toBe('A<[[')
})
test('every place and every level in tenths of a dB comes back as it was, in the window and from a saved playthrough', () => {
  const sound = (place: number, tenths: number) => silent.map((_, i) => (i === place ? 10 ** (Number((tenths / 10).toFixed(1)) / 10) : 0))
  for (const [i, tenths] of everyLevel.entries()) {
    const place = (i * 7) % silent.length
    const text = textOf([place, tenths])
    expect(text).toMatch(/^[#-[]{4}$/)
    expect(unpacked({ sound: text })).toEqual({ sound: sound(place, tenths) })
    if (i % 10 === 0) expect(messagesIn([JSON.stringify({ sound: text })])).toEqual([{ sound: sound(place, tenths) }])
  }
})
test('silence, and a playthrough saved in the older way', () => {
  expect(unpacked({ sound: '' })).toEqual({ sound: silent })
  expect(messagesIn(['{"sound":"5:-34.2 12:3.0"}', '{"sound":"5:-3.2"}', '{"sound":""}'])).toEqual([
    { sound: silent.map((_, i) => (i === 5 ? 10 ** (-34.2 / 10) : i === 12 ? 10 ** (3 / 10) : 0)) }, { sound: silent.map((_, i) => (i === 5 ? 10 ** (-3.2 / 10) : 0)) }, { sound: silent },
  ])
})
