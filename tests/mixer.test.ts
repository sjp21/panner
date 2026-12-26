import { expect, test } from 'vitest'
import { bar, gain, place, row } from '../src/core/make'
import { applyMixers, livePan } from '../src/core/mixer'
import { listen } from './song'

// Working out what a group's effects do is step 3 of core. Applying them, once known, is part of applying the mixers.
test("a group's effect turns each row up or down, on top of the group's own fader", () => {
  const dots = [8, 40, 50].map((row) => ({ row, step: 16, energy: 5 }))
  const { mixers: { own, groups: [group] }, bars } = listen({ id: 'kick', now: [{}, { faderDb: -10 }], bars: { 1: [{ dots }] } })
  const sound = bars.get(bar(1))?.[0]?.sound
  if (!sound || !group) throw new Error('nothing to test')
  const effect = { boost: (at: number) => gain(at === 8 ? 4 : at === 40 ? 0.5 : 0), own: sound }
  const placed = applyMixers([{ sound, own, groups: [{ effect, mixer: group.mixer }] }], livePan)
  // A tenth for the fader, then the effect.
  for (const [at, want] of [[8, 2], [40, 0.25], [50, 0]] as const) {
    expect(placed.at(row(at), place(50))).toBeCloseTo(want, 6)
  }
})
