// What WALKTHROUGHS.md promises, tried on the page itself. Each title is that of its part there. The right answers come
// from that file, or from sounds planted at known spots, never from the page or from core.
import { listed, measuredMessage, mixerMessage, type Dot, type Knobs } from '../tests/song'
import { expect, test } from './tool'

type Planted = { readonly id: string; readonly kind?: 'track' | 'return'; readonly feeds?: readonly string[]; readonly knobs?: Knobs; readonly bars: readonly (readonly Dot[])[] }

const moved = (of: string, knobs: Knobs = {}) => ({ kind: 'mixer moved', of, mixer: mixerMessage(knobs) })
const clock = (now: number) => ({ kind: 'clock', now })

/** Everything Live would say about a song that was played once and stopped, with the loop brace around bar 1. */
const played = (sounds: readonly Planted[]) => [
  clock(0),
  { kind: 'song', end: 4 * Math.max(...sounds.map(({ bars }) => bars.length)), beatsPerBar: 4, tempo: 120 },
  { kind: 'loop brace', from: 0, to: 4 },
  { kind: 'sources', groups: [], list: sounds.map(({ id, kind = 'track', feeds = [] }) => listed(id, { kind, feeds })) },
  ...sounds.map(({ id, knobs }) => moved(id, knobs)),
  ...sounds.flatMap(({ id, knobs = {}, bars }) => bars.map((dots, i) => measuredMessage(id, i + 1, { dots, then: [knobs] }))),
  { kind: 'playback', playing: false, at: 0 },
  clock(1000),
]

// "Example worked by hand". Rows count from 0 at 20 Hz, places from 0 at 50L. Of the 33 positions, 16 is C.
const [bassRow, guitarRow] = [8, 32]
const guitar = { id: 'Guitar', feeds: ['Reverb'], bars: [[{ row: guitarRow, step: 16, energy: 100 }], []] }
const reverbBar = [8, 16, 24].map((step) => ({ row: guitarRow, step, energy: 1 }))
const example: readonly Planted[] = [
  { id: 'Bass', bars: [[{ row: bassRow, step: 16, energy: 100 }], [{ row: bassRow, step: 16, energy: 100 }]] },
  { ...guitar, knobs: { pan: 25, faderDb: -10 } },
  { id: 'Reverb', kind: 'return', bars: [reverbBar, reverbBar] },
]

test.describe('1. Opening a set', () => {
  test('says that nothing has been heard, and offers Whole song and Loop', async ({ tool }) => {
    await expect(tool.page.getByText(/nothing (?:has been )?heard yet/i)).toBeVisible()
    await expect(tool.page.getByRole('radio')).toHaveCount(2)
    await expect(tool.page.getByRole('radio', { name: 'Whole song' })).toBeChecked()
    await expect(tool.page.getByRole('radio', { name: 'Loop' })).not.toBeChecked()
  })

  test('does not look like silence', async ({ tool }) => {
    const empty = [{ place: 20, row: 50 }, { place: 90, row: 20 }]
    const before = await tool.light(empty)
    await tool.hear(played(example))
    const after = await tool.light(empty)
    for (const [i, light] of before.entries()) expect(Math.abs(light - (after[i] ?? light))).toBeGreaterThan(0.02)
  })
})

test.describe('3. Moving a pan', () => {
  test('the sound moves with no replay, and the line says that the reverb is behind', async ({ tool }) => {
    await tool.hear(played(example))
    await tool.choose(/^Loop/)
    const behind = tool.page.getByText('Reverb is from before your last change. Replay to update.')
    await expect(behind).toBeHidden()
    await tool.hear([moved('Guitar', { pan: 35, faderDb: -10 }), clock(3000)])
    expect((await tool.point(85, guitarRow)).level).toBeCloseTo(-10, 0)
    expect((await tool.point(75, guitarRow)).level).toBeCloseTo(-20, 0)
    const [there = 0, left = 0] = await tool.light([{ place: 85, row: guitarRow }, { place: 75, row: guitarRow }])
    expect(there).toBeGreaterThan(left)
    await expect(behind).toBeVisible()
  })
})

