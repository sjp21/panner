import { expect, test } from 'vitest'
import { helper, helperScript } from '../tools/live-loop/helper.mjs'
import { afterACrashWith, whatItWrites } from '../tools/live-loop/pretend.mjs'
import { putAwayRecovery } from '../tools/live-loop/recovery.mjs'
import { isLocked } from '../tools/live-loop/screen.mjs'
import { setWith } from '../tools/live-loop/set.mjs'
import { verdict } from '../tools/live-loop/verdict.mjs'

const good = { run: 'b7', report: 'run b7: 4 tracks.', closedByItself: true }

test.each([
  ['a right report and a Live that closed', good, 'passed'],
  ['no report', { ...good, report: '' }, 'blocked'],
  ['half a report', { ...good, report: 'run b7: 4 tr' }, 'blocked'],
  ['the report of an older run', { ...good, report: 'run b6: 4 tracks.' }, 'blocked'],
  ['the report of a run whose name starts the same', { ...good, report: 'run b71: 4 tracks.' }, 'blocked'],
  ['another set than the empty one', { ...good, report: 'run b7: 37 tracks.' }, 'failed'],
  ['a right report before a crash on purpose', { ...good, crashed: true }, 'passed'],
  ['no report before a crash on purpose', { ...good, report: '', crashed: true }, 'blocked'],
  ['a right report from behind a locked screen', { ...good, wasLocked: true }, 'blocked'],
  ['a Live that had to be stopped', { ...good, closedByItself: false }, 'failed'],
])('%s', (_, seen, expected) => {
  expect(verdict(seen).result).toBe(expected)
})

test('the helper reports once, also when the set is saved later', () => {
  const written = whatItWrites(helperScript('b7', '/tmp/a "b"/report.txt'), 4)
  expect(written).toEqual(['/tmp/a "b"/report.txt: run b7: 4 tracks.'])
})

test('the device holds the script of this run', () => {
  expect(helper('b7', '/tmp/report.txt').toString()).toContain(helperScript('b7', '/tmp/report.txt'))
})

test('the helper lands on the first audio track, with ids nobody else has', () => {
  const empty = '<NextPointeeId Value="50" /><MidiTrack Id="1"><Devices /></MidiTrack><AudioTrack Id="2"><Devices /></AudioTrack><AudioTrack Id="3"><Devices /></AudioTrack>'
  const set = setWith(empty, '/tmp/run/helper.amxd')
  expect(set).toMatch(/^<NextPointeeId Value="52" \/><MidiTrack Id="1"><Devices \/><\/MidiTrack><AudioTrack Id="2"><Devices>\s*<MxDeviceAudioEffect/)
  expect(set).toMatch(/<\/Devices><\/AudioTrack><AudioTrack Id="3"><Devices \/><\/AudioTrack>$/)
  expect(set).toContain('<AutomationTarget Id="50">')
  expect(set).toContain('<Pointee Id="51" />')
  expect(set).toContain('<Path Value="/tmp/run/helper.amxd" />')
  expect(set, 'Live crashes without it').toMatch(/<BlobSlot><Value><MxDBlob /)
})

test('a template that looks different is refused', () => {
  expect(() => setWith('<NextPointeeId Value="50" /><MidiTrack Id="1"><Devices /></MidiTrack>', '/tmp/helper.amxd')).toThrow('does not look')
})

test('the helper changes the set only for a crash', () => {
  expect(helperScript('b7', '/tmp/report.txt')).not.toContain('.set(')
  expect(helperScript('b7', '/tmp/report.txt', true)).toContain("new LiveAPI(null, 'live_set').set('tempo', 121)")
})

test('what Live would recover of our set goes into its Crash folder', async () => {
  const { preferences, holds } = await afterACrashWith('/tmp/ours/run é/empty.als')
  expect(await putAwayRecovery(preferences, '/tmp/ours', 'now')).toBe('put away')
  expect(await holds()).toEqual(['Crash'])
  expect(await holds('Crash')).toEqual(['now_BaseFiles', 'now_CrashRecoveryInfo.cfg', 'now_Undo'])
  expect(await putAwayRecovery(preferences, '/tmp/ours', 'later')).toBe('nothing there')
})

test('our set is known by any length of its name, also the one that Live saves as the code of a slash', async () => {
  for (let letters = 1; letters <= 60; letters++) {
    const { preferences } = await afterACrashWith(`/tmp/ours/${'a'.repeat(letters)}.als`)
    expect(await putAwayRecovery(preferences, '/tmp/ours', 'now'), `${letters} letters`).toBe('put away')
  }
})

test.each([
  ['a set of someone else', ['/Users/someone/Música/song.als']],
  ['one of ours and one of someone else', ['/tmp/ours/empty.als', '/Users/someone/song.als']],
  ['a folder whose name starts like ours', ['/tmp/ours too/song.als']],
  ['no set at all', []],
])('%s is left alone', async (_, sets) => {
  const { preferences, holds } = await afterACrashWith(...sets)
  const before = await holds()
  expect(await putAwayRecovery(preferences, '/tmp/ours', 'now')).toBe('not ours')
  expect(await holds()).toEqual(before)
})

const session = (isOnScreen: boolean, lock = '') => `<dict><key>kCGSSessionOnConsoleKey</key>\n<${String(isOnScreen)}/>\n${lock}</dict>`
test.each([
  ['a screen in use', session(true), false],
  ['a screen that was locked and is open again', session(true, '<key>CGSSessionScreenIsLocked</key>\n<false/>'), false],
  ['a locked screen', session(true, '<key>CGSSessionScreenIsLocked</key>\n<true/>'), true],
  ['the screen of another user', session(false), true],
  ['no answer from macOS', '', true],
])('%s', (_, said, expected) => {
  expect(isLocked(said)).toBe(expected)
})
