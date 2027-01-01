import { defineConfig } from 'vitest/config'
import { noSkippedTests } from './tools/no-skipped-tests.mjs'

export default defineConfig({
  test: {
    // Fails a test marked "todo" that has code in it.
    runner: './tools/no-code-in-todos.mjs',
    include: ['tests/**/*.test.ts'], setupFiles: ['tests/setup.ts'], reporters: ['verbose', noSkippedTests],
    // The slowest random test takes 12 seconds alone, and up to 39 at night, when `npm run prove` keeps the computer busy.
    // There a test that is only slow must not fail, or a planted mistake would count as caught.
    testTimeout: 90_000,
    // A leftover test.only would skip every other test and still pass.
    allowOnly: false,
  },
})
