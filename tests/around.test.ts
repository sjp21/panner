import { describe, expect, test } from 'vitest'
import { places, rows } from '../src/core'
import { endsOf, placesOn, ringsAround, rowOfHz } from '../src/view/around'
import { between } from '../src/view/glide'
import { landOf } from '../src/view/land'

type Spot = readonly [row: number, place: number]
const masks: Readonly<Record<string, (row: number, place: number) => boolean>> = {
  'one spot': (row, place) => row === 20 && place === 30,
  'a block in the corner': (row, place) => row < 5 && place > 92,
  'two pieces that touch at a corner': (row, place) => (row === 10 && place === 10) || (row === 11 && place === 11),
  'a ring with a hole': (row, place) => Math.abs(row - 30) < 5 && Math.abs(place - 50) < 9 && !(Math.abs(row - 30) < 2 && Math.abs(place - 50) < 3),
  'everything': () => true,
  'a speckle': (row, place) => (row * 7 + place * 13) % 5 < 2,
}
const maskOf = (isIn: (row: number, place: number) => boolean) => rows.flatMap((row) => places.map((place) => (isIn(row, place) ? 1 : 0)))
const isInside = (rings: readonly (readonly Spot[])[], row: number, place: number) => rings.reduce((all, ring) => ring.reduce((inside, [r, p], i) => {
  const [nextRow, nextPlace] = ring[(i + 1) % ring.length] ?? [r, p]
  return (r > row) !== (nextRow > row) && place < p + ((nextPlace - p) * (row - r)) / (nextRow - r) ? !inside : inside
}, all), false)

describe('the outline goes around exactly the spots that are inside', () => {
  test.each(Object.entries(masks))('%s', (_, isIn) => {
    const rings = ringsAround(maskOf(isIn))
    const wrong = rows.flatMap((row) => places.filter((place) => isInside(rings, row, place) !== isIn(row, place)).map((place) => `${row} ${place}`))
    expect(wrong).toEqual([])
    expect(rings.length).toBeGreaterThan(0)
  })
  test('nothing inside has no outline', () => { expect(ringsAround(maskOf(() => false))).toEqual([]) })
})

test('the lines lie at their frequencies: a row is a sixth of an octave, and the lowest starts at 20 Hz', () => {
  expect(rowOfHz(20)).toBe(-0.5)
  expect(rowOfHz(20 * 2 ** (10.5 / 6))).toBeCloseTo(10, 9)
  expect([150, 1000, 20_000].map((hz) => Math.round(rowOfHz(hz) * 100) / 100)).toEqual([16.94, 33.36, 59.29])
})

const loud = rows.flatMap(() => places.map(() => 0))

describe('points on the land', () => {
  const spots = (height: (row: number, place: number) => number) => Float32Array.from(rows.flatMap((row) => places.flatMap((place) => [10 + place * 8, 600 - row * 10 - height(row, place)])))
  const flat = spots(() => 0)
  const { at, flatHeight, endHeights } = placesOn(spots((row, place) => (row === 20 && place === 50 ? 40 : 0)), flat)
  test('lie between the spots around them', () => {
    expect(at(20, 50)).toEqual({ x: 410, y: 360 })
    expect(at(20, 50.5)).toEqual({ x: 414, y: 380 })
    expect(at(19.75, 50)).toEqual({ x: 410, y: 372.5 })
  })
  test('go on past the ends, and are on the floor under the lowest row', () => {
    expect(at(59.5, 0)).toEqual({ x: 10, y: 5 })
    expect(at(-0.5, 100.5)).toEqual({ x: 814, y: 605 })
    expect(flatHeight(20)).toBe(400)
  })
  test('the ends of the picture have the height of the land there', () => {
    const land = landOf({ width: 400, height: 300, sharpness: 1 }).draw({ all: loud, crest: loud, wide: loud.map(() => 0), returns: loud.map(() => 0), tracks: loud.map(() => 1) })
    const ends = endsOf(land, 400)
    const reach = 200 / (land.at(0, 51).x - land.at(0, 50).x)
    expect(endHeights(ends, 30)[0]).toBeCloseTo(land.at(30, 50 - reach).y, 3)
    expect(endHeights(ends, 30.5)[1]).toBeCloseTo((land.at(30, 50 + reach).y + land.at(31, 50 + reach).y) / 2, 3)
    expect(land.at(30, 50).y).toBeLessThan(land.at(30, 50 - reach).y - 1)
  })
})

test('between two pictures, silence counts as -120 dB, and the ends are the pictures themselves', () => {
  const ground = (level: number, part: number) => ({ all: [level, -Infinity], wide: [part, 0], returns: [0, part], crest: [level, level], tracks: [part, part] })
  const [from, to] = [ground(-20, 0), ground(-Infinity, 1)]
  expect(between(from, to, 0)).toBe(from)
  expect(between(from, to, 1)).toBe(to)
  const middle = between(from, to, 0.5)
  expect([...Array.from(middle.all), ...Array.from(middle.wide), ...Array.from(middle.crest)]).toEqual([-70, -120, 0.5, 0, -70, -70])
})
