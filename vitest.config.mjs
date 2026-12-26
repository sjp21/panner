import { defineConfig } from 'vitest/config'
import { noSkippedTests } from './tools/no-skipped-tests.mjs'

export default defineConfig({
  test: {
    // Fails a test marked "todo" that has code in it.
    runner: './tools/no-code-in-todos.mjs',
    include: ['tests/**/*.test.ts'], setupFiles: ['tests/setup.ts'], reporters: ['verbose', noSkippedTests],
    // The random tests take 2 seconds here and up to 7 on GitHub, where Vitest's usual 5 made them fail.
    testTimeout: 30_000,
    // A leftover test.only would skip every other test and still pass.
    allowOnly: false,
  },
})
