import { inBytes, inNumbers, type InNumbers } from './in-numbers'
import type { PictureWindow } from './picture'

const folder = '/tmp/'
const bytesAtOnce = 8000

export function startFile(path: string) {
  const file = new File(path, 'write', 'TEXT')
  if (!file.isopen) throw new Error(`Could not write ${path}`)
  file.eof = 0
  file.position = 0
  let letters = 0
  return {
    add: (text: InNumbers) => {
      for (let i = 0; i < text.length; i += bytesAtOnce / 4) file.writebytes(inBytes(text.slice(i, i + bytesAtOnce / 4)))
      letters += 4 * text.length
    },
    close: () => {
      const written = file.eof
      file.close()
      if (written !== letters) throw new Error(`${path} holds ${written} of ${letters} letters`)
    },
  }
}

function emptyFile(path: string): void {
  const old = new File(path, 'read', 'TEXT')
  const isThere = old.isopen
  const isEmpty = isThere && old.eof === 0
  if (isThere) old.close()
  if (isThere && !isEmpty) startFile(path).close()
}

/** Max doesn't say whether it counts months from 0 or from 1. So it is the later one, unless that is still to come. */
function timeOf([year = NaN, month = NaN, ...rest]: readonly number[]): number {
  const [day = NaN, hour = 0, minute = 0, second = 0] = rest
  const [from0, from1] = [month, month - 1].map((one) => new Date(year, one, day, hour, minute, second).getTime())
  return from0 !== undefined && from0 <= new Date().getTime() ? from0 : from1 ?? NaN
}
function lookInFolder(): ReturnType<PictureWindow['lookInFolder']> {
  const files = new Folder(folder)
  let isFirst = true
  return {
    next: () => {
      if (!isFirst) files.next()
      isFirst = false
      return files.end ? undefined : { name: String(files.filename), changedAt: timeOf(files.moddate) }
    },
    close: () => { files.close() },
  }
}

export function windowInMax(name: string, page: readonly string[]): PictureWindow {
  // Some versions of Max drop what a page says, but not its title, until this is 1: https://github.com/2nist/ableton-agent-toolkit/blob/HEAD/docs/m4l-scaffolding-risk.md
  // Live 11.3.43 doesn't (2027-01-01).
  function letSpeak(): void {
    outlet(2, 'nonstandardoutletcalls', 0)
    outlet(2, 'nonstandardoutletcalls', 1)
  }
  return {
    letSpeak,
    startFile: (file) => startFile(folder + file),
    emptyFile: (file) => emptyFile(folder + file),
    lookInFolder,
    open: () => {
      outlet(3, 'open')
      outlet(2, 'front')
    },
    load: () => {
      // Until the page is there, jweb is light gray: seen in Live 11.3.43 on 2027-01-01.
      outlet(2, 'covered', 1)
      const file = startFile(`${folder}panner-${name}.html`)
      for (const piece of page) file.add(inNumbers(piece))
      file.close()
      letSpeak()
      outlet(2, 'url', `file://${folder}panner-${name}.html`)
    },
    begin: (firstFile, answersBy, lastFile) => {
      outlet(2, 'covered', 0)
      outlet(2, 'begin', firstFile, answersBy, lastFile)
    },
    fileIs: (file, name) => { outlet(2, 'st_file', file, name) },
  }
}
