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
