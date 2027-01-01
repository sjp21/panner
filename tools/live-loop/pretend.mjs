import { mkdir, mkdtemp, readdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { runInNewContext } from 'node:vm'

/**
 * Runs the script the way Max would, when Live says twice that the device is there, and returns what it wrote.
 * @param {string} script @param {number} tracks
 */
export function whatItWrites(script, tracks) {
  /** @type {string[]} */
  const written = []
  class LiveAPI {
    /** @param {unknown} _ @param {string} path */
    constructor(_, path) { this.path = path }
    /** @param {string} what */
    getcount(what) { return this.path === 'live_set' && what === 'tracks' ? tracks : 0 }
  }
  class File {
    /** @param {string} path */
    constructor(path) { this.path = path }
    /** @param {string} text */
    writestring(text) { written.push(`${this.path}: ${text}`) }
    close() {}
  }
  runInNewContext(`${script}\nbang(); bang()`, { LiveAPI, File })
  return written
}

/** @param {string} words */
function asLiveSavesText(words) {
  const length = Buffer.alloc(4)
  length.writeUInt32LE(words.length)
  return Buffer.concat([length, Buffer.from(words, 'utf16le')])
}

/** A folder like Live's own after a crash with these sets open. @param {string[]} sets */
export async function afterACrashWith(...sets) {
  const preferences = await mkdtemp(join(tmpdir(), 'live-'))
  await mkdir(`${preferences}/Undo`)
  await mkdir(`${preferences}/BaseFiles`)
  const betweenTexts = Buffer.from([0, 7, 0])
  const numberOne = Buffer.from([0, 0, 0, 0, 1, 0, 0, 0])
  const copy = `BaseFiles/${basename(sets[0] ?? 'a.als')}`
  const texts = ['CrashRecoveryInfo', ...sets].flatMap((text) => [betweenTexts, asLiveSavesText(text)])
  const ofTheCopy = [numberOne, asLiveSavesText(copy), asLiveSavesText(`${preferences}/${copy}`)]
  await writeFile(`${preferences}/CrashRecoveryInfo.cfg`, Buffer.concat([...texts, ...ofTheCopy]))
  return { preferences, holds: async (folder = '') => (await readdir(join(preferences, folder))).sort() }
}
