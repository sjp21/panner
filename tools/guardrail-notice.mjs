// Tags the owner in a comment when a pull request changes a guardrail: once before it merges, and once after.
// Run by .github/workflows/guardrail-notice.yml. Any error fails the job, which stops the merge.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { answersIn, changesDrawing, guardrailsIn } from './guardrail-files.mjs'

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
 * What the owner has to write before the right answers of the picture test may change. It holds for these files only, so a
 * later push that changes them again needs a new one.
 * @param {readonly ChangedFile[]} files
 */
function approvalOf(files) {
  return `approve answers ${createHash('sha256').update(JSON.stringify(answersIn(files))).digest('hex').slice(0, 8)}`
}

/**
 * Agents use the owner's login too, but GitHub says which comments came through an app:
 * https://docs.github.com/en/rest/issues/comments
 * @param {string} pull
 * @param {string} words
 */
function isApproved(pull, words) {
  return ask(
    `issues/${pull}/comments?per_page=100`,
    `.[] | select(.user.login == "${owner}" and .performed_via_github_app == null and (.body | gsub("^\\\\s+|\\\\s+$"; "")) == "${words}") | .id`,
  ).length > 0
}

/**
 * @param {string} pull
 * @param {boolean} merged
 */
function notify(pull, merged) {
  const changed = changedFiles(pull)
  const files = guardrailsIn(changed)
  const draws = !merged && changesDrawing(changed)
  if (files.length === 0 && !draws) {
    console.log(`#${pull} changes no guardrail.`)
    return
  }
  const approval = !merged && answersIn(changed).length > 0 ? approvalOf(changed) : ''
  if (approval !== '' && !isApproved(pull, approval)) {
    console.log(`This changes the right answers of the picture test. Only the owner can allow that, with the comment "${approval}". Then run this job again.`)
    process.exitCode = 1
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
      : files.length === 0
        ? `@${owner} **This pull request changes how the picture is drawn.** It has not merged yet.`
        : `@${owner} **This pull request changes the guardrails.** It has not merged yet.`,
    // Indented, so a file name cannot turn into a link or a tag.
    list.map((line) => `    ${line}`).join('\n'),
    merged
      ? 'To undo it, press **Revert** on this page or ask an agent to. Anything merged since then passed the changed rules, so have it checked again.'
      : 'If you do not want it, close this pull request.',
    ...(approval === '' ? [] : [`**It also changes the right answers of the picture test, so it cannot merge yet.** To allow that, write this as a comment yourself, then ask an agent to run this check again: \`${approval}\``]),
    ...(draws ? ['It changes how the picture is drawn. The picture test runs in a pretend Live, so ask for a new recording in the real one before you merge.'] : []),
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
