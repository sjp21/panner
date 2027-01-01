import { expect, test } from 'vitest'
import { look } from '../src/core'
import { afterSolos, jobs } from './work'

test('the five solos that are counted each show one track', () => {
  expect(look(afterSolos())).toMatchObject({ soloed: ['track 4'], shows: { kind: 'loudest bar', barsHeard: 4 } })
})

test.each(Object.entries(jobs))('there is sound in the work that is counted: %s', (_, job) => {
  expect(job()).not.toThrow()
})
