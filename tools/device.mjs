// Builds the test device that shows what the tool sees in Live: reports/device/Panner list.amxd.
import { mkdir, writeFile } from 'node:fs/promises'
import { pack } from './device/pack.mjs'
import { patchFor } from './device/patch.mjs'
import { script } from './device/script.mjs'
import { tryOut } from './device/try.mjs'

const [folder, name, scriptName] = ['reports/device', 'Panner list.amxd', 'panner-list.js']

const code = await script()
await tryOut(code)
const patch = `${JSON.stringify(patchFor(scriptName), null, 1)}\n\0`
// The script is checked by lint. These are the other ways to change a set.
const writers = /live\.(?:object|remote~|path|observer)/.exec(patch)
if (writers) throw new Error(`The patch holds ${writers[0]}, which can change the user's set or is not needed.`)

await mkdir(folder, { recursive: true })
await writeFile(`${folder}/${scriptName}`, code)
await writeFile(`${folder}/${name}`, pack([{ name, kind: 'JSON', data: patch }, { name: scriptName, kind: 'TEXT', data: code }]))
console.log(`The script passed in a pretend Live. Built ${folder}/${name}`)
