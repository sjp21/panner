import type { Ground } from './ground'
import { readAny } from './numbers'

const floor = -120

/** Somewhere between two pictures: 0 is the first, 1 the second. */
export function between(from: Ground, to: Ground, part: number): Ground {
  if (part <= 0) return from
  if (part >= 1) return to
  const mix = (name: keyof Ground, lowest: number) => Float32Array.from({ length: to[name].length }, (_, i) => {
    const [a, b] = [Math.max(lowest, readAny(from[name], i)), Math.max(lowest, readAny(to[name], i))]
    return a + (b - a) * part
  })
  return { all: mix('all', floor), wide: mix('wide', 0), returns: mix('returns', 0), crest: mix('crest', floor), tracks: mix('tracks', 0) }
}
