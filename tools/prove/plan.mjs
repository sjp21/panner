// Tells GitHub which comparisons to run: one line, `parts=[…]`, with what to give to `npm run prove` on each computer.
import { execFileSync } from 'node:child_process'
import { comparisonFor } from './when.mjs'

const computers = 8
// Without --no-renames a file that moved away would not be listed.
const files = execFileSync('git', ['diff', '--name-only', '--no-renames', 'origin/main...HEAD'], { encoding: 'utf8' }).split('\n').filter((file) => file !== '')
const parts = {
  all: Array.from({ length: computers }, (_, i) => `all --part ${i + 1}/${computers}`),
  new: ['new'],
  none: [],
}[comparisonFor(files)]
console.log(`parts=${JSON.stringify(parts)}`)
