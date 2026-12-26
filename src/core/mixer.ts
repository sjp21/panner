import { gain, place, rows, steps } from './make'
import { addList, type Total } from './sound'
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
type Landing = { readonly places: readonly Place[]; readonly gains: readonly Gain[] }

function land(pans: readonly ReturnType<PanCurve>[]): Landing {
  const left = pans.reduce((product, pan) => product * pan.left, 1)
  const right = pans.reduce((product, pan) => product * pan.right, 1)
  const sides = steps.map((step) => ({ onLeft: rightShare((32 - step) / 32) * left, onRight: rightShare(step / 32) * right }))
  return {
    places: sides.map(({ onLeft, onRight }) => nearestPlace(Math.atan2(Math.sqrt(onRight), Math.sqrt(onLeft)) / quarterTurn)),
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

/** All the sound at one pan, at the 33 positions of the lowest row, then the next row up. */
export class AtOnePan {
  readonly #landing: Landing
  readonly #amounts = new Float64Array(rows.length * steps.length)
  /** How much of it each position has in common with the one on its left. */
  readonly #shared = new Float64Array(rows.length * steps.length)

  constructor(landing: Landing) {
    this.#landing = landing
  }

  add(sound: RawSound, level: (row: Row) => number): void {
    let spot = 0
    for (const row of rows) {
      const inRow = level(row)
      for (const step of steps) {
        this.#amounts[spot] = (this.#amounts[spot] ?? 0) + sound.at(row, step) * (this.#landing.gains[step] ?? 0) * inRow
        const left = step === 0 ? 0 : this.#amounts[spot - 1] ?? 0
        this.#shared[spot] = Math.min(left, this.#amounts[spot] ?? 0)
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
    total.addPositions(this.#landing.places, this.#amounts, this.#shared, share)
  }
}

/**
 * Applies each pan and fader once, and each group's effect. Sound at the same pan is added up before its gaps are
 * filled, so it makes no difference how many stretches it was heard in. The names are the pans.
 */
export function applyMixers(pieces: readonly Played[], land: Land): ReadonlyMap<string, AtOnePan> {
  const byPan = new Map<string, AtOnePan>()
  for (const { sound, own, groups } of pieces) {
    const mixers = [own, ...groups.map((group) => group.mixer)]
    const pans = mixers.map((mixer) => mixer.pan)
    const level = mixers.reduce((product, { on, fader }) => product * (on ? fader : 0), 1)
    const atPan = byPan.get(pans.join()) ?? new AtOnePan(land(pans))
    byPan.set(pans.join(), atPan)
    atPan.add(sound, (row) => groups.reduce((product, { effect }) => product * effect.boost(row), level))
  }
  return byPan
}
