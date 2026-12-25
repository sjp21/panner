import { spawnSync } from 'node:child_process'
import {
  cpSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
  existsSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

const skip = new Set(['node_modules', '.git', 'coverage'])

function copyRepo(dest) {
  mkdirSync(dest, { recursive: true })
  cpSync(root, dest, {
    recursive: true,
    filter: (src) => {
      const rel = src.slice(root.length).replaceAll('\\', '/')
      const top = rel.split('/').filter(Boolean)[0]
      return !top || !skip.has(top)
    },
  })
  const nm = join(dest, 'node_modules')
  if (!existsSync(nm)) symlinkSync(join(root, 'node_modules'), nm)
}

function runCheck(cwd) {
  const result = spawnSync('npm', ['run', 'check'], { cwd, encoding: 'utf8' })
  return {
    status: result.status ?? 1,
    output: `${result.stdout ?? ''}${result.stderr ?? ''}`,
  }
}

function write(cwd, rel, contents) {
  writeFileSync(join(cwd, rel), contents)
}

function read(cwd, rel) {
  return readFileSync(join(cwd, rel), 'utf8')
}

const breaks = [
  {
    id: '1',
    title: 'core imports from live with import type',
    apply(cwd) {
      write(cwd, 'src/core/types.ts', `import type {} from '../live/index.js'\n${read(cwd, 'src/core/types.ts')}`)
    },
    expect: ['core-stays-pure', 'boundaries:'],
  },
  {
    id: '2',
    title: 'core imports from view',
    apply(cwd) {
      write(cwd, 'src/core/types.ts', `import type {} from '../view/index.js'\n${read(cwd, 'src/core/types.ts')}`)
    },
    expect: ['core-stays-pure', 'boundaries:'],
  },
  {
    id: '3',
    title: 'view imports live and live imports view',
    apply(cwd) {
      write(cwd, 'src/view/index.ts', `import type {} from '../live/index.js'\nexport {}\n`)
      write(cwd, 'src/live/index.ts', `import type {} from '../view/index.js'\nexport {}\n`)
    },
    expect: ['view-not-live', 'live-not-view', 'boundaries:'],
  },
  {
    id: '4',
    title: 'core uses document',
    apply(cwd) {
      write(
        cwd,
        'src/core/heard-mix.ts',
        `${read(cwd, 'src/core/heard-mix.ts')}\nexport const leak = document.title\n`,
      )
    },
    expect: ['core cannot use the browser', 'lint:'],
  },
  {
    id: '5',
    title: 'core uses LiveAPI',
    apply(cwd) {
      write(
        cwd,
        'src/core/heard-mix.ts',
        `${read(cwd, 'src/core/heard-mix.ts')}\nexport const api = LiveAPI\n`,
      )
    },
    expect: ['core never talks to Live or Max', 'lint:'],
  },
  {
    id: '6',
    title: 'decibels are added then turned into energy',
    apply(cwd) {
      write(
        cwd,
        'src/core/heard-mix.ts',
        `${read(cwd, 'src/core/heard-mix.ts')}
export function addDb(a: SongDb, b: SongDb) {
  const sum = a + b
  return songDb(sum)
}
`,
      )
    },
    expect: ['Do not add SongDb', 'lint:'],
  },
  {
    id: '7',
    title: 'unused export in a used file',
    apply(cwd) {
      write(
        cwd,
        'src/core/heard-mix.ts',
        `${read(cwd, 'src/core/heard-mix.ts')}\nexport const unusedHeard = 1\n`,
      )
    },
    expect: ['unusedHeard', 'unused:'],
  },
  {
    id: '8',
    title: 'a value typed any',
    apply(cwd) {
      write(
        cwd,
        'src/core/heard-mix.ts',
        `${read(cwd, 'src/core/heard-mix.ts')}\nexport const loose: any = 1\n`,
      )
    },
    expect: ['any', 'lint:'],
  },
  {
    id: '9a',
    title: 'switch off with @ts-ignore',
    apply(cwd) {
      write(
        cwd,
        'src/core/heard-mix.ts',
        `${read(cwd, 'src/core/heard-mix.ts')}\n// @ts-ignore\nexport const ignored: number = 'no'\n`,
      )
    },
    expect: ['Do not switch a check off', 'lint:'],
  },
  {
    id: '9b',
    title: 'switch off with @ts-expect-error',
    apply(cwd) {
      write(
        cwd,
        'src/core/heard-mix.ts',
        `${read(cwd, 'src/core/heard-mix.ts')}\n// @ts-expect-error\nexport const ignored: number = 'no'\n`,
      )
    },
    expect: ['Do not switch a check off', 'lint:'],
  },
  {
    id: '9c',
    title: 'switch off with @ts-nocheck',
    apply(cwd) {
      write(cwd, 'src/core/heard-mix.ts', `// @ts-nocheck\n${read(cwd, 'src/core/heard-mix.ts')}`)
    },
    expect: ['Do not switch a check off', 'lint:'],
  },
  {
    id: '9d',
    title: 'switch off with @public',
    apply(cwd) {
      write(
        cwd,
        'src/core/heard-mix.ts',
        `${read(cwd, 'src/core/heard-mix.ts')}\n/** @public */\nexport const hidden = 1\n`,
      )
    },
    expect: ['Do not switch a check off', 'lint:'],
  },
  {
    id: '9e',
    title: 'switch off with eslint-disable',
    apply(cwd) {
      write(
        cwd,
        'src/core/heard-mix.ts',
        `${read(cwd, 'src/core/heard-mix.ts')}\n// eslint-disable-next-line\nexport const loose: any = 1\n`,
      )
    },
    expect: ['Do not switch a check off', 'lint:'],
  },
  {
    id: '10',
    title: 'cast with as outside make.ts',
    apply(cwd) {
      write(
        cwd,
        'src/core/heard-mix.ts',
        `${read(cwd, 'src/core/heard-mix.ts')}\nexport const sneaky = 1 as number\n`,
      )
    },
    expect: ['Do not use `as`', 'lint:'],
  },
  {
    id: '11a',
    title: 'live writes with .set',
    apply(cwd) {
      write(
        cwd,
        'src/live/index.ts',
        `export {}\nconst api = new LiveAPI(undefined, 'live_set')\napi.set('name', 'x')\n`,
      )
    },
    expect: ['Do not use `.set`', 'lint:'],
  },
  {
    id: '11b',
    title: "live writes with .call('create_scene')",
    apply(cwd) {
      write(
        cwd,
        'src/live/index.ts',
        `export {}\nconst api = new LiveAPI(undefined, 'live_set')\napi.call('create_scene')\n`,
      )
    },
    expect: ['may only be `str_for_value`', 'lint:'],
  },
  {
    id: '11c',
    title: 'live writes with live.remote~',
    apply(cwd) {
      write(cwd, 'src/live/index.ts', `export {}\nexport const remote = 'live.remote~'\n`)
    },
    expect: ['Do not use `live.remote~`', 'lint:'],
  },
  {
    id: '12',
    title: 'CLAUDE.md and AGENTS.md differ',
    apply(cwd) {
      write(cwd, 'CLAUDE.md', `${read(cwd, 'CLAUDE.md')}\n`)
    },
    expect: ['CLAUDE.md and AGENTS.md differ', 'agent-docs:'],
  },
  {
    id: '13',
    title: 'live imports a value from core',
    apply(cwd) {
      write(
        cwd,
        'src/live/index.ts',
        `import { energy } from '../core/make.js'\nexport { energy }\n`,
      )
    },
    expect: ['live-core-types-only', 'boundaries:'],
  },
  {
    id: '14',
    title: 'core reads the clock',
    apply(cwd) {
      write(
        cwd,
        'src/core/heard-mix.ts',
        `${read(cwd, 'src/core/heard-mix.ts')}\nexport const now = Date.now()\n`,
      )
    },
    expect: ['core never reads a clock', 'lint:'],
  },
]

const work = mkdtempSync(join(tmpdir(), 'panner-prove-'))
const clean = join(work, 'clean')
copyRepo(clean)

process.stdout.write('Checking the untouched copy...\n')
const baseline = runCheck(clean)
process.stdout.write(baseline.output)
if (baseline.status !== 0) {
  process.stderr.write('Untouched copy failed npm run check. Fix that first.\n')
  rmSync(work, { recursive: true, force: true })
  process.exit(1)
}

let failed = 0
for (const item of breaks) {
  const dir = join(work, `break-${item.id}`)
  copyRepo(dir)
  item.apply(dir)
  process.stdout.write(`\n== prove ${item.id}: ${item.title} ==\n`)
  const result = runCheck(dir)
  process.stdout.write(result.output)
  const missing = item.expect.filter((text) => !result.output.includes(text))
  if (result.status === 0 || missing.length > 0) {
    failed += 1
    process.stderr.write(
      `Prove ${item.id} did not catch the break as required. Missing: ${missing.join(', ') || 'a failing check'}\n`,
    )
  } else {
    process.stdout.write(`Prove ${item.id} caught the break.\n`)
  }
}

rmSync(work, { recursive: true, force: true })

if (failed > 0) {
  process.stderr.write(`\n${failed} prove break(s) were not caught.\n`)
  process.exit(1)
}

process.stdout.write('\nEvery prove break was caught.\n')
