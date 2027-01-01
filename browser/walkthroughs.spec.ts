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
    // Everywhere without a sound in the example. A look may show it with a pattern or a text, so not every spot has to differ.
    const empty = Array.from({ length: 9 }, (_, i) => i * 6 + 2).flatMap((row) => [10, 20, 40, 60, 90].map((place) => ({ place, row }))).filter(({ row }) => Math.abs(row - bassRow) > 3 && Math.abs(row - guitarRow) > 3)
    const before = await tool.light(empty)
    await tool.hear(played(example))
    const after = await tool.light(empty)
    expect(Math.max(...before.map((light, i) => Math.abs(light - (after[i] ?? light))))).toBeGreaterThan(0.02)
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
    // A track counts as far as it is drawn, 4 units to each side.
    for (const place of [71, 79]) expect((await tool.point(place, guitarRow)).level).toBeCloseTo(-9.6, 0)
    for (const place of [70, 80]) expect((await tool.point(place, guitarRow)).level).toBe('no level')
  })

  test('click adds the three loudest at the spot, loudest first, and the spread and LUFS of the selected track', async ({ tool }) => {
    const together = [5, 40, 1, 20].map((energy, i) => ({ id: `Track ${i + 1}`, bars: [[{ row: 30, step: 16, energy }]] }))
    // Not at the spot itself, and as loud at 25L as at 25R, so that is how far it spreads.
    const selected = { id: 'Wide one', bars: [[8, 24].map((step) => ({ row: 45, step, energy: 10 }))] }
    await tool.hear([...played([...together, selected]), { kind: 'selected', source: 'Wide one' }])
    const details = async () => {
      await tool.click(50, 30)
      return tool.page.getByRole('region', { name: 'Details' }).innerText()
    }
    const loudness = (says: string) => Number(/([-−]?\d+(?:\.\d+)?)\s*LUFS/.exec(says)?.[1]?.replace('−', '-') ?? NaN)
    const says = await details()
    expect(says).toMatch(/Track 2.*Track 4.*Track 1/s)
    expect(says).not.toContain('Track 3')
    expect(says).toMatch(/25L\D*25R/)
    // 10 dB down on its fader is 10 LUFS less.
    await tool.hear([moved('Wide one', { faderDb: -10 }), clock(3000)])
    expect(loudness(await details())).toBeCloseTo(loudness(says) - 10, 0)
  })

  test('click tells what is there now, right after a change', async ({ tool }) => {
    await tool.hear(played(example))
    await tool.choose(/^Loop/)
    const details = async () => {
      await tool.click(75, guitarRow)
      return tool.page.getByRole('region', { name: 'Details' }).innerText()
    }
    expect(await details()).toContain('Guitar')
    // Nothing comes after it, not even the clock, so a page that is one message behind still has it on.
    await tool.hear([moved('Guitar', { pan: 25, faderDb: -10, on: false })])
    expect(await details()).not.toContain('Guitar')
    await tool.hear([moved('Guitar', { pan: 25, faderDb: -10 })])
    expect(await details()).toContain('Guitar')
  })
})

