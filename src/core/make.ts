import type { Energy, Gain, PanSetting, SongDb } from './types.js'

export function energy(n: number): Energy {
  return n as Energy
}
export function gain(n: number): Gain {
  return n as Gain
}
export function songDb(n: number): SongDb {
  return n as SongDb
}
export function panSetting(n: number): PanSetting {
  return n as PanSetting
}

export function energyNumber(value: Energy): number {
  return value
}
export function gainNumber(value: Gain): number {
  return value
}
export function songDbNumber(value: SongDb): number {
  return value
}
export function panNumber(value: PanSetting): number {
  return value
}
