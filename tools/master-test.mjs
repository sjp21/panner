import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { abstractions, addListener, addScript } from './device/listener.mjs'
import { loadTypeScript } from './device/load.mjs'
import { packDevice } from './device/pack.mjs'
import { deviceAround, drawing } from './device/patch.mjs'
import { masterTestScript, rehearse } from './master-test/rehearse.mjs'
import { judge } from './master-test/judge.mjs'
import { knownWave } from './master-test/known.mjs'

const [folder, name, scriptName, soundName] = ['reports/master-test', 'Panner Master test.amxd', 'panner-master-test.js', 'known sounds.wav']

const { tableSizes, inputs, windows } = /** @type {typeof import('../src/live/listening/index')} */ (await loadTypeScript('src/live/listening/index.ts'))

function devicePatch() {
  const patch = drawing()
  const js = addScript(patch, scriptName, 1)
  patch.setUpButton(js, 8)
  patch.saveButton(js, 118)
  const show = patch.object('route show', 1, ['', ''])
  const set = patch.object('prepend set', 1, [''])
  patch.wire(js, 0, show)
  patch.wire(show, 0, set)
  patch.wire(set, 0, patch.text('Loading. If this does not change, the script did not start.', [8, 40, 400, 40]))
  addListener(patch, tableSizes, inputs)
  return patch
}
const [given] = process.argv.slice(2)
if (given) {
  const { canHearTheMaster, lines } = judge(await readFile(given, 'utf8'))
  console.log([...lines, canHearTheMaster ? 'PASSED: the tool can hear the Master after its effects.' : 'FAILED'].join('\n'))
  process.exit(canHearTheMaster ? 0 : 1)
}

const code = await masterTestScript()
console.log(['A rehearsal outside Live:', ...await rehearse(code)].join('\n'))
const parts = abstractions(windows)
const { patcher } = deviceAround(devicePatch(), 420, scriptName, parts.map((part) => part.name))
await mkdir(folder, { recursive: true })
await writeFile(`${folder}/${soundName}`, knownWave())
await writeFile(`${folder}/${name}`, packDevice(name, patcher, { name: scriptName, code }, parts))
console.log(`Built ${folder}/${name}`)
