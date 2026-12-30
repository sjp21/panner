import { expect, test } from 'vitest'
import { judge } from '../tools/first-run/judge.mjs'
import { firstRunScript, rehearse } from '../tools/first-run/rehearse.mjs'
import { playInto } from './pretend-audio'

test('the first run passes in a rehearsal outside Max', async () => {
  const { passed, lines } = judge(rehearse(playInto, await firstRunScript(), 2))
  expect(lines).toContainEqual(expect.stringMatching(/parts: 32 tones, .* passed$/))
  expect(lines).toContainEqual(expect.stringMatching(/bars: 18 tones, .* passed$/))
  expect(lines).toContainEqual(expect.stringMatching(/^NOW -57 -64 -57 -64 64, bars heard 8$/))
  expect(passed).toBe(true)
}, 60_000)
test('the first run fails when the sound is 49 ms late and nobody told the device', async () => {
  const { passed, lines } = judge(rehearse(playInto, await firstRunScript(), 1, 2355))
  expect(lines).toContainEqual(expect.stringMatching(/, 4\d\.\d ms late, about: FAILED$/))
  expect(passed).toBe(false)
})
test('the first run fails when nothing was heard', () => {
  expect(judge('Max 8.5.8, pretend\nRATE 48000\nBAR 0.0000 4.0000 jump 8\nREAD 1 ms at most').passed).toBe(false)
})
