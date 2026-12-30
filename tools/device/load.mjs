import { build } from 'esbuild'

/**
 * @param {string} entry a TypeScript file
 * @returns {Promise<unknown>}
 */
export async function loadTypeScript(entry) {
  const { outputFiles: [file] } = await build({ entryPoints: [entry], bundle: true, write: false, format: 'esm', platform: 'node' })
  /** @type {unknown} */
  const loaded = await import(`data:text/javascript;base64,${Buffer.from(file?.contents ?? '').toString('base64')}`)
  return loaded
}