test.describe('8. Choosing a section', () => {
  test('Loop shows only the bars in the loop brace, and Whole song shows them all', async ({ tool }) => {
    // Bar 1 has only the left sound, bar 2 only the right one.
    await tool.hear(played([
      { id: 'First', bars: [[{ row: 20, step: 8, energy: 100 }], []] },
      { id: 'Second', bars: [[], [{ row: 20, step: 24, energy: 100 }]] },
    ]))
    const both = async () => {
      // Each is as loud as in the one bar where it plays.
      expect((await tool.point(25, 20)).level).toBeCloseTo(0, 0)
      expect((await tool.point(75, 20)).level).toBeCloseTo(0, 0)
    }
    await both()
    await tool.choose(/^Loop/)
    expect((await tool.point(25, 20)).level).toBeCloseTo(0, 0)
    expect((await tool.point(75, 20)).level).toBe('no level')
    await tool.choose(/^Whole song/)
    await both()
  })

  test('bars that nobody has played do not look or read like silent ones', async ({ tool }) => {
    await tool.hear(played([{ id: 'First', bars: [[{ row: 20, step: 8, energy: 100 }], []] }]))
    await tool.hear([{ kind: 'song', end: 16, beatsPerBar: 4, tempo: 120 }])
    await tool.choose(/^Loop/)
    const spots = [10, 30, 50].flatMap((row) => [20, 50, 80].map((place) => ({ place, row })))
    const sectionAt = async (bar: number) => {
      await tool.hear([{ kind: 'loop brace', from: (bar - 1) * 4, to: bar * 4 }, clock(1000 + bar)])
      const light = await tool.light(spots)
      const { says } = await tool.point(50, 30)
      await tool.click(50, 30)
      return { light, says, details: await tool.page.getByRole('region', { name: 'Details' }).innerText() }
    }
    const silent = await sectionAt(2)
    const unplayed = await sectionAt(3)
    expect(Math.max(...silent.light.map((light, i) => Math.abs(light - (unplayed.light[i] ?? light))))).toBeGreaterThan(0.02)
    expect(unplayed.says).not.toBe(silent.says)
    expect(unplayed.details).not.toBe(silent.details)
  })

  test('a selected track that was not heard does not read as silent', async ({ tool }) => {
    const bass = { row: bassRow, step: 16, energy: 100 }
    await tool.hear([...played([{ id: 'Bass', bars: [[bass], [bass], [bass]] }, { id: 'Quiet one', bars: [[bass], []] }]), { kind: 'selected', source: 'Quiet one' }])
    await tool.choose(/^Loop/)
    const detailsOf = async (bar: number) => {
      await tool.hear([{ kind: 'loop brace', from: (bar - 1) * 4, to: bar * 4 }, clock(1000 + bar)])
      await tool.click(50, bassRow)
      return tool.page.getByRole('region', { name: 'Details' }).innerText()
    }
    expect(await detailsOf(3)).not.toBe(await detailsOf(2))
  })
})

test.describe('12. Soloing', () => {
  test('the picture shows only what is soloed, says so before it is played, and the full mix comes back with no replay', async ({ tool }) => {
    await tool.hear(played(example))
    await tool.choose(/^Loop/)
    const spots = [{ place: 50, row: bassRow }, { place: 75, row: guitarRow }]
    const mix = await tool.light(spots)
    const unplayed = tool.page.getByText(/nothing (?:has been )?heard in this solo yet/i)
    await expect(unplayed).toBeHidden()
    await tool.hear([{ kind: 'solo', soloed: ['Guitar'] }])
    await expect(unplayed).toBeVisible()
    // The tool still hears the bass, because Live silences it later. The reverb now has only the guitar in it, at 50R.
    const all = { pass: 2, soloed: ['Guitar'] }
    await tool.hear([
      { kind: 'playback', playing: true, at: 0 },
      ...example.map(({ id, knobs = {}, bars }) => ({ ...measuredMessage(id, 1, { dots: id === 'Reverb' ? [{ row: guitarRow, step: 32, energy: 1 }] : bars[0] ?? [], then: [knobs] }), ...all })),
      { kind: 'playback', playing: false, at: 4 }, clock(2000),
    ])
    await expect(unplayed).toBeHidden()
    expect((await tool.point(50, bassRow)).level).toBe('no level')
    expect((await tool.point(25, guitarRow)).level).toBe('no level')
    // As loud as before, without the reverb of the others: 10 and 1, against the bass's 100.
    expect((await tool.point(75, guitarRow)).level).toBeCloseTo(-10, 0)
    expect((await tool.point(100, guitarRow)).level).toBeCloseTo(-20, 0)
    const [bass = 1, guitarThere = 0] = await tool.light(spots)
    expect(bass).toBeLessThan(guitarThere)
    await tool.hear([{ kind: 'solo', soloed: [] }])
    expect(await tool.light(spots)).toEqual(mix)
    expect((await tool.point(50, bassRow)).level).toBeCloseTo(0, 0)
    expect((await tool.point(75, guitarRow)).level).toBeCloseTo(-9.6, 0)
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
    const [both, bar1, bar2] = [[0, -9.6, -20, -20], [0, -9.6, -20, -20], [0, -20, -20, -20]]
    for (const [section, bar, answers] of [[/^Loop/, 2, bar2], [/^Whole song/, 2, both], [/^Loop/, 1, bar1]] as const) {
      await tool.hear([{ kind: 'loop brace', from: (bar - 1) * 4, to: bar * 4 }])
      await tool.choose(section)
      // Half a decibel either way, so a page may show whole numbers.
      for (const [i, level] of (await levels()).entries()) expect(level).toBeCloseTo(answers[i] ?? NaN, 0)
    }
  })
})
