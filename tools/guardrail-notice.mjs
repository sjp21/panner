// Tags the owner in a comment when a pull request changes a guardrail: once before it merges, and once after.
// Run by .github/workflows/guardrail-notice.yml. Any error fails the job, which stops the merge.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { guardrailsIn } from './guardrail-files.mjs'

/** @typedef {import('./guardrail-files.mjs').ChangedFile} ChangedFile */

/**
 * @param {string} name
 * @returns {string}
 */
function setting(name) {
  const value = process.env[name]
  if (value === undefined || value === '') throw new Error(`${name} is not set.`)
  return value
}

const repo = setting('GITHUB_REPOSITORY')
const owner = setting('GITHUB_REPOSITORY_OWNER')

/**
 * Asks GitHub, and returns one line of text for each result.
 * @param {string} path
 * @param {string} pick
 * @returns {string[]}
 */
function ask(path, pick) {
  const output = execFileSync('gh', ['api', '--paginate', `repos/${repo}/${path}`, '--jq', pick], { encoding: 'utf8' })
  return output.split('\n').filter((line) => line !== '')
}

/**
 * @param {string} pull
 * @returns {ChangedFile[]}
 */
function changedFiles(pull) {
  const files = ask(`pulls/${pull}/files?per_page=100`, '.[] | [.status, .filename, .previous_filename // "", .sha // ""] | @tsv')
    .map((line) => {
      const [status = '', path = '', oldPath = '', version = ''] = line.split('\t')
      return { status, path, oldPath, version }
    })
  // GitHub cuts very long lists short. A cut list could hide a guardrail.
  const [count] = ask(`pulls/${pull}`, '.changed_files')
  if (String(files.length) !== count) throw new Error(`GitHub listed ${files.length} of ${count} changed files.`)
  return files
}

/**
 * @param {string} pull
 * @param {boolean} merged
 */
function notify(pull, merged) {
  const files = guardrailsIn(changedFiles(pull))
  if (files.length === 0) {
    console.log(`#${pull} changes no guardrail.`)
    return
  }
  const list = files.map(({ status, path, oldPath }) => `${status}: ${oldPath === '' ? '' : `${oldPath} -> `}${path}`)
  // Covers what is in the files, so a later push that changes a guardrail again gets a new comment.
  const print = createHash('sha256').update(JSON.stringify(files)).digest('hex')
  const mark = `<!-- guardrail notice, ${merged ? 'merged' : 'open'}, ${print} -->`
  const seen = ask(
    `issues/${pull}/comments?per_page=100`,
    `.[] | select(.user.login == "github-actions[bot]" and (.body | contains("${mark}"))) | .id`,
  )
  if (seen.length > 0) {
    console.log(`#${pull} already has this notice.`)
    return
  }
  const body = [
    merged
      ? `@${owner} **This guardrail change is now in \`main\`.**`
      : `@${owner} **This pull request changes the guardrails.** It has not merged yet.`,
    // Indented, so a file name cannot turn into a link or a tag.
    list.map((line) => `    ${line}`).join('\n'),
    merged
      ? 'To undo it, press **Revert** on this page or ask an agent to. Anything merged since then passed the changed rules, so have it checked again.'
      : 'If you do not want it, close this pull request.',
    mark,
  ].join('\n\n')
  execFileSync('gh', ['api', `repos/${repo}/issues/${pull}/comments`, '-f', `body=${body}`, '--silent'])
  console.log(`Posted a notice on #${pull}:\n${list.join('\n')}`)
}

const open = process.env['PULL_REQUEST'] ?? ''
if (open !== '') {
  notify(open, false)
} else {
  const sha = setting('GITHUB_SHA')
  const merged = ask(`commits/${sha}/pulls`, '.[] | select(.merged_at != null and .base.ref == "main") | .number')
  if (merged.length === 0) throw new Error(`No merged pull request found for ${sha}.`)
  for (const pull of merged) notify(pull, true)
}
