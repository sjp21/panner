// Reading what Live says. Every answer comes as a list, and numbers may come as text.
import type { Values } from './port'

/** The first value as a number. NaN when there is none, as from something that is gone. */
export const numberIn = (values: Values): number => (values.length > 0 ? Number(values[0]) : NaN)
export const textIn = (values: Values): string => values.join(' ')

/** ['id', 5, 'id', 7] gives '5' and '7'. Live writes "id 0" for nothing. */
export function idsIn(values: Values): string[] {
  const words = textIn(values).split(' ')
  return words.filter((id, i) => words[i - 1] === 'id' && id !== '0')
}

export const sameList = (a: readonly string[], b: readonly string[]): boolean => a.join(' ') === b.join(' ')

const isNear = (a: number, b: number) => Math.abs(a - b) < 1e-6
/** Live repeats values that did not change, and a repeat can differ in the last digits. */
export const isSame = (a: Values, b: Values): boolean =>
  a.length === b.length && a.every((value, i) => value === b[i] || isNear(Number(value), Number(b[i])))

/** Where a track sends its sound, by the name Live shows. */
export function outputIn(values: Values): string {
  try {
    const all: unknown = JSON.parse(textIn(values))
    if (typeof all !== 'object' || all === null || !('output_routing_type' in all)) return ''
    const output = all.output_routing_type
    return typeof output === 'object' && output !== null && 'display_name' in output ? String(output.display_name) : ''
  } catch {
    // Something that is gone says nothing at all. It then counts as going somewhere else.
    return ''
  }
}

const withoutNumber = (name: string) => name.replace(/^\d+[- ]/, '')
/** Live writes where a track goes as a name, perhaps with the number of the track in front. */
export const isNamed = (output: string, name: string): boolean => name !== '' && (output === name || withoutNumber(output) === name || output === withoutNumber(name))

/** The level of a fader. Live's formula holds from 0.4 up, and below that only Live knows: LIVE_CHECKLIST.md, "The fader is measured". */
export function levelOf(value: number, words: (value: number) => string): number | '-inf' | 'gone' {
  if (value >= 0.4) return 40 * (value - 0.85)
  const shown = value > 0 ? words(value) : '-inf'
  if (shown === '') return 'gone'
  if (shown.indexOf('inf') >= 0) return '-inf'
  const level = parseFloat(shown)
  if (isNaN(level)) throw new Error(`Live wrote the level of a fader as "${shown}"`)
  return level
}
