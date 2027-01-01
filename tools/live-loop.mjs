// Opens Live with an empty set, waits for the report of a helper device, and closes Live again. `npm run live-loop -- 10` does it 10 times. `npm run live-loop -- 3 crash` also crashes Live after every run but the last, with a changed set open.
import { execFile } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { resolve } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { gunzipSync, gzipSync } from 'node:zlib'
import { helper } from './live-loop/helper.mjs'
import { putAwayRecovery } from './live-loop/recovery.mjs'
import { isLocked } from './live-loop/screen.mjs'
import { setWith } from './live-loop/set.mjs'
import { verdict } from './live-loop/verdict.mjs'

const app = '/Applications/Ableton Live 11 Suite.app'
const emptySet = `${app}/Contents/App-Resources/Builtin/Templates/DefaultLiveSet.als`
const seconds = { toStart: 30, toReport: 120, toClose: 60, toNoteAChange: 3 }

/** @param {string} command @param {string[]} args @returns {Promise<string>} */
const output = (command, args) => new Promise((done) => { execFile(command, args, (_, text) => { done(text.trim()) }) })
const openLive = () => output('pgrep', ['-x', 'Live'])
/** @param {string} pid */
const isOpen = async (pid) => (await output('ps', ['-o', 'pid=', '-p', pid])) !== ''

/** @param {number} limit @param {() => Promise<boolean>} isDone */
async function within(limit, isDone) {
  const end = Date.now() + limit * 1000
  while (Date.now() < end) {
    if (await isDone()) return true
    await sleep(250)
  }
  return false
}

async function secondsSinceTouched() {
  const nanoseconds = /"HIDIdleTime" = (\d+)/.exec(await output('ioreg', ['-c', 'IOHIDSystem', '-d', '4']))?.[1]
  return Number(nanoseconds) / 1e9
}

const screenIsLocked = async () => isLocked(await output('ioreg', ['-a', '-n', 'Root', '-d', '1']))

/** @param {string} why */
function stopBlocked(why) {
  console.log(`blocked: ${why}`)
  process.exit(2)
}

/** @param {string} pid */
async function crash(pid) {
  process.kill(Number(pid), 'SIGKILL')
  await within(10, async () => !(await isOpen(pid)))
}

/** Asks the way the Dock does. @param {string} pid */
const askToClose = (pid) => output('osascript', ['-l', 'JavaScript', '-e', `ObjC.import('AppKit'); $.NSRunningApplication.runningApplicationWithProcessIdentifier(${pid}).terminate`])

/** @param {string} pid */
async function close(pid) {
  await askToClose(pid)
  if (await within(seconds.toClose, async () => !(await isOpen(pid)))) return true
  await crash(pid)
  return false
}

/** Each run puts a new version of the device in the same place, and opens the same set again. @param {string} run @param {boolean} endsInACrash */
async function once(run, endsInACrash) {
  const reportPath = `${folder}/${run}.txt`
  await writeFile(device, helper(run, reportPath, endsInACrash))

  if (await screenIsLocked()) stopBlocked('The screen of this Mac is locked.')
  if ((await openLive()) !== '') stopBlocked('Live is already open, and this run did not open it.')
  if ((await putAwayRecovery(preferences, ourSets, run)) === 'not ours') stopBlocked('Live wants to recover a set that this loop did not make. Open Live and choose.')
  await output('open', ['-a', app, set])
  let pid = ''
  await within(seconds.toStart, async () => (pid = await openLive()) !== '')
  if (!/^\d+$/.test(pid)) stopBlocked(pid === '' ? 'Live did not start.' : 'More than one Live is open.')

  let report = ''
  const read = async () => (report = await readFile(reportPath, 'utf8').catch(() => '')).endsWith('.')
  await within(seconds.toReport, async () => (await read()) || !(await isOpen(pid)))
  const wasLocked = await screenIsLocked()
  if (endsInACrash && (await isOpen(pid))) {
    await sleep(seconds.toNoteAChange * 1000)
    await crash(pid)
    return verdict({ run, report, closedByItself: true, crashed: true, wasLocked })
  }
  const closedByItself = (await isOpen(pid)) && (await close(pid))
  return verdict({ run, report, closedByItself, wasLocked })
}

const times = Number(process.argv[2] ?? 1)
const crashes = process.argv[3] === 'crash'
if (!Number.isInteger(times) || times < 1) throw new Error('Say how many times, such as 10.')
if ((await output('launchctl', ['managername'])) !== 'Aqua') stopBlocked('Nobody is logged in on the screen of this Mac.')
// Keeps the screen on until this script ends.
void output('caffeinate', ['-d', '-w', String(process.pid)])

const began = Date.now()
const started = new Date(began).toISOString().replace(/\W/g, '')
const ourSets = resolve('reports/live-loop')
const folder = `${ourSets}/${started}`
const version = (await output('defaults', ['read', `${app}/Contents/Info`, 'CFBundleShortVersionString'])).split(' ')[0]
const preferences = `${homedir()}/Library/Preferences/Ableton/Live ${version}`
const [device, set] = [`${folder}/helper.amxd`, `${folder}/empty.als`]
await mkdir(folder, { recursive: true })
await writeFile(set, gzipSync(setWith(gunzipSync(await readFile(emptySet)).toString(), device)))

for (let i = 1; i <= times; i++) {
  const from = Date.now()
  const { result, why } = await once(`${started}-${i}`, crashes && i < times)
  console.log(`${i} of ${times}: ${result} in ${Math.round((Date.now() - from) / 1000)} s. ${why}`)
  // What is left behind by a Live that hangs or crashes can spoil the next run.
  if (result !== 'passed') process.exit(result === 'blocked' ? 2 : 1)
}
const isUntouched = (await secondsSinceTouched()) > (Date.now() - began) / 1000
console.log(isUntouched ? 'Nobody used the mouse or keyboard meanwhile.' : 'Not proven untouched: the mouse or keyboard was used meanwhile.')
process.exit(0)
