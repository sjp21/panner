import type { Energy, Gain, PanSetting, Place, Row } from '../units'

// A different type from RawSound, so pan cannot be applied twice: 'pan applied twice' in tools/prove/breaks.mjs.
export interface PlacedSound { readonly stage: 'after mixer'; readonly at: (row: Row, place: Place) => Energy }
export type PanCurve = (pan: PanSetting) => { readonly left: Gain; readonly right: Gain }
/** How much the effects of a group turn its tracks up or down, and how much of what comes out is the group's own sound. */
export type GroupEffect = {
  readonly boost: (row: Row) => Gain // never above 12 dB: 'boosts stop at 12 dB' in tests/groups.test.ts
  readonly left: (row: Row) => Gain
}
/** Sure in the rows that were heard while no slider in the group was moved by hand. In the others it is a guess. */
export type LatelyEffect = GroupEffect & { readonly isSure: (row: Row) => boolean }
