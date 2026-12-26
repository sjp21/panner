// Fails the run when a test marked "todo" has code in it, however that was written. Vitest never runs that code,
// and counts the test as waiting. A todo with only a name is a test nobody has written yet, which is fine.
import { TestRunner } from 'vitest'

/** @param {import('vitest').RunnerTask} task */
function refuseCode(task) {
  if (task.type === 'suite') task.tasks.forEach(refuseCode)
  else if (task.mode === 'todo' && TestRunner.getTestFn(task)) {
    throw new Error(`"${task.fullName}": This test is marked "todo" but has code in it, which never runs. Remove the "todo", or leave only the name.`)
  }
}

export default class extends TestRunner {
  /** @param {import('vitest').RunnerTestFile[]} files */
  onCollected(files) {
    files.forEach(refuseCode)
  }
}
