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
function land(left: number, right: number): readonly Landing[] {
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

/** Applies each pan and fader once: its own, then for each group it sits in, that group's effect and mixer. */
export function applyMixers(sound: RawSound, own: Mixer, groups: readonly Through[], curve: PanCurve): Total {
  let left = 1
  let right = 1
  for (const mixer of [own, ...groups.map((group) => group.mixer)]) {
    const pan = curve(mixer.pan)
    const level = mixer.on ? mixer.fader : 0
    left *= pan.left * level
    right *= pan.right * level
  }
  const landings = land(left, right)

  const total = new Total()
  for (const row of rows) {
    const boost = groups.reduce((product, { effect }) => product * effect.boost(row), 1)
    const amounts = landings.map(({ step, gain }) => energy(sound.at(row, step) * gain * boost))
    // Positions are kept further apart than places, so wide sound would show as stripes. What two neighbors have
    // in common is spread over the gap between them, half from each. A dry sound has no neighbors and stays thin.
    landings.forEach(({ place, gap }, i) => {
      const amount = energy(amounts[i])
      const toLeft = Math.min(amount, amounts[i - 1] ?? 0) / 2
      const toRight = Math.min(amount, amounts[i + 1] ?? 0) / 2
      total.add(row, place, energy(amount - toLeft - toRight))
      if (toLeft > 0) for (const { place, share } of gap) total.add(row, place, energy(2 * toLeft * share))
    })
  }
  return total
}
