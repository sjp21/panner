import { expect, test } from 'vitest'
import { gain, place, row } from '../src/core/make'
import { applyMixers, lander, livePan } from '../src/core/mixer'
import { parse } from '../src/core/parse'
import { Total } from '../src/core/sound'
import { measuredMessage } from './song'

// Working out what a group's effects do is step 3 of core. Applying them, once known, is part of applying the mixers.
test("a group's effect turns each row up or down, on top of the group's own fader", () => {
  const dots = [8, 40, 50].map((row) => ({ row, step: 16, energy: 5 }))
  const heard = parse(measuredMessage('kick', 1, { dots, then: [{}, { faderDb: -10 }] }))
  if (!('kind' in heard) || heard.kind !== 'measured') throw new Error(JSON.stringify(heard))
  const { sound, mixers: { own, groups: [group] } } = heard
  if (!group) throw new Error('nothing to test')
  const effect = { boost: (at: number) => gain(at === 8 ? 4 : at === 40 ? 0.5 : 0), own: sound }
  const placed = new Total()
  for (const atPan of applyMixers([{ sound, own, groups: [{ effect, mixer: group.mixer }] }], lander(livePan)).values()) atPan.addTo(placed, 1)
  // A tenth for the fader, then the effect.
  for (const [at, want] of [[8, 2], [40, 0.25], [50, 0]] as const) {
    expect(placed.at(row(at), place(50))).toBeCloseTo(want, 6)
  }
})
