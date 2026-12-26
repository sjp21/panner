import { defineConfig } from 'vitest/config'
import { noSkippedTests } from './tools/no-skipped-tests.mjs'

export default defineConfig({
  // allowOnly: a leftover test.only would skip every other test and still pass.
  test: { include: ['tests/**/*.test.ts'], setupFiles: ['tests/setup.ts'], allowOnly: false, reporters: ['verbose', noSkippedTests] },
})
