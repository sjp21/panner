// Fails the run when a test was skipped or was expected to fail, however that was written. Lint only sees the usual ways.

let chosenByName = false

/** @type {import('vitest/node').Reporter} */
export const noSkippedTests = {
  onInit(vitest) {
    // With `vitest run -t name` everything else is skipped on purpose. `npm run check` never does that.
    chosenByName = vitest.config.testNamePattern !== undefined
  },
  onTestRunEnd(files) {
    if (chosenByName) return
    for (const file of files) {
      for (const test of file.children.allTests()) {
        const { mode, fails } = test.options
        // no-code-in-todos.mjs makes sure that a todo has no code to run. It is counted in the output.
        if (mode === 'todo' || (test.result().state !== 'skipped' && fails !== true)) continue
        console.log(`Switched off: ${file.relativeModuleId} > ${test.fullName}\nA test that is switched off cannot fail. Fix the code, or delete the test if it is wrong.`)
        process.exitCode = 1
      }
    }
  },
}
