import { build } from 'esbuild'

const oldestInMax = 'chrome90'

/** @returns {Promise<string>} the window's page as one file, in plain letters only, because Max writes files that way */
export async function pageInOneFile() {
  const { outputFiles: [file] } = await build({ entryPoints: ['src/view/index.ts'], bundle: true, write: false, format: 'iife', target: oldestInMax, charset: 'ascii' })
  const page = `<!doctype html><meta charset="utf-8"><title>Panner</title><style>html{background:#03030b}</style><body><script>${(file?.text ?? '').replaceAll('</script', '<\\/script')}</script></body>\n`
  if (!file || /[^\x20-\x7e\n]/.test(page)) throw new Error('The page is empty, or holds a letter that is more than one byte.')
  return page
}
