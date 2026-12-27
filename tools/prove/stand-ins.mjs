// Lets the real `npm run check` run in a copy without starting its tools. Each tool has a stand-in there, which gives
// the answer that the loaded tool worked out for that copy. A command without an answer fails, so nothing is skipped.
import { mkdirSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

/** @typedef {import('./typed.mjs').Answer} Answer */

/** Gives the answer that was worked out for the folder it runs in. */
export const standIn = `#!/bin/sh
command="\${0##*/}\${*:+ $*}"
answer="$PWD.answers/$command"
if [ ! -f "$answer/code" ]; then
  echo "tools/prove has no answer for: $command"
  exit 99
fi
read -r code < "$answer/code"
if [ -s "$answer/output" ]; then cat "$answer/output"; fi
exit "$code"
`

/** Makes a node_modules with the real packages, and with some commands of its own. @param {string} folder @param {Record<string, string>} commands the script of each */
export function makeModules(folder, commands) {
  mkdirSync(join(folder, '.bin'), { recursive: true })
  for (const name of readdirSync('node_modules')) if (name !== '.bin') symlinkSync(resolve('node_modules', name), join(folder, name))
  for (const [name, text] of Object.entries(commands)) writeFileSync(join(folder, '.bin', name), text, { mode: 0o755 })
}

/** @param {string} copy @param {readonly Answer[]} answers */
export function giveAnswers(copy, answers) {
  for (const { command, code, output } of answers) {
    const place = join(`${copy}.answers`, command)
    mkdirSync(place, { recursive: true })
    writeFileSync(join(place, 'output'), output)
    writeFileSync(join(place, 'code'), `${code}\n`)
  }
}
