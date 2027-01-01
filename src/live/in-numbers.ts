/** ASCII text, four letters in each number, lowest first. Max keeps every text it is given until Live quits, but no numbers: https://docs.cycling74.com/userguide/strings/ */
export type InNumbers = readonly number[]

const [firstLetter, letters] = [35, 57]
const [quietest, levels] = [-4500, 5331]

const inAscii = (text: string) => text.replace(/[^\n\x20-\x7e]/g, (letter) => `\\u${`000${letter.charCodeAt(0).toString(16)}`.slice(-4)}`)

/** Fills up with spaces at the end. */
export function inNumbers(anyText: string): InNumbers {
  const text = inAscii(anyText)
  const numbers: number[] = []
  const at = (i: number) => (i < text.length ? text.charCodeAt(i) : 32)
  for (let i = 0; i < text.length; i += 4) numbers.push(at(i) | at(i + 1) << 8 | at(i + 2) << 16 | at(i + 3) << 24)
  return numbers
}

/** One number for each letter. Live's memory stayed flat with these in `writebytes`, and grew with `writeint32`. Measured in Live on 2027-01-01. */
export function inBytes(text: InNumbers): number[] {
  const bytes: number[] = []
  for (const four of text) bytes.push(four & 255, four >> 8 & 255, four >> 16 & 255, four >> 24 & 255)
  return bytes
}

/** A place in a sound and its level in tenths of a dB, as four letters from # to [, which a text in JSON can hold as they are. */
export function spotInNumbers(place: number, tenths: number): number {
  let rest = place * levels + Math.max(0, Math.min(levels - 1, tenths - quietest))
  let number = 0
  for (let bits = 0; bits < 32; bits += 8) {
    number |= firstLetter + rest % letters << bits
    rest = Math.floor(rest / letters)
  }
  return number
}
