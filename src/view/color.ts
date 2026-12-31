import { between, eased, read, type Numbers } from './numbers'

/** Nothing is drawn darker than this level. */
export const lowest = -62
/** Quieter than this is open ground. */
export const open = -45

const steps = [lowest, open, -36, -26, -16, -7, 0]
const brightness = [0.13, 0.19, 0.32, 0.46, 0.63, 0.82, 0.97]

/** How strong a color is and which one, at each step. The brightness is the same for every kind of sound. */
type Kind = { readonly strength: readonly number[]; readonly hue: readonly number[]; readonly inShade: number; readonly inLight: number }
const track: Kind = { strength: [0.03, 0.055, 0.1, 0.12, 0.12, 0.095, 0.06], hue: [275, 270, 260, 244, 220, 192, 108], inShade: 44, inLight: -14 }
const wide: Kind = { strength: [0.03, 0.07, 0.12, 0.16, 0.16, 0.1, 0.045], hue: [285, 296, 305, 311, 316, 322, 330], inShade: -26, inLight: 8 }
const reverb: Kind = { strength: [0.02, 0.028, 0.034, 0.034, 0.032, 0.028, 0.018], hue: [282, 282, 282, 282, 282, 282, 282], inShade: -26, inLight: 8 }

type Color = readonly [red: number, green: number, blue: number]

/** OKLab to linear light: https://bottosson.github.io/posts/oklab/ */
const lightOf = (bright: number, strength: number, hue: number): Color => {
  const angle = (hue * Math.PI) / 180
  const a = strength * Math.cos(angle)
  const b = strength * Math.sin(angle)
  const l = (bright + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (bright - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (bright - 0.0894841775 * a - 1.291485548 * b) ** 3
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s]
}
const forScreen = (light: number) => {
  const v = between(light, 0, 1)
  return 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)
}
/** The nearest color a screen can show: strength gives way, brightness and hue stay. */
const onScreen = (bright: number, strength: number, hue: number): Color => {
  const light = lightOf(bright, strength, hue)
  if (strength > 0.001 && light.some((v) => v < -0.0005 || v > 1.0005)) return onScreen(bright, strength * 0.92, hue)
  const [red, green, blue] = light
  return [forScreen(red), forScreen(green), forScreen(blue)]
}

export const sky = onScreen(0.1, 0.025, 275)

/** The value at a level, on a line from step to step. */
const atLevel = (values: readonly number[], level: number) => {
  const found = steps.findIndex((step) => level <= step)
  const next = found < 0 ? steps.length - 1 : Math.max(1, found)
  const from = read(steps, next - 1)
  const part = between((level - from) / (read(steps, next) - from), 0, 1)
  return read(values, next - 1) + (read(values, next) - read(values, next - 1)) * part
}

const levels = 160
const shades = 48

/** Every color of one kind, worked out once: level by light, from deep shade (-1) to full light (1). */
const tableOf = ({ strength, hue, inShade, inLight }: Kind) => {
  const table: Numbers = new Float32Array(levels * shades * 3)
  for (let i = 0; i < levels; i++) {
    const level = lowest - (i / (levels - 1)) * lowest
    // Faint sounds get little shade, or they would look like open ground.
    const room = eased(open - 5, -36, level)
    for (let j = 0; j < shades; j++) {
      const light = (j / (shades - 1)) * 2 - 1
      const isLit = light > 0
      table.set(onScreen(
        between(atLevel(brightness, level) + (isLit ? 0.055 : 0.08) * light * (0.3 + 0.7 * room), 0.06, 0.985),
        atLevel(strength, level) * (isLit ? 1 + 0.1 * light : 1 - 0.45 * light),
        atLevel(hue, level) + (isLit ? inLight : -inShade) * light * room,
      ), (i * shades + j) * 3)
    }
  }
  return table
}
const tables = { track: tableOf(track), wide: tableOf(wide), reverb: tableOf(reverb) }

/** What a pin shows: how loud, how much of it is wide sound, how much of that is reverb, and the light on it (-1 to 1). */
export type Look = { level: number; wide: number; reverb: number; light: number }

/** Puts the color of one pin into the three places of `into`. */
export const paint = ({ level, wide, reverb, light }: Look, into: Numbers) => {
  const step = between(((level - lowest) / -lowest) * (levels - 1), 0, levels - 1) | 0
  const from = (step * shades + (((light + 1) / 2) * (shades - 1) + 0.5 | 0)) * 3
  for (let c = 0; c < 3; c++) {
    const own = read(tables.track, from + c)
    const spread = read(tables.wide, from + c)
    into[c] = own + (spread + (read(tables.reverb, from + c) - spread) * reverb - own) * wide
  }
}