test.describe('6. Turning a track off', () => {
  test('it leaves at once, the line says that the reverb is behind, and it returns with no replay', async ({ tool }) => {
    await tool.hear(played(example))
    await tool.choose(/^Loop/)
    const spot = { place: 75, row: guitarRow }
    const [on = 0] = await tool.light([spot])
    await tool.hear([moved('Guitar', { pan: 25, faderDb: -10, on: false })])
    const [off = 0] = await tool.light([spot])
    expect(off).toBeLessThan(on)
    // What stays is the reverb: 1 against the bass's 100.
    expect((await tool.point(spot.place, spot.row)).level).toBeCloseTo(-20, 0)
    await expect(tool.page.getByText('Reverb is from before your last change. Replay to update.')).toBeVisible()
    await tool.hear([moved('Guitar', { pan: 25, faderDb: -10 })])
    expect(await tool.light([spot])).toEqual([on])
  })
})

test.describe('7. Hover and click', () => {
  test('hover names the place and the level, and gives no level where nothing is', async ({ tool }) => {
    await tool.hear(played(example))
    await tool.choose(/^Loop/)
    expect((await tool.point(75, guitarRow)).says).toContain('25R')
    expect((await tool.point(25, guitarRow)).says).toContain('25L')
    expect((await tool.point(50, bassRow)).says).toMatch(/\bC\b/)
    for (const [place, row] of [[10, 5], [90, 55], [50, bassRow + 8]] as const) expect((await tool.point(place, row)).level).toBe('no level')
  })

  test('click adds the three loudest at the spot, loudest first, and the spread and LUFS of the selected track', async ({ tool }) => {
    const together = [5, 40, 1, 20].map((energy, i) => ({ id: `Track ${i + 1}`, bars: [[{ row: 30, step: 16, energy }]] }))
    await tool.hear([...played(together), { kind: 'selected', source: 'Track 2' }])
    await tool.click(50, 30)
    const says = (await tool.page.getByRole('region', { name: 'Details' }).textContent()) ?? ''
    expect(says).toMatch(/Track 2.*Track 4.*Track 1/s)
    expect(says).not.toContain('Track 3')
    expect(says).toMatch(/C to C/)
    expect(says).toMatch(/\d LUFS/)
  })
})

test.describe('8. Choosing a section', () => {
  test('Loop shows only the bars in the loop brace, and Whole song shows them all', async ({ tool }) => {
    // Bar 1 has only the left sound, bar 2 only the right one.
    await tool.hear(played([
      { id: 'First', bars: [[{ row: 20, step: 8, energy: 100 }], []] },
      { id: 'Second', bars: [[], [{ row: 20, step: 24, energy: 100 }]] },
    ]))
    const levels = async () => [(await tool.point(25, 20)).level, (await tool.point(75, 20)).level]
    expect(await levels()).toEqual([-3, -3])
    await tool.choose(/^Loop/)
    expect(await levels()).toEqual([0, 'no level'])
    await tool.choose(/^Whole song/)
    expect(await levels()).toEqual([-3, -3])
  })
})

test.describe('Example worked by hand', () => {
  test('pointing gives the answers in the table', async ({ tool }) => {
    await tool.hear(played(example))
    const spots = [[50, bassRow], [75, guitarRow], [50, guitarRow], [25, guitarRow]] as const
    const levels = async () => {
      const found = []
      for (const [place, row] of spots) found.push(Number((await tool.point(place, row)).level))
      return found
    }
    for (const [section, answers] of [[/^Whole song/, [0, -12.2, -20, -20]], [/^Loop/, [0, -9.6, -20, -20]]] as const) {
      await tool.choose(section)
      // Half a decibel either way, so a page may show whole numbers.
      for (const [i, level] of (await levels()).entries()) expect(level).toBeCloseTo(answers[i] ?? NaN, 0)
    }
  })
})
