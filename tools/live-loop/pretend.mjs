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
