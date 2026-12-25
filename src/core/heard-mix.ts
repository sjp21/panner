import {
  energy,
  energyNumber,
  gain,
  gainNumber,
  panNumber,
  panSetting,
  songDb,
  songDbNumber,
} from './make.js'
import type { Energy, Gain, PanSetting, SongDb, Spot } from './types.js'

export type PanLabel = string

export type HeardSource = {
  readonly row: string
  readonly pan: PanSetting
  readonly faderDb: number
  readonly stereo: 'centered' | 'left-only' | 'spread'
  readonly energyByBar: readonly (readonly { readonly at: PanLabel; readonly energy: Energy }[])[]
}

function faderGainFromDb(db: number): Gain {
  return gain(10 ** (db / 10))
}

export function livePanGains(pan: PanSetting): { readonly left: Gain; readonly right: Gain } {
  const a = ((panNumber(pan) + 50) / 100) * (Math.PI / 2)
  return { left: gain(Math.SQRT2 * Math.cos(a)), right: gain(Math.SQRT2 * Math.sin(a)) }
}

function panLabel(pan: PanSetting): PanLabel {
  const n = panNumber(pan)
  if (n === 0) return 'C'
  if (n < 0) return `${String(-n)}L`
  return `${String(n)}R`
}

function key(row: string, at: PanLabel): string {
  return `${row}|${at}`
}

function addInto(grid: Map<string, number>, row: string, at: PanLabel, amount: number): void {
  const k = key(row, at)
  grid.set(k, (grid.get(k) ?? 0) + amount)
}

function placeSource(
  grid: Map<string, number>,
  source: HeardSource,
  barIndex: number,
): void {
  const heard = source.energyByBar[barIndex]
  if (heard === undefined) return
  const fader = faderGainFromDb(source.faderDb)
  const scale = gainNumber(fader)

  if (source.stereo === 'centered') {
    let total = 0
    for (const cell of heard) total += energyNumber(cell.energy)
    const placed = total * scale
    if (placed > 0) addInto(grid, source.row, panLabel(source.pan), placed)
    return
  }

  if (source.stereo === 'left-only') {
    let total = 0
    for (const cell of heard) total += energyNumber(cell.energy)
    const pan = panNumber(source.pan)
    let placed: number
    if (pan === 0) placed = total * scale
    else if (pan <= -50) placed = total * scale * 2
    else if (pan >= 50) placed = 0
    else {
      const { left } = livePanGains(source.pan)
      placed = total * scale * gainNumber(left) * gainNumber(left)
    }
    if (placed > 0) addInto(grid, source.row, '50L', placed)
    return
  }

  for (const cell of heard) {
    const placed = energyNumber(cell.energy) * scale
    if (placed > 0) addInto(grid, source.row, cell.at, placed)
  }
}

export function mixBars(sources: readonly HeardSource[], barCount: number): Map<string, number>[] {
  const bars: Map<string, number>[] = []
  for (let i = 0; i < barCount; i++) {
    const grid = new Map<string, number>()
    for (const source of sources) placeSource(grid, source, i)
    bars.push(grid)
  }
  return bars
}

export function loudestEnergy(bars: readonly Map<string, number>[]): number {
  let peak = 0
  for (const grid of bars) {
    for (const value of grid.values()) {
      if (value > peak) peak = value
    }
  }
  return peak
}

export function averageBars(bars: readonly Map<string, number>[]): Map<string, number> {
  const out = new Map<string, number>()
  const n = bars.length
  if (n === 0) return out
  const keys = new Set<string>()
  for (const grid of bars) {
    for (const k of grid.keys()) keys.add(k)
  }
  for (const k of keys) {
    let sum = 0
    for (const grid of bars) sum += grid.get(k) ?? 0
    out.set(k, sum / n)
  }
  return out
}

export function spotAt(
  grid: Map<string, number>,
  row: string,
  at: PanLabel,
  peak: number,
): Spot {
  const value = grid.get(key(row, at)) ?? 0
  if (value <= 0 || peak <= 0) return { state: 'silent' }
  const db = 10 * Math.log10(value / peak)
  return { state: 'heard', level: songDb(db) }
}

export function roundedSongDb(level: SongDb): number {
  return Math.round(songDbNumber(level) * 10) / 10
}

export function energyAt(n: number): Energy {
  return energy(n)
}

export function panAt(n: number): PanSetting {
  return panSetting(n)
}
