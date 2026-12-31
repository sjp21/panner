import { expect, test } from 'vitest'
import { listFor } from '../src/live/without-max'
import { pretendLive } from './pretend-live'

test('automation that plays for a minute does not push what the user did off the report', () => {
  const live = pretendLive()
  const [vocal, moving] = [live.addTrack({ name: 'Lead vox' }), Array.from({ length: 3 }, (_, i) => live.addTrack({ name: `Pad ${i}` }))]
  const list = listFor(live.door)
  live.wait(5000)
  live.turn(vocal.pan, -0.5)
  live.wait(2000)
  for (const { pan, fader } of moving) {
    live.automate(pan, (beat) => Math.sin(beat))
    live.automate(fader, (beat) => 0.5 + Math.sin(beat) / 4)
  }
  live.play()
  live.wait(60_000)
  live.stop()
  live.wait(1000)
  const report = list.report().join('\n')
  expect(report).toContain('track 1: pan 25L')
  expect(report).toContain('Playing at bar 1')
  expect(report).not.toMatch(/vox|pad/i)
  expect(list.screen().join('\n')).toContain('Lead vox: pan 25L')
  expect(Number(/Moves by automation: (\d+)/.exec(report)?.[1])).toBeGreaterThan(1000)
})

test('every switch gets its own line, however fast, and a slider that is dragged stays one', () => {
  const live = pretendLive()
  const vocal = live.addTrack({ name: 'Lead vox' })
  const list = listFor(live.door)
  live.wait(5000)
  const act = (work: () => void) => {
    work()
    live.wait(200)
    list.screen()
  }
  for (const on of [0, 1, 0, 1]) act(() => { live.turn(vocal.switch, on) })
  for (const solo of [true, false, true, false]) act(() => { live.setSolo(vocal, solo) })
  for (const pan of [0.1, 0.2, 0.3, 0.4]) act(() => { live.turn(vocal.pan, pan) })
  expect(list.report().filter((line) => line.includes('track 1: ')).map((line) => line.replace(/^.*: /, ''))).toEqual([
    'off', 'on', 'off', 'on', 'soloed', 'no longer soloed', 'soloed', 'no longer soloed', 'pan 20R',
  ])
})

test('the report says why tracks cannot be shown', () => {
  const live = pretendLive()
  const [kick, vocal, bass] = [live.addTrack({ name: 'Kick' }), live.addTrack({ name: 'Lead vox' }), live.addTrack({ name: 'Bass' })]
  live.makeGroup('Drums', [kick])
  live.sendOutputTo(vocal, 'Bass')
  live.setSplitPan(bass, true)
  const list = listFor(live.door)
  live.wait(5000)
  expect(list.report()).toContain('Cannot be shown: 2 (split pan 1, goes to another track 1)')
})

test('a selected track that was deleted and brought back is not selected any more', () => {
  const live = pretendLive({ undone: 'same number' })
  const vocal = live.addTrack({ name: 'Lead vox' })
  live.select(vocal)
  const list = listFor(live.door)
  live.wait(5000)
  const selected = () => list.screen().filter((line) => line.startsWith('Selected: '))
  expect(selected()).toEqual(['Selected: Lead vox'])
  live.remove(vocal)
  live.wait(1000)
  live.undo()
  live.wait(1000)
  expect(list.screen()[0]).toMatch(/^1 tracks/)
  expect(selected()).toEqual(['Selected: nothing yet'])
})

test('the loop is named in the bars of the new time signature', () => {
  const live = pretendLive()
  live.setLoop(12, 24)
  const list = listFor(live.door)
  live.wait(2000)
  expect(list.screen()[2]).toBe('Loop from bar 4 to bar 7')
  live.setSignature(6, 8)
  live.wait(2000)
  expect(list.screen()[2]).toBe('Loop from bar 5 to bar 9')
  expect(list.report()).toContain('Loop from bar 5 to bar 9')
})
