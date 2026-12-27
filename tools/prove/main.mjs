// The breaks that main has already.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { onTop } from './breaks.mjs'

/** @typedef {{ name: string, add: Record<string, string> }} Item */

/** Everything about a break, to see whether it changed. @param {Item} item @param {Record<string, unknown>} [top] */
export const asText = (item, top = onTop) => JSON.stringify([item, top[item.name] ?? null])

/** @returns {Promise<ReadonlySet<unknown>>} */
export async function breaksInMain() {
  const folder = mkdtempSync(join(tmpdir(), 'panner-main-'))
  try {
    const file = join(folder, 'breaks.mjs')
    writeFileSync(file, execFileSync('git', ['show', 'origin/main:tools/prove/breaks.mjs']))
    /** @type {unknown} */
    const loaded = await import(pathToFileURL(file).href)
    const main = /** @type {{ breaks: Item[], tricks: Item[], onTop: Record<string, unknown> }} */ (loaded)
    return new Set([...main.breaks, ...main.tricks].map((item) => asText(item, main.onTop)))
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
}
