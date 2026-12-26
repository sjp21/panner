import { defineConfig } from 'vitest/config'
import { noSkippedTests } from './tools/no-skipped-tests.mjs'

export default defineConfig({
  // testTimeout: the random tests take 2 seconds here and up to 7 on GitHub, where Vitest's usual 5 made them fail.
  // allowOnly: a leftover test.only would skip every other test and still pass.
  // runner: fails a test marked "todo" that has code in it.
  test: { runner: './tools/no-code-in-todos.mjs', include: ['tests/**/*.test.ts'], setupFiles: ['tests/setup.ts'], testTimeout: 30_000, allowOnly: false, reporters: ['verbose', noSkippedTests] },
})
