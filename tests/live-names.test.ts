import { expect, test } from 'vitest'
import { openSet } from './listening-set'

/** Names as people give them: with a number of their own, with none, and the same one twice. */
const names = ['Kick', '808 Kick', '01-kick', 'kick', '2 step', '4-Bass', 'Bass', 'Bass', '12', '7-12 pad', '3-Kick']

test.each(['plainly', 'with a number'] as const)('each track gets an input of its own, when Live lists them %s', (namesGroups) => {
  const { live, tools, status } = openSet((live) => ({ tracks: names.map((name) => live.addTrack({ name })) }), { manners: { namesGroups } })
  live.wait(3000)
  tools[0]?.setUp()
  live.wait(60_000)
  const inputs = live.listensTo().filter((input) => input !== 'No Input').slice(1)
  expect(inputs).toEqual(names.map((name) => `${name}, Post FX`))
  expect(status()).toContain(`Hears all ${names.length} tracks`)
})
