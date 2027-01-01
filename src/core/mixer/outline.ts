import { places } from '../units'
import type { Total } from './sound'
import type { Place, Row } from '../units'

// Both are to be judged by ear and eye on real songs, so change them here if they look wrong.
/** How far below the loudest spot of a sound its outline is drawn, in dB: DESIGN.md, decision 10. */
const outlineDepth = 22
/** The part of the energy that counts as the width: DESIGN.md, "Popover". */
const middle = 0.8

export function outlineOf(sound: Total): (place: Place, row: Row) => 'inside' | 'outside' {
  const loudest = sound.loudest()
  const edge = loudest * 10 ** (-outlineDepth / 10)
  return (place, row) => (loudest > 0 && sound.at(row, place) >= edge ? 'inside' : 'outside')
}

/** From where to where the middle of the energy is, whatever its frequency. The same share is left out on each side. */
export function spreadOf(sound: Total): { readonly from: Place; readonly to: Place } | 'silent' {
  const at = sound.addedUp('place')
  const outside = (at.reduce((sum, energy) => sum + energy, 0) * (1 - middle)) / 2
  const firstInside = (order: readonly Place[]) => {
    let passed = 0
    // The small extra is for rounding: exactly as much as is left out is still outside.
    return order.find((place) => (passed += at[place] ?? 0) > outside * (1 + 1e-9))
  }
  const [from, to] = [firstInside(places), firstInside([...places].reverse())]
  return from === undefined || to === undefined ? 'silent' : { from, to }
}
