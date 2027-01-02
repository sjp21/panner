import { describe, expect, test } from 'vitest'
import { inDb, place, places, row, rows, type Everywhere } from '../src/core'
import { silence as noSound, songDb } from '../src/core/units'
import { landOf, type Drawn, type Land, type Size } from '../src/view/land'

type Kind = 'track' | 'wide' | 'reverb'
type MadeUp = { readonly kind: Kind; readonly level: number; readonly from: number; readonly to: number; readonly lowest?: number; readonly highest?: number }

type Pixels = Drawn['pixels']

const silence = -200
const window: Size = { width: 1060, height: 648, sharpness: 1 }

/** Made-up sounds that never share a spot, so that nothing has to be added up. A track sits in the middle of the 8 units it is drawn on. */
const groundOf = (...sounds: readonly MadeUp[]): Everywhere => {
  const list = (numberOf: (sound: MadeUp, at: number) => number, otherwise: number) => rows.flatMap((r) => places.map((p) => {
    const sound = sounds.find(({ from, to, lowest = 0, highest = 59 }) => p >= from && p <= to && r >= lowest && r <= highest)
    return sound ? numberOf(sound, p) : otherwise
  }))
  const levels = (levelOf: (sound: MadeUp, at: number) => number) => list(levelOf, silence).map((level) => inDb(songDb(level)))
  return {
    all: levels(({ level }) => level),
    wide: list(({ kind }) => (kind === 'track' ? 0 : 1), 0),
    returns: list(({ kind }) => (kind === 'reverb' ? 1 : 0), 0),
    crest: levels(({ kind, level, from, to }, p) => (kind === 'track' && p === (from + to) / 2 ? level : silence)),
    tracks: list(({ kind }) => (kind === 'track' ? 1 : 0), 0),
  }
}
const track = (level: number, middle: number, lowest?: number, highest?: number): MadeUp => ({ kind: 'track', level, from: middle - 4, to: middle + 4, ...(lowest === undefined ? {} : { lowest }), ...(highest === undefined ? {} : { highest }) })

/** Brightness and color the way DESIGN.md writes them (OKLCH), averaged over the size of a track. */
const seen = ({ width, height, data }: Pixels, x: number, y: number, reach = 4) => {
  const lin = (at: number) => {
    const v = (data[at] ?? 0) / 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  }
  const spots = Array.from({ length: (2 * reach + 1) ** 2 }, (_, i) => [Math.round(x) - reach + (i % (2 * reach + 1)), Math.round(y) - reach + Math.floor(i / (2 * reach + 1))] as const)
    .filter(([a, b]) => a >= 0 && b >= 0 && a < width && b < height)
    .map(([a, b]) => {
      const at = (b * width + a) * 4
      const [red, green, blue] = [lin(at), lin(at + 1), lin(at + 2)]
      const l = Math.cbrt(0.4122214708 * red + 0.5363325363 * green + 0.0514459929 * blue)
      const m = Math.cbrt(0.2119034982 * red + 0.6806995451 * green + 0.1073969566 * blue)
      const s = Math.cbrt(0.0883024619 * red + 0.2817188376 * green + 0.6299787005 * blue)
      return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s] as const
    })
  const mean = (c: 0 | 1 | 2) => spots.reduce((sum, spot) => sum + spot[c], 0) / spots.length
  const [bright, a, b] = [mean(0), mean(1), mean(2)]
  return { bright, strength: Math.hypot(a, b), hue: ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360 }
}
const lands = new Map<string, Land>()
const landAt = (size: Size) => {
  const name = JSON.stringify(size)
  const land = lands.get(name) ?? landOf(size)
  lands.set(name, land)
  return land
}
const look = (ground: Everywhere, size = window) => {
  const { pixels, at } = landAt(size).draw(ground)
  const where = (r: number, p: number) => at(row(r), place(p))
  return {
    pixels,
    where,
    at: (r: number, p: number) => {
      const { x, y } = where(r, p)
      return seen(pixels, x * size.sharpness, y * size.sharpness, 4 * size.sharpness)
    },
  }
}
/** Without printing millions of numbers when it fails. */
const isSame = (one: ArrayLike<number>, two: ArrayLike<number>) => one.length === two.length && Array.from(one).every((v, i) => v === two[i])
const middles = [10, 25, 40, 55, 70, 85]
const average = (list: readonly number[]) => list.reduce((sum, v) => sum + v, 0) / list.length

