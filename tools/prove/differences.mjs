// Compares two runs of `npm run check` on the same mistake: one with the real tools, one with the loaded ones.

/** @typedef {{ status: number | null, output: string }} Run */

/** What differs between any two runs: where the copy is, how long things took, and how often Playwright tried a click before it gave up. @param {string} text */
const plain = (text) => text.replace(/^Call log:\n(?:[ ]+.*(?:\n|$))*/gm, '').replace(/\/\S*?\/copy-\d+/g, '<copy>').replace(/\b\d+(?:\.\d+)?m?s\b/g, '<time>').trim()

/** The report of each check, by its name. @param {string} output */
const checksIn = (output) => new Map(output.split(/^== /m).slice(1).map((text) => {
  const [title = '', ...lines] = text.split('\n')
  return [title, plain(lines.join('\n').split(/\n(?:FAILED\. How to fix:|All checks passed\.)/)[0] ?? '')]
}))

/** What a report says about each test file, by line. The reason that a test failed counts as part of its line. @param {string} report */
const testsIn = (report) => report.replace(/\n\s*→ /g, ' → ').split('\n').map((line) => ({ line: line.trim(), file: /[^\s/]+(?:\/[^\s/]+)*\.test\.\w+/.exec(line)?.[0] }))

/**
 * @param {Run} real
 * @param {Run} loaded
 * @returns {string[]} what is not the same
 */
export function differences(real, loaded) {
  const [one, other] = [checksIn(real.output), checksIn(loaded.output)]
  const problems = [...(one.size === 0 ? ['The real tools broke down.'] : []), ...(other.size === 0 ? ['The loaded tools broke down.'] : [])]
  if (real.status !== loaded.status) problems.push(`The real tools end with ${real.status}, the loaded ones with ${loaded.status}.`)
  if ([...one.keys()].join() !== [...other.keys()].join()) problems.push(`The real tools say: ${[...one.keys()].join(', ') || 'nothing'}. The loaded ones say: ${[...other.keys()].join(', ') || 'nothing'}.`)
  for (const [title, report] of other) {
    const expected = one.get(title)
    if (expected === undefined || expected === report) continue
    if (!title.startsWith('tests:')) {
      problems.push(`${title}, in other words. The real tools say:\n${expected}\nThe loaded ones say:\n${report}`)
      continue
    }
    // Loaded, only the test files that a mistake can change run again. What it says about those has to be the same, and
    // it may not give an error that the real tools do not give.
    const [there, here] = [testsIn(expected), testsIn(report)]
    const again = new Set(here.flatMap(({ file }) => file ?? []))
    /** @param {ReturnType<typeof testsIn>} tests */
    const about = (tests) => tests.filter(({ file, line }) => (file ? again.has(file) : /^\S*Error: /.test(line))).map(({ line }) => line)
    const [said, heard] = [about(there), about(here)]
    const missing = there.filter(({ file, line }) => file && again.has(file) && !heard.includes(line))
    const more = heard.filter((line) => !said.includes(line))
    if (missing.length > 0) problems.push(`${title}. Only the real tools say:\n${missing.map(({ line }) => line).join('\n')}`)
    if (more.length > 0) problems.push(`${title}. Only the loaded tools say:\n${more.join('\n')}`)
    if (title.endsWith('FAILED') && heard.length === 0) problems.push(`${title}, but the loaded tools do not say which test:\n${report}`)
  }
  return problems
}
