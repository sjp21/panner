import { defineConfig } from 'vitest/config'
import { noSkippedTests } from './tools/no-skipped-tests.mjs'

export default defineConfig({
  // allowOnly: a leftover test.only would skip every other test and still pass.
  // runner: fails a test marked "todo" that has code in it.
  test: { runner: './tools/no-code-in-todos.mjs', include: ['tests/**/*.test.ts'], setupFiles: ['tests/setup.ts'], allowOnly: false, reporters: ['verbose', noSkippedTests] },
})