/** DESIGN.md, "The look": brightness at each level. */
const steps = [[-44, 0.27], [-36, 0.34], [-26, 0.46], [-16, 0.63], [-7, 0.82], [0, 0.97]] as const

describe('brightness', () => {
  const kinds = [{ kind: 'track', middle: 20 }, { kind: 'wide', middle: 50 }, { kind: 'reverb', middle: 80 }] as const
  test.each(steps)('at %i dB each kind of sound is as bright as DESIGN.md says', (level, wanted) => {
    const { at } = look(groundOf(...kinds.map(({ kind, middle }) => ({ ...track(level, middle), kind }))))
    const measured = kinds.map(({ middle }) => average([10, 20, 30, 40, 50].map((r) => at(r, middle).bright)))
    for (const bright of measured) {
      expect(bright).toBeGreaterThan(wanted * 0.8)
      expect(bright).toBeLessThan(wanted * 1.05)
    }
    expect(Math.max(...measured) - Math.min(...measured)).toBeLessThan(0.05)
  })

  test('louder is always brighter, also for one note', () => {
    const levels = [-44, -38, -30, -20, -10, 0]
    const heard = levels.map((level) => look(groundOf(track(level, 25), track(level, 75, 30, 30))))
    for (const bright of [heard.map(({ at }) => at(30, 25).bright), heard.map(({ at }) => at(30, 75).bright)]) {
      bright.slice(1).forEach((louder, i) => expect(louder).toBeGreaterThan((bright[i] ?? 1) + 0.005))
    }
    expect(heard.at(-1)?.at(30, 75).bright).toBeGreaterThan(0.45)
  })

  test('the lowest and the highest row are as bright as the middle', () => {
    const { at } = look(groundOf({ kind: 'track', level: -20, from: 0, to: 100 }))
    const inRow = (r: number) => average(middles.map((p) => at(r, p).bright))
    for (const r of [0, 59]) expect(Math.abs(inRow(r) - inRow(30))).toBeLessThan(0.06)
  })

  test('nothing sounding is dark everywhere', () => {
    const { at } = look(groundOf())
    expect(Math.max(...rows.flatMap((r) => middles.map((p) => at(r, p).bright)))).toBeLessThan(0.16)
  })
})

describe('dark means that nothing is there', () => {
  test.each([[1060, 648], [560, 420], [820, 500], [1700, 1000]] as const)('a sound just over the line is never as dark as open ground, at %i by %i', (width, height) => {
    const loud = [track(-3, 30), track(-3, 70)]
    const size = { width, height, sharpness: 1 }
    const faint = look(groundOf(...loud, { kind: 'wide', level: -43, from: 0, to: 100 }), size)
    const open = look(groundOf(...loud), size)
    const spots = rows.flatMap((r) => [38, 41, 44, 47, 50, 53, 56, 59, 62].map((p) => [r, p] as const))
    const brightestOpen = spots.map(([r, p]) => open.at(r, p).bright).sort((a, b) => a - b)[Math.floor(spots.length * 0.98)] ?? 1
    const darkest = Math.min(...spots.map(([r, p]) => faint.at(r, p).bright))
    expect(brightestOpen).toBeLessThan(0.19)
    expect(darkest).toBeGreaterThan(brightestOpen)
  })

  test.each(['track', 'wide', 'reverb'] as const)('where open ends, a quiet %s stands out at once: far brighter than ground just under the line', (kind) => {
    const brightAt = (level: number) => {
      const { at } = look(groundOf(track(-3, 10), { kind, level, from: 30, to: 70 }))
      return average([10, 20, 30, 40, 50].flatMap((r) => [38, 44, 50, 56, 62].map((p) => at(r, p).bright)))
    }
    expect(brightAt(-48)).toBeLessThan(0.15)
    expect(brightAt(-42) - brightAt(-48)).toBeGreaterThan(0.08)
  })
})

test('open ground beside the loudest track stays dark', () => {
  const { at } = look(groundOf(track(0, 50)))
  for (const p of [44, 56]) expect(average([10, 20, 30, 40, 50].map((r) => at(r, p).bright))).toBeLessThan(0.19)
})

