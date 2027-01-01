import { inNumbers, type InNumbers } from './in-numbers'
import type { PictureWindow } from './picture'

const folder = '/tmp/'
const numbersAtOnce = 2000

export function startFile(path: string) {
  const file = new File(path, 'write', 'TEXT')
  if (!file.isopen) throw new Error(`Could not write ${path}`)
  file.byteorder = 'little'
  file.eof = 0
  file.position = 0
  let letters = 0
  return {
    add: (text: InNumbers) => {
      for (let i = 0; i < text.length; i += numbersAtOnce) file.writeint32(text.slice(i, i + numbersAtOnce))
      letters += 4 * text.length
    },
    close: () => {
      const written = file.eof
      file.close()
      if (written !== letters) throw new Error(`${path} holds ${written} of ${letters} letters`)
    },
  }
}

export function windowInMax(name: string, page: readonly string[]): PictureWindow {
  return {
    startFile: (file) => startFile(folder + file),
    open: () => { outlet(3, 'open') },
    load: () => {
      const file = startFile(`${folder}panner-${name}.html`)
      for (const piece of page) file.add(inNumbers(piece))
      file.close()
      // Without it, some versions of Max drop everything a page says: https://github.com/2nist/ableton-agent-toolkit/blob/HEAD/docs/m4l-scaffolding-risk.md
      outlet(2, 'nonstandardoutletcalls', 1)
      outlet(2, 'url', `file://${folder}panner-${name}.html`)
    },
    begin: (firstFile) => { outlet(2, 'st_begin', firstFile) },
    fileIs: (file, name) => { outlet(2, 'st_file', file, name) },
  }
}
