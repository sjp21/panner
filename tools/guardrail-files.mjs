// Says which changed files count as guardrails. Everything does, unless it is listed here as ordinary, so a new
// settings file that nobody thought of still counts.

/** @typedef {{ status: string, path: string, oldPath: string, version: string }} ChangedFile */

const guardedCode = ['src/core/types.ts', 'src/core/make.ts', 'src/core/spot.ts']

const ordinary = [
  // Except settings, which can switch rules off for the files around them, and node_modules, where ESLint never looks.
  /^src\/(?!.*(?:\.config\.|node_modules\/)).+\.(?:ts|tsx|css)$/,
  /^studies\//,
  /^(?:README|DESIGN|INTERFACE|GAPS|HANDOFF|LIVE_CHECKLIST)\.md$/,
  /^(?:index\.html|color-study\.png)$/,
]

// A new test is ordinary. Changing or deleting one can hide a mistake.
const ordinaryWhenNew = [/^(?:tests|browser)\/(?!.*(?:\.config\.|node_modules\/)).+\.ts$/, /^live-tests\//]

/**
 * @param {ChangedFile} file
 * @returns {boolean}
 */
function isGuardrail({ status, path, oldPath }) {
  const allowed = status === 'added' ? [...ordinary, ...ordinaryWhenNew] : ordinary
  const paths = oldPath === '' ? [path] : [path, oldPath]
  return paths.some((name) => guardedCode.includes(name) || !allowed.some((pattern) => pattern.test(name)))
}

/**
 * @param {readonly ChangedFile[]} files
 * @returns {ChangedFile[]}
 */
export function guardrailsIn(files) {
  return files.filter(isGuardrail)
}
