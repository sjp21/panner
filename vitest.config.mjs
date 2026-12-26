import { defineConfig } from 'vitest/config'

export default defineConfig({
  // allowOnly: a leftover test.only would skip every other test and still pass.
  test: { include: ['tests/**/*.test.ts'], setupFiles: ['tests/setup.ts'], allowOnly: false },
})