/** DESIGN.md, "The look": a track is drawn 8 units wide, and its rough sides move by about one. It still sounds 4 units from its middle and no longer 5, so its sides belong at 4.5. Brightness: open ground 0.135, the quietest sound 0.27. */
describe('the sides of a track', () => {
  const between = (0.135 + 0.27) / 2
  const sizes = [[1060, 648, 1], [820, 500, 2], [1700, 1000, 1]] as const
  const linesOf = (size: Size, where: Drawn['at'], p: number) => {
    const [low, high] = [where(row(2), place(p)).y, where(row(57), place(p)).y].map((y) => Math.round(y * size.sharpness))
    return Array.from({ length: (low ?? 0) - (high ?? 0) }, (_, i) => (high ?? 0) + i)
  }

  test.each(sizes)('stay within 1.1 units of where they belong, at %i by %i, sharpness %i', (width, height, sharpness) => {
    const size = { width, height, sharpness }
    const tracks = [10, 30, 50, 70, 90]
    const { pixels, where } = look(groundOf(...tracks.map((middle) => track(0, middle))), size)
    const xOf = (p: number) => where(0, p).x * sharpness
    const unit = xOf(51) - xOf(50)
    const sides = tracks.flatMap((middle) => linesOf(size, (r, p) => where(r, p), middle).flatMap((y) => [-1, 1].map((side) => {
      let steps = 0
      while (seen(pixels, xOf(middle) + side * steps, y, 0).bright > between) steps++
      return steps / unit
    })))
    expect(sides.length).toBeGreaterThan(3000)
    expect(Math.min(...sides)).toBeGreaterThan(4.5 - 1.1)
    expect(Math.max(...sides)).toBeLessThan(4.5 + 1.1)
  })
  test.each(sizes)('leave the middle of a gap of 3 open places dark in every pixel, at %i by %i, sharpness %i', (width, height, sharpness) => {
    const size = { width, height, sharpness }
    const lefts = [8, 38, 68]
    const { pixels, where } = look(groundOf(...lefts.flatMap((left) => [track(0, left), track(0, left + 12)])), size)
    const gaps = lefts.flatMap((left) => linesOf(size, where, left + 6).map((y) => seen(pixels, where(0, left + 6).x * sharpness, y, 0).bright))
    expect(gaps.length).toBeGreaterThan(1000)
    expect(Math.max(...gaps)).toBeLessThan(between)
  })
})

describe('color', () => {
  test('the sky is the background in DESIGN.md, #03030b', () => {
    const { pixels } = look(groundOf())
    ;[3, 3, 11, 255].forEach((wanted, i) => expect(Math.abs((pixels.data[i] ?? 0) - wanted)).toBeLessThanOrEqual(1))
  })

  test('a track is blue to cyan, a wide track purple, and reverb almost gray', () => {
    const { at } = look(groundOf(track(-20, 20), { kind: 'wide', level: -20, from: 40, to: 60 }, { kind: 'reverb', level: -20, from: 70, to: 95 }))
    for (const r of [10, 30, 50]) {
      expect(at(r, 20).hue).toBeGreaterThan(200)
      expect(at(r, 20).hue).toBeLessThan(265)
      expect(at(r, 50).hue).toBeGreaterThan(295)
      expect(at(r, 50).hue).toBeLessThan(330)
      expect(at(r, 50).strength).toBeGreaterThan(0.09)
      expect(at(r, 82).strength).toBeLessThan(0.05)
    }
  })
})

describe('place', () => {
  test('a track shows at its own pan and pitch, about 8 units wide', () => {
    const { at } = look(groundOf(track(-10, 30, 20, 26)))
    expect(at(23, 30).bright).toBeGreaterThan(0.5)
    expect(at(23, 27).bright).toBeGreaterThan(0.4)
    expect(at(23, 33).bright).toBeGreaterThan(0.4)
    for (const [r, p] of [[23, 22], [23, 38], [23, 70], [12, 30], [35, 30], [36, 77]] as const) expect(at(r, p).bright).toBeLessThan(0.2)
  })

  test('low ground stays in sight behind the loudest sound in front of it', () => {
    const behind = { kind: 'wide', level: -20, from: 30, to: 70, lowest: 34, highest: 37 } as const
    const { at, where } = look(groundOf(track(0, 50, 10, 33), behind))
    const purple = [33, 34, 35, 36, 37, 38].filter((r) => at(r, 50).hue > 290 && at(r, 50).strength > 0.08)
    expect(purple.length).toBeGreaterThanOrEqual(3)
    for (const r of rows.slice(1)) expect(where(r, 50).y).toBeLessThan(where(r - 1, 50).y)
  })

  test('a sound lifts the ground by about a tenth of the picture at most', () => {
    const highest = (ground: Everywhere) => {
      const { pixels: { width, height, data } } = look(ground)
      const isLit = (line: number) => Array.from({ length: width }, (_, x) => data[(line * width + x) * 4 + 1] ?? 0).some((green) => green > 90)
      return Array.from({ length: height }, (_, line) => line).findIndex(isLit)
    }
    const flat = look(groundOf()).where(20, 50).y
    const top = highest(groundOf(track(0, 50, 0, 20)))
    expect(top).toBeGreaterThan(0)
    expect(flat - top).toBeLessThan(window.height * 0.15)
  })
})

