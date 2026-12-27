// Loaded into every process of a test run by tests.mjs. Notes each file of the project that a test reads by itself, so
// not by importing it. Whether a mistake can change what a test does depends on those too.
import fs from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const notes = process.env['PROVE_READS'] ?? ''
/** @type {Set<string>} */
const noted = new Set()
let busy = false
/** @param {unknown} given */
function note(given) {
  if (busy || (typeof given !== 'string' && !(given instanceof URL))) return
  busy = true
  try {
    const asked = resolve(given instanceof URL ? fileURLToPath(given) : given)
    // Whether something is there can matter too.
    const path = fs.existsSync(asked) ? fs.realpathSync(asked) : asked
    if (!noted.has(path) && !path.includes('/node_modules/')) fs.appendFileSync(notes, `${process.pid} ${path}\n`)
    noted.add(path)
  } finally {
    busy = false
  }
}

/** @param {object} place @param {readonly string[]} names */
function listen(place, names) {
  for (const name of names) {
    /** @type {unknown} */
    const real = Reflect.get(place, name)
    if (typeof real !== 'function') throw new Error(`There is no fs.${name}`)
    Reflect.set(place, name, Object.assign(/** @this {unknown} @param {unknown[]} given */ function (...given) {
      note(given[0])
      /** @type {unknown} */
      const answer = Reflect.apply(real, this, given)
      return answer
    }, real))
  }
}
listen(fs, ['readFile', 'readFileSync', 'open', 'openSync', 'createReadStream', 'readdir', 'readdirSync', 'opendir', 'opendirSync', 'existsSync', 'stat', 'statSync', 'lstat', 'lstatSync', 'access', 'accessSync', 'cp', 'cpSync', 'copyFile', 'copyFileSync', 'glob', 'globSync'])
listen(fs.promises, ['readFile', 'open', 'readdir', 'opendir', 'stat', 'lstat', 'access', 'cp', 'copyFile', 'glob'])
syncBuiltinESMExports()
