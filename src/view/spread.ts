import { readAny } from './numbers'

/** How long something took: typically, for 95 in 100, and at worst. */
export function spreadOf(all: readonly number[]): string {
  const sorted = all.slice().sort((a, b) => a - b)
  const at = (part: number) => `${Math.round(readAny(sorted, Math.min(sorted.length - 1, Math.floor(part * sorted.length))))} ms`
  return all.length === 0 ? 'not measured' : `${at(0.5)} typical, ${at(0.95)} for 95%, ${at(1)} worst, of ${all.length}`
}
