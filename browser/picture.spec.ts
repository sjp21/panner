// What has to hold for every look: DESIGN.md, "Scaling", and rule 13 in INVARIANTS.md. Read from the finished pixels.
import { listed, measuredMessage, mixerMessage, type Dot } from '../tests/song'
import { expect, test } from './tool'

/** One track that plays these sounds, played once and stopped. */
const planted = (dots: readonly Dot[]) => [
  { kind: 'clock', now: 0 },
  { kind: 'song', end: 4, beatsPerBar: 4, tempo: 120 },
  { kind: 'sources', groups: [], list: [listed('Planted')] },
  { kind: 'mixer moved', of: 'Planted', mixer: mixerMessage() },
  measuredMessage('Planted', 1, { dots }),
  { kind: 'playback', playing: false, at: 0 },
  { kind: 'clock', now: 1000 },
]
/** The places that these of the 33 positions stand for. Left and right mirror each other. */
const placeOf: Readonly<Record<number, number>> = { 0: 0, 4: 12, 8: 25, 12: 37, 16: 50, 20: 63, 24: 75, 28: 88, 32: 100 }
const spotOf = ({ row, step }: Dot) => ({ row, place: placeOf[step] ?? NaN })

/** One sound in every row, from the far left to the far right, all equally loud. */
const everywhere = Array.from({ length: 60 }, (_, row) => ({ row, step: ((row * 5) % 9) * 4, energy: 100 }))
/** Spots with no sound near them: a look may draw a track wider than it is. */
const empties = (dots: readonly Dot[]) => Array.from({ length: 58 }, (_, i) => i + 1).flatMap((row) => [6, 18, 31, 43, 56, 68, 81, 93].map((place) => ({ place, row })))
  .filter((spot) => dots.map(spotOf).every(({ place, row }) => Math.abs(place - spot.place) > 6 || Math.abs(row - spot.row) > 2))

test.describe('The picture', () => {
  test('left is left, and low is low', async ({ tool }) => {
    const [left, right, low, high] = await tool.where([{ place: 0, row: 30 }, { place: 100, row: 30 }, { place: 50, row: 0 }, { place: 50, row: 59 }])
    if (!left || !right || !low || !high) throw new Error('No such spot')
    expect(left.x).toBeLessThan(right.x - 200)
    expect(low.y).toBeGreaterThan(high.y + 200)
  })

  test('a sound shows wherever it is, and where there is none it stays dark', async ({ tool }) => {
    await tool.hear(planted(everywhere))
    const open = empties(everywhere)
    expect(open.length).toBeGreaterThan(100)
    const lit = await tool.light(everywhere.map(spotOf))
    const brightestEmpty = Math.max(...await tool.light(open))
    expect(everywhere.filter((_, i) => (lit[i] ?? 0) <= brightestEmpty + 0.05).map(spotOf)).toEqual([])
  })

  test('pointing finds the same sounds', async ({ tool }) => {
    await tool.hear(planted(everywhere))
    const silent = []
    for (const spot of everywhere.map(spotOf)) if ((await tool.point(spot.place, spot.row)).level === 'no level') silent.push(spot)
    expect(silent).toEqual([])
  })

  test('the louder of two sounds is the brighter one', async ({ tool }) => {
    // From 0 to 24 dB below the loudest, 4 dB at a time.
    const steps = [0, 4, 8, 12, 16, 20, 24].map((below, i) => ({ row: 30, step: 4 + i * 4, energy: 1000 * 10 ** (-below / 10) }))
    await tool.hear(planted(steps))
    const lights = await tool.light([...steps.map(spotOf), { place: 50, row: 45 }])
    expect(lights).toEqual([...new Set(lights)].sort((a, b) => b - a))
  })

  test('the same song gives the same picture, down to the pixel', async ({ tool }) => {
    const empty = await tool.picture()
    await tool.hear(planted(everywhere))
    const once = await tool.picture()
    expect(once.equals(empty)).toBe(false)
    await tool.page.reload()
    await tool.hear(planted(everywhere))
    expect((await tool.picture()).equals(once)).toBe(true)
  })
})
