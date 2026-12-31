import type { Energy, Gain, PanSetting, Place, Row } from '../units'

// A different type from RawSound, so pan cannot be applied twice: 'pan applied twice' in tools/prove/breaks.mjs.
export interface PlacedSound { readonly stage: 'after mixer'; readonly at: (row: Row, place: Place) => Energy }
export type PanCurve = (pan: PanSetting) => { readonly left: Gain; readonly right: Gain }
