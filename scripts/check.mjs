import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const root = process.cwd()
const bin = (name) => resolve(root, 'node_modules', '.bin', name)

function runCommand(cmd, args) {
  const result = spawnSync(cmd, args, {
    cwd: root,
    stdio: 'inherit',
  })
  return result.status === 0
}

const checks = [
  {
    name: 'types',
    run: () => {
      const configs = [
        'src/core/tsconfig.json',
        'src/view/tsconfig.json',
        'src/live/tsconfig.json',
        'tests/tsconfig.json',
      ]
      let allOk = true
      for (const config of configs) {
        const ok = runCommand(bin('tsc'), ['-p', config])
        if (!ok) allOk = false
      }
      return allOk
    },
    fix: 'Fix (types): Resolve the TypeScript errors in the reported folder without weakening tsconfig or adding casts/suppressions; keep DOM in src/view, Max/ES5 in src/live, and pure math in src/core.',
  },
  {
    name: 'lint',
    run: () => runCommand(bin('eslint'), ['--max-warnings=0', 'src', 'tests']),
    fix: 'Fix (lint): Follow each ESLint rule message above; never add eslint-disable, @ts-*, @public, any, or casts outside src/core/make.ts.',
  },
  {
    name: 'boundaries',
    run: () =>
      runCommand(bin('depcruise'), [
        'src',
        '--config',
        '.dependency-cruiser.cjs',
        '--output-type',
        'err-long',
      ]),
    fix: 'Fix (boundaries): Respect folder boundaries: only src/view may import values from src/core, and src/live may only import types from src/core with "import type".',
  },
  {
    name: 'unused code',
    run: () => runCommand(bin('knip'), []),
    fix: 'Fix (unused code): Delete the unused file, export, or dependency reported by knip (do not add @public to hide it).',
  },
  {
    name: 'tests',
    run: () => runCommand(bin('vitest'), ['run', '--reporter=verbose']),
    fix: 'Fix (tests): Fix the failing test or implementation; never weaken assertions or fake a passing test.',
  },
  {
    name: 'CLAUDE.md / AGENTS.md parity',
    run: () => {
      const claude = readFileSync(resolve(root, 'CLAUDE.md'))
      const agents = readFileSync(resolve(root, 'AGENTS.md'))
      if (!claude.equals(agents)) {
        console.error('CLAUDE.md and AGENTS.md differ.')
        return false
      }
      return true
    },
    fix: 'Fix (CLAUDE.md / AGENTS.md parity): CLAUDE.md and AGENTS.md must hold identical text; update both files together so they match byte-for-byte.',
  },
]

const failed = []

for (const check of checks) {
  console.log(`\n=== Checking ${check.name} ===`)
  const ok = check.run()
  if (!ok) {
    failed.push(check)
  }
}

if (failed.length > 0) {
  console.error('\n=== Summary of failures ===')
  for (const check of failed) {
    console.error(`- ${check.name}: ${check.fix}`)
  }
  process.exit(1)
}

console.log('\nAll checks passed.')
