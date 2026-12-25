import { spawn } from 'node:child_process'
import {
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const repoRoot = process.cwd()
const CONCURRENCY = 4

const COPY_ITEMS = [
  'package.json',
  'package-lock.json',
  'eslint.config.mjs',
  'eslint-rules',
  '.dependency-cruiser.cjs',
  'knip.json',
  'scripts',
  'src',
  'tests',
  'CLAUDE.md',
  'AGENTS.md',
]

function makeTempCopy() {
  const dir = mkdtempSync(join(tmpdir(), 'panner-prove-'))
  for (const item of COPY_ITEMS) {
    cpSync(resolve(repoRoot, item), join(dir, item), { recursive: true })
  }
  symlinkSync(resolve(repoRoot, 'node_modules'), join(dir, 'node_modules'), 'dir')
  return dir
}

function runCheck(dir) {
  return new Promise((resolvePromise) => {
    const child = spawn(process.execPath, ['scripts/check.mjs'], {
      cwd: dir,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let output = ''
    child.stdout.on('data', (chunk) => {
      output += chunk.toString()
    })
    child.stderr.on('data', (chunk) => {
      output += chunk.toString()
    })
    child.on('close', (code) => {
      resolvePromise({ ok: code === 0, output })
    })
  })
}

async function withTemp(fn) {
  const dir = makeTempCopy()
  try {
    return await fn(dir)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

async function mapPool(items, concurrency, fn) {
  const results = new Array(items.length)
  let next = 0
  async function worker() {
    while (next < items.length) {
      const idx = next++
      results[idx] = await fn(items[idx], idx)
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(concurrency, items.length) }, () => worker()),
  )
  return results
}

function appendFile(dir, relPath, text) {
  const full = join(dir, relPath)
  const existing = readFileSync(full, 'utf8')
  writeFileSync(full, `${existing}\n${text}\n`)
}

function writeRel(dir, relPath, text) {
  writeFileSync(join(dir, relPath), text)
}

const breakCases = [
  {
    id: '1',
    name: 'core imports from live with import type',
    mutate(dir) {
      writeRel(dir, 'src/live/index.ts', 'export type LiveOnly = string\n')
      appendFile(
        dir,
        'src/core/types.ts',
        "import type { LiveOnly } from '../live/index'\nexport type BadCoreLive = LiveOnly",
      )
    },
    expectPatterns: [/core-no-live/, /Fix:/],
  },
  {
    id: '2',
    name: 'core imports from view',
    mutate(dir) {
      writeRel(dir, 'src/view/index.ts', 'export const viewValue = 1\n')
      appendFile(
        dir,
        'src/core/types.ts',
        "import { viewValue } from '../view/index'\nexport const badCoreView = viewValue",
      )
    },
    expectPatterns: [/core-no-view/, /Fix:/],
  },
  {
    id: '3a',
    name: 'view imports from live',
    mutate(dir) {
      writeRel(dir, 'src/live/index.ts', 'export const liveValue = 1\n')
      writeRel(
        dir,
        'src/view/index.ts',
        "import { liveValue } from '../live/index'\nexport const badViewLive = liveValue\n",
      )
    },
    expectPatterns: [/view-no-live/, /Fix:/],
  },
  {
    id: '3b',
    name: 'live imports from view',
    mutate(dir) {
      writeRel(dir, 'src/view/index.ts', 'export const viewValue = 1\n')
      writeRel(
        dir,
        'src/live/index.ts',
        "import { viewValue } from '../view/index'\nexport const badLiveView = viewValue\n",
      )
    },
    expectPatterns: [/live-no-view/, /Fix:/],
  },
  {
    id: '4',
    name: 'core uses document',
    mutate(dir) {
      appendFile(
        dir,
        'src/core/types.ts',
        'export function badDocument(): unknown {\n  return document\n}',
      )
    },
    expectPatterns: [
      /Cannot find name 'document'/,
      /panner\/no-forbidden-core-globals/,
      /Fix: move DOM\/canvas code into src\/view/,
    ],
  },
  {
    id: '5',
    name: 'core uses LiveAPI (without import)',
    mutate(dir) {
      appendFile(
        dir,
        'src/core/types.ts',
        "export function badLiveApi(): unknown {\n  return new LiveAPI('live_set')\n}",
      )
    },
    expectPatterns: [
      /Cannot find name 'LiveAPI'/,
      /panner\/no-forbidden-core-globals/,
      /Fix: keep all Live\/Max calls in src\/live/,
    ],
  },
  {
    id: '6a',
    name: 'SongDb decibels are added and turned into energy',
    mutate(dir) {
      appendFile(
        dir,
        'src/core/types.ts',
        'export function badAddDb(a: SongDb, b: SongDb): number {\n  return Math.pow(10, (a + b) / 10)\n}',
      )
    },
    expectPatterns: [
      /panner\/no-add-db-or-gain/,
      /Do not add 'SongDb' decibels with '\+'/,
      /Fix: convert decibels to linear Energy/,
    ],
  },
  {
    id: '6b',
    name: 'Lufs (+=) and Gain (+) are added',
    mutate(dir) {
      appendFile(
        dir,
        'src/core/types.ts',
        [
          'export function badAddLufs(a: Lufs, b: Lufs): number {',
          '  let total: number | Lufs = a',
          '  total += b',
          '  return total',
          '}',
          'export function badAddGain(a: Gain, b: Gain): number {',
          '  return a + b',
          '}',
        ].join('\n'),
      )
    },
    expectPatterns: [
      /Do not add 'Lufs' decibels with '\+='/,
      /Do not add 'Gain' with '\+'/,
      /panner\/no-add-db-or-gain/,
      /Fix:/,
    ],
  },
  {
    id: '7',
    name: 'unused export in a file that is used',
    mutate(dir) {
      writeRel(
        dir,
        'src/core/helper.ts',
        'export const usedExport = 1\nexport const unusedExport = 2\n',
      )
      writeRel(
        dir,
        'src/view/index.ts',
        "import { usedExport } from '../core/helper'\nexport const viewUsed = usedExport\n",
      )
    },
    expectPatterns: [/unusedExport/, /Fix \(unused code\):/],
  },
  {
    id: '8',
    name: 'value typed any',
    mutate(dir) {
      appendFile(
        dir,
        'src/core/types.ts',
        'export function badAny(x: any): unknown {\n  return x\n}',
      )
    },
    expectPatterns: [/@typescript-eslint\/no-explicit-any/, /Fix \(lint\):/],
  },
  {
    id: '9a',
    name: 'lint error switched off with eslint-disable-next-line',
    mutate(dir) {
      appendFile(
        dir,
        'src/core/types.ts',
        '// eslint-disable-next-line @typescript-eslint/no-explicit-any\nexport function badDisable(x: any): unknown {\n  return x\n}',
      )
    },
    expectPatterns: [
      /@typescript-eslint\/no-explicit-any/,
      /panner\/no-suppression-comments/,
      /Fix: resolve the underlying lint error/,
    ],
  },
  {
    id: '9b',
    name: 'type error switched off with @ts-ignore',
    mutate(dir) {
      appendFile(
        dir,
        'src/core/types.ts',
        "// @ts-ignore\nexport const badTsIgnore: number = 'oops'",
      )
    },
    expectPatterns: [/@typescript-eslint\/ban-ts-comment/, /Fix \(lint\):/],
  },
  {
    id: '9c',
    name: 'type error switched off with @ts-expect-error',
    mutate(dir) {
      appendFile(
        dir,
        'src/core/types.ts',
        "// @ts-expect-error\nexport const badTsExpect: number = 'oops'",
      )
    },
    expectPatterns: [/@typescript-eslint\/ban-ts-comment/, /Fix \(lint\):/],
  },
  {
    id: '9d',
    name: 'type checking switched off with @ts-nocheck',
    mutate(dir) {
      const existing = readFileSync(join(dir, 'src/core/types.ts'), 'utf8')
      writeRel(dir, 'src/core/types.ts', `// @ts-nocheck\n${existing}`)
    },
    expectPatterns: [/@typescript-eslint\/ban-ts-comment/, /Fix \(lint\):/],
  },
  {
    id: '9e',
    name: 'unused export silenced with @public',
    mutate(dir) {
      writeRel(
        dir,
        'src/core/helper.ts',
        'export const usedExport = 1\n/** @public */\nexport const hiddenUnused = 2\n',
      )
      writeRel(
        dir,
        'src/view/index.ts',
        "import { usedExport } from '../core/helper'\nexport const viewUsed = usedExport\n",
      )
    },
    expectPatterns: [
      /panner\/no-suppression-comments/,
      /@public/,
      /Fix: remove the '@public' tag/,
    ],
  },
  {
    id: '10a',
    name: 'as cast outside src/core/make.ts',
    mutate(dir) {
      appendFile(
        dir,
        'src/core/types.ts',
        'export function badAs(x: number): Energy {\n  return x as Energy\n}',
      )
    },
    expectPatterns: [
      /panner\/no-casts-outside-make/,
      /outside src\/core\/make\.ts/,
      /Fix:/,
    ],
  },
  {
    id: '10b',
    name: '<Type>value cast outside src/core/make.ts',
    mutate(dir) {
      appendFile(
        dir,
        'src/core/types.ts',
        'export function badAngle(x: number): Energy {\n  return <Energy>x\n}',
      )
    },
    expectPatterns: [/panner\/no-casts-outside-make/, /Fix:/],
  },
  {
    id: '10c',
    name: 'non-null assertion (!) outside src/core/make.ts',
    mutate(dir) {
      appendFile(
        dir,
        'src/core/types.ts',
        'export function badNonNull(x: number | undefined): number {\n  return x!\n}',
      )
    },
    expectPatterns: [/panner\/no-casts-outside-make/, /Fix:/],
  },
  {
    id: '10d',
    name: 'type predicate (x is Type) outside src/core/make.ts',
    mutate(dir) {
      appendFile(
        dir,
        'src/core/types.ts',
        "export function badPred(x: unknown): x is Energy {\n  return typeof x === 'number'\n}",
      )
    },
    expectPatterns: [/panner\/no-casts-outside-make/, /Fix:/],
  },
  {
    id: '11a',
    name: 'live writes to set with .set',
    mutate(dir) {
      writeRel(
        dir,
        'src/live/index.ts',
        "export function badSet(): void {\n  const api = new LiveAPI('live_set')\n  api.set('tempo', 120)\n}\n",
      )
    },
    expectPatterns: [/panner\/no-write-to-live/, /\.set/, /Fix:/],
  },
  {
    id: '11b',
    name: "live writes to set with .call('create_scene')",
    mutate(dir) {
      writeRel(
        dir,
        'src/live/index.ts',
        "export function badCall(): void {\n  const api = new LiveAPI('live_set')\n  api.call('create_scene', 0)\n}\n",
      )
    },
    expectPatterns: [/panner\/no-write-to-live/, /\.call/, /Fix:/],
  },
  {
    id: '11c',
    name: 'live references live.remote~',
    mutate(dir) {
      writeRel(dir, 'src/live/index.ts', "export const badRemote = 'live.remote~'\n")
    },
    expectPatterns: [/panner\/no-write-to-live/, /live\.remote~/, /Fix:/],
  },
  {
    id: '12',
    name: 'CLAUDE.md and AGENTS.md differ',
    mutate(dir) {
      appendFile(dir, 'CLAUDE.md', '<!-- intentional mismatch -->')
    },
    expectPatterns: [
      /CLAUDE\.md and AGENTS\.md differ/,
      /Fix \(CLAUDE\.md \/ AGENTS\.md parity\):/,
    ],
  },
  {
    id: '13',
    name: 'live imports a value (not only a type) from core',
    mutate(dir) {
      writeRel(dir, 'src/core/val.ts', 'export const coreVal = 42\n')
      writeRel(
        dir,
        'src/live/index.ts',
        "import { coreVal } from '../core/val'\nexport const liveVal = coreVal\n",
      )
    },
    expectPatterns: [/live-only-type-imports-from-core/, /Fix:/],
  },
  {
    id: '14a',
    name: 'core reads the clock (Date)',
    mutate(dir) {
      appendFile(
        dir,
        'src/core/types.ts',
        'export function badClock(): number {\n  return Date.now()\n}',
      )
    },
    expectPatterns: [
      /panner\/no-forbidden-core-globals/,
      /'Date'/,
      /Fix: pass time into core through a 'clock' message/,
    ],
  },
  {
    id: '14b',
    name: 'core uses performance and Math.random',
    mutate(dir) {
      appendFile(
        dir,
        'src/core/types.ts',
        'export function badEntropy(): number {\n  return Math.random() + performance.now()\n}',
      )
    },
    expectPatterns: [
      /panner\/no-forbidden-core-globals/,
      /'Math\.random'/,
      /'performance'/,
      /Fix:/,
    ],
  },
  {
    id: '15',
    name: 'live uses ES6+ API (Set) or browser DOM (document)',
    mutate(dir) {
      writeRel(
        dir,
        'src/live/index.ts',
        'export function badLiveEnv(): unknown {\n  return [new Set(), document]\n}\n',
      )
    },
    expectPatterns: [
      /Cannot find name 'Set'/,
      /Cannot find name 'document'/,
      /Fix \(types\):/,
    ],
  },
  {
    id: '16',
    name: 'view uses Max global LiveAPI',
    mutate(dir) {
      writeRel(
        dir,
        'src/view/index.ts',
        "export function badViewMax(): unknown {\n  return new LiveAPI('live_set')\n}\n",
      )
    },
    expectPatterns: [/Cannot find name 'LiveAPI'/, /Fix \(types\):/],
  },
]

const allowedCases = [
  {
    id: 'ok-1',
    name: 'live may import type from core and call str_for_value',
    mutate(dir) {
      writeRel(
        dir,
        'src/live/index.ts',
        [
          "import type { FromLive } from '../core/types'",
          'export type LiveMsg = FromLive',
          'export function readFaderText(value: number): void {',
          "  const api = new LiveAPI('live_set tracks 0 mixer_device volume')",
          "  api.call('str_for_value', value)",
          '}',
          '',
        ].join('\n'),
      )
    },
  },
  {
    id: 'ok-2',
    name: 'as const is allowed outside make.ts, and as is allowed inside src/core/make.ts',
    mutate(dir) {
      writeRel(
        dir,
        'src/core/make.ts',
        [
          "import type { Energy } from './types'",
          'export function energy(n: number): Energy {',
          '  return n as Energy',
          '}',
          '',
        ].join('\n'),
      )
      writeRel(
        dir,
        'src/view/index.ts',
        [
          "import { energy } from '../core/make'",
          "export const sample = { kind: 'ok' as const, value: energy(1) }",
          '',
        ].join('\n'),
      )
    },
  },
]

let failed = 0

console.log('=== Step 0: Untouched copy must pass ===')
const baseline = await withTemp((dir) => runCheck(dir))
if (!baseline.ok) {
  console.error('FAIL: Untouched copy failed npm run check!')
  console.error(baseline.output)
  process.exit(1)
}
console.log('PASS: Untouched copy passed npm run check.\n')

console.log('=== Step 1: Intentional breaks must fail with expected rule + fix message ===')
const breakResults = await mapPool(breakCases, CONCURRENCY, async (c) => {
  const res = await withTemp((dir) => {
    c.mutate(dir)
    return runCheck(dir)
  })
  return { c, res }
})

for (const { c, res } of breakResults) {
  const missing = c.expectPatterns.filter((p) => !p.test(res.output))
  if (res.ok || missing.length > 0) {
    failed++
    console.error(`FAIL [${c.id}] ${c.name}`)
    if (res.ok) {
      console.error('  Expected npm run check to FAIL, but it PASSED!')
    }
    if (missing.length > 0) {
      console.error(`  Missing expected patterns: ${missing.map(String).join(', ')}`)
    }
    console.error('  --- Output ---')
    console.error(res.output)
  } else {
    console.log(`PASS [${c.id}] ${c.name}`)
  }
}

console.log('\n=== Step 2: Allowed exceptions must still pass ===')
const allowedResults = await mapPool(allowedCases, CONCURRENCY, async (c) => {
  const res = await withTemp((dir) => {
    c.mutate(dir)
    return runCheck(dir)
  })
  return { c, res }
})

for (const { c, res } of allowedResults) {
  if (!res.ok) {
    failed++
    console.error(`FAIL [${c.id}] ${c.name}`)
    console.error('  Expected npm run check to PASS, but it FAILED!')
    console.error('  --- Output ---')
    console.error(res.output)
  } else {
    console.log(`PASS [${c.id}] ${c.name}`)
  }
}

if (failed > 0) {
  console.error(`\nProve failed: ${failed} case(s) did not behave as expected.`)
  process.exit(1)
}

console.log(
  `\nAll ${breakCases.length} guardrail breaks and ${allowedCases.length} allowed-exception checks proved.`,
)
