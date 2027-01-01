import { rows } from '../core'

const steps = 33

/** A sound arrives as text, "index:dB" for each spot that is not silent: see src/live/playthrough.ts. */
export function unpacked(raw: unknown): unknown {
  if (typeof raw !== 'object' || raw === null || !('sound' in raw) || typeof raw.sound !== 'string') return raw
  const sound = Array.from({ length: rows.length * steps }, () => 0)
  for (const spot of raw.sound.split(' ')) {
    const [at, level] = spot.split(':')
    if (at !== undefined && level !== undefined) sound[Number(at)] = 10 ** (Number(level) / 10)
  }
  return { ...raw, sound }
}
