import { expect, test } from 'vitest'
import { blind, verdictOf } from '../tools/prove/page.mjs'

const passed = (title: string) => ({ title, ok: true, said: '' })
const failed = (title: string, said = 'expected 1 to be 2') => ({ title, ok: false, said })

test('a mistake that some tests notice is fine, and says which', () => {
  expect(verdictOf([passed('one'), failed('two')])).toEqual({ by: ['two'], problems: [] })
})

test('a mistake that no test notices is a problem', () => {
  expect(verdictOf([passed('one'), passed('two')]).problems).toEqual([expect.stringContaining('No browser test notices this')])
})

test('a page that no longer works shows nothing about the tests', () => {
  expect(verdictOf([passed('one'), failed('two', 'The page reported errors:\nx is not defined')]).problems).toEqual([expect.stringContaining('x is not defined')])
  expect(verdictOf([failed('one'), failed('two')]).problems).toEqual([expect.stringContaining('Every test fails')])
})

test('a test that notices nothing is named', () => {
  expect(blind(['one', 'two', 'three', 'four'], [['one'], ['two', 'three']])).toEqual(['four'])
})

test('a mistake that most tests notice does not count for a test', () => {
  expect(blind(['one', 'two', 'three', 'four'], [['one', 'two', 'three'], ['two']])).toEqual(['one', 'three', 'four'])
})
