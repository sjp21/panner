import { readFileSync } from 'node:fs'
import { defineConfig } from 'vitest/config'
import { BaseSequencer } from 'vitest/node'
import { noSkippedTests } from './tools/no-skipped-tests.mjs'

/** @param {{ moduleId: string }} file */
const isRandom = ({ moduleId }) => readFileSync(moduleId, 'utf8').includes(`from 'fast-check'`)

/** Stryker stops at the first test that notices a break, so there the quick tests go first and the random ones last. */
class QuickestFirst extends BaseSequencer {
  /** @type {BaseSequencer['sort']} */
  async sort(files) {
    const sorted = await super.sort(files)
    return [...sorted.filter((file) => !isRandom(file)), ...sorted.filter(isRandom)]
  }
}
const insideStryker = process.env['STRYKER_MUTATOR_WORKER'] !== undefined

export default defineConfig({
  test: {
    // Fails a test marked "todo" that has code in it.
    runner: './tools/no-code-in-todos.mjs',
    include: ['tests/**/*.test.ts'], setupFiles: ['tests/setup.ts'], reporters: ['verbose', noSkippedTests],
    // The random tests take 2 seconds here and up to 7 on GitHub, where Vitest's usual 5 made them fail.
    testTimeout: 30_000,
    // A leftover test.only would skip every other test and still pass.
    allowOnly: false,
    ...(insideStryker ? { sequence: { sequencer: QuickestFirst } } : {}),
  },
})
