// The plain list of the test device, and its report.
import { expect, test } from 'vitest'
import { listFor } from '../src/live/list'
import { follow } from '../src/live/follow'
import { pretendLive } from './pretend-live'

test('automation that plays for a minute does not push what the user did off the report', () => {
  const live = pretendLive()
  const [vocal, moving] = [live.addTrack({ name: 'Lead vox' }), Array.from({ length: 3 }, (_, i) => live.addTrack({ name: `Pad ${i}` }))]
  const list = listFor(live.now())
  follow(live.door, list.receive)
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
  const list = listFor(live.now())
  const following = follow(live.door, list.receive)
  live.wait(5000)
  const act = (work: () => void) => {
    work()
    live.wait(200)
    list.solo(live.now(), following.soloed())
  }
  for (const on of [0, 1, 0, 1]) act(() => { live.turn(vocal.switch, on) })
  for (const solo of [true, false, true, false]) act(() => { live.setSolo(vocal, solo) })
  for (const pan of [0.1, 0.2, 0.3, 0.4]) act(() => { live.turn(vocal.pan, pan) })
  expect(list.report().filter((line) => line.includes('track 1: ')).map((line) => line.replace(/^.*: /, ''))).toEqual([
    'off', 'on', 'off', 'on', 'soloed', 'no longer soloed', 'soloed', 'no longer soloed', 'pan 20R',
  ])
})

test('the report says why tracks cannot be shown, and where they go', () => {
  const live = pretendLive()
  const [kick, vocal, bass] = [live.addTrack({ name: 'Kick' }), live.addTrack({ name: 'Lead vox' }), live.addTrack({ name: 'Bass' })]
  live.makeGroup('Drums', [kick])
  live.sendOutputTo(vocal, 'Bass')
  live.setSplitPan(bass, true)
  const list = listFor(live.now())
  const following = follow(live.door, list.receive)
  live.wait(5000)
  expect(list.report()).toContain('Cannot be shown: 2 (split pan 1, goes to another track 1)')
  expect(following.outputs()).toEqual({ 'its group': 1, 'a track': 1, 'Master': 2 })
})
