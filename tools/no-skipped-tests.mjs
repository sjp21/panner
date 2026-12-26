// Fails the run when a test was skipped or was expected to fail, however that was written. Lint only sees the usual ways.

/** @type {import('vitest/node').Reporter} */
export const noSkippedTests = {
  onTestRunEnd(files) {
    for (const file of files) {
      for (const test of file.children.allTests()) {
        const { mode, fails } = test.options
        // A todo has no code to run, and is counted in the output.
        if (mode === 'todo' || (test.result().state !== 'skipped' && fails !== true)) continue
        console.log(`Switched off: ${file.relativeModuleId} > ${test.fullName}\nA test that is switched off cannot fail. Fix the code, or delete the test if it is wrong.`)
        process.exitCode = 1
      }
    }
  },
}
