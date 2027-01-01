import type { PictureWindow } from './picture'

const folder = '/tmp/'

function startFile(name: string) {
  const file = new File(folder + name, 'write', 'TEXT')
  if (!file.isopen) throw new Error(`Could not write ${folder}${name}`)
  file.eof = 0
  file.position = 0
  let letters = 0
  return {
    add: (text: string) => {
      file.writestring(text)
      letters += text.length
    },
    close: () => {
      const written = file.eof
      file.close()
      if (written !== letters) throw new Error(`${name} holds ${written} of ${letters} letters`)
    },
  }
}

export function windowInMax(name: string, page: readonly string[]): PictureWindow {
  return {
    startFile,
    open: () => { outlet(3, 'open') },
    load: () => {
      const file = startFile(`panner-${name}.html`)
      page.forEach(file.add)
      file.close()
      // Without it, some versions of Max drop everything a page says: https://github.com/2nist/ableton-agent-toolkit/blob/HEAD/docs/m4l-scaffolding-risk.md
      outlet(2, 'nonstandardoutletcalls', 1)
      outlet(2, 'url', `file://${folder}panner-${name}.html`)
    },
    begin: (firstFile) => { outlet(2, 'st_begin', firstFile) },
    fileIs: (file, name) => { outlet(2, 'st_file', file, name) },
  }
}
