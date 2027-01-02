// Runs every check, even when one fails, and says how to fix each kind of failure.
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'

/** @typedef {{ ok: boolean, output: string }} Result */

// Without the tools every check fails, and the advice below would be about code that is fine.
if (!existsSync('node_modules')) {
  console.log("The project's tools are not installed. Run `npm ci`, then try again.")
  process.exit(1)
}

/**
 * @param {string} command
 * @returns {Promise<Result>}
 */
function run(command) {
  return new Promise((resolve) => {
    const child = spawn(command, { shell: true, env: { ...process.env, PATH: `node_modules/.bin:${process.env.PATH}` } })
    let output = ''
    // With an encoding set, a character that arrives in two pieces is put together again.
    for (const stream of [child.stdout, child.stderr]) stream.setEncoding('utf8').on('data', (chunk) => (output += String(chunk)))
    child.on('close', (code) => { resolve({ ok: code === 0, output }) })
  })
}

/** @returns {Promise<Result>} */
async function types() {
  const results = await Promise.all(
    ['src/core', 'src/live', 'src/view', 'tests', 'browser', '.'].map((folder) => run(`tsc -p ${folder}`)),
  )
  return { ok: results.every((result) => result.ok), output: results.map((result) => result.output).join('') }
}

/** @returns {Promise<Result>} */
async function sameRules() {
  const [claude, agents] = await Promise.all([readFile('CLAUDE.md', 'utf8'), readFile('AGENTS.md', 'utf8')])
  return claude === agents ? { ok: true, output: '' } : { ok: false, output: 'CLAUDE.md and AGENTS.md differ.\n' }
}

const tests = run('vitest run')
const device = run('node tools/device.mjs')
const parts = [
  { name: 'types', work: types(), fix: 'Make the code match the types. If a name is missing, the code is in the wrong folder: do not add types to a tsconfig.' },
  // With its name given, a settings file closer to the code cannot take over and switch the rules off.
  { name: 'lint', work: run('eslint . --config eslint.config.mjs --max-warnings 0'), fix: 'Follow the advice in each message above. Do not switch a rule off.' },
  { name: 'boundaries', work: run('depcruise src tests browser --config .dependency-cruiser.mjs --output-type err-long'), fix: 'Move the code to the folder that is allowed to use it. See "Boundaries" in CLAUDE.md.' },
  { name: 'unused code', work: run('knip'), fix: 'Delete what is listed, or use it. Do not add it to knip.json.' },
  { name: 'tests', work: tests, fix: 'Fix the code, not the expected answer. The answers come from WALKTHROUGHS.md.' },
  // After the other tests, because those have time limits and browsers keep a computer busy. It gets the two browsers first, if they are not here yet.
  { name: 'browser', work: tests.then(() => run('node tools/browser/old-browsers.mjs && playwright test --config playwright.config.mjs')), fix: 'Fix the page, not the test. The answers come from WALKTHROUGHS.md. The pictures are in reports/browser.' },
  { name: 'amount of work', work: run('node tools/work.mjs'), fix: 'Find what is worked out twice, or before anyone asks, and take it out. A new small function in a loop that runs for every spot counts too, because calling it is work. If the extra work is worth it, run `npm run work -- --save` and say so in the pull request.' },
  // After the device's own check, because both build it, and after the tests, because it keeps a computer busy.
  { name: 'picture over time', work: Promise.all([tests, device]).then(() => run('node tools/browser/old-browsers.mjs && node tools/over-time.mjs')), fix: 'Fix the code that draws or listens, not the right answers, the judge or the list of known faults in tools/over-time. Those wait for the approval of the user.' },
  { name: 'device', work: device, fix: 'Fix src/live or tools/device, not what tools/device/try.mjs expects. It runs the packed script the way Max would.' },
  { name: 'same rules', work: sameRules(), fix: 'Copy the newer of CLAUDE.md and AGENTS.md over the other.' },
]

const failed = []
for (const { name, work, fix } of parts) {
  const { ok, output } = await work
  console.log(`\n== ${name}: ${ok ? 'passed' : 'FAILED'}`)
  if (output.trim() !== '') console.log(output.trim())
  if (!ok) failed.push(`${name}: ${fix}`)
}

if (failed.length > 0) {
  console.log(`\nFAILED. How to fix:\n${failed.map((line) => `- ${line}`).join('\n')}`)
  process.exitCode = 1
} else {
  console.log('\nAll checks passed.')
}
