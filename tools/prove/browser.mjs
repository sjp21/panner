// Answers `playwright test` for a copy of the project with a mistake in it. Starting browsers takes seconds, so they only
// start when the mistake can change something: the code of the page, the code of the tests, or what the tests read.
import { build } from 'esbuild'
import { execFile } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { Script } from 'node:vm'
import { leftBehind, page } from '../browser/page.mjs'
import { limit } from './limit.mjs'

/** @typedef {import('./typed.mjs').Answer} Answer */

const command = 'playwright test --config playwright.config.mjs'

/**
 * Everything that runs, with the types gone, as one text for each file that starts something. What never runs is not in
 * it, but Playwright does read that, so this fails when it cannot be read.
 * @param {string} folder
 */
async function codeIn(folder) {
  const tests = readdirSync(join(folder, 'browser'), { recursive: true, encoding: 'utf8' }).filter((name) => /\.(?:spec|test)\.\w+$/.test(name)).map((name) => join('browser', name)).sort()
  /** @param {import('esbuild').BuildOptions} options */
  const made = async (options) => (await build({ absWorkingDir: folder, entryPoints: [page, ...tests], outdir: 'out', bundle: true, write: false, packages: 'external', logLevel: 'silent', ...options })).outputFiles ?? []
  const [outputFiles, whole] = await Promise.all([made({ format: 'esm' }), made({ format: 'cjs', treeShaking: false })])
  for (const { text } of whole) new Script(text)
  return JSON.stringify([leftBehind(folder), ...outputFiles.map(({ path, text }) => [path.slice(folder.length), text])])
}
const promises = (/** @type {string} */ folder) => readFileSync(join(folder, 'WALKTHROUGHS.md'), 'utf8')

/**
 * @param {string} base an untouched copy that has passed
 * @param {string} said what the real command said there
 */
export function knowBrowser(base, said) {
  const before = codeIn(base)
  // Each run starts several browsers.
  const oneAtATime = limit(1)
  /** @param {string} copy @returns {Promise<Answer>} */
  return async (copy) => {
    // Code that cannot be read is not the same either. The real command says what is wrong with it.
    const now = await codeIn(copy).catch(() => 'cannot be read')
    if (now === await before && promises(copy) === promises(base)) return { command, code: 0, output: said }
    return oneAtATime(() => new Promise((done) => {
      execFile(resolve('node_modules/.bin/playwright'), ['test', '--config', 'playwright.config.mjs'], { cwd: copy, env: { ...process.env, NO_COLOR: '1' }, maxBuffer: 1e8 }, (error, stdout, stderr) => {
        done({ command, code: error ? Number(error.code ?? 1) : 0, output: stdout + stderr })
      })
    }))
  }
}
