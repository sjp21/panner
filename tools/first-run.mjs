import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { abstractions, addListener, tablesOfThisDevice } from './device/listener.mjs'
import { loadTypeScript } from './device/load.mjs'
import { pack } from './device/pack.mjs'
import { deviceAround, drawing } from './device/patch.mjs'
import { firstRunScript } from './first-run/rehearse.mjs'
import { judge } from './first-run/judge.mjs'
import { knownWave } from './first-run/known.mjs'

const [folder, name, scriptName, soundName] = ['reports/first-run', 'Panner first run.amxd', 'panner-first-run.js', 'known sounds.wav']

async function devicePatch() {
  const { tableSizes } = /** @type {typeof import('../src/live/listening/index')} */ (await loadTypeScript('src/live/listening/index.ts'))
  const patch = drawing()
  const js = patch.object(`js ${scriptName} ${tablesOfThisDevice}`, 1, [''], { saved_object_attributes: { filename: scriptName, parameter_enable: 0 } })
  const ready = patch.object('live.thisdevice', 1, ['bang', 'int', 'int'])
  const engine = patch.object('dspstate~', 1, ['int', 'float', 'int', 'int'])
  const rate = patch.object('prepend samplerate', 1, [''])
  patch.wire(ready, 0, js)
  patch.wire(ready, 0, engine)
  patch.wire(engine, 1, rate)
  patch.wire(rate, 0, js)
  patch.saveButton(js, 8)
  const show = patch.object('route show', 1, ['', ''])
  const set = patch.object('prepend set', 1, [''])
  patch.wire(js, 0, show)
  patch.wire(show, 0, set)
  patch.wire(set, 0, patch.text('Loading. If this does not change, the script did not start.', [8, 40, 400, 40]))
  addListener(patch, tableSizes)
  return patch
}
const asFile = (/** @type {object} */ patcher) => `${JSON.stringify({ patcher }, null, 1)}\n\0`

const [given] = process.argv.slice(2)
if (given) {
  const { passed, lines } = judge(await readFile(given, 'utf8'))
  console.log([...lines, passed ? 'PASSED' : 'FAILED'].join('\n'))
  process.exit(passed ? 0 : 1)
}

const code = await firstRunScript()
const parts = abstractions()
const { patcher } = deviceAround(await devicePatch(), 420, scriptName, parts.map((part) => part.name))
const files = [asFile(patcher), ...parts.map((part) => asFile(part.patch))]
const writers = /live\.(?:object|remote~|path|observer)/.exec(files.join())
if (writers) throw new Error(`The patch holds ${writers[0]}, which can change the user's set or is not needed.`)
await mkdir(folder, { recursive: true })
await writeFile(`${folder}/${soundName}`, knownWave())
await writeFile(`${folder}/${name}`, pack([
  { name, kind: 'JSON', data: files[0] ?? '' },
  ...parts.map((part, i) => /** @type {const} */ ({ name: part.name, kind: 'JSON', data: files[i + 1] ?? '' })),
  { name: scriptName, kind: 'TEXT', data: code },
]))
console.log(`Built ${folder}/${name}`)
