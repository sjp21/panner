// Builds the test device that shows what the tool sees in Live: reports/device/Panner list.amxd.
import { mkdir, writeFile } from 'node:fs/promises'
import { packDevice } from './device/pack.mjs'
import { patchFor } from './device/patch.mjs'
import { script } from './device/script.mjs'
import { tryOut } from './device/try.mjs'

const [folder, name, scriptName] = ['reports/device', 'Panner list.amxd', 'panner-list.js']

const code = await script()
await tryOut(code)
const { patcher } = patchFor(scriptName)

await mkdir(folder, { recursive: true })
await writeFile(`${folder}/${scriptName}`, code)
await writeFile(`${folder}/${name}`, packDevice(name, patcher, { name: scriptName, code }))
console.log(`The script passed in a pretend Live. Built ${folder}/${name}`)
