import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { abstractions, addListener, tablesOfThisDevice } from './device/listener.mjs'
import { loadTypeScript } from './device/load.mjs'
import { packDevice } from './device/pack.mjs'
import { deviceAround, drawing } from './device/patch.mjs'
import { firstRunScript } from './first-run/rehearse.mjs'
import { judge } from './first-run/judge.mjs'
import { knownWave } from './first-run/known.mjs'

const [folder, name, scriptName, soundName] = ['reports/first-run', 'Panner first run.amxd', 'panner-first-run.js', 'known sounds.wav']

async function devicePatch() {
  const { tableSizes, inputs } = /** @type {typeof import('../src/live/listening/index')} */ (await loadTypeScript('src/live/listening/index.ts'))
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
  const { host, outletsOfPlugsync, sound, out } = addListener(patch, tableSizes, inputs)
  for (const side of [0, 1]) patch.wire(sound, side, out, side)
  for (const [outlet, call] of /** @type {const} */ ([[outletsOfPlugsync.isPlaying, 'hostplaying'], [outletsOfPlugsync.beats, 'hostbeats']])) {
    const [slowly, tell] = [patch.object('speedlim 200', 2, ['']), patch.object(`prepend ${call}`, 1, [''])]
    patch.wire(host, outlet, slowly)
    patch.wire(slowly, 0, tell)
    patch.wire(tell, 0, js)
  }
  return patch
}
const [given] = process.argv.slice(2)
if (given) {
  const { passed, lines } = judge(await readFile(given, 'utf8'))
  console.log([...lines, passed ? 'PASSED' : 'FAILED'].join('\n'))
  process.exit(passed ? 0 : 1)
}

const code = await firstRunScript()
const parts = abstractions()
const { patcher } = deviceAround(await devicePatch(), 420, scriptName, parts.map((part) => part.name))
await mkdir(folder, { recursive: true })
await writeFile(`${folder}/${soundName}`, knownWave())
await writeFile(`${folder}/${name}`, packDevice(name, patcher, { name: scriptName, code }, parts))
console.log(`Built ${folder}/${name}`)
