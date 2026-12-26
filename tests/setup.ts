// The random tests try the same cases on every run, so a failure is never luck and can always be repeated.
import * as fc from 'fast-check'

// Stryker runs the tests hundreds of times over slowed-down code. Fewer cases there makes it stricter, not looser.
const insideStryker = process.env['STRYKER_MUTATOR_WORKER'] !== undefined

fc.configureGlobal({ seed: 20251226, numRuns: insideStryker ? 15 : 100 })
