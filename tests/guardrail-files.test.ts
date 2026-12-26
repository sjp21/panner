import { describe, expect, test } from 'vitest'
import { approvalsIn, guardrailsIn } from '../tools/guardrail-files.mjs'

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
    change('modified', 'src/core/types.ts'),
    change('added', 'src/core/make.ts'),
    change('modified', 'tests/known-answers.test.ts'),
    change('removed', 'tests/known-answers.test.ts'),
    change('modified', 'live-tests/pan-result.flac'),
    // Settings files that do not exist yet, and would take over from the ones that do.
    change('added', 'eslint.config.js'),
    change('added', '.npmrc'),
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
    change('added', 'live-tests/chorus-result.flac'),
    change('modified', 'studies/common.py'),
    change('modified', 'DESIGN.md'),
    change('renamed', 'src/core/mix.ts', 'src/core/heard.ts'),
  ])('$status $path $oldPath', (file) => {
    expect(guardrailsIn([file])).toEqual([])
  })
})

describe('a guardrail that waits for approval', () => {
  test.each([
    change('modified', 'GUARDRAILS.md'),
    change('modified', 'WALKTHROUGHS.md'),
    change('modified', 'eslint.config.mjs'),
    change('modified', 'tools/guardrail-files.mjs'),
    change('removed', '.github/workflows/guardrail-notice.yml'),
    change('modified', 'tests/known-answers.test.ts'),
    change('added', '.npmrc'),
    // Moving a check on top of guarded code.
    change('renamed', 'src/core/make.ts', 'tools/check.mjs'),
  ])('$status $path $oldPath', (file) => {
    expect(approvalsIn([change('modified', 'src/core/types.ts'), file])).toEqual([file])
  })
})

describe('a change that does not wait', () => {
  test.each([
    change('modified', 'src/core/types.ts'),
    change('added', 'src/core/make.ts'),
    change('modified', 'DESIGN.md'),
  ])('$status $path $oldPath', (file) => {
    expect(approvalsIn([file])).toEqual([])
  })
})
