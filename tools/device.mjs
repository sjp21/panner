import { mkdir, writeFile } from 'node:fs/promises'
import { abstractions, addListener, addScript } from './device/listener.mjs'
import { loadTypeScript } from './device/load.mjs'
import { packDevice } from './device/pack.mjs'
import { addList, deviceAround, drawing } from './device/patch.mjs'
import { script } from './device/script.mjs'
import { tryOut } from './device/try.mjs'

const [folder, name, scriptName] = ['reports/device', 'Panner list.amxd', 'panner-list.js']

const code = await script()
await tryOut(code)
const { tableSizes, windows, waitsToWake } = /** @type {typeof import('../src/live/listening/index')} */ (await loadTypeScript('src/live/listening/index.ts'))
const [patch, parts] = [drawing(), abstractions(windows, waitsToWake)]
addList(patch, addScript(patch, scriptName))
addListener(patch, tableSizes)
const { patcher } = deviceAround(patch, 480, scriptName, parts.map((part) => part.name))

await mkdir(folder, { recursive: true })
await writeFile(`${folder}/${scriptName}`, code)
await writeFile(`${folder}/${name}`, packDevice(name, patcher, { name: scriptName, code }, parts))
console.log(`The script passed in a pretend Live. Built ${folder}/${name}`)
