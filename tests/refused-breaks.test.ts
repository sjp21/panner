// tools/breaks/types.mjs asks TypeScript about many breaks at once. TypeScript reports some errors only the first time
// it meets a type, so without care the second of two equal mistakes looks fine.
import ts from 'typescript'
import { expect, test } from 'vitest'
import { core, refusedByUsers, refusedInside } from '../tools/breaks/types.mjs'

const file = `${core}/example.ts`
const text = `export const all = (heard: ReadonlyMap<string, readonly number[]>) => [...heard.get('a') ?? []].length\n`
const sources = new Map([[file, ts.createSourceFile(file, text, ts.ScriptTarget.ES2022, true)]])
const start = text.indexOf('??')
const change = (id: string, becomes: string) => ({ id, file, start, end: start + 2, text: becomes })
const breaks = [change('first', '&&'), change('same again', '&&'), change('fine', '||'), change('third time', '&&')]

test('a mistake is refused every time, also when an equal one came before it', () => {
  expect([...refusedInside(sources, breaks).refused].sort()).toEqual(['first', 'same again', 'third time'])
  expect([...refusedByUsers(sources, breaks)].sort()).toEqual(['first', 'same again', 'third time'])
})
