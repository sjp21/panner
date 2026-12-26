// The random tests try the same cases on every run, so a failure is never luck and can always be repeated.
import * as fc from 'fast-check'
import { vi } from 'vitest'

// Stryker runs the tests hundreds of times over slowed-down code. Fewer cases there makes it stricter, not looser.
const insideStryker = process.env['STRYKER_MUTATOR_WORKER'] !== undefined

// A test that is only slow must not fail there, or its break would count as caught. The usual limit is in vitest.config.mjs.
if (insideStryker) vi.setConfig({ testTimeout: 120_000 })

fc.configureGlobal({ seed: 20251226, numRuns: insideStryker ? 15 : 100 })
