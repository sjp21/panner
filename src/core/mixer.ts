import { energy, gain, place, places, rows, steps } from './make'
import { Total } from './sound'
import type { Gain, Mixer, PanCurve, PanStep, Place, RawSound, Through } from './types'

const quarterTurn = Math.PI / 2

/** The share of energy on the right, for a position from 0 (50L) to 1 (50R). Swap the two ends for the left. */
const rightShare = (position: number) => Math.sin(position * quarterTurn) ** 2

/**
 * Live's pan slider: no change at C, twice the energy at the far side. Measured in `live-tests/pan-result.flac`.
 * The left is not worked out with a cosine: that leaves a trace of sound at 50R, where it must be silent.
 */
export const livePan: PanCurve = (pan) => ({
  left: gain(2 * rightShare((50 - pan) / 100)),
  right: gain(2 * rightShare((50 + pan) / 100)),
})

/** Decibels to energy, so -10 dB is a tenth. */
export const fromDb = (db: number): Gain => gain(10 ** (db / 10))

/** The nearest of the 101 places. Halves go away from the center, as Live shows them: 30.5L is 31L. */
function nearestPlace(position: number): Place {
  const pan = position * 100 - 50
  // The small extra keeps a half from landing just short after rounding errors.
  return place(50 + Math.sign(pan) * Math.floor(Math.abs(pan) + 0.5 + 1e-9))
}

type Share = { readonly place: Place; readonly share: number }
type Landing = { readonly step: PanStep; readonly place: Place; readonly gain: Gain; readonly gap: readonly Share[] }

/** Shares that add up to 1, spread evenly from one place to another. The ends get half as much as those between. */
function spread(from: Place, to: Place): readonly Share[] {
  if (from === to) return [{ place: to, share: 1 }]
  return places.slice(from, to + 1).map((place) => ({ place, share: (place === from || place === to ? 0.5 : 1) / (to - from) }))
}

/** Where each of the 33 positions ends up, how much louder its sound gets, and the gap to the one on its left. */
function land(pans: readonly ReturnType<PanCurve>[]): readonly Landing[] {
  const left = pans.reduce((product, pan) => product * pan.left, 1)
  const right = pans.reduce((product, pan) => product * pan.right, 1)
  let before: Place | undefined
  return steps.map((step) => {
    const onRight = rightShare(step / 32) * right
    const onLeft = rightShare((32 - step) / 32) * left
    const place = nearestPlace(Math.atan2(Math.sqrt(onRight), Math.sqrt(onLeft)) / quarterTurn)
    const gap = spread(before ?? place, place)
    before = place
    return { step, place, gain: gain(onLeft + onRight), gap }
  })
}

/** A stretch of a bar, with the mixers it goes through: its own, then for each group it sits in, that group's. */
type Played = { readonly sound: RawSound; readonly own: Mixer; readonly groups: readonly Through[] }

/** Sound at one pan, before the gaps are filled: 33 positions for the lowest row, then the next row up. */
type AtOnePan = { readonly landings: readonly Landing[]; readonly amounts: Float64Array }

/**
 * Applies each pan and fader once, and each group's effect. Sound at the same pan is added up before the gaps are
 * filled, so it makes no difference how many stretches it was heard in.
 */
export function applyMixers(pieces: readonly Played[], curve: PanCurve): Total {
  const byPan = new Map<string, AtOnePan>()
  for (const { sound, own, groups } of pieces) {
    const mixers = [own, ...groups.map((group) => group.mixer)]
    const pans = mixers.map((mixer) => mixer.pan)
    const level = mixers.reduce((product, { on, fader }) => product * (on ? fader : 0), 1)
    const atPan = byPan.get(pans.join()) ?? { landings: land(pans.map(curve)), amounts: new Float64Array(rows.length * steps.length) }
    byPan.set(pans.join(), atPan)
    const { landings, amounts } = atPan
    for (const row of rows) {
      const boost = groups.reduce((product, { effect }) => product * effect.boost(row), level)
      for (const { step, gain } of landings) {
        const spot = row * steps.length + step
        amounts[spot] = (amounts[spot] ?? 0) + sound.at(row, step) * gain * boost
      }
    }
  }

  const total = new Total()
  for (const { landings, amounts } of byPan.values()) fillGaps(landings, amounts, total)
  return total
}

/**
 * Positions are kept further apart than places, so wide sound would show as stripes. What two neighbors have in
 * common is spread over the gap between them, half from each. A dry sound has no neighbors and stays thin.
 */
function fillGaps(landings: readonly Landing[], amounts: Float64Array, total: Total): void {
  for (const row of rows) {
    const inRow = amounts.subarray(row * steps.length, (row + 1) * steps.length)
    landings.forEach(({ place, gap }, i) => {
      const amount = inRow[i] ?? 0
      const toLeft = Math.min(amount, inRow[i - 1] ?? 0) / 2
      const toRight = Math.min(amount, inRow[i + 1] ?? 0) / 2
      // At the smallest numbers there are, half of a number can round up, which would leave less than nothing.
      total.add(row, place, energy(Math.max(0, amount - toLeft - toRight)))
      if (toLeft > 0) for (const { place, share } of gap) total.add(row, place, energy(2 * toLeft * share))
    })
  }
}
