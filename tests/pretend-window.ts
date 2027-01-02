import type { PictureWindow } from '../src/live/without-max'
import { textIn } from '../tools/playthrough.mjs'

type Arrived = { readonly file: number; readonly isBeatWhole: boolean; readonly messages: readonly Readonly<Record<string, unknown>>[] }
type Hears = (word: string, rest: readonly unknown[]) => void

const asMessages = (given: readonly unknown[]) => given.map((message) => ({ ...typeof message === 'object' ? message : {} }))
function messagesIn(list: string): ReturnType<typeof asMessages> {
  const given: unknown = JSON.parse(`[${list.replace(/,\s*$/, '')}]`)
  return Array.isArray(given) ? asMessages(given) : []
}

/** Where the files are. Every Live on the computer has the same one. */
export function pretendFolder(now: () => number = () => Infinity) {
  const files: Record<string, string> = {}
  const changedAt: Record<string, number> = {}
  return { files, changedAt, now }
}

/** The window of the picture, as far as the script can see it. It answers only when it is told to. */
export function pretendWindow({ onWriting = () => undefined, folder = pretendFolder() }: { readonly onWriting?: () => void; readonly folder?: ReturnType<typeof pretendFolder> } = {}) {
  const { files, changedAt } = folder
  const written: string[] = []
  const told: string[] = []
  const waiting: { readonly file: number; readonly name: string }[] = []
  const arrived: Arrived[] = []
  let mostWaiting = 0
  let count = 0
  let first = 0
  let lastFromBefore = NaN
  const window: PictureWindow = {
    open: () => { told.push('open') },
    load: () => { told.push('load') },
    letSpeak: () => { told.push('speak') },
    begin: (firstFile, answersBy, last) => {
      first = firstFile
      lastFromBefore = last
      told.push(`begin ${firstFile}${answersBy === 'words' ? '' : ` ${answersBy}`}`)
      waiting.length = arrived.length = count = 0
    },
    fileIs: (file, name) => {
      waiting.push({ file, name })
      mostWaiting = Math.max(mostWaiting, waiting.length)
    },
    startFile: (name) => {
      files[name] = ''
      changedAt[name] = folder.now()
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
    emptyFile: (name) => {
      const isThere = files[name] !== undefined
      if (isThere) files[name] = ''
      return isThere
    },
    lookInFolder: () => {
      const names = Object.keys(files)
      return { next: () => {
        const name = names.shift()
        return name === undefined ? undefined : { name, changedAt: changedAt[name] ?? Infinity }
      }, close: () => undefined }
    },
  }
  const read = ({ file, name }: { readonly file: number; readonly name: string }): Arrived => {
    const before = /^heardBefore\(\[(.*)\]\) *$/.exec(files[name] ?? '')?.[1]
    if (before !== undefined) return { file, isBeatWhole: true, messages: messagesIn(before) }
    const [, inside] = /^arrived\((.*)\) *$/.exec(files[name] ?? '') ?? []
    if (inside === undefined) throw new Error(`file ${file} is not whole: ${files[name]?.slice(0, 50)}`)
    const given: unknown = JSON.parse(`[${inside.replace(/,\s*\]\s*$/, ']')}]`)
    if (!Array.isArray(given) || given[0] !== file || !Array.isArray(given[3])) throw new Error(`this is not file ${file}`)
    return { file, isBeatWhole: given[2] === true, messages: asMessages(given[3]) }
  }
  return {
    window, told, arrived, written, files,
    /** A file that was there before. */
    leave: (name: string, at: number) => {
      files[name] = 'old'
      changedAt[name] = at
    },
    lastFromBefore: () => lastFromBefore,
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
