import type { Values } from './port'

export const numberIn = (values: Values): number => (values.length > 0 ? Number(values[0]) : NaN)
export const textIn = (values: Values): string => values.join(' ')

export function idsIn(values: Values): string[] {
  const words = textIn(values).split(' ')
  return words.filter((id, i) => words[i - 1] === 'id' && id !== '0')
}

const otherLastDigits = 1e-6
const isSameValue = (a: unknown, b: unknown) => a === b || (typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) < otherLastDigits)
export const isSame = (a: Values, b: Values): boolean => a.length === b.length && a.every((value, i) => isSameValue(value, b[i]))

export type Choice = { readonly display_name: string; readonly identifier: unknown }
export function choicesIn(values: Values): readonly Choice[] {
  const found: Choice[] = []
  try {
    JSON.parse(textIn(values), (_, one: unknown) => {
      if (typeof one === 'object' && one !== null && 'display_name' in one && 'identifier' in one) found.push({ display_name: String(one.display_name), identifier: one.identifier })
      return one
    })
  } catch {
    return []
  }
  return found
}
export const outputIn = (values: Values): string => choicesIn(values)[0]?.display_name ?? ''

export const withoutNumber = (name: string) => name.replace(/^\d+[- ]/, '')
export const isNamed = (output: string, name: string): boolean => name !== '' && (output === name || withoutNumber(output) === name || output === withoutNumber(name))

const formulaHoldsFrom = 0.4
export function levelOf(value: number, words: (value: number) => string): number | '-inf' | 'gone' {
  if (value >= formulaHoldsFrom) return 40 * (value - 0.85)
  const shown = value > 0 ? words(value) : '-inf'
  if (shown === '') return 'gone'
  if (shown.indexOf('inf') >= 0) return '-inf'
  const level = parseFloat(shown)
  if (isNaN(level)) throw new Error(`Live wrote the level of a fader as "${shown}"`)
  return level
}
