import { describe, test } from 'vitest'

// Word-for-word known-answer tests from GUARDRAILS.md section 3.
// Kept as test.todo in the skeleton milestone so they show as waiting, never as passed.
describe('Known-answer tests (GUARDRAILS.md section 3)', () => {
  test.todo('A bass tone at 31L lights only the low end at 31L.')
  test.todo('Pink noise reads level from 20 Hz to 20 kHz. (A 3 dB tilt was nearly added twice.)')
  test.todo('Brightness never falls as level rises.')
  test.todo('A dry source stays at its pan position; the same source with wide reverb spreads.')
  test.todo('Doubles at 35L and 35R show as two sounds, not one in the center.')
  test.todo('A sound with one side flipped does not pile up in the center.')
  test.todo('A bass through a saturated group does not appear where it never was.')
  test.todo('Unheard data never looks like silence.')
})
