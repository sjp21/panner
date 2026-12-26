// Decides whether the tests for core caught enough of the breaks. Agreed by the user on 2026-12-26: 90% has to be
// caught. A little under that is fine when what slipped through is harmless, which means that no test could ever
// notice it. Each harmless break is listed with its reason in tools/harmless-breaks.mjs, which is a guardrail, so the
// user is tagged when the list changes. Below 85%, no list helps.

/**
 * `line` is the whole line as it stands, `code` the part that was broken, and `became` what it turned into.
 * @typedef {{ file: string, line: string, code: string, became: string }} Break
 * @typedef {Break & { why: string }} Harmless
 */

const wanted = 90
const lowest = 85

/** @param {Break} item */
const name = ({ file, line, code, became }) => JSON.stringify([file, line, code, became])

/**
 * @param {number} caught
 * @param {readonly Break[]} missed
 * @param {readonly Harmless[]} harmless
 * @returns {{ ok: boolean, report: string }}
 */
export function judge(caught, missed, harmless) {
  const reasons = new Map(harmless.map((item) => [name(item), item.why]))
  const names = new Set(missed.map(name))
  const unexplained = missed.filter((item) => !reasons.has(name(item)))
  const stale = harmless.filter((item) => !names.has(name(item)))

  const score = (100 * caught) / (caught + missed.length)
  const fairScore = (100 * caught) / (caught + unexplained.length)
  const problems = [
    ...(caught === 0 ? ['Nothing was caught, so the tests did not really run.'] : []),
    ...(score < lowest ? [`Under ${lowest}% is too low, whatever the reasons. Write tests for what was missed.`] : []),
    ...(score >= lowest && fairScore < wanted ? [`Under ${wanted}%. Write tests for what was missed. List a break as harmless only if no test could ever notice it.`] : []),
    ...stale.map((item) => `Listed as harmless, but it was caught or is gone. Take it off the list: ${name(item)}`),
  ]
  const lines = missed.map((item) =>
    `- ${item.file}: ${item.line}\n    ${item.code}  ->  ${item.became}\n    ${reasons.get(name(item)) ?? 'NOT EXPLAINED'}`)
  return {
    ok: problems.length === 0,
    report: [
      `Caught ${caught} of ${caught + missed.length} breaks: ${score.toFixed(1)}%. Without the harmless ones: ${fairScore.toFixed(1)}%.`,
      ...(missed.length > 0 ? ['', 'Not caught:', ...lines] : []),
      ...(problems.length > 0 ? ['', 'FAILED', ...problems] : []),
    ].join('\n'),
  }
}
