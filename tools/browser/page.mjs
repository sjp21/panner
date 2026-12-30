// Turns the page into one file, the way Max will open it.
import { build } from 'esbuild'
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { oldest } from './old-browsers.mjs'

/** The page that the tests open. The first real page takes the place of the stand-in here, and has to pass the same tests. */
export const page = 'browser/stand-in/main.ts'

/** Whether src/view draws something while the tests still open the stand-in, so that nothing tests the real page. */
export const leftBehind = (folder = '.') => page.startsWith('browser/stand-in/')
  && readdirSync(join(folder, 'src/view'), { recursive: true, encoding: 'utf8' }).some((name) => /\.\w*tsx?$/.test(name) && /\b(?:getContext|createElement\w*|innerHTML|append|appendChild|replaceChildren)\b/.test(readFileSync(join(folder, 'src/view', name), 'utf8')))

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
  if (leftBehind()) throw new Error('src/view draws a page, but the browser tests still open the stand-in. Name the real page in tools/browser/page.mjs, and delete browser/stand-in.')
  // Nothing from an earlier run may be left, or an old page could pass for the new one.
  rmSync(reports, { recursive: true, force: true })
  mkdirSync(reports, { recursive: true })
  const code = (await codeOf()).replaceAll('</script', '<\\/script')
  writeFileSync(`${reports}/index.html`, `<!doctype html><meta charset="utf-8"><title>Panner</title><body><script>${code}</script></body>\n`)
}
