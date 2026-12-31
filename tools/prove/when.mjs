// Which changes need the slow comparison, `npm run prove -- --compare`. Everything does that is not listed here, so a new
// tool or settings file that nobody thought of still counts.

/** These never change how the tools of `npm run check` work. Settings do, wherever they are. */
const ordinary = [
  /^(?:src|tests|browser)\/(?!setup\.ts$|.*\.config\.).*\.m?ts$/,
  /^(?:studies|live-tests|\.claude|\.githooks)\//,
  /^[^/]+\.(?:md|png|html)$/,
  /^\.github\/workflows\/guardrail-notice\.yml$/,
  /^tools\/breaks\//,
  /^tools\/(?:mutate|judge-breaks|harmless-breaks|guardrail-files|guardrail-notice)\.mjs$/,
  // These mistakes start the browser tests afresh each time. There is no shortcut to compare with.
  /^tools\/prove\/page\.mjs$/,
]
/** The lists of mistakes. */
const list = /^tools\/prove\/(?:breaks\.mjs|planted\/.+\.txt)$/

/** @param {readonly string[]} files the changed files @returns {'all' | 'new' | 'none'} */
export function comparisonFor(files) {
  const others = files.filter((file) => !ordinary.some((pattern) => pattern.test(file)))
  if (others.some((file) => !list.test(file))) return 'all'
  return others.length > 0 ? 'new' : 'none'
}
