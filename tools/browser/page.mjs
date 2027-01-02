// Turns the page into one file, the way Max will open it.
import { build } from 'esbuild'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { oldest } from './old-browsers.mjs'

/** The stand-in can already hover, click and choose, which the real page can't yet. So the walkthroughs are tested on it. */
export const page = 'browser/stand-in/main.ts'

/** The page that the device opens. browser/real-page.spec.ts tests it. */
const realPage = 'src/view/index.ts'

/** Where the page, the pictures and the results go. */
export const reports = 'reports/browser'

/** @returns {Promise<string>} the code of the page */
export async function codeOf(entry = page) {
  const { outputFiles: [file] } = await build({ entryPoints: [entry], bundle: true, write: false, format: 'iife', target: `chrome${oldest}`, logLevel: 'silent' })
  if (!file) throw new Error('The page has no code')
  return file.text
}

/** Playwright runs this once, before the tests. */
export default async function makePage() {
  // Nothing from an earlier run may be left, or an old page could pass for the new one.
  rmSync(reports, { recursive: true, force: true })
  mkdirSync(reports, { recursive: true })
  for (const [name, entry] of [['index', page], ['real', realPage]]) {
    const code = (await codeOf(entry)).replaceAll('</script', '<\\/script')
    writeFileSync(`${reports}/${name}.html`, `<!doctype html><meta charset="utf-8"><title>Panner</title><body><script>${code}</script></body>\n`)
  }
}