describe('the shape of the ground', () => {
  test('it rises where something sounds, more where it is louder', () => {
    const flat = look(groundOf()).where(30, 50).y
    const [quiet = 0, loud = 0] = [-30, -5].map((level) => flat - look(groundOf(track(level, 50))).where(30, 50).y)
    expect(quiet).toBeGreaterThan(5)
    expect(loud).toBeGreaterThan(quiet + 10)
  })

  test('an even sound looks rough, in light and shade', () => {
    const { at } = look(groundOf({ kind: 'wide', level: -20, from: 0, to: 100 }))
    const patches = [15, 25, 35, 45].flatMap((r) => places.filter((p) => p > 5 && p < 95).map((p) => at(r, p).bright))
    const usual = average(patches)
    expect(Math.sqrt(average(patches.map((bright) => (bright - usual) ** 2)))).toBeGreaterThan(0.02)
  })
})

test.each(['all', 'wide', 'returns', 'crest', 'tracks'] as const)('a list of %s that misses spots is refused, not drawn as loud', (name) => {
  const ground = groundOf(track(-20, 50))
  expect(() => landAt(window).draw({ ...ground, [name]: ground[name].slice(1) })).toThrow('spots')
})

test('silence, which is -Infinity, is drawn like a level far below everything', () => {
  const ground = groundOf(track(-12, 20), { kind: 'wide', level: -20, from: 40, to: 60 }, { kind: 'reverb', level: -50, from: 70, to: 100, lowest: 50 })
  const silent = (levels: Everywhere['all']) => levels.map((level) => (level === silence ? noSound : level))
  const truth = { ...ground, all: silent(ground.all), crest: silent(ground.crest) }
  expect(truth.all).toContain(-Infinity)
  const [drawn, wanted] = [look(truth), look(ground)]
  expect(isSame(drawn.pixels.data, wanted.pixels.data)).toBe(true)
  // A number that is not one would be black, and would move the ground away.
  expect(drawn.at(30, 20).bright).toBeGreaterThan(0.5)
  expect(rows.flatMap((r) => middles.map((p) => drawn.where(r, p)))).toEqual(rows.flatMap((r) => middles.map((p) => wanted.where(r, p))))
  expect(isSame(look({ ...truth, all: ground.all.map(() => noSound), crest: truth.crest.map(() => noSound), wide: ground.wide.map(() => 0) }).pixels.data, look(groundOf()).pixels.data)).toBe(true)
})

describe('the ground stands still', () => {
  test('a sound changes nothing far away from it', () => {
    const one = look(groundOf(track(-12, 20))).pixels
    const two = look(groundOf(track(-12, 20), track(-6, 80))).pixels
    const column = (picture: Pixels, x: number) => Array.from({ length: picture.height }, (_, y) => picture.data[(y * picture.width + x) * 4 + 2])
    expect(column(two, 210)).toEqual(column(one, 210))
    expect(column(two, 840)).not.toEqual(column(one, 840))
  })

  test('the same sounds always give the same picture', () => {
    const land = landAt(window)
    const ground = groundOf(track(-12, 20))
    const first = land.draw(ground).pixels.data
    land.draw(groundOf({ kind: 'reverb', level: -5, from: 0, to: 100 }))
    expect(isSame(land.draw(ground).pixels.data, first)).toBe(true)
    expect(isSame(landOf(window).draw(ground).pixels.data, first)).toBe(true)
  })
})

test('a sharp screen gets twice the pixels and the same brightness', () => {
  const ground = groundOf(track(-16, 50))
  const plain = look(ground)
  const sharp = look(ground, { ...window, sharpness: 2 })
  expect([sharp.pixels.width, sharp.pixels.height]).toEqual([2120, 1296])
  for (const r of [10, 30, 50]) expect(Math.abs(sharp.at(r, 50).bright - plain.at(r, 50).bright)).toBeLessThan(0.03)
})
