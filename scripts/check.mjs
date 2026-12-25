import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

const steps = [
  {
    name: 'types',
    fix: 'Fix the type errors. Do not add browser or Max types to core, and do not switch errors off.',
    run: () => {
      const projects = ['src/core/tsconfig.json', 'src/live/tsconfig.json', 'src/view/tsconfig.json', 'tests/tsconfig.json']
      let failed = false
      let output = ''
      for (const project of projects) {
        const result = spawnSync('npx', ['tsc', '-p', project, '--pretty', 'false'], {
          cwd: root,
          encoding: 'utf8',
        })
        output += result.stdout + result.stderr
        if (result.status !== 0) failed = true
      }
      return { failed, output }
    },
  },
  {
    name: 'lint',
    fix: 'Fix the lint errors. Each message says how. Do not switch rules off, and do not leave warnings.',
    run: () => run('npx', ['eslint', '.', '--max-warnings', '0']),
  },
  {
    name: 'boundaries',
    fix: 'Keep imports on the allowed paths: view may import core; live may import only types from core.',
    run: () =>
      run('npx', [
        'depcruise',
        '--config',
        '.dependency-cruiser.cjs',
        '--output-type',
        'err-long',
        'src',
      ]),
  },
  {
    name: 'unused',
    fix: 'Remove unused files and exports, or use them. Do not hide them with @public.',
    run: () => run('npx', ['knip', '--no-config-hints']),
  },
  {
    name: 'tests',
    fix: 'Fix the failing tests. Known-answer tests stay as test.todo until that math exists.',
    run: () => run('npx', ['vitest', 'run', '--reporter=verbose']),
  },
  {
    name: 'agent-docs',
    fix: 'Make CLAUDE.md and AGENTS.md the same text. Change both together.',
    run: () => {
      const agents = readFileSync(join(root, 'AGENTS.md'), 'utf8')
      const claude = readFileSync(join(root, 'CLAUDE.md'), 'utf8')
      if (agents === claude) return { failed: false, output: 'CLAUDE.md and AGENTS.md match.\n' }
      return { failed: true, output: 'CLAUDE.md and AGENTS.md differ.\n' }
    },
  },
]

/**
 * @param {string} command
 * @param {string[]} args
 */
function run(command, args) {
  const result = spawnSync(command, args, { cwd: root, encoding: 'utf8' })
  return {
    failed: result.status !== 0,
    output: `${result.stdout ?? ''}${result.stderr ?? ''}`,
  }
}

const failures = []
for (const step of steps) {
  process.stdout.write(`\n== ${step.name} ==\n`)
  const { failed, output } = step.run()
  process.stdout.write(output)
  if (failed) failures.push(step)
}

if (failures.length > 0) {
  process.stdout.write('\n== how to fix ==\n')
  for (const step of failures) {
    process.stdout.write(`${step.name}: ${step.fix}\n`)
  }
  process.exit(1)
}

process.stdout.write('\nAll checks passed.\n')
