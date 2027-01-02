import { describe, expect, test } from 'vitest'
import { answersIn, changesDrawing, guardrailsIn } from '../tools/guardrail-files.mjs'

const change = (status: string, path: string, oldPath = '') => ({ status, path, oldPath, version: '' })

describe('a change that needs a notice', () => {
  test.each([
    change('modified', 'tools/guardrail-files.mjs'),
    change('modified', 'tools/check.mjs'),
    change('removed', '.github/workflows/guardrail-notice.yml'),
    change('modified', '.github/workflows/check.yml'),
    change('modified', '.githooks/pre-push'),
    change('modified', 'eslint.config.mjs'),
    change('modified', '.dependency-cruiser.mjs'),
    change('modified', 'knip.json'),
    change('modified', 'vitest.config.mjs'),
    change('modified', 'tsconfig.base.json'),
    change('modified', 'src/core/tsconfig.json'),
    change('modified', 'package.json'),
    change('modified', 'package-lock.json'),
    change('modified', 'CLAUDE.md'),
    change('modified', 'AGENTS.md'),
    change('modified', 'GUARDRAILS.md'),
    change('modified', 'INVARIANTS.md'),
    change('modified', 'WALKTHROUGHS.md'),
    change('modified', 'src/core/index.ts'),
    change('added', 'src/core/units/index.ts'),
    change('modified', 'src/core/shapes/index.ts'),
    change('removed', 'src/core/memory/bars.ts'),
    change('modified', 'src/core/picture/types.ts'),
    change('modified', 'src/core/mixer/types.ts'),
    change('modified', 'src/core/memory/types.ts'),
    change('modified', 'src/core/doorman/types.ts'),
    change('added', 'src/core/a-new-part/types.ts'),
    change('renamed', 'src/core/mixer/sound-types.ts', 'src/core/mixer/types.ts'),
    change('modified', 'src/core/picture/spot.ts'),
    change('modified', 'tests/known-answers.test.ts'),
    change('removed', 'tests/known-answers.test.ts'),
    change('modified', 'live-tests/pan-result.flac'),
    // Settings files that do not exist yet, and would take over from the ones that do.
    change('added', 'eslint.config.js'),
    change('added', '.npmrc'),
    // The same, only for the files in one folder.
    change('added', 'src/live/eslint.config.ts'),
    change('added', 'src/eslint.config.ts'),
    change('added', 'src/view/vite.config.tsx'),
    change('added', 'tests/eslint.config.ts'),
    change('added', 'tests/deeper/vitest.config.ts'),
    // ESLint never looks in a folder with this name.
    change('added', 'src/live/node_modules/typescript/index.ts'),
    change('added', 'tests/node_modules/typescript/index.ts'),
    change('modified', 'src/core/eslint.config.ts'),
    change('removed', 'src/view/deeper/vitest.config.ts'),
    change('renamed', 'src/live/eslint.config.ts', 'src/live/settings.ts'),
    // Moving a guardrail somewhere ordinary.
    change('renamed', 'studies/check.mjs', 'tools/check.mjs'),
    change('renamed', 'src/view/old.ts', 'tests/known-answers.test.ts'),
  ])('$status $path $oldPath', (file) => {
    expect(guardrailsIn([change('modified', 'README.md'), file])).toEqual([file])
  })
})

describe('an ordinary change', () => {
  test.each([
    change('added', 'src/core/heard.ts'),
    change('modified', 'src/view/index.ts'),
    change('removed', 'src/live/index.ts'),
    change('added', 'tests/heard.test.ts'),
    change('added', 'src/view/config.ts'),
    change('added', 'tests/config.test.ts'),
    change('added', 'live-tests/chorus-result.flac'),
    change('modified', 'studies/common.py'),
    change('modified', 'DESIGN.md'),
    change('renamed', 'src/core/mix.ts', 'src/core/heard.ts'),
  ])('$status $path $oldPath', (file) => {
    expect(guardrailsIn([file])).toEqual([])
  })
})

describe('the picture test', () => {
  test.each([
    change('modified', 'tools/over-time/right/short.answers.gz'),
    change('added', 'tools/over-time/right/long.json'),
    change('removed', 'tools/over-time/judge.mjs'),
    change('renamed', 'tools/other.mjs', 'tools/over-time/reader.mjs'),
    change('modified', 'tools/over-time/right/jump.wav.gz'),
    change('modified', 'tools/over-time/known-faults.json'),
    change('modified', 'tools/over-time.mjs'),
  ])('its answers and its judge wait for the owner: $status $path', (file) => {
    expect(answersIn([file])).toEqual([file])
  })

  test('how the clip is played does not', () => {
    expect(answersIn([change('modified', 'tools/over-time/live.mjs'), change('modified', 'src/view/land.ts')])).toEqual([])
  })

  test('a change to the page changes the drawing, one to the math or the tools does not', () => {
    expect(changesDrawing([change('modified', 'src/view/land.ts')])).toBe(true)
    expect(changesDrawing([change('renamed', 'src/core/land.ts', 'src/view/land.ts')])).toBe(true)
    expect(changesDrawing([change('modified', 'src/core/index.ts'), change('modified', 'tools/check.mjs')])).toBe(false)
  })
})
