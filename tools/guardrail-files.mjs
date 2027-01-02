// Says which changed files count as guardrails. Everything does, unless it is listed here as ordinary, so a new
// settings file that nobody thought of still counts.

/** @typedef {{ status: string, path: string, oldPath: string, version: string }} ChangedFile */

// The front door of core, and what keeps units, whole bars and answers apart.
const guardedCode = [
  /^src\/core\/(?:index|units\/index|shapes\/index|memory\/bars|picture\/spot)\.ts$/,
  // The types of every part, also of one that is new.
  /^src\/core\/[^/]+\/types\.ts$/,
]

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
  return paths.some((name) => guardedCode.some((pattern) => pattern.test(name)) || !allowed.some((pattern) => pattern.test(name)))
}

/**
 * @param {readonly ChangedFile[]} files
 * @returns {ChangedFile[]}
 */
export function guardrailsIn(files) {
  return files.filter(isGuardrail)
}

/** What decides whether the picture is right: the answers, the judge, and the faults that are allowed for now. */
const answers = /^tools\/over-time(?:\.mjs|\/(?:right\/.+|(?:judge|reader|purple)\.mjs|known-faults\.json))$/

/**
 * @param {readonly ChangedFile[]} files
 * @returns {ChangedFile[]}
 */
export function answersIn(files) {
  return files.filter(({ path, oldPath }) => answers.test(path) || answers.test(oldPath))
}

/**
 * @param {readonly ChangedFile[]} files
 * @returns {boolean}
 */
export function changesDrawing(files) {
  return files.some(({ path, oldPath }) => [path, oldPath].some((name) => name.startsWith('src/view/')))
}
