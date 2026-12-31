import { gain, place, rows, steps } from './make'
import { addList, amountsIn, evenWith, gapsBetween, type Placing, type Total } from './sound'
import type { Gain, Mixer, PanCurve, PanSetting, Place, RawSound, Row, Through } from './types'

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

/** Where each of the 33 positions ends up, and how much louder its sound gets. */
type Landing = Placing & { readonly gains: readonly Gain[] }

function land(pans: readonly ReturnType<PanCurve>[]): Landing {
  const left = pans.reduce((product, pan) => product * pan.left, 1)
  const right = pans.reduce((product, pan) => product * pan.right, 1)
  const sides = steps.map((step) => ({ onLeft: rightShare((32 - step) / 32) * left, onRight: rightShare(step / 32) * right }))
  const places = sides.map(({ onLeft, onRight }) => nearestPlace(Math.atan2(Math.sqrt(onRight), Math.sqrt(onLeft)) / quarterTurn))
  return {
    places, gaps: gapsBetween(places),
    gains: sides.map(({ onLeft, onRight }) => gain(onLeft + onRight)),
  }
}

/** Finds where sound at these pans goes, and remembers it, because most bars of a song are at the same pans. */
export type Land = (pans: readonly PanSetting[]) => Landing
export function lander(curve: PanCurve): Land {
  const known = new Map<string, Landing>()
  return (pans) => {
    const landing = known.get(pans.join()) ?? land(pans.map(curve))
    known.set(pans.join(), landing)
    return landing
  }
}

/** A stretch of a bar, with the mixers it goes through: its own, then for each group it sits in, that group's. */
type Played = { readonly sound: RawSound; readonly own: Mixer; readonly groups: readonly Through[] }

/** The energy in each row once a sound is past these mixers, wherever it is from left to right. */
export function rowsPast(sound: RawSound, mixers: readonly Mixer[], land: Land): Float64Array {
  const from = amountsIn(sound)
  const { gains } = land(mixers.map(({ pan }) => pan))
  const level = mixers.reduce((product, { on, fader }) => product * (on ? fader : 0), 1)
  // Plain loops, as in AtOnePan: a big song has hundreds of these to work out in every stretch.
  const total = new Float64Array(rows.length)
  let spot = 0
  for (const row of rows) {
    let sum = 0
    for (let step = 0; step < steps.length; step++) sum += (from[spot++] ?? 0) * (gains[step] ?? 0)
    total[row] = sum * level
  }
  return total
}

/** All the sound at one pan, at the 33 positions of the lowest row, then the next row up. */
export class AtOnePan {
  #landing: Landing
  readonly #amounts = new Float64Array(rows.length * steps.length)
  /** How much of it each position has in common with the one on its left. */
  readonly #shared = new Float64Array(rows.length * steps.length)

  constructor(landing: Landing) {
    this.#landing = landing
  }

  /** Starts again, at another pan. Making a new one for each of 10,000 bars takes longer than filling it. */
  reuse(landing: Landing): this {
    this.#landing = landing
    this.#amounts.fill(0)
    return this
  }

  add(sound: RawSound, level: (row: Row) => number): void {
    // Plain loops here too, for the same reason as in addPositions.
    const from = amountsIn(sound)
    const { gains } = this.#landing
    let spot = 0
    for (const row of rows) {
      const inRow = level(row)
      let left = 0
      for (let step = 0; step < steps.length; step++) {
        const amount = (this.#amounts[spot] ?? 0) + (from[spot] ?? 0) * (gains[step] ?? 0) * inRow
        this.#amounts[spot] = amount
        this.#shared[spot] = evenWith(left, amount, step)
        left = amount
        spot++
      }
    }
  }

  /** Adds another bar of the same sound. */
  addBar(other: AtOnePan): void {
    addList(this.#amounts, other.#amounts)
    addList(this.#shared, other.#shared)
  }

  /** Adds up each row, wherever its sound is from left to right. */
  addToRows(total: Float64Array): void {
    this.#amounts.forEach((amount, spot) => {
      const row = Math.floor(spot / steps.length)
      total[row] = (total[row] ?? 0) + amount
    })
  }

  addTo(total: Total, share: number): void {
    total.addPositions(this.#landing, this.#amounts, this.#shared, share)
  }
}

/**
 * Applies each pan and fader once, and each group's effect. Sound at the same pan is added up before its gaps are
 * filled, so it makes no difference how many stretches it was heard in. The names are the pans.
 */
export function applyMixers(pieces: readonly Played[], land: Land, spare?: AtOnePan): ReadonlyMap<string, AtOnePan> {
  const byPan = new Map<string, AtOnePan>()
  for (const { sound, own, groups } of pieces) {
    const mixers = [own, ...groups.map((group) => group.mixer)]
    const pans = mixers.map((mixer) => mixer.pan)
    const level = mixers.reduce((product, { on, fader }) => product * (on ? fader : 0), 1)
    const atPan = byPan.get(pans.join()) ?? (byPan.size === 0 && spare ? spare.reuse(land(pans)) : new AtOnePan(land(pans)))
    byPan.set(pans.join(), atPan)
    atPan.add(sound, (row) => groups.reduce((product, { effect }) => product * effect.boost(row), level))
  }
  return byPan
}
