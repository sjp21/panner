import type { PictureWindow } from '../src/live/without-max'
import { textIn } from '../tools/playthrough.mjs'

type Arrived = { readonly file: number; readonly isBeatWhole: boolean; readonly messages: readonly Readonly<Record<string, unknown>>[] }
type Hears = (word: string, rest: readonly unknown[]) => void

/** The window of the picture, as far as the script can see it. It answers only when it is told to. */
export function pretendWindow({ onWriting = () => undefined }: { readonly onWriting?: () => void } = {}) {
  const files: Record<string, string> = {}
  const written: string[] = []
  const told: string[] = []
  const waiting: { readonly file: number; readonly name: string }[] = []
  const arrived: Arrived[] = []
  let mostWaiting = 0
  let count = 0
  let first = 0
  const window: PictureWindow = {
    open: () => { told.push('open') },
    load: () => { told.push('load') },
    begin: (firstFile) => {
      first = firstFile
      told.push(`begin ${firstFile}`)
      waiting.length = arrived.length = count = 0
    },
    fileIs: (file, name) => {
      waiting.push({ file, name })
      mostWaiting = Math.max(mostWaiting, waiting.length)
    },
    startFile: (name) => {
      files[name] = ''
      return {
        add: (numbers) => {
          const text = textIn(numbers)
          onWriting()
          files[name] += text
          written.push(text)
        },
        close: () => undefined,
      }
    },
  }
  const read = ({ file, name }: { readonly file: number; readonly name: string }): Arrived => {
    const [, inside] = /^arrived\((.*)\) *$/.exec(files[name] ?? '') ?? []
    if (inside === undefined) throw new Error(`file ${file} is not whole: ${files[name]?.slice(0, 50)}`)
    const given: unknown = JSON.parse(`[${inside.replace(/,\s*\]\s*$/, ']')}]`)
    if (!Array.isArray(given) || given[0] !== file || !Array.isArray(given[3])) throw new Error(`this is not file ${file}`)
    const messages: unknown[] = given[3]
    return { file, isBeatWhole: given[2] === true, messages: messages.map((message) => ({ ...typeof message === 'object' ? message : {} })) }
  }
  return {
    window, told, arrived, written,
    mostWaiting: () => mostWaiting,
    messages: () => arrived.flatMap(({ messages }) => messages),
    /** Reads every file that it was told about, and says so. */
    answer: (hears: Hears) => {
      for (const one of waiting.splice(0)) {
        if (one.file < first) continue
        const file = read(one)
        arrived.push(file)
        count += file.messages.length
        hears('got', [one.file, count, 0])
      }
    },
  }
}
