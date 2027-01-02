import { inNumbers } from './in-numbers'
import type { PictureWindow } from './picture'

const startsAfter = 10_000
const longestTurn = 6
const isOldAfter = 86_400_000
const saysItIsHereEvery = isOldAfter / 4
const ofACopy = /^panner-(\w*-?listening(?:-s\w+)?)(?:\.html|-here\.js|-\d\.js|-heard-\d+\.js)$/

type Around = {
  /** What its files are called after. */
  readonly name: string
  readonly now: () => number
  readonly after: (milliseconds: number, work: () => void) => void
  readonly window: Pick<PictureWindow, 'lookInFolder' | 'emptyFile' | 'startFile'>
  readonly isThere: (copy: string) => boolean
}

/**
 * Empties what copies left that are gone, as after a crash. Max has no way to delete a file.
 * Another Live can be open for days without anything new to write, so each one writes now and then that it is here.
 */
export function ownFilesIn({ name, now, after, window, isThere }: Around) {
  const here = `panner-${name}-here.js`
  function sayHere(): void {
    after(saysItIsHereEvery, sayHere)
    const file = window.startFile(here)
    file.add(inNumbers('here'))
    file.close()
  }
  /** One at a time, in short turns. */
  function goThrough<T>(next: () => T | undefined, each: (one: T) => void, done: () => void): void {
    const from = now()
    do {
      const one = next()
      if (one === undefined) {
        done()
        return
      }
      each(one)
    } while (now() - from < longestTurn)
    after(1, () => { goThrough(next, each, done) })
  }
  function emptyLeftovers(): void {
    const files = window.lookInFolder()
    const found: { readonly file: string; readonly copy: string }[] = []
    const newest: Record<string, number | undefined> = {}
    goThrough(files.next, ({ name: file, changedAt }) => {
      const [, copy] = ofACopy.exec(file) ?? []
      if (copy === undefined || copy === name || isThere(copy)) return
      found.push({ file, copy })
      newest[copy] = Math.max(newest[copy] ?? 0, changedAt)
    }, () => {
      files.close()
      goThrough(() => found.shift(), ({ file, copy }) => { if (now() - (newest[copy] ?? 0) > isOldAfter) window.emptyFile(file) }, () => undefined)
    })
  }
  sayHere()
  after(startsAfter, emptyLeftovers)
  return { stop: () => { window.emptyFile(here) } }
}
