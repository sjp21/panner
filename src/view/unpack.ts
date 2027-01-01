import { rows } from '../core'

const steps = 33
const [firstLetter, letters] = [35, 57]
const [quietest, levels] = [-4500, 5331]

/** A sound arrives as text, four letters for each spot that is not silent: see src/live/in-numbers.ts. */
export function unpacked(raw: unknown): unknown {
  if (typeof raw !== 'object' || raw === null || !('sound' in raw) || typeof raw.sound !== 'string') return raw
  const sound = Array.from({ length: rows.length * steps }, () => 0)
  for (let end = 4; end <= raw.sound.length; end += 4) {
    let spot = 0
    for (let i = end - 1; i >= end - 4; i--) spot = spot * letters + raw.sound.charCodeAt(i) - firstLetter
    sound[Math.floor(spot / levels)] = 10 ** ((spot % levels + quietest) / 10 / 10)
  }
  return { ...raw, sound }
}
