import { mkdir, readFile, rename } from 'node:fs/promises'

const info = 'CrashRecoveryInfo.cfg'
const leftByACrash = [info, 'Undo', 'BaseFiles']

/** Live 11.3 saves text as its length, then two bytes for each letter. @param {Buffer} saved */
function pathsIn(saved) {
  /** @type {string[]} */
  const paths = []
  for (let at = 4; at + 2 <= saved.length; at++) {
    const end = at + 2 * saved.readUInt32LE(at - 4)
    if (saved.readUInt16LE(at) === 0x2f && end > at && end <= saved.length) paths.push(saved.toString('utf16le', at, end))
  }
  return paths
}

/**
 * After a crash Live asks whether to recover the set, and waits for a click. This moves what it would recover into its own Crash folder, the way Live does, but only for a set of ours.
 * @param {string} preferences Live's own folder @param {string} ours where our sets are @param {string} now
 * @returns {Promise<'nothing there' | 'put away' | 'not ours'>}
 */
export async function putAwayRecovery(preferences, ours, now) {
  const saved = await readFile(`${preferences}/${info}`).catch(() => undefined)
  if (!saved) return 'nothing there'
  const sets = pathsIn(saved).filter((path) => path.endsWith('.als') && !path.startsWith(`${preferences}/`))
  if (sets.length === 0 || !sets.every((path) => path.startsWith(`${ours}/`))) return 'not ours'
  await mkdir(`${preferences}/Crash`, { recursive: true })
  for (const name of leftByACrash) await rename(`${preferences}/${name}`, `${preferences}/Crash/${now}_${name}`).catch(() => undefined)
  return 'put away'
}
