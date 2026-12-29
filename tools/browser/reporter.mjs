// Says how the browser tests went, in the same words every time, and fails the run for what Playwright lets through:
// a test that is switched off, and a part of WALKTHROUGHS.md that nobody accounts for.
import { readFileSync } from 'node:fs'
import { page } from './page.mjs'
import { without } from './promises.mjs'

/** @import { FullConfig, Reporter, Suite, TestCase, TestError, TestStep } from '@playwright/test/reporter' */

/** The colors of a terminal, and how long it took. @param {string} text */
const plain = (text) => text.replace(/\u001b\[[\d;]*m/g, '')

/** Whether a test compared anything with an answer. @param {readonly TestStep[]} steps @returns {boolean} */
const checks = (steps) => steps.some((step) => step.category === 'expect' || checks(step.steps))

/** @param {readonly string[]} tested the titles that have a test @param {string} [walkthroughs] @param {Readonly<Record<string, string>>} [list] */
export function unaccounted(tested, walkthroughs = readFileSync('WALKTHROUGHS.md', 'utf8'), list = without) {
  const parts = [...walkthroughs.matchAll(/^## (.+)$/gm)].map((match) => match[1] ?? '')
  return [
    ...parts.filter((part) => !tested.includes(part) && !(part in list)).map((part) => `No browser test: "${part}" in WALKTHROUGHS.md. Write one, in a test.describe with that title.`),
    ...Object.keys(list).filter((part) => tested.includes(part)).map((part) => `"${part}" has a browser test now. Take it off the list in tools/browser/promises.mjs.`),
    ...Object.keys(list).filter((part) => !parts.includes(part)).map((part) => `WALKTHROUGHS.md has no part called "${part}". Correct the list in tools/browser/promises.mjs.`),
  ]
}

/** @implements {Reporter} */
export default class {
  /** @type {TestCase[]} */
  tests = []
  /** @type {string[]} */
  problems = []

  /** @param {FullConfig} _config @param {Suite} suite */
  onBegin(_config, suite) {
    this.tests = suite.allTests()
  }

  /** @param {TestError} error */
  onError(error) {
    this.problems.push(plain(error.message ?? error.value ?? 'Something went wrong outside the tests'))
  }

  /** @returns {Promise<{ status: 'passed' | 'failed' }>} */
  onEnd() {
    const passed = this.tests.filter((test) => test.outcome() === 'expected' && test.expectedStatus === 'passed')
    for (const test of this.tests) {
      const [, browser = '', , ...titles] = test.titlePath()
      const name = `${titles.join(' > ')} (${browser})`
      const last = test.results.at(-1)
      if (test.expectedStatus !== 'passed' || !last || last.status === 'skipped') this.problems.push(`Switched off: ${name}\nA test that is switched off cannot fail. Fix the page, or delete the test if it is wrong.`)
      else if (test.outcome() === 'expected' && !checks(last.steps)) this.problems.push(`Checks nothing: ${name}\nA test without an expect cannot fail. Say what the right answer is.`)
      else if (test.outcome() !== 'expected') this.problems.push(`Failed: ${name}\n${last.errors.map((error) => plain(error.message ?? '')).join('\n')}`)
    }
    const all = new Set(passed.map((test) => test.titlePath()[3] ?? ''))
    // What failed is reported already, so only a part without any test counts here.
    this.problems.push(...unaccounted(this.tests.map((test) => test.titlePath()[3] ?? '')))
    if (this.tests.length === 0) this.problems.push('There are no browser tests.')
    console.log(this.problems.sort().join('\n\n'))
    const missing = Object.entries(without).filter(([, why]) => why === 'not built yet').map(([part]) => part)
    console.log(`${passed.length} of ${this.tests.length} browser tests passed, on ${page}. Parts with a test that passed: ${[...all].sort().join('; ')}.`)
    console.log(`Not tested in a browser yet: ${missing.join('; ')}.`)
    return Promise.resolve({ status: this.problems.length === 0 ? 'passed' : 'failed' })
  }

  printsToStdio() {
    return true
  }
}
