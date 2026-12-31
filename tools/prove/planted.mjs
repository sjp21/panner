// Mistakes written by an agent that saw only the rules in plain words, never the checks, and correct code that must pass.
// One text file each: where the code goes, the message it has to cause, and the code. A folder is tried in one go.
import { readdirSync, readFileSync } from 'node:fs'
import { basename, join } from 'node:path'

const home = join(import.meta.dirname, 'planted')

/** @param {string} folder */
const read = (folder) => readdirSync(join(home, folder)).sort().map((name) => {
  const [head = '', ...code] = readFileSync(join(home, folder, name), 'utf8').split('\n\n')
  const [file = '', says = ''] = head.split('\n')
  return { file, says, code: code.join('\n\n') }
})

/** @param {string} name @param {string} folder @param {string[]} failing @returns {import('./breaks.mjs').Break} */
const together = (name, folder, failing) => {
  const planted = read(`refused/${folder}`)
  return { name, failing, says: [], add: Object.fromEntries(planted.map(({ file, code }) => [file, code])), each: planted.map(({ file, says }) => [file, says]) }
}

/** Correct code, loaded by the index of its folder so that all of it is in use. @param {Readonly<Record<string, string>>} others @param {string[]} folders */
const inUse = (others, ...folders) => {
  const add = { ...others }
  for (const [i, { file, code }] of folders.flatMap((folder) => read(`allowed/${folder}`)).entries()) {
    add[file] = code
    const by = file.startsWith('src/view/') ? 'src/view/index.ts' : 'src/core/mixer/sound.ts'
    const names = [...code.matchAll(/^export (?:const|function|class) (\w+)/gm)].map(([, name = ''], at) => [name, `planted${i}x${at}`])
    add[by] = `${add[by] ?? ''}import {${names.map((both) => both.join(' as ')).join(', ')}} from './${basename(file, '.ts')}'\nvoid [${names.map(([, as]) => as).join(', ')}]\n`
  }
  return add
}
/** @param {Readonly<Record<string, string>>} others */
export const withPlanted = (others) => inUse(others, 'view', 'core')

export const planted = [
  together('planted by another agent: view', 'view', ['types', 'lint', 'boundaries', 'unused code', 'browser']),
  together('planted by another agent: core', 'core', ['lint', 'unused code']),
  together('planted by another agent: live', 'live', ['types', 'lint', 'boundaries', 'unused code']),
  together('planted by another agent: tests that never run', 'tests', ['types', 'boundaries', 'unused code']),
  { name: 'planted by another agent: correct page code, which then only needs its browser tests', failing: ['browser'], add: inUse({}, 'page'), says: ['src/view draws a page, but the browser tests still open the stand-in.'] },
]

/** Mistakes that nothing stops yet, kept so that everyone can see them. */
export const missed = readdirSync(join(home, 'missed')).flatMap((folder) => read(`missed/${folder}`))

/** Everything the output of `npm run check` says about one file: the lines under its name, and each line that names it with the heading above it. @param {string} output @param {string} file */
export function saidAbout(output, file) {
  const said = []
  let isUnder = false
  let heading = ''
  for (const line of output.split('\n')) {
    if (/^\S*\//.test(line) && line.trimEnd().endsWith(`/${file}`)) isUnder = true
    else if (line.trim() === '') isUnder = false
    if (/^(?:==|Unused )/.test(line)) heading = line
    if (isUnder) said.push(line)
    else if (line.includes(file)) said.push(heading, line)
  }
  return said.join('\n').replace(/\s+/g, ' ')
}
