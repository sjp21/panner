import { expect, test } from 'vitest'
import { helper, helperScript } from '../tools/live-loop/helper.mjs'
import { whatItWrites } from '../tools/live-loop/pretend.mjs'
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
